import express from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { query, getPool } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission, buildScopeFilter } from '../middleware/authz.js';
import { writeAuditLog, validateAuditReason } from '../utils/audit.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

function normalizeIndianPhone(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let digits = String(raw).trim().replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

function validateCustomerName(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 3) return null;
  if (!/^[A-Za-z][A-Za-z\s.]{2,}$/.test(trimmed)) return null;
  return trimmed;
}

function computeTrustScore(paidCount, overdueCount) {
  const paid = Number(paidCount || 0);
  const overdue = Number(overdueCount || 0);
  const total = paid + overdue;
  if (total === 0) return null;
  const score = Math.round(100 - (overdue / total) * 60 - overdue * 10);
  return Math.max(0, Math.min(100, score));
}

// Org-scoped duplicate detection (must precede /:id)
router.get('/check-duplicate', authenticateToken, requirePermission('customers', 'view'), async (req, res) => {
  try {
    const phone = (req.query.phone || '').trim();
    const idProof = (req.query.id_proof || '').trim();
    if (!phone && !idProof) {
      return res.json({ duplicates: [] });
    }

    const conditions = ['organization_id = $1'];
    const params = [req.auth.organizationId];
    const matchers = [];

    if (phone) {
      params.push(phone);
      matchers.push(`phone = $${params.length}`);
    }
    if (idProof) {
      params.push(idProof);
      matchers.push(`kyc_number = $${params.length}`);
    }
    conditions.push(`(${matchers.join(' OR ')})`);

    const { rows } = await query(
      `SELECT id, customer_code, full_name, phone, kyc_type, kyc_number
       FROM customers
       WHERE ${conditions.join(' AND ')}
       ORDER BY id DESC`,
      params
    );

    res.json({ duplicates: rows });
  } catch (err) {
    return sendServerError(res, err, 'customers');
  }
});

router.get('/', authenticateToken, requirePermission('customers', 'view'), async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const cursorId =
      req.query.cursor !== undefined && String(req.query.cursor).trim() !== ''
        ? Number(req.query.cursor)
        : null;
    if (cursorId !== null && (!Number.isInteger(cursorId) || cursorId <= 0)) {
      return res.status(400).json({ error: 'Invalid cursor' });
    }

    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'c',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 1,
    });

    const params = [...scope.params];
    const conditions = [scope.clause];

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(
        `(c.full_name ILIKE $${idx} OR c.tamil_name ILIKE $${idx} OR c.phone ILIKE $${idx} OR c.customer_code ILIKE $${idx} OR c.city ILIKE $${idx})`
      );
    }
    if (cursorId !== null) {
      params.push(cursorId);
      conditions.push(`c.id < $${params.length}`);
    }

    params.push(limit + 1);
    const limitIdx = params.length;

    const { rows: rawRows } = await query(
      `SELECT c.*
       FROM customers c
       WHERE ${conditions.join(' AND ')}
       ORDER BY c.id DESC
       LIMIT $${limitIdx}`,
      params
    );

    const hasMore = rawRows.length > limit;
    const pageRows = hasMore ? rawRows.slice(0, limit) : rawRows;
    res.set('X-Has-More', hasMore ? 'true' : 'false');
    res.set('X-Next-Cursor', hasMore && pageRows.length > 0 ? String(pageRows[pageRows.length - 1].id) : '');

    if (pageRows.length === 0) {
      return res.json([]);
    }

    const custIds = pageRows.map((r) => r.id);
    const idPlaceholders = custIds.map((_, idx) => `$${idx + 2}`).join(',');
    const aggParams = [req.auth.organizationId, ...custIds];

    const [loansAggRes, paymentsAggRes, schedAggRes, kycAggRes] = await Promise.all([
      query(
        `SELECT customer_id,
           COUNT(id)::int AS loan_count,
           COALESCE(SUM(CASE WHEN status != 'closed' THEN principal_amount - principal_paid ELSE 0 END), 0)::numeric AS principal_outstanding,
           COALESCE(SUM(CASE WHEN status != 'closed' THEN total_interest - interest_paid ELSE 0 END), 0)::numeric AS interest_outstanding
         FROM loans
         WHERE organization_id = $1 AND customer_id IN (${idPlaceholders})
         GROUP BY customer_id`,
        aggParams
      ),
      query(
        `SELECT customer_id, COUNT(id)::int AS payment_count
         FROM payments
         WHERE organization_id = $1 AND customer_id IN (${idPlaceholders})
         GROUP BY customer_id`,
        aggParams
      ),
      query(
        `SELECT l.customer_id,
           COALESCE(SUM(CASE WHEN rs.status = 'paid' THEN 1 ELSE 0 END), 0)::int AS paid_installments,
           COALESCE(SUM(CASE WHEN rs.status = 'overdue' THEN 1 ELSE 0 END), 0)::int AS overdue_installments
         FROM repayment_schedule rs
         JOIN loans l ON l.id = rs.loan_id
         WHERE l.organization_id = $1 AND l.customer_id IN (${idPlaceholders})
         GROUP BY l.customer_id`,
        aggParams
      ),
      query(
        `SELECT DISTINCT ON (customer_id) customer_id, status
         FROM customer_verifications
         WHERE organization_id = $1 AND check_type = 'kyc_id' AND customer_id IN (${idPlaceholders})
         ORDER BY customer_id, id DESC`,
        aggParams
      ),
    ]);

    const loansMap = new Map(loansAggRes.rows.map((r) => [r.customer_id, r]));
    const paymentsMap = new Map(paymentsAggRes.rows.map((r) => [r.customer_id, r]));
    const schedMap = new Map(schedAggRes.rows.map((r) => [r.customer_id, r]));
    const kycMap = new Map(kycAggRes.rows.map((r) => [r.customer_id, r.status]));

    const enriched = pageRows.map((row) => {
      const lAgg = loansMap.get(row.id);
      const pAgg = paymentsMap.get(row.id);
      const sAgg = schedMap.get(row.id);
      const kycStatus = kycMap.get(row.id) || 'pending';
      const loanCount = lAgg?.loan_count ?? 0;
      const paymentCount = pAgg?.payment_count ?? 0;
      const paidInst = sAgg?.paid_installments ?? 0;
      const overdueInst = sAgg?.overdue_installments ?? 0;
      const hasActivity = Number(loanCount) > 0 || Number(paymentCount) > 0;
      return {
        ...row,
        loan_count: loanCount,
        payment_count: paymentCount,
        principal_outstanding: lAgg?.principal_outstanding ?? 0,
        interest_outstanding: lAgg?.interest_outstanding ?? 0,
        paid_installments: paidInst,
        overdue_installments: overdueInst,
        kyc_status: kycStatus,
        kyc_verified: kycStatus === 'verified',
        trust_score: computeTrustScore(paidInst, overdueInst),
        has_activity: hasActivity,
        can_hard_delete: !hasActivity,
      };
    });
    res.json(enriched);
  } catch (err) {
    return sendServerError(res, err, 'customers');
  }
});

async function loadCustomer360(req, res) {
  try {
    const { id } = req.params;
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'c',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });

    const custRes = await query(
      `SELECT c.* FROM customers c WHERE c.id = $1 AND ${scope.clause}`,
      [id, ...scope.params]
    );
    if (!custRes.rows[0]) return res.status(404).json({ error: 'Customer not found' });

    const orgId = req.auth.organizationId;
    const [loansRes, paymentsRes, commsRes, ptpRes, relRes, colRes, verifRes, schedStatsRes, portalRes] = await Promise.all([
      query('SELECT * FROM loans WHERE customer_id = $1 AND organization_id = $2 ORDER BY id DESC', [id, orgId]),
      query(
        `SELECT p.*, l.loan_number
         FROM payments p
         JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
         WHERE p.customer_id = $1 AND p.organization_id = $2
         ORDER BY p.payment_date DESC`,
        [id, orgId]
      ),
      query(
        `SELECT cm.*, l.loan_number
         FROM communications cm
         LEFT JOIN loans l ON l.id = cm.loan_id AND l.organization_id = cm.organization_id
         WHERE cm.customer_id = $1 AND cm.organization_id = $2
         ORDER BY cm.created_at DESC`,
        [id, orgId]
      ),
      query(
        `SELECT ptp.*, l.loan_number
         FROM promise_to_pay ptp
         JOIN loans l ON l.id = ptp.loan_id AND l.organization_id = ptp.organization_id
         WHERE ptp.customer_id = $1 AND ptp.organization_id = $2
         ORDER BY ptp.promised_date DESC`,
        [id, orgId]
      ),
      query(
        'SELECT * FROM customer_relationships WHERE customer_id = $1 AND organization_id = $2 ORDER BY id DESC',
        [id, orgId]
      ),
      query(
        'SELECT * FROM loan_collateral WHERE customer_id = $1 AND organization_id = $2 ORDER BY id DESC',
        [id, orgId]
      ),
      query(
        'SELECT * FROM customer_verifications WHERE customer_id = $1 AND organization_id = $2 ORDER BY id DESC',
        [id, orgId]
      ),
      query(
        `SELECT
           COALESCE(SUM(CASE WHEN rs.status = 'paid' THEN 1 ELSE 0 END), 0)::int AS paid_installments,
           COALESCE(SUM(CASE WHEN rs.status = 'overdue' THEN 1 ELSE 0 END), 0)::int AS overdue_installments
         FROM repayment_schedule rs
         JOIN loans l ON l.id = rs.loan_id
         WHERE l.customer_id = $1 AND l.organization_id = $2`,
        [id, orgId]
      ),
      query(
        `SELECT ca.id, ca.phone AS login_phone, ca.phone, ca.email,
                ca.is_active, ca.must_change_password, ca.last_login_at, ca.created_at
         FROM customer_org_links col
         JOIN customer_accounts ca ON ca.id = col.customer_account_id
         WHERE col.customer_id = $1 AND col.organization_id = $2`,
        [id, orgId]
      ),
    ]);

    const principalOutstanding = loansRes.rows.reduce(
      (acc, l) => (l.status !== 'closed' ? acc + (Number(l.principal_amount) - Number(l.principal_paid)) : acc),
      0
    );
    const interestOutstanding = loansRes.rows.reduce(
      (acc, l) => (l.status !== 'closed' ? acc + (Number(l.total_interest) - Number(l.interest_paid)) : acc),
      0
    );

    const kycCheck = verifRes.rows.find((v) => v.check_type === 'kyc_id');
    const kycStatus = kycCheck ? kycCheck.status : 'pending';
    const schedRow = schedStatsRes.rows[0] || {};
    const hasActivity = loansRes.rows.length > 0 || paymentsRes.rows.length > 0;
    const customerRecord = {
      ...custRes.rows[0],
      kyc_status: kycStatus,
      kyc_verified: kycStatus === 'verified',
      trust_score: computeTrustScore(schedRow.paid_installments, schedRow.overdue_installments),
      has_activity: hasActivity,
      can_hard_delete: !hasActivity,
    };

    res.json({
      customer: customerRecord,
      loans: loansRes.rows,
      payments: paymentsRes.rows,
      communications: commsRes.rows,
      promises: ptpRes.rows,
      relationships: relRes.rows,
      collateral: colRes.rows,
      verifications: verifRes.rows,
      portal_account: portalRes.rows[0] || null,
      outstanding_summary: {
        principal_outstanding: +principalOutstanding.toFixed(2),
        interest_outstanding: +interestOutstanding.toFixed(2),
        total_outstanding: +(principalOutstanding + interestOutstanding).toFixed(2),
        active_loans: loansRes.rows.filter((l) => l.status !== 'closed' && l.status !== 'rejected').length,
      },
    });
  } catch (err) {
    return sendServerError(res, err, 'customers');
  }
}

router.get('/:id', authenticateToken, requirePermission('customers', 'view'), loadCustomer360);
router.get('/:id/360', authenticateToken, requirePermission('customers', 'view'), loadCustomer360);

router.post('/', authenticateToken, requirePermission('customers', 'create'), async (req, res) => {
  try {
    const {
      full_name,
      tamil_name,
      phone,
      whatsapp_number,
      email,
      address,
      city = 'Chennai',
      kyc_type = 'Aadhaar',
      kyc_number,
      preferred_language = 'ta',
      notes,
    } = req.body;

    const validName = validateCustomerName(full_name);
    if (!validName) {
      return res.status(400).json({
        error: 'Full name must be at least 3 characters and contain only letters, spaces, or dots',
      });
    }

    const normalizedPhone = normalizeIndianPhone(phone);
    if (!normalizedPhone) {
      return res.status(400).json({
        error: 'Valid 10-digit Indian mobile number starting with 6-9 is required',
      });
    }

    let normalizedWhatsapp = normalizedPhone;
    if (whatsapp_number && String(whatsapp_number).trim() !== '') {
      normalizedWhatsapp = normalizeIndianPhone(whatsapp_number);
      if (!normalizedWhatsapp) {
        return res.status(400).json({
          error: 'Valid 10-digit Indian WhatsApp number starting with 6-9 is required',
        });
      }
    }

    const cleanTamilName = typeof tamil_name === 'string' ? tamil_name.trim() : '';

    const dupRes = await query(
      `SELECT id, customer_code, full_name, phone
       FROM customers
       WHERE organization_id = $1 AND (phone = $2 OR ($3 != '' AND kyc_number = $3))`,
      [req.auth.organizationId, normalizedPhone, kyc_number || '']
    );

    const code = 'FP-CUST-' + Math.floor(100 + Math.random() * 899);
    const { rows } = await query(
      `INSERT INTO customers
       (organization_id, branch_id, assigned_to, created_by, customer_code, full_name, tamil_name, phone, whatsapp_number, email, address, city, kyc_type, kyc_number, kyc_verified, preferred_language, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       RETURNING *`,
      [
        req.auth.organizationId,
        req.auth.branchId,
        req.auth.userId,
        req.auth.userId,
        code,
        validName,
        cleanTamilName,
        normalizedPhone,
        normalizedWhatsapp,
        email || '',
        address || '',
        city,
        kyc_type,
        kyc_number || '',
        false,
        preferred_language,
        notes || '',
      ]
    );

    await query(
      `INSERT INTO customer_verifications
       (organization_id, customer_id, check_type, status, notes)
       VALUES ($1, $2, 'kyc_id', 'pending', 'Awaiting KYC verification')`,
      [req.auth.organizationId, rows[0].id]
    );

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'customer.created',
      resourceType: 'customer',
      resourceId: rows[0].id,
      afterState: { ...rows[0], kyc_status: 'pending' },
      req,
    });

    const created = {
      ...rows[0],
      kyc_status: 'pending',
      kyc_verified: false,
      trust_score: null,
    };
    if (dupRes.rows.length > 0) {
      created.duplicate_warning = dupRes.rows;
    }
    res.status(201).json(created);
  } catch (err) {
    return sendServerError(res, err, 'customers');
  }
});

router.patch('/:id', authenticateToken, requirePermission('customers', 'edit'), async (req, res) => {
  try {
    const roleSlug = req.auth.roleSlug || req.auth.user?.role;
    if (roleSlug === 'auditor') {
      return res.status(403).json({ error: 'Auditors have read-only access and cannot edit customers' });
    }

    const { id } = req.params;
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: '',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });

    const beforeRes = await query(
      `SELECT * FROM customers WHERE id = $1 AND ${scope.clause}`,
      [id, ...scope.params]
    );
    const existing = beforeRes.rows[0];
    if (!existing) return res.status(404).json({ error: 'Customer not found' });

    const body = req.body || {};

    if (roleSlug === 'collection_agent') {
      const coreIdentityKeys = [
        'full_name',
        'tamil_name',
        'phone',
        'whatsapp_number',
        'email',
        'address',
        'city',
        'kyc_type',
        'kyc_number',
        'assigned_to',
        'assigned_agent_id',
      ];
      const attemptedCore = coreIdentityKeys.some((k) => body[k] !== undefined);
      if (attemptedCore) {
        return res.status(403).json({
          error: 'Collection agents can only update notes and follow-up details on assigned customers',
        });
      }
      const { rows } = await query(
        `UPDATE customers
         SET notes = COALESCE($1, notes),
             preferred_language = COALESCE($2, preferred_language)
         WHERE id = $3 AND organization_id = $4
         RETURNING *`,
        [body.notes ?? null, body.preferred_language ?? null, existing.id, req.auth.organizationId]
      );
      await writeAuditLog(null, {
        organizationId: req.auth.organizationId,
        actorUserId: req.auth.userId,
        action: 'customer.updated',
        resourceType: 'customer',
        resourceId: rows[0].id,
        beforeState: existing,
        afterState: rows[0],
        req,
      });
      return res.json(rows[0]);
    }

    // Admin / Manager / Loan Officer edit path (kyc_status, kyc_verified, trust_score are NEVER directly editable)
    let nextFullName = existing.full_name;
    if (body.full_name !== undefined) {
      const validName = validateCustomerName(body.full_name);
      if (!validName) {
        return res.status(400).json({
          error: 'Full name must be at least 3 characters and contain only letters, spaces, or dots',
        });
      }
      nextFullName = validName;
    }

    let nextPhone = existing.phone;
    if (body.phone !== undefined) {
      const normalized = normalizeIndianPhone(body.phone);
      if (!normalized) {
        return res.status(400).json({
          error: 'Valid 10-digit Indian mobile number starting with 6-9 is required',
        });
      }
      if (normalized !== existing.phone) {
        const dupPhone = await query(
          `SELECT id FROM customers WHERE organization_id = $1 AND phone = $2 AND id != $3`,
          [req.auth.organizationId, normalized, existing.id]
        );
        if (dupPhone.rows.length > 0) {
          return res.status(409).json({ error: 'Another customer in this organization already uses this phone number' });
        }
      }
      nextPhone = normalized;
    }

    let nextWhatsapp = existing.whatsapp_number;
    if (body.whatsapp_number !== undefined) {
      if (String(body.whatsapp_number).trim() === '') {
        nextWhatsapp = nextPhone;
      } else {
        const normWa = normalizeIndianPhone(body.whatsapp_number);
        if (!normWa) {
          return res.status(400).json({
            error: 'Valid 10-digit Indian WhatsApp number starting with 6-9 is required',
          });
        }
        nextWhatsapp = normWa;
      }
    }

    const nextTamilName =
      body.tamil_name !== undefined ? String(body.tamil_name || '').trim() : existing.tamil_name;
    const nextAssignee = body.assigned_agent_id ?? body.assigned_to ?? existing.assigned_to;

    const { rows } = await query(
      `UPDATE customers
       SET full_name = $1,
           tamil_name = $2,
           phone = $3,
           whatsapp_number = $4,
           city = COALESCE($5, city),
           address = COALESCE($6, address),
           assigned_to = $7,
           preferred_language = COALESCE($8, preferred_language),
           notes = COALESCE($9, notes)
       WHERE id = $10 AND organization_id = $11
       RETURNING *`,
      [
        nextFullName,
        nextTamilName,
        nextPhone,
        nextWhatsapp,
        body.city ?? null,
        body.address ?? null,
        nextAssignee,
        body.preferred_language ?? null,
        body.notes ?? null,
        existing.id,
        req.auth.organizationId,
      ]
    );

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'customer.updated',
      resourceType: 'customer',
      resourceId: rows[0].id,
      beforeState: existing,
      afterState: rows[0],
      req,
    });

    res.json(rows[0]);
  } catch (err) {
    return sendServerError(res, err, 'customers');
  }
});

// Customer Relationships (Guarantors, Co-borrowers, Family, References)
router.get('/:id/relationships', authenticateToken, requirePermission('customers', 'view'), async (req, res) => {
  try {
    const { id } = req.params;
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'c',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });
    const check = await query(`SELECT c.id FROM customers c WHERE c.id = $1 AND ${scope.clause}`, [id, ...scope.params]);
    if (!check.rows[0]) return res.status(404).json({ error: 'Customer not found' });

    const { rows } = await query(
      'SELECT * FROM customer_relationships WHERE customer_id = $1 AND organization_id = $2 ORDER BY id DESC',
      [id, req.auth.organizationId]
    );
    res.json(rows);
  } catch (err) {
    return sendServerError(res, err, 'customers');
  }
});

router.post('/:id/relationships', authenticateToken, requirePermission('customers', 'edit'), async (req, res) => {
  try {
    const { id } = req.params;
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'c',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });
    const check = await query(`SELECT c.id FROM customers c WHERE c.id = $1 AND ${scope.clause}`, [id, ...scope.params]);
    if (!check.rows[0]) return res.status(404).json({ error: 'Customer not found' });

    const {
      relationship_type = 'guarantor',
      full_name,
      phone = '',
      id_proof_type = '',
      id_proof_number = '',
      address = '',
      loan_id = null,
      notes = '',
    } = req.body;

    if (!full_name) return res.status(400).json({ error: 'full_name is required' });

    const { rows } = await query(
      `INSERT INTO customer_relationships
       (organization_id, customer_id, loan_id, relationship_type, full_name, phone, id_proof_type, id_proof_number, address, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING *`,
      [req.auth.organizationId, id, loan_id, relationship_type, full_name, phone, id_proof_type, id_proof_number, address, notes]
    );

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'customer_relationship.created',
      resourceType: 'customer_relationship',
      resourceId: rows[0].id,
      afterState: rows[0],
      req,
    });

    res.status(201).json(rows[0]);
  } catch (err) {
    return sendServerError(res, err, 'customers');
  }
});

// Customer Verifications
router.get('/:id/verifications', authenticateToken, requirePermission('customers', 'view'), async (req, res) => {
  try {
    const { id } = req.params;
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'c',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });
    const check = await query(`SELECT c.id FROM customers c WHERE c.id = $1 AND ${scope.clause}`, [id, ...scope.params]);
    if (!check.rows[0]) return res.status(404).json({ error: 'Customer not found' });

    const { rows } = await query(
      'SELECT * FROM customer_verifications WHERE customer_id = $1 AND organization_id = $2 ORDER BY id DESC',
      [id, req.auth.organizationId]
    );
    res.json(rows);
  } catch (err) {
    return sendServerError(res, err, 'customers');
  }
});

router.post('/:id/verifications', authenticateToken, requirePermission('customers', 'edit'), async (req, res) => {
  try {
    const roleSlug = req.auth.roleSlug || req.auth.user?.role;
    if (roleSlug === 'auditor' || roleSlug === 'collection_agent') {
      return res.status(403).json({ error: 'Forbidden: role is not permitted to record customer verifications' });
    }

    const { id } = req.params;
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'c',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });
    const check = await query(`SELECT c.id FROM customers c WHERE c.id = $1 AND ${scope.clause}`, [id, ...scope.params]);
    if (!check.rows[0]) return res.status(404).json({ error: 'Customer not found' });

    const { check_type, status = 'verified', notes = '' } = req.body;
    if (!check_type) return res.status(400).json({ error: 'check_type is required' });

    const verifiedAt = status === 'verified' ? new Date().toISOString() : null;
    const verifiedBy = status === 'verified' ? req.auth.userId : null;

    const { rows } = await query(
      `INSERT INTO customer_verifications
       (organization_id, customer_id, check_type, status, verified_by, verified_at, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING *`,
      [req.auth.organizationId, id, check_type, status, verifiedBy, verifiedAt, notes]
    );

    if (check_type === 'kyc_id') {
      await query(
        `UPDATE customers SET kyc_verified = $1 WHERE id = $2 AND organization_id = $3`,
        [status === 'verified', id, req.auth.organizationId]
      );
    }

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'customer_verification.recorded',
      resourceType: 'customer_verification',
      resourceId: rows[0].id,
      afterState: rows[0],
      req,
    });

    res.status(201).json(rows[0]);
  } catch (err) {
    return sendServerError(res, err, 'customers');
  }
});

// Soft Deactivate / Reactivate Customer (with mandatory reason)
router.patch('/:id/status', authenticateToken, requirePermission('customers', 'edit'), async (req, res) => {
  try {
    const roleSlug = req.auth.roleSlug || req.auth.user?.role;
    if (!['platform_super_admin', 'super_admin', 'business_owner', 'branch_manager'].includes(roleSlug)) {
      return res.status(403).json({ error: 'Only Super Admin, Business Owner, or Branch Manager can change customer status' });
    }
    const { is_active, reason } = req.body || {};
    if (typeof is_active !== 'boolean') {
      return res.status(400).json({ error: 'is_active boolean is required' });
    }
    const validReason = validateAuditReason(reason);
    if (!validReason) {
      return res.status(400).json({ error: 'A reason (at least 5 characters) is required.' });
    }

    const customerId = Number(req.params.id);
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: '',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });
    const beforeRes = await query(`SELECT * FROM customers WHERE id = $1 AND ${scope.clause}`, [
      customerId,
      ...scope.params,
    ]);
    const existing = beforeRes.rows[0];
    if (!existing) return res.status(404).json({ error: 'Customer not found' });

    const { rows } = await query(
      `UPDATE customers
       SET is_active = $1,
           deactivation_reason = $2
       WHERE id = $3 AND organization_id = $4
       RETURNING *`,
      [is_active, is_active ? null : validReason, customerId, req.auth.organizationId]
    );

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: is_active ? 'customer.reactivated' : 'customer.deactivated',
      resourceType: 'customer',
      resourceId: customerId,
      reason: validReason,
      beforeState: { is_active: existing.is_active },
      afterState: { is_active },
      req,
    });

    res.json({ customer: rows[0] });
  } catch (err) {
    return sendServerError(res, err, 'customers');
  }
});

// Safe Customer Delete (allowed ONLY when customer has zero loans and zero payments)
router.delete('/:id', authenticateToken, requirePermission('customers', 'delete'), async (req, res) => {
  try {
    const validReason = validateAuditReason(req.body?.reason);
    if (!validReason) {
      return res.status(400).json({ error: 'A reason (at least 5 characters) is required.' });
    }
    const customerId = Number(req.params.id);
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: '',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });

    const custRes = await query(
      `SELECT * FROM customers WHERE id = $1 AND ${scope.clause}`,
      [customerId, ...scope.params]
    );
    const targetCustomer = custRes.rows[0];
    if (!targetCustomer) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    const histRes = await query(
      `SELECT
        (SELECT COUNT(*)::int FROM loans WHERE customer_id = $1 AND organization_id = $2) AS loan_count,
        (SELECT COUNT(*)::int FROM payments WHERE customer_id = $1 AND organization_id = $2) AS payment_count`,
      [customerId, req.auth.organizationId]
    );
    const hist = histRes.rows[0];
    if (Number(hist.loan_count || 0) > 0 || Number(hist.payment_count || 0) > 0) {
      return res.status(409).json({
        error: 'Customer has existing loan/payment history and cannot be deleted.',
        code: 'HAS_HISTORY',
      });
    }

    const pool = await getPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM customer_verifications WHERE customer_id = $1 AND organization_id = $2', [
        customerId,
        req.auth.organizationId,
      ]);
      await client.query('DELETE FROM customer_relationships WHERE customer_id = $1 AND organization_id = $2', [
        customerId,
        req.auth.organizationId,
      ]);
      await client.query('DELETE FROM communications WHERE customer_id = $1 AND organization_id = $2', [
        customerId,
        req.auth.organizationId,
      ]);
      await client.query('DELETE FROM customers WHERE id = $1 AND organization_id = $2', [
        customerId,
        req.auth.organizationId,
      ]);
      await writeAuditLog(client, {
        organizationId: req.auth.organizationId,
        actorUserId: req.auth.userId,
        action: 'customer.deleted',
        resourceType: 'customer',
        resourceId: customerId,
        reason: validReason,
        beforeState: {
          id: targetCustomer.id,
          customer_code: targetCustomer.customer_code,
          full_name: targetCustomer.full_name,
          phone: targetCustomer.phone,
        },
        req,
      });
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }

    res.json({ deleted: true, id: customerId });
  } catch (err) {
    return sendServerError(res, err, 'customers');
  }
});

const PORTAL_PROVISION_ROLES = ['platform_super_admin', 'super_admin', 'business_owner', 'branch_manager', 'loan_officer'];

function generateReadableTempPassword(length = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

// Staff-provisioned Customer Portal Login (Option 1: Phone + One-Time Temp Password)
router.post('/:id/portal-access', authenticateToken, requirePermission('customers', 'edit'), async (req, res) => {
  try {
    const roleSlug = req.auth.roleSlug || req.auth.user?.role;
    if (!PORTAL_PROVISION_ROLES.includes(roleSlug)) {
      return res.status(403).json({ error: 'Forbidden: role cannot provision customer portal access' });
    }

    const customerId = Number(req.params.id);
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: '',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });
    const custRes = await query(`SELECT * FROM customers WHERE id = $1 AND ${scope.clause}`, [
      customerId,
      ...scope.params,
    ]);
    const customer = custRes.rows[0];
    if (!customer) return res.status(404).json({ error: 'Customer not found' });

    const normalizedPhone = normalizeIndianPhone(customer.phone);
    if (!normalizedPhone) {
      return res.status(400).json({
        error: 'Customer must have a valid 10-digit Indian mobile number before enabling portal access',
      });
    }

    const tempPassword = generateReadableTempPassword(8);
    const passwordHash = await bcrypt.hash(tempPassword, 10);

    const existingLinkRes = await query(
      `SELECT col.customer_account_id AS account_id
       FROM customer_org_links col
       WHERE col.customer_id = $1 AND col.organization_id = $2`,
      [customerId, req.auth.organizationId]
    );

    const existingPhoneRes = !existingLinkRes.rows[0]
      ? await query(`SELECT id FROM customer_accounts WHERE phone = $1`, [normalizedPhone])
      : { rows: [] };

    const targetAccountId = existingLinkRes.rows[0]?.account_id || existingPhoneRes.rows[0]?.id || null;
    const isReset = Boolean(existingLinkRes.rows[0]);

    if (targetAccountId) {
      await query(
        `UPDATE customer_accounts
         SET phone = $1,
             password_hash = $2,
             must_change_password = TRUE,
             is_active = TRUE,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $3`,
        [normalizedPhone, passwordHash, targetAccountId]
      );
      if (!existingLinkRes.rows[0]) {
        await query(
          `INSERT INTO customer_org_links (customer_account_id, organization_id, customer_id)
           VALUES ($1, $2, $3)
           ON CONFLICT DO NOTHING`,
          [targetAccountId, req.auth.organizationId, customerId]
        );
      }
    } else {
      const cleanEmail =
        typeof customer.email === 'string' && customer.email.trim()
          ? customer.email.trim().toLowerCase()
          : null;
      const inserted = await query(
        `INSERT INTO customer_accounts
         (full_name, email, phone, password_hash, city, must_change_password, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE, TRUE)
         RETURNING id`,
        [customer.full_name, cleanEmail, normalizedPhone, passwordHash, customer.city || null]
      );
      await query(
        `INSERT INTO customer_org_links (customer_account_id, organization_id, customer_id)
         VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [inserted.rows[0].id, req.auth.organizationId, customerId]
      );
    }

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: isReset ? 'customer_portal.password_reset' : 'customer_portal.provisioned',
      resourceType: 'customer_portal',
      resourceId: customerId,
      afterState: { login_phone: normalizedPhone, must_change_password: true, is_active: true },
      req,
    });

    res.status(201).json({
      loginPhone: normalizedPhone,
      temporaryPassword: tempPassword,
      mustChangePassword: true,
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Another customer in this organization already uses this phone for portal login' });
    }
    return sendServerError(res, err, 'customers');
  }
});

// Disable / Re-enable Customer Portal Access (mandatory reason)
router.patch('/:id/portal-access/status', authenticateToken, requirePermission('customers', 'edit'), async (req, res) => {
  try {
    const roleSlug = req.auth.roleSlug || req.auth.user?.role;
    if (!PORTAL_PROVISION_ROLES.includes(roleSlug)) {
      return res.status(403).json({ error: 'Forbidden: role cannot modify customer portal access' });
    }

    const { is_active, reason } = req.body || {};
    if (typeof is_active !== 'boolean') {
      return res.status(400).json({ error: 'is_active boolean is required' });
    }
    const validReason = validateAuditReason(reason);
    if (!validReason) {
      return res.status(400).json({ error: 'A reason (at least 5 characters) is required.' });
    }

    const customerId = Number(req.params.id);
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: '',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });
    const custRes = await query(`SELECT id FROM customers WHERE id = $1 AND ${scope.clause}`, [
      customerId,
      ...scope.params,
    ]);
    if (!custRes.rows[0]) return res.status(404).json({ error: 'Customer not found' });

    const beforeRes = await query(
      `SELECT ca.id, ca.is_active
       FROM customer_org_links col
       JOIN customer_accounts ca ON ca.id = col.customer_account_id
       WHERE col.customer_id = $1 AND col.organization_id = $2`,
      [customerId, req.auth.organizationId]
    );
    if (!beforeRes.rows[0]) {
      return res.status(404).json({ error: 'Customer portal account has not been provisioned yet' });
    }

    const { rows } = await query(
      `UPDATE customer_accounts
       SET is_active = $1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING id, phone AS login_phone, phone, is_active, must_change_password, last_login_at`,
      [is_active, beforeRes.rows[0].id]
    );

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: is_active ? 'customer_portal.enabled' : 'customer_portal.disabled',
      resourceType: 'customer_portal',
      resourceId: customerId,
      reason: validReason,
      beforeState: { is_active: beforeRes.rows[0].is_active },
      afterState: { is_active },
      req,
    });

    res.json({ portal_account: rows[0] });
  } catch (err) {
    return sendServerError(res, err, 'customers');
  }
});

export default router;
