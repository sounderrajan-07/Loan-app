import express from 'express';
import { query } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authz.js';
import { toPaise, fromPaise, toIsoDate, formatINR } from '../utils/loanMath.js';
import { writeAuditLog } from '../utils/audit.js';
import { sendServerError } from '../utils/httpErrors.js';
import {
  validateQueryKeys,
  validateDateQuery,
  validateDateRange,
  validatePositiveInt,
  validateBodyDate,
  validatePaymentAmount,
  sendValidationError,
} from '../utils/validation.js';

const router = express.Router();

const VERIFY_ALLOWED_ROLES = new Set(['business_owner', 'branch_manager', 'super_admin', 'platform_super_admin']);

function getEffectiveRoleSlug(auth) {
  if (auth?.isSuperAdmin || ['platform_super_admin', 'super_admin'].includes(auth?.user?.role)) {
    return 'super_admin';
  }
  return auth?.roleSlug || auth?.user?.role || '';
}

async function computeAgentCashInHandPaise(organizationId, agentId, { fromDate = null, toDate = null } = {}) {
  const payParams = [organizationId, agentId];
  let payDateClause = '';
  if (fromDate) {
    payParams.push(fromDate);
    payDateClause += ` AND payment_date >= $${payParams.length}`;
  }
  if (toDate) {
    payParams.push(toDate);
    payDateClause += ` AND payment_date <= $${payParams.length}`;
  }

  const payRes = await query(
    `SELECT COALESCE(SUM(amount), 0)::numeric AS total_cash
     FROM payments
     WHERE organization_id = $1
       AND recorded_by = $2
       AND status = 'completed'
       AND LOWER(payment_mode) = 'cash'${payDateClause}`,
    payParams
  );

  const hoParams = [organizationId, agentId];
  let hoDateClause = '';
  if (fromDate) {
    hoParams.push(fromDate);
    hoDateClause += ` AND handover_date >= $${hoParams.length}`;
  }
  if (toDate) {
    hoParams.push(toDate);
    hoDateClause += ` AND handover_date <= $${hoParams.length}`;
  }

  const hoRes = await query(
    `SELECT
       COALESCE(SUM(CASE WHEN status = 'verified' THEN amount ELSE 0 END), 0)::numeric AS verified_total,
       COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0)::numeric AS pending_total
     FROM cash_handovers
     WHERE organization_id = $1 AND agent_id = $2${hoDateClause}`,
    hoParams
  );

  const collectedP = toPaise(payRes.rows[0]?.total_cash || 0);
  const verifiedP = toPaise(hoRes.rows[0]?.verified_total || 0);
  const pendingP = toPaise(hoRes.rows[0]?.pending_total || 0);
  return {
    collectedP,
    verifiedP,
    pendingP,
    cashInHandP: Math.max(0, collectedP - verifiedP),
  };
}

router.get('/', authenticateToken, requirePermission('payments', 'view'), async (req, res) => {
  try {
    const keyErrors = validateQueryKeys(req.query, ['from_date', 'to_date', 'agent_id']);
    if (keyErrors) return sendValidationError(res, keyErrors);

    const fromRes = validateDateQuery(req.query.from_date, 'from_date');
    const toRes = validateDateQuery(req.query.to_date, 'to_date');
    const agentRes = validatePositiveInt(req.query.agent_id, 'agent_id');
    const errors = {};
    if (fromRes.error) errors.from_date = fromRes.error;
    if (toRes.error) errors.to_date = toRes.error;
    if (agentRes.error) errors.agent_id = agentRes.error;
    if (!Object.keys(errors).length) {
      const rangeErr = validateDateRange(fromRes.value, toRes.value);
      if (rangeErr) errors[rangeErr.field] = rangeErr.error;
    }
    if (Object.keys(errors).length) return sendValidationError(res, errors);

    const roleSlug = getEffectiveRoleSlug(req.auth);
    const isSelfOnly = roleSlug === 'collection_agent';
    const requestedAgentId = agentRes.value;

    if (isSelfOnly && requestedAgentId && requestedAgentId !== req.auth.userId) {
      return res.status(403).json({ error: 'Collection agents can only view their own cashbook' });
    }

    const fromDate = fromRes.value;
    const toDate = toRes.value;
    const targetAgentId = isSelfOnly ? req.auth.userId : requestedAgentId;

    // Fetch eligible staff list for this org (respecting branch scope for branch_manager)
    const staffParams = [req.auth.organizationId];
    let staffBranchClause = '';
    if (req.auth.recordScope === 'branch' && req.auth.branchId) {
      staffParams.push(req.auth.branchId);
      staffBranchClause = ` AND u.branch_id = $${staffParams.length}`;
    }
    if (targetAgentId) {
      staffParams.push(targetAgentId);
      staffBranchClause += ` AND u.id = $${staffParams.length}`;
    }

    const staffRes = await query(
      `SELECT u.id, u.name, u.email, u.role, u.branch_id
       FROM users u
       WHERE u.organization_id = $1${staffBranchClause}
       ORDER BY u.name ASC`,
      staffParams
    );

    // Fetch completed cash payments
    const payParams = [req.auth.organizationId];
    let payFilters = `p.organization_id = $1 AND p.status = 'completed' AND LOWER(p.payment_mode) = 'cash'`;
    if (req.auth.recordScope === 'branch' && req.auth.branchId) {
      payParams.push(req.auth.branchId);
      payFilters += ` AND l.branch_id = $${payParams.length}`;
    }
    if (targetAgentId) {
      payParams.push(targetAgentId);
      payFilters += ` AND p.recorded_by = $${payParams.length}`;
    }
    if (fromDate) {
      payParams.push(fromDate);
      payFilters += ` AND p.payment_date >= $${payParams.length}`;
    }
    if (toDate) {
      payParams.push(toDate);
      payFilters += ` AND p.payment_date <= $${payParams.length}`;
    }

    const cashPaymentsRes = await query(
      `SELECT p.id, p.receipt_number, p.loan_id, p.amount, p.payment_date, p.recorded_by, p.notes,
              l.loan_number, c.full_name AS customer_name, c.tamil_name AS customer_tamil_name,
              u.name AS agent_name
       FROM payments p
       JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
       JOIN customers c ON c.id = p.customer_id AND c.organization_id = p.organization_id
       LEFT JOIN users u ON u.id = p.recorded_by
       WHERE ${payFilters}
       ORDER BY p.payment_date DESC, p.id DESC`,
      payParams
    );

    // Fetch cash handovers
    const hoParams = [req.auth.organizationId];
    let hoFilters = `h.organization_id = $1`;
    if (req.auth.recordScope === 'branch' && req.auth.branchId) {
      hoParams.push(req.auth.branchId);
      hoFilters += ` AND ag.branch_id = $${hoParams.length}`;
    }
    if (targetAgentId) {
      hoParams.push(targetAgentId);
      hoFilters += ` AND h.agent_id = $${hoParams.length}`;
    }
    if (fromDate) {
      hoParams.push(fromDate);
      hoFilters += ` AND h.handover_date >= $${hoParams.length}`;
    }
    if (toDate) {
      hoParams.push(toDate);
      hoFilters += ` AND h.handover_date <= $${hoParams.length}`;
    }

    const handoversRes = await query(
      `SELECT h.*, ag.name AS agent_name, ag.email AS agent_email, rec.name AS received_by_name
       FROM cash_handovers h
       JOIN users ag ON ag.id = h.agent_id AND ag.organization_id = h.organization_id
       LEFT JOIN users rec ON rec.id = h.received_by
       WHERE ${hoFilters}
       ORDER BY h.handover_date DESC, h.id DESC`,
      hoParams
    );

    // Aggregate per agent in integer paise
    const agentMap = new Map();
    for (const s of staffRes.rows) {
      agentMap.set(s.id, {
        agent_id: s.id,
        agent_name: s.name,
        agent_email: s.email,
        role: s.role,
        collectedP: 0,
        verifiedP: 0,
        pendingP: 0,
      });
    }

    for (const p of cashPaymentsRes.rows) {
      if (!p.recorded_by) continue;
      if (!agentMap.has(p.recorded_by)) {
        agentMap.set(p.recorded_by, {
          agent_id: p.recorded_by,
          agent_name: p.agent_name || 'Staff',
          agent_email: '',
          role: '',
          collectedP: 0,
          verifiedP: 0,
          pendingP: 0,
        });
      }
      agentMap.get(p.recorded_by).collectedP += toPaise(p.amount);
    }

    for (const h of handoversRes.rows) {
      if (!agentMap.has(h.agent_id)) {
        agentMap.set(h.agent_id, {
          agent_id: h.agent_id,
          agent_name: h.agent_name || 'Staff',
          agent_email: h.agent_email || '',
          role: '',
          collectedP: 0,
          verifiedP: 0,
          pendingP: 0,
        });
      }
      const entry = agentMap.get(h.agent_id);
      if (h.status === 'verified') entry.verifiedP += toPaise(h.amount);
      else if (h.status === 'pending') entry.pendingP += toPaise(h.amount);
    }

    let totalCollectedP = 0;
    let totalVerifiedP = 0;
    let totalPendingP = 0;
    const agents = [];

    for (const a of agentMap.values()) {
      const cashInHandP = Math.max(0, a.collectedP - a.verifiedP);
      totalCollectedP += a.collectedP;
      totalVerifiedP += a.verifiedP;
      totalPendingP += a.pendingP;
      agents.push({
        agent_id: a.agent_id,
        agent_name: a.agent_name,
        agent_email: a.agent_email,
        role: a.role,
        cash_collected: fromPaise(a.collectedP),
        cash_handed_over: fromPaise(a.verifiedP),
        pending_handover: fromPaise(a.pendingP),
        cash_in_hand: fromPaise(cashInHandP),
      });
    }

    return res.json({
      summary: {
        cash_collected: fromPaise(totalCollectedP),
        cash_handed_over: fromPaise(totalVerifiedP),
        pending_handover: fromPaise(totalPendingP),
        cash_in_hand: fromPaise(Math.max(0, totalCollectedP - totalVerifiedP)),
      },
      agents,
      cash_payments: cashPaymentsRes.rows,
      handovers: handoversRes.rows,
    });
  } catch (err) {
    return sendServerError(res, err, 'GET /api/cashbook');
  }
});

router.post('/handovers', authenticateToken, requirePermission('payments', 'create'), async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const { agent_id, amount, reference_note = '', handover_date } = body;

    const errors = {};
    const agentResValidation = validatePositiveInt(agent_id, 'agent_id');
    if (agentResValidation.error) errors.agent_id = agentResValidation.error;
    const amountRes = validatePaymentAmount(amount, 'amount');
    if (amountRes.error) errors.amount = amountRes.error;
    else if (amountRes.value > 1000000000000) errors.amount = 'amount exceeds the maximum allowed value';
    const dateRes = validateBodyDate(handover_date, 'handover_date');
    if (dateRes.error) errors.handover_date = dateRes.error;
    if (reference_note !== null && reference_note !== undefined && typeof reference_note !== 'string') {
      errors.reference_note = 'reference_note must be a string';
    }
    if (Object.keys(errors).length) return sendValidationError(res, errors);

    const roleSlug = getEffectiveRoleSlug(req.auth);
    const targetAgentId = agentResValidation.value ?? req.auth.userId;
    if (roleSlug === 'collection_agent' && targetAgentId !== req.auth.userId) {
      return res.status(403).json({ error: 'Collection agents can only submit handovers for themselves' });
    }

    const handoverAmount = amountRes.value;
    const amountP = toPaise(handoverAmount);

    const agentLookup = await query(
      `SELECT id, name, branch_id FROM users WHERE id = $1 AND organization_id = $2`,
      [targetAgentId, req.auth.organizationId]
    );
    const agent = agentLookup.rows[0];
    if (!agent) {
      return res.status(404).json({ error: 'Agent not found in organization' });
    }

    const { cashInHandP } = await computeAgentCashInHandPaise(req.auth.organizationId, targetAgentId);
    if (amountP > cashInHandP) {
      return res.status(400).json({
        error: `Handover amount (${formatINR(fromPaise(amountP))}) exceeds cash in hand (${formatINR(fromPaise(cashInHandP))})`,
      });
    }

    const dateStr = dateRes.value || toIsoDate(new Date());
    const insRes = await query(
      `INSERT INTO cash_handovers
       (organization_id, agent_id, amount, handover_date, reference_note, status)
       VALUES ($1, $2, $3, $4, $5, 'pending')
       RETURNING *`,
      [req.auth.organizationId, targetAgentId, fromPaise(amountP), dateStr, String(reference_note ?? '').trim()]
    );
    const handover = insRes.rows[0];

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'CASH_HANDOVER_CREATED',
      resourceType: 'cash_handover',
      resourceId: handover.id,
      afterState: handover,
      req,
    });

    return res.status(201).json(handover);
  } catch (err) {
    return sendServerError(res, err, 'POST /api/cashbook/handovers');
  }
});

router.post('/handovers/:id/verify', authenticateToken, requirePermission('payments', 'reverse'), async (req, res) => {
  try {
    const roleSlug = getEffectiveRoleSlug(req.auth);
    if (!VERIFY_ALLOWED_ROLES.has(roleSlug)) {
      return res.status(403).json({
        error: 'Forbidden: only business_owner, branch_manager, or super_admin (full_support) can verify handovers',
      });
    }

    const idRes = validatePositiveInt(req.params.id, 'id');
    if (idRes.error) {
      return res.status(400).json({ error: 'Invalid handover id' });
    }
    const handoverId = idRes.value;

    if (req.body !== undefined && (typeof req.body !== 'object' || req.body === null || Array.isArray(req.body))) {
      return sendValidationError(res, { body: 'Request body must be a JSON object' });
    }
    const statusRes = typeof req.body?.status === 'string'
      ? { value: req.body.status.trim().toLowerCase() }
      : { error: "status must be 'verified' or 'rejected'" };
    if (!statusRes.error && !['verified', 'rejected'].includes(statusRes.value)) {
      statusRes.error = "status must be 'verified' or 'rejected'";
    }
    const bodyErrors = {};
    if (statusRes.error) bodyErrors.status = statusRes.error;
    if (
      req.body?.reference_note !== undefined &&
      req.body?.reference_note !== null &&
      typeof req.body.reference_note !== 'string'
    ) {
      bodyErrors.reference_note = 'reference_note must be a string';
    }
    if (Object.keys(bodyErrors).length) return sendValidationError(res, bodyErrors);
    const nextStatus = statusRes.value;

    const existingRes = await query(
      `SELECT h.*, ag.branch_id AS agent_branch_id
       FROM cash_handovers h
       JOIN users ag ON ag.id = h.agent_id AND ag.organization_id = h.organization_id
       WHERE h.id = $1 AND h.organization_id = $2`,
      [handoverId, req.auth.organizationId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Cash handover not found' });
    }
    if (req.auth.recordScope === 'branch' && req.auth.branchId && existing.agent_branch_id !== req.auth.branchId) {
      return res.status(403).json({ error: 'Cannot verify handover outside your branch' });
    }
    if (existing.status !== 'pending') {
      return res.status(400).json({ error: `Handover is already ${existing.status}` });
    }

    const note = req.body?.reference_note !== undefined
      ? String(req.body.reference_note ?? '').trim()
      : existing.reference_note;

    const updRes = await query(
      `UPDATE cash_handovers
       SET status = $1,
           received_by = $2,
           verified_at = CURRENT_TIMESTAMP,
           reference_note = $3
       WHERE id = $4 AND organization_id = $5
       RETURNING *`,
      [nextStatus, req.auth.userId, note, handoverId, req.auth.organizationId]
    );
    const updated = updRes.rows[0];

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'CASH_HANDOVER_VERIFIED',
      resourceType: 'cash_handover',
      resourceId: updated.id,
      beforeState: { status: existing.status, received_by: existing.received_by },
      afterState: { status: updated.status, received_by: updated.received_by },
      req,
    });

    return res.json(updated);
  } catch (err) {
    return sendServerError(res, err, 'POST /api/cashbook/handovers/:id/verify');
  }
});

export default router;
