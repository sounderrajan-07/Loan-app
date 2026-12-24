import express from 'express';
import { query, getPool } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission, buildScopeFilter } from '../middleware/authz.js';
import { calculateLoanSchedule } from '../utils/loanMath.js';
import { writeAuditLog } from '../utils/audit.js';
import { sendServerError, sendRouteError } from '../utils/httpErrors.js';

const router = express.Router();

const LOCKED_STAGES = new Set(['approved', 'agreement', 'disbursed', 'active', 'closed']);
const ALLOWED_STAGE_TRANSITIONS = {
  enquiry: ['application', 'rejected'],
  application: ['document_collection', 'verification', 'rejected'],
  document_collection: ['verification', 'rejected'],
  verification: ['review', 'approved', 'rejected'],
  review: ['approved', 'rejected'],
  approved: ['agreement', 'disbursed', 'active', 'rejected'],
  agreement: ['disbursed', 'active'],
  disbursed: ['active', 'closed'],
  active: ['closed'],
  rejected: [],
  closed: [],
};

async function resolveProductConfig(organizationId, body) {
  let product = null;
  if (body.product_id) {
    const prodRes = await query(
      'SELECT * FROM loan_products WHERE id = $1 AND organization_id = $2',
      [body.product_id, organizationId]
    );
    if (!prodRes.rows[0]) {
      const err = new Error('Loan product not found');
      err.status = 404;
      throw err;
    }
    product = prodRes.rows[0];
  }

  return {
    product,
    interestRate: body.interest_rate ?? (product ? Number(product.default_interest_rate) : 0),
    ratePeriod: body.rate_period || 'annual',
    interestMethod: body.interest_method || body.interest_type || product?.interest_method || 'reducing',
    repaymentFrequency: body.repayment_frequency || product?.repayment_frequency || 'monthly',
    processingFeeType: body.processing_fee_type || product?.processing_fee_type || 'percent',
    processingFeeValue: body.processing_fee_value ?? (product ? Number(product.processing_fee_value) : 0),
    roundingRule: body.rounding_rule || product?.rounding_rule || 'exact_paise',
  };
}

function handlePreview(req, res) {
  (async () => {
    try {
      const { principal_amount, tenure_months, tenure, disbursement_date } = req.body;
      const resolvedTenure = tenure ?? tenure_months;
      if (!principal_amount || !resolvedTenure) {
        return res.status(400).json({ error: 'Principal and tenure are required' });
      }
      const cfg = await resolveProductConfig(req.auth.organizationId, req.body);
      const result = calculateLoanSchedule({
        principal: principal_amount,
        interestRate: cfg.interestRate,
        ratePeriod: cfg.ratePeriod,
        interestMethod: cfg.interestMethod,
        repaymentFrequency: cfg.repaymentFrequency,
        tenure: resolvedTenure,
        disbursementDate: disbursement_date,
        processingFeeType: cfg.processingFeeType,
        processingFeeValue: cfg.processingFeeValue,
        roundingRule: cfg.roundingRule,
      });
      res.json(result);
    } catch (err) {
      return sendRouteError(res, err, 'loans');
    }
  })();
}

router.post('/preview', authenticateToken, requirePermission('loans', 'view'), handlePreview);
router.post('/preview-schedule', authenticateToken, requirePermission('loans', 'view'), handlePreview);

router.get('/', authenticateToken, requirePermission('loans', 'view'), async (req, res) => {
  try {
    const { status, pipeline_stage, search, cursor } = req.query;
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const cursorId = cursor !== undefined && String(cursor).trim() !== '' ? Number(cursor) : null;
    if (cursorId !== null && (!Number.isInteger(cursorId) || cursorId <= 0)) {
      return res.status(400).json({ error: 'Invalid cursor' });
    }

    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 1,
    });

    const conditions = [scope.clause];
    const params = [...scope.params];

    if (status && status !== 'all') {
      params.push(status);
      conditions.push(`l.status = $${params.length}`);
    }
    if (pipeline_stage && pipeline_stage !== 'all') {
      params.push(pipeline_stage);
      conditions.push(`l.pipeline_stage = $${params.length}`);
    }
    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      conditions.push(
        `(l.loan_number ILIKE $${params.length} OR c.full_name ILIKE $${params.length} OR c.tamil_name ILIKE $${params.length} OR c.phone ILIKE $${params.length})`
      );
    }
    if (cursorId !== null) {
      params.push(cursorId);
      conditions.push(`l.id < $${params.length}`);
    }

    params.push(limit + 1);
    const limitIdx = params.length;

    const { rows } = await query(
      `SELECT l.*,
              c.full_name AS customer_name,
              c.tamil_name AS customer_tamil_name,
              c.phone AS customer_phone,
              c.preferred_language,
              lp.name AS product_name,
              lp.code AS product_code,
              (l.principal_amount - l.principal_paid) AS principal_outstanding,
              (l.total_interest - l.interest_paid) AS interest_outstanding,
              ((l.principal_amount - l.principal_paid) + (l.total_interest - l.interest_paid)) AS total_outstanding
       FROM loans l
       JOIN customers c ON c.id = l.customer_id AND c.organization_id = l.organization_id
       LEFT JOIN loan_products lp ON lp.id = l.product_id AND lp.organization_id = l.organization_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY l.id DESC
       LIMIT $${limitIdx}`,
      params
    );

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    res.set('X-Has-More', hasMore ? 'true' : 'false');
    res.set('X-Next-Cursor', hasMore && pageRows.length > 0 ? String(pageRows[pageRows.length - 1].id) : '');
    res.json(pageRows);
  } catch (err) {
    return sendServerError(res, err, 'loans');
  }
});

router.get('/:id', authenticateToken, requirePermission('loans', 'view'), async (req, res) => {
  try {
    const { id } = req.params;
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });

    const loanRes = await query(
      `SELECT l.*,
              c.full_name AS customer_name,
              c.tamil_name AS customer_tamil_name,
              c.phone AS customer_phone,
              c.whatsapp_number,
              c.city,
              c.preferred_language,
              lp.name AS product_name,
              lp.code AS product_code,
              (l.principal_amount - l.principal_paid) AS principal_outstanding,
              (l.total_interest - l.interest_paid) AS interest_outstanding,
              ((l.principal_amount - l.principal_paid) + (l.total_interest - l.interest_paid)) AS total_outstanding
       FROM loans l
       JOIN customers c ON c.id = l.customer_id AND c.organization_id = l.organization_id
       LEFT JOIN loan_products lp ON lp.id = l.product_id AND lp.organization_id = l.organization_id
       WHERE l.id = $1 AND ${scope.clause}`,
      [id, ...scope.params]
    );
    if (!loanRes.rows[0]) return res.status(404).json({ error: 'Loan not found' });

    const orgId = req.auth.organizationId;
    const [scheduleRes, paymentsRes, commsRes, versionsRes, collateralRes] = await Promise.all([
      query(
        'SELECT * FROM repayment_schedule WHERE loan_id = $1 AND organization_id = $2 ORDER BY installment_no ASC',
        [id, orgId]
      ),
      query(
        'SELECT * FROM payments WHERE loan_id = $1 AND organization_id = $2 ORDER BY payment_date DESC, id DESC',
        [id, orgId]
      ),
      query(
        'SELECT * FROM communications WHERE loan_id = $1 AND organization_id = $2 ORDER BY created_at DESC',
        [id, orgId]
      ),
      query(
        'SELECT * FROM loan_term_versions WHERE loan_id = $1 AND organization_id = $2 ORDER BY version_number DESC',
        [id, orgId]
      ),
      query(
        'SELECT * FROM loan_collateral WHERE loan_id = $1 AND organization_id = $2 ORDER BY id DESC',
        [id, orgId]
      ),
    ]);

    res.json({
      loan: loanRes.rows[0],
      schedule: scheduleRes.rows,
      payments: paymentsRes.rows,
      communications: commsRes.rows,
      term_versions: versionsRes.rows,
      collateral: collateralRes.rows,
    });
  } catch (err) {
    return sendServerError(res, err, 'loans');
  }
});

router.post('/', authenticateToken, requirePermission('loans', 'create'), async (req, res) => {
  try {
    const {
      customer_id,
      product_id = null,
      loan_type,
      principal_amount,
      tenure_months,
      tenure,
      disbursement_date,
      collateral_note = '',
      pipeline_stage = 'active',
    } = req.body;

    const resolvedTenure = tenure ?? tenure_months;
    if (!customer_id || !principal_amount || !resolvedTenure) {
      return res.status(400).json({ error: 'Customer, principal amount, and tenure are required' });
    }

    const validInitialStages = ['enquiry', 'application', 'document_collection', 'verification', 'review', 'active'];
    if (!validInitialStages.includes(pipeline_stage)) {
      return res.status(400).json({ error: `Invalid initial pipeline_stage '${pipeline_stage}'` });
    }

    // Verify customer belongs to authenticated user's organization and scope
    const custScope = buildScopeFilter({
      auth: req.auth,
      alias: 'c',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });
    const custCheck = await query(
      `SELECT id, branch_id FROM customers c WHERE c.id = $1 AND ${custScope.clause}`,
      [customer_id, ...custScope.params]
    );
    if (!custCheck.rows[0]) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    const cfg = await resolveProductConfig(req.auth.organizationId, { ...req.body, product_id });
    const disbDate = disbursement_date || new Date().toISOString().slice(0, 10);
    const calc = calculateLoanSchedule({
      principal: principal_amount,
      interestRate: cfg.interestRate,
      ratePeriod: cfg.ratePeriod,
      interestMethod: cfg.interestMethod,
      repaymentFrequency: cfg.repaymentFrequency,
      tenure: resolvedTenure,
      disbursementDate: disbDate,
      processingFeeType: cfg.processingFeeType,
      processingFeeValue: cfg.processingFeeValue,
      roundingRule: cfg.roundingRule,
    });

    const loanNumber = 'LN-2026-' + Date.now().toString().slice(-4) + Math.floor(10 + Math.random() * 89);
    const firstDueDate = calc.schedule[0]?.due_date || disbDate;
    const branchId = custCheck.rows[0].branch_id || req.auth.branchId;
    const isImmediateActive = pipeline_stage === 'active';
    const resolvedLoanType = loan_type || cfg.product?.name || 'Business Working Capital';

    const loanRes = await query(
      `INSERT INTO loans
       (organization_id, branch_id, assigned_to, product_id, pipeline_stage, repayment_frequency, processing_fee, loan_number, customer_id, loan_type, principal_amount, interest_rate, rate_period, interest_type, tenure_months, emi_amount, total_interest, disbursement_date, next_due_date, status, collateral_note, created_by, disbursed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
       RETURNING *`,
      [
        req.auth.organizationId,
        branchId,
        req.auth.userId,
        cfg.product?.id || null,
        pipeline_stage,
        cfg.repaymentFrequency,
        calc.processingFee,
        loanNumber,
        customer_id,
        resolvedLoanType,
        principal_amount,
        cfg.interestRate,
        cfg.ratePeriod,
        cfg.interestMethod,
        resolvedTenure,
        calc.emi_amount,
        calc.total_interest,
        disbDate,
        isImmediateActive ? firstDueDate : null,
        isImmediateActive ? 'active' : 'application',
        collateral_note,
        req.auth.userId,
        isImmediateActive ? new Date().toISOString() : null,
      ]
    );

    const loan = loanRes.rows[0];

    if (isImmediateActive) {
      for (const row of calc.schedule) {
        await query(
          `INSERT INTO repayment_schedule
           (organization_id, loan_id, installment_no, due_date, principal_due, interest_due, total_due, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'upcoming')`,
          [req.auth.organizationId, loan.id, row.installment_no, row.due_date, row.principal_due, row.interest_due, row.total_due]
        );
      }
    }

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'loan.created',
      resourceType: 'loan',
      resourceId: loan.id,
      afterState: loan,
      req,
    });

    res.status(201).json({ loan, schedule: calc.schedule });
  } catch (err) {
    return sendRouteError(res, err, 'loans');
  }
});

router.patch('/:id', authenticateToken, requirePermission('loans', 'edit'), async (req, res) => {
  try {
    const roleSlug = req.auth.roleSlug || req.auth.user?.role;
    if (['auditor', 'collection_agent'].includes(roleSlug)) {
      return res.status(403).json({ error: 'Forbidden: role cannot edit loan records' });
    }

    const { id } = req.params;
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });

    const existingRes = await query(
      `SELECT l.* FROM loans l WHERE l.id = $1 AND ${scope.clause}`,
      [id, ...scope.params]
    );
    const loan = existingRes.rows[0];
    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    const body = req.body || {};
    const financialKeys = [
      'principal',
      'principal_amount',
      'interest_rate',
      'interest_method',
      'interest_type',
      'repayment_frequency',
      'tenure',
      'tenure_months',
      'processing_fee',
      'product_id',
    ];
    const touchesFinancialTerms = financialKeys.some((k) => body[k] !== undefined);

    if (LOCKED_STAGES.has(loan.pipeline_stage)) {
      if (touchesFinancialTerms) {
        return res.status(409).json({
          error: 'Approved loan terms are locked',
        });
      }
      if (!['platform_super_admin', 'super_admin', 'business_owner', 'branch_manager'].includes(roleSlug)) {
        return res.status(403).json({
          error: 'Only Super Admin, Business Owner, or Branch Manager can reassign or annotate approved loans',
        });
      }
      const nextAssignee = body.assigned_agent_id ?? body.assigned_to ?? loan.assigned_to;
      const nextNote = body.notes ?? body.collateral_note ?? loan.collateral_note;
      const updatedRes = await query(
        `UPDATE loans
         SET assigned_to = $1,
             collateral_note = $2
         WHERE id = $3 AND organization_id = $4
         RETURNING *`,
        [nextAssignee, nextNote, loan.id, req.auth.organizationId]
      );
      await writeAuditLog(null, {
        organizationId: req.auth.organizationId,
        actorUserId: req.auth.userId,
        action: 'loan.updated',
        resourceType: 'loan',
        resourceId: loan.id,
        beforeState: loan,
        afterState: updatedRes.rows[0],
        req,
      });
      return res.json(updatedRes.rows[0]);
    }

    const nextPrincipal = body.principal ?? body.principal_amount ?? loan.principal_amount;
    const nextRate = body.interest_rate ?? loan.interest_rate;
    const nextTenure = body.tenure ?? body.tenure_months ?? loan.tenure_months;
    const nextPurpose = body.purpose ?? body.loan_type ?? loan.loan_type;
    const nextProductId = body.product_id ?? loan.product_id;
    const nextAssignee = body.assigned_agent_id ?? body.assigned_to ?? loan.assigned_to;
    const nextNote = body.notes ?? body.collateral_note ?? loan.collateral_note;

    const calc = calculateLoanSchedule({
      principal: nextPrincipal,
      interestRate: nextRate,
      ratePeriod: loan.rate_period,
      interestMethod: body.interest_method ?? body.interest_type ?? loan.interest_type,
      repaymentFrequency: body.repayment_frequency ?? loan.repayment_frequency,
      tenure: nextTenure,
      disbursementDate: loan.disbursement_date,
    });

    const updatedRes = await query(
      `UPDATE loans
       SET product_id = $1,
           principal_amount = $2,
           interest_rate = $3,
           tenure_months = $4,
           emi_amount = $5,
           total_interest = $6,
           loan_type = $7,
           assigned_to = $8,
           collateral_note = $9
       WHERE id = $10 AND organization_id = $11
       RETURNING *`,
      [
        nextProductId,
        nextPrincipal,
        nextRate,
        nextTenure,
        calc.emi_amount,
        calc.total_interest,
        nextPurpose,
        nextAssignee,
        nextNote,
        loan.id,
        req.auth.organizationId,
      ]
    );

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'loan.updated',
      resourceType: 'loan',
      resourceId: loan.id,
      beforeState: loan,
      afterState: updatedRes.rows[0],
      req,
    });

    res.json(updatedRes.rows[0]);
  } catch (err) {
    return sendServerError(res, err, 'loans');
  }
});

router.patch('/:id/stage', authenticateToken, requirePermission('loans', 'edit'), async (req, res) => {
  const pool = await getPool();
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { stage, reason = '' } = req.body;
    if (!stage) return res.status(400).json({ error: 'Target stage is required' });

    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });

    const loanRes = await client.query(
      `SELECT l.* FROM loans l WHERE l.id = $1 AND ${scope.clause}`,
      [id, ...scope.params]
    );
    const loan = loanRes.rows[0];
    if (!loan) {
      return res.status(404).json({ error: 'Loan not found' });
    }

    const allowedNext = ALLOWED_STAGE_TRANSITIONS[loan.pipeline_stage] || [];
    if (!allowedNext.includes(stage)) {
      return res.status(400).json({
        error: `Invalid transition from '${loan.pipeline_stage}' to '${stage}'`,
      });
    }

    if (stage === 'approved') {
      if (!req.auth.permissions.has('loans:approve')) {
        return res.status(403).json({ error: 'Forbidden: missing permission loans:approve' });
      }
      if (Number(loan.principal_amount) > Number(req.auth.approvalLimit || 0)) {
        return res.status(403).json({
          error: `Approval limit exceeded (limit: ${req.auth.approvalLimit}, principal: ${loan.principal_amount}). Escalation required.`,
        });
      }
    }

    await client.query('BEGIN');

    let nextStatus = loan.status;
    let nextDueDate = loan.next_due_date;
    let approvedBy = loan.approved_by;
    let approvedAt = loan.approved_at;
    let disbursedAt = loan.disbursed_at;
    let closedAt = loan.closed_at;
    let rejectionReason = loan.rejection_reason;
    let createdSchedule = null;

    if (stage === 'rejected') {
      nextStatus = 'rejected';
      rejectionReason = reason || 'Rejected during review';
    } else if (stage === 'approved') {
      nextStatus = 'approved';
      approvedBy = req.auth.userId;
      approvedAt = new Date().toISOString();

      const cfg = await resolveProductConfig(req.auth.organizationId, {
        product_id: loan.product_id,
        interest_rate: loan.interest_rate,
        rate_period: loan.rate_period,
        interest_method: loan.interest_type,
        repayment_frequency: loan.repayment_frequency,
      });
      const calc = calculateLoanSchedule({
        principal: loan.principal_amount,
        interestRate: loan.interest_rate,
        ratePeriod: loan.rate_period,
        interestMethod: loan.interest_type,
        repaymentFrequency: loan.repayment_frequency,
        tenure: loan.tenure_months,
        disbursementDate: loan.disbursement_date,
        processingFeeType: cfg.processingFeeType,
        processingFeeValue: cfg.processingFeeValue,
        roundingRule: cfg.roundingRule,
      });

      await client.query(
        `INSERT INTO loan_term_versions
         (organization_id, loan_id, version_number, principal, interest_rate, interest_method, repayment_frequency, tenure, processing_fee, total_payable, schedule_snapshot, approved_by, reason)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13)
         ON CONFLICT (loan_id, version_number) DO NOTHING`,
        [
          req.auth.organizationId,
          loan.id,
          loan.current_term_version || 1,
          loan.principal_amount,
          loan.interest_rate,
          loan.interest_type,
          loan.repayment_frequency,
          loan.tenure_months,
          loan.processing_fee || 0,
          calc.totalPayable,
          JSON.stringify(calc.schedule),
          req.auth.userId,
          reason || 'Initial approval snapshot',
        ]
      );
    } else if (stage === 'disbursed' || stage === 'active') {
      nextStatus = 'active';
      disbursedAt = disbursedAt || new Date().toISOString();

      const schedCheck = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM repayment_schedule WHERE loan_id = $1 AND organization_id = $2',
        [loan.id, req.auth.organizationId]
      );
      if (schedCheck.rows[0].cnt === 0) {
        const verRes = await client.query(
          'SELECT schedule_snapshot FROM loan_term_versions WHERE loan_id = $1 AND organization_id = $2 ORDER BY version_number DESC LIMIT 1',
          [loan.id, req.auth.organizationId]
        );
        let rowsToInsert = verRes.rows[0]?.schedule_snapshot;
        if (!Array.isArray(rowsToInsert) || rowsToInsert.length === 0) {
          const calc = calculateLoanSchedule({
            principal: loan.principal_amount,
            interestRate: loan.interest_rate,
            ratePeriod: loan.rate_period,
            interestMethod: loan.interest_type,
            repaymentFrequency: loan.repayment_frequency,
            tenure: loan.tenure_months,
            disbursementDate: loan.disbursement_date,
          });
          rowsToInsert = calc.schedule;
        }
        createdSchedule = rowsToInsert;
        nextDueDate = rowsToInsert[0]?.due_date || rowsToInsert[0]?.dueDate || loan.disbursement_date;
        for (const r of rowsToInsert) {
          await client.query(
            `INSERT INTO repayment_schedule
             (organization_id, loan_id, installment_no, due_date, principal_due, interest_due, total_due, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,'upcoming')`,
            [
              req.auth.organizationId,
              loan.id,
              r.installment_no ?? r.installmentNumber,
              r.due_date ?? r.dueDate,
              r.principal_due ?? r.principalDue,
              r.interest_due ?? r.interestDue,
              r.total_due ?? r.totalDue,
            ]
          );
        }
      }
    } else if (stage === 'closed') {
      nextStatus = 'closed';
      closedAt = new Date().toISOString();
    }

    const updatedRes = await client.query(
      `UPDATE loans
       SET pipeline_stage = $1,
           status = $2,
           next_due_date = $3,
           approved_by = $4,
           approved_at = $5,
           disbursed_at = $6,
           closed_at = $7,
           rejection_reason = $8
       WHERE id = $9 AND organization_id = $10
       RETURNING *`,
      [
        stage,
        nextStatus,
        nextDueDate,
        approvedBy,
        approvedAt,
        disbursedAt,
        closedAt,
        rejectionReason,
        loan.id,
        req.auth.organizationId,
      ]
    );

    await writeAuditLog(client, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'loan.stage_changed',
      resourceType: 'loan',
      resourceId: loan.id,
      reason: reason || `Transitioned from ${loan.pipeline_stage} to ${stage}`,
      beforeState: { pipeline_stage: loan.pipeline_stage, status: loan.status },
      afterState: { pipeline_stage: stage, status: nextStatus },
      req,
    });

    await client.query('COMMIT');
    res.json({ loan: updatedRes.rows[0], schedule: createdSchedule });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    return sendRouteError(res, err, 'loans');
  } finally {
    client.release();
  }
});

// Loan Collateral CRUD
router.get('/:id/collateral', authenticateToken, requirePermission('loans', 'view'), async (req, res) => {
  try {
    const { id } = req.params;
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });
    const loanCheck = await query(`SELECT l.id FROM loans l WHERE l.id = $1 AND ${scope.clause}`, [id, ...scope.params]);
    if (!loanCheck.rows[0]) return res.status(404).json({ error: 'Loan not found' });

    const { rows } = await query(
      'SELECT * FROM loan_collateral WHERE loan_id = $1 AND organization_id = $2 ORDER BY id DESC',
      [id, req.auth.organizationId]
    );
    res.json(rows);
  } catch (err) {
    return sendServerError(res, err, 'loans');
  }
});

router.post('/:id/collateral', authenticateToken, requirePermission('loans', 'edit'), async (req, res) => {
  try {
    const { id } = req.params;
    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });
    const loanCheck = await query(
      `SELECT l.id, l.customer_id FROM loans l WHERE l.id = $1 AND ${scope.clause}`,
      [id, ...scope.params]
    );
    const loan = loanCheck.rows[0];
    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    const { asset_type, description, estimated_value = 0, valuation_date = null, document_ref = '' } = req.body;
    if (!asset_type || !description) {
      return res.status(400).json({ error: 'asset_type and description are required' });
    }

    const { rows } = await query(
      `INSERT INTO loan_collateral
       (organization_id, loan_id, customer_id, asset_type, description, estimated_value, valuation_date, document_ref, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pledged')
       RETURNING *`,
      [req.auth.organizationId, loan.id, loan.customer_id, asset_type, description, estimated_value, valuation_date, document_ref]
    );

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'loan_collateral.created',
      resourceType: 'loan_collateral',
      resourceId: rows[0].id,
      afterState: rows[0],
      req,
    });

    res.status(201).json(rows[0]);
  } catch (err) {
    return sendServerError(res, err, 'loans');
  }
});

router.patch('/:id/term-versions*', authenticateToken, (_req, res) => {
  res.status(405).json({ error: 'Loan term versions are immutable' });
});
router.put('/:id/term-versions*', authenticateToken, (_req, res) => {
  res.status(405).json({ error: 'Loan term versions are immutable' });
});

export default router;
