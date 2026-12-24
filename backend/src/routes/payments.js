import crypto from 'crypto';
import express from 'express';
import { getPool, query } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission, buildScopeFilter } from '../middleware/authz.js';
import {
  allocatePayment,
  recomputeLoanFromPayments,
  generateBilingualReminder,
  toPaise,
  fromPaise,
  toIsoDate,
} from '../utils/loanMath.js';
import { writeAuditLog, validateAuditReason } from '../utils/audit.js';
import { renderReceiptPdfBuffer } from '../utils/receiptRenderer.js';
import { sendServerError, sendRouteError } from '../utils/httpErrors.js';
import {
  validatePositiveInt,
  validatePaymentAmount,
  validatePaymentMode,
  validateBodyDate,
  sendValidationError,
} from '../utils/validation.js';

const router = express.Router();

const REVERSAL_ALLOWED_ROLES = new Set(['business_owner', 'branch_manager', 'super_admin', 'platform_super_admin']);

function computeRequestFingerprint(loanId, amount, paymentMode) {
  const modeNorm = String(paymentMode || 'UPI').trim().toUpperCase();
  return crypto
    .createHash('sha256')
    .update(`${Number(loanId)}|${toPaise(amount)}|${modeNorm}`)
    .digest('hex');
}

function getEffectiveRoleSlug(auth) {
  if (auth?.isSuperAdmin || ['platform_super_admin', 'super_admin'].includes(auth?.user?.role)) {
    return 'super_admin';
  }
  return auth?.roleSlug || auth?.user?.role || '';
}

async function generateAtomicReceiptNumber(client, organizationId, payDateStr) {
  const iso = toIsoDate(payDateStr, toIsoDate(new Date()));
  const parsedYear = Number(iso.slice(0, 4));
  const year = Number.isInteger(parsedYear) && parsedYear >= 2000 ? parsedYear : new Date().getUTCFullYear();
  const { rows } = await client.query(
    `INSERT INTO receipt_counters (organization_id, year, last_seq)
     VALUES ($1, $2, 1)
     ON CONFLICT (organization_id, year)
     DO UPDATE SET last_seq = receipt_counters.last_seq + 1
     RETURNING last_seq`,
    [organizationId, year]
  );
  const seq = Number(rows[0].last_seq);
  return `FP-${year}-${String(seq).padStart(4, '0')}`;
}

function buildPaymentResponsePayload(payment, loan, remainingPrincipal, remainingInterest, remainingPenalty = 0) {
  const bilingualReceiptText = generateBilingualReminder({
    customerName: loan.full_name,
    tamilName: loan.tamil_name,
    loanNumber: loan.loan_number,
    principalDue: payment.allocation_principal ?? payment.principal_component,
    interestDue: payment.allocation_interest ?? payment.interest_component,
    totalDue: payment.amount,
    dueDate: toIsoDate(payment.payment_date, ''),
    tone: 'receipt',
    language: 'bilingual',
  });

  const remainingBalance = fromPaise(
    Math.max(0, toPaise(remainingPrincipal) + toPaise(remainingInterest))
  );

  return {
    payment,
    allocation: {
      penalty: Number(payment.allocation_penalty || 0),
      interest: Number(payment.allocation_interest ?? payment.interest_component ?? 0),
      principal: Number(payment.allocation_principal ?? payment.principal_component ?? 0),
    },
    receipt_number: payment.receipt_number,
    new_balance: remainingBalance,
    bilingual_receipt: bilingualReceiptText,
    updated_loan_status: loan.status,
    remaining_principal: remainingPrincipal,
    remaining_interest: remainingInterest,
    remaining_penalty: remainingPenalty,
  };
}

async function fetchExistingIdempotentResponse(organizationId, idempotencyKey) {
  const existingRes = await query(
    `SELECT p.*, l.loan_number, l.principal_amount, l.total_interest, l.principal_paid, l.interest_paid, l.penalty_paid, l.status AS loan_status,
            c.full_name, c.tamil_name, c.phone
     FROM payments p
     JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
     JOIN customers c ON c.id = p.customer_id AND c.organization_id = p.organization_id
     WHERE p.organization_id = $1 AND p.idempotency_key = $2`,
    [organizationId, idempotencyKey]
  );
  const existing = existingRes.rows[0];
  if (!existing) return null;

  const remP = fromPaise(Math.max(0, toPaise(existing.principal_amount) - toPaise(existing.principal_paid)));
  const remI = fromPaise(Math.max(0, toPaise(existing.total_interest) - toPaise(existing.interest_paid)));
  const loanSummary = {
    loan_number: existing.loan_number,
    full_name: existing.full_name,
    tamil_name: existing.tamil_name,
    status: existing.loan_status,
  };
  const cleanPayment = { ...existing };
  delete cleanPayment.loan_number;
  delete cleanPayment.principal_amount;
  delete cleanPayment.total_interest;
  delete cleanPayment.principal_paid;
  delete cleanPayment.interest_paid;
  delete cleanPayment.penalty_paid;
  delete cleanPayment.loan_status;
  delete cleanPayment.full_name;
  delete cleanPayment.tamil_name;
  delete cleanPayment.phone;

  return {
    fingerprint: existing.request_fingerprint,
    payload: buildPaymentResponsePayload(cleanPayment, loanSummary, remP, remI, 0),
  };
}

router.get('/', authenticateToken, requirePermission('payments', 'view'), async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const rawCursor = req.query.cursor !== undefined ? String(req.query.cursor).trim() : '';
    let cursorDate = null;
    let cursorId = null;
    if (rawCursor) {
      const [dPart, idPart] = rawCursor.split(':');
      const parsedId = Number(idPart);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dPart || '') || !Number.isInteger(parsedId) || parsedId <= 0) {
        return res.status(400).json({ error: 'Invalid cursor' });
      }
      cursorDate = dPart;
      cursorId = parsedId;
    }

    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 1,
    });

    const params = [...scope.params];
    const conditions = [scope.clause];
    if (cursorDate && cursorId !== null) {
      params.push(cursorDate, cursorId);
      const dIdx = params.length - 1;
      const idIdx = params.length;
      conditions.push(`(p.payment_date < $${dIdx} OR (p.payment_date = $${dIdx} AND p.id < $${idIdx}))`);
    }
    params.push(limit + 1);
    const limitIdx = params.length;

    const { rows } = await query(
      `SELECT p.*,
              l.loan_number,
              l.principal_amount,
              l.total_interest,
              l.principal_paid,
              l.interest_paid,
              l.penalty_paid,
              l.status AS loan_status,
              c.full_name AS customer_name,
              c.tamil_name AS customer_tamil_name,
              c.phone,
              u.name AS collector_name,
              ru.name AS reversed_by_name,
              o.name AS organization_name
       FROM payments p
       JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
       JOIN customers c ON c.id = p.customer_id AND c.organization_id = p.organization_id
       JOIN organizations o ON o.id = p.organization_id
       LEFT JOIN users u ON u.id = p.recorded_by
       LEFT JOIN users ru ON ru.id = p.reversed_by
       WHERE ${conditions.join(' AND ')}
       ORDER BY p.payment_date DESC, p.id DESC
       LIMIT $${limitIdx}`,
      params
    );

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    res.set('X-Has-More', hasMore ? 'true' : 'false');
    if (hasMore && pageRows.length > 0) {
      const last = pageRows[pageRows.length - 1];
      res.set('X-Next-Cursor', `${toIsoDate(last.payment_date)}:${last.id}`);
    } else {
      res.set('X-Next-Cursor', '');
    }
    res.json(pageRows);
  } catch (err) {
    return sendServerError(res, err, 'GET /api/payments');
  }
});

router.get('/:id/receipt.pdf', authenticateToken, requirePermission('payments', 'view'), async (req, res) => {
  try {
    const idRes = validatePositiveInt(req.params.id, 'id');
    if (idRes.error) {
      return res.status(400).json({ error: 'Invalid payment id' });
    }
    const paymentId = idRes.value;

    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });

    const { rows } = await query(
      `SELECT p.*,
              l.loan_number, l.principal_amount, l.total_interest, l.principal_paid, l.interest_paid,
              c.full_name AS customer_name, c.tamil_name AS customer_tamil_name, c.phone AS customer_phone,
              o.name AS org_name,
              u.name AS collector_name
       FROM payments p
       JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
       JOIN customers c ON c.id = p.customer_id AND c.organization_id = p.organization_id
       JOIN organizations o ON o.id = p.organization_id
       LEFT JOIN users u ON u.id = p.recorded_by
       WHERE p.id = $1 AND ${scope.clause}`,
      [paymentId, ...scope.params]
    );
    const row = rows[0];
    if (!row) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    const remainingBalance = fromPaise(
      Math.max(
        0,
        toPaise(row.principal_amount) -
          toPaise(row.principal_paid) +
          (toPaise(row.total_interest) - toPaise(row.interest_paid))
      )
    );

    const ts = row.created_at ? new Date(row.created_at) : new Date(`${toIsoDate(row.payment_date)}T00:00:00`);
    const datePart = ts.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const timePart = ts.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    const revDate = row.reversed_at
      ? new Date(row.reversed_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      : '';

    const pdfBuffer = await renderReceiptPdfBuffer({
      orgName: row.org_name,
      receiptNumber: row.receipt_number,
      dateTime: `${datePart} · ${timePart}`,
      amount: row.amount,
      allocationPenalty: row.allocation_penalty ?? 0,
      allocationInterest: row.allocation_interest ?? row.interest_component ?? 0,
      allocationPrincipal: row.allocation_principal ?? row.principal_component ?? 0,
      status: row.status,
      paymentMode: row.payment_mode,
      customerName: row.customer_name,
      customerNameTamil: row.customer_tamil_name,
      customerPhone: row.customer_phone,
      loanNumber: row.loan_number,
      collectorName: row.collector_name || 'Staff',
      remainingBalance,
      reversalDate: revDate,
      reversalReason: row.reversal_reason || '',
    });

    const safeFilename = String(row.receipt_number || `receipt-${row.id}`).replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.pdf"`);
    return res.send(pdfBuffer);
  } catch (err) {
    return sendServerError(res, err, 'GET /api/payments/:id/receipt.pdf');
  }
});

router.post('/preview', authenticateToken, requirePermission('payments', 'view'), async (req, res) => {
  try {
    if (req.body !== undefined && (typeof req.body !== 'object' || req.body === null || Array.isArray(req.body))) {
      return sendValidationError(res, { body: 'Request body must be a JSON object' });
    }
    const { loan_id, amount, payment_date } = req.body || {};
    const loanResValidation = validatePositiveInt(loan_id, 'loan_id', { required: true });
    const amountRes = validatePaymentAmount(amount, 'amount');
    const dateRes = validateBodyDate(payment_date, 'payment_date');
    const errors = {};
    if (loanResValidation.error) errors.loan_id = loanResValidation.error;
    if (amountRes.error) errors.amount = amountRes.error;
    if (dateRes.error) errors.payment_date = dateRes.error;
    if (Object.keys(errors).length) return sendValidationError(res, errors);
    const loanId = loanResValidation.value;
    const payAmount = amountRes.value;

    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });

    const loanRes = await query(
      `SELECT l.*, lp.late_penalty_rate, lp.grace_period_days
       FROM loans l
       LEFT JOIN loan_products lp ON lp.id = l.product_id AND lp.organization_id = l.organization_id
       WHERE l.id = $1 AND ${scope.clause}`,
      [loanId, ...scope.params]
    );
    const loan = loanRes.rows[0];
    if (!loan) {
      return res.status(404).json({ error: 'Loan not found' });
    }
    if (loan.status === 'closed') {
      return res.status(400).json({ error: 'Loan is already closed' });
    }

    const schedRes = await query(
      `SELECT * FROM repayment_schedule
       WHERE loan_id = $1 AND organization_id = $2 AND status != 'paid'
       ORDER BY installment_no ASC`,
      [loan.id, req.auth.organizationId]
    );

    const allocation = allocatePayment({
      loan,
      schedule: schedRes.rows,
      amount: payAmount,
      latePenaltyRate: loan.late_penalty_rate || 0,
      gracePeriodDays: loan.grace_period_days || 0,
      paymentDate: dateRes.value || new Date().toISOString().slice(0, 10),
    });

    return res.json({
      penalty: allocation.penalty,
      interest: allocation.interest,
      principal: allocation.principal,
      remaining_balance: allocation.remaining_balance,
      will_close: allocation.will_close,
    });
  } catch (err) {
    return sendRouteError(res, err, 'POST /api/payments/preview');
  }
});

router.post('/', authenticateToken, requirePermission('payments', 'create'), async (req, res) => {
  const rawKey = req.headers['idempotency-key'] || req.body?.idempotency_key;
  const idempotencyKey = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!idempotencyKey) {
    return res.status(400).json({ error: 'Idempotency-Key header or idempotency_key is required' });
  }

  if (req.body !== undefined && (typeof req.body !== 'object' || req.body === null || Array.isArray(req.body))) {
    return sendValidationError(res, { body: 'Request body must be a JSON object' });
  }
  const {
    loan_id,
    amount,
    payment_mode = 'UPI',
    reference_no = '',
    payment_date,
    notes = '',
  } = req.body || {};

  const loanIdRes = validatePositiveInt(loan_id, 'loan_id', { required: true });
  const amountRes = validatePaymentAmount(amount, 'amount');
  const modeRes = validatePaymentMode(payment_mode);
  const dateRes = validateBodyDate(payment_date, 'payment_date');
  const errors = {};
  if (loanIdRes.error) errors.loan_id = loanIdRes.error;
  if (amountRes.error) errors.amount = amountRes.error;
  if (modeRes.error) errors.payment_mode = modeRes.error;
  if (dateRes.error) errors.payment_date = dateRes.error;
  if (reference_no !== null && reference_no !== undefined && typeof reference_no !== 'string') {
    errors.reference_no = 'reference_no must be a string';
  }
  if (notes !== null && notes !== undefined && typeof notes !== 'string') {
    errors.notes = 'notes must be a string';
  }
  if (Object.keys(errors).length) return sendValidationError(res, errors);

  const loanId = loanIdRes.value;
  const payAmount = amountRes.value;
  const resolvedPaymentMode = modeRes.value;
  const resolvedReferenceNo = reference_no ?? '';
  const resolvedNotes = notes ?? '';

  const fingerprint = computeRequestFingerprint(loanId, payAmount, resolvedPaymentMode);

  try {
    // Fast-path idempotency check
    const preExisting = await fetchExistingIdempotentResponse(req.auth.organizationId, idempotencyKey);
    if (preExisting) {
      if (preExisting.fingerprint !== fingerprint) {
        return res.status(422).json({
          error: 'Idempotency key already used with a different payment request',
        });
      }
      return res.status(200).json(preExisting.payload);
    }

    const pool = await getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const scope = buildScopeFilter({
        auth: req.auth,
        alias: 'l',
        userColumn: 'created_by',
        assigneeColumn: 'assigned_to',
        branchColumn: 'branch_id',
        startIndex: 2,
      });

      // Lock loan row first
      const lockRes = await client.query(
        `SELECT l.* FROM loans l
         WHERE l.id = $1 AND ${scope.clause}
         FOR UPDATE`,
        [loanId, ...scope.params]
      );
      const loan = lockRes.rows[0];
      if (!loan) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Loan not found' });
      }
      if (loan.status === 'closed') {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Loan is already closed' });
      }

      // Re-check idempotency inside transaction after lock
      const inLockExisting = await client.query(
        `SELECT id, request_fingerprint FROM payments
         WHERE organization_id = $1 AND idempotency_key = $2`,
        [req.auth.organizationId, idempotencyKey]
      );
      if (inLockExisting.rows[0]) {
        await client.query('ROLLBACK');
        if (inLockExisting.rows[0].request_fingerprint !== fingerprint) {
          return res.status(422).json({
            error: 'Idempotency key already used with a different payment request',
          });
        }
        const replay = await fetchExistingIdempotentResponse(req.auth.organizationId, idempotencyKey);
        return res.status(200).json(replay.payload);
      }

      const custRes = await client.query(
        `SELECT full_name, tamil_name, phone FROM customers WHERE id = $1 AND organization_id = $2`,
        [loan.customer_id, req.auth.organizationId]
      );
      const customer = custRes.rows[0] || {};

      let latePenaltyRate = 0;
      let gracePeriodDays = 0;
      if (loan.product_id) {
        const prodRes = await client.query(
          `SELECT late_penalty_rate, grace_period_days FROM loan_products WHERE id = $1 AND organization_id = $2`,
          [loan.product_id, req.auth.organizationId]
        );
        if (prodRes.rows[0]) {
          latePenaltyRate = Number(prodRes.rows[0].late_penalty_rate || 0);
          gracePeriodDays = Number(prodRes.rows[0].grace_period_days || 0);
        }
      }

      const payDate = dateRes.value || new Date().toISOString().slice(0, 10);

      const schedRes = await client.query(
        `SELECT * FROM repayment_schedule
         WHERE loan_id = $1 AND organization_id = $2 AND status != 'paid'
         ORDER BY installment_no ASC`,
        [loan.id, req.auth.organizationId]
      );

      const allocation = allocatePayment({
        loan,
        schedule: schedRes.rows,
        amount: payAmount,
        latePenaltyRate,
        gracePeriodDays,
        paymentDate: payDate,
      });

      for (const upd of allocation.installment_updates) {
        await client.query(
          `UPDATE repayment_schedule
           SET interest_paid = $1, principal_paid = $2, status = $3, paid_date = $4
           WHERE id = $5 AND organization_id = $6`,
          [
            upd.interest_paid,
            upd.principal_paid,
            upd.status,
            upd.paid_date,
            upd.id,
            req.auth.organizationId,
          ]
        );
      }

      const receiptNumber = await generateAtomicReceiptNumber(client, req.auth.organizationId, payDate);

      const paymentRes = await client.query(
        `INSERT INTO payments
         (organization_id, branch_id, receipt_number, idempotency_key, request_fingerprint,
          loan_id, customer_id, amount, principal_component, interest_component,
          allocation_penalty, allocation_interest, allocation_principal, status,
          payment_mode, reference_no, payment_date, notes, recorded_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'completed',$14,$15,$16,$17,$18)
         RETURNING *`,
        [
          req.auth.organizationId,
          loan.branch_id || req.auth.branchId,
          receiptNumber,
          idempotencyKey,
          fingerprint,
          loan.id,
          loan.customer_id,
          fromPaise(toPaise(payAmount)),
          allocation.principal,
          allocation.interest,
          allocation.penalty,
          allocation.interest,
          allocation.principal,
          resolvedPaymentMode,
          resolvedReferenceNo,
          payDate,
          resolvedNotes,
          req.auth.userId,
        ]
      );

      const nextDueRes = await client.query(
        `SELECT due_date, status FROM repayment_schedule
         WHERE loan_id = $1 AND organization_id = $2 AND status != 'paid'
         ORDER BY installment_no ASC`,
        [loan.id, req.auth.organizationId]
      );

      let newStatus = 'active';
      let nextDueDate = null;
      if (allocation.will_close || nextDueRes.rows.length === 0) {
        newStatus = 'closed';
      } else {
        nextDueDate = nextDueRes.rows[0].due_date;
        const hasOverdue = nextDueRes.rows.some((r) => r.status === 'overdue');
        newStatus = hasOverdue ? 'overdue' : 'active';
      }

      const updatedLoanRes = await client.query(
        `UPDATE loans
         SET principal_paid = $1, interest_paid = $2, penalty_paid = $3, next_due_date = $4, status = $5
         WHERE id = $6 AND organization_id = $7
         RETURNING *`,
        [
          allocation.new_principal_paid,
          allocation.new_interest_paid,
          allocation.new_penalty_paid,
          nextDueDate,
          newStatus,
          loan.id,
          req.auth.organizationId,
        ]
      );

      await client.query(
        `UPDATE promise_to_pay SET status = 'fulfilled'
         WHERE loan_id = $1 AND organization_id = $2 AND status = 'pending'`,
        [loan.id, req.auth.organizationId]
      );

      await writeAuditLog(client, {
        organizationId: req.auth.organizationId,
        actorUserId: req.auth.userId,
        action: 'PAYMENT_RECORDED',
        resourceType: 'payment',
        resourceId: paymentRes.rows[0].id,
        afterState: paymentRes.rows[0],
        metadata: {
          loan_id: loan.id,
          receipt_number: receiptNumber,
          allocation: {
            penalty: allocation.penalty,
            interest: allocation.interest,
            principal: allocation.principal,
          },
        },
        req,
      });

      await client.query('COMMIT');

      const updatedLoan = { ...updatedLoanRes.rows[0], ...customer };
      const remP = fromPaise(Math.max(0, toPaise(loan.principal_amount) - toPaise(allocation.new_principal_paid)));
      const remI = fromPaise(Math.max(0, toPaise(loan.total_interest) - toPaise(allocation.new_interest_paid)));
      return res.status(201).json(buildPaymentResponsePayload(paymentRes.rows[0], updatedLoan, remP, remI, 0));
    } catch (txErr) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback error
      }

      // Check if a concurrent request with the same idempotency_key already committed
      const raced = await fetchExistingIdempotentResponse(req.auth.organizationId, idempotencyKey);
      if (raced) {
        if (raced.fingerprint !== fingerprint) {
          return res.status(422).json({
            error: 'Idempotency key already used with a different payment request',
          });
        }
        return res.status(200).json(raced.payload);
      }

      if (txErr.status) {
        return sendRouteError(res, txErr, 'POST /api/payments');
      }
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err) {
    return sendServerError(res, err, 'POST /api/payments');
  }
});

router.post('/:id/reverse', authenticateToken, requirePermission('payments', 'reverse'), async (req, res) => {
  const roleSlug = getEffectiveRoleSlug(req.auth);
  if (!REVERSAL_ALLOWED_ROLES.has(roleSlug)) {
    return res.status(403).json({
      error: 'Forbidden: only business_owner, branch_manager, or super_admin (full_support) can reverse payments',
    });
  }

  const validReason = validateAuditReason(req.body?.reason);
  if (!validReason) {
    return res.status(400).json({ error: 'A reversal reason (at least 5 characters) is required' });
  }

  const idRes = validatePositiveInt(req.params.id, 'id');
  if (idRes.error) {
    return res.status(400).json({ error: 'Invalid payment id' });
  }
  const paymentId = idRes.value;

  const pool = await getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const scope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 2,
    });

    const payLookup = await client.query(
      `SELECT p.*, l.branch_id AS loan_branch_id
       FROM payments p
       JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
       WHERE p.id = $1 AND ${scope.clause}`,
      [paymentId, ...scope.params]
    );
    const payment = payLookup.rows[0];
    if (!payment) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Payment not found' });
    }
    if (payment.status === 'reversed') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Payment is already reversed' });
    }

    const loanLock = await client.query(
      `SELECT * FROM loans WHERE id = $1 AND organization_id = $2 FOR UPDATE`,
      [payment.loan_id, req.auth.organizationId]
    );
    const loanBefore = loanLock.rows[0];
    if (!loanBefore) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Associated loan not found' });
    }

    const revRes = await client.query(
      `UPDATE payments
       SET status = 'reversed',
           reversed_at = CURRENT_TIMESTAMP,
           reversed_by = $1,
           reversal_reason = $2
       WHERE id = $3 AND organization_id = $4
       RETURNING *`,
      [req.auth.userId, validReason, payment.id, req.auth.organizationId]
    );
    const reversedPayment = revRes.rows[0];

    const remainingPaymentsRes = await client.query(
      `SELECT * FROM payments
       WHERE loan_id = $1 AND organization_id = $2 AND status = 'completed'
       ORDER BY payment_date ASC, id ASC`,
      [loanBefore.id, req.auth.organizationId]
    );

    const scheduleRes = await client.query(
      `SELECT * FROM repayment_schedule
       WHERE loan_id = $1 AND organization_id = $2
       ORDER BY installment_no ASC`,
      [loanBefore.id, req.auth.organizationId]
    );

    const recomputed = recomputeLoanFromPayments({
      loan: loanBefore,
      schedule: scheduleRes.rows,
      completedPayments: remainingPaymentsRes.rows,
    });

    for (const st of recomputed.schedule_states) {
      await client.query(
        `UPDATE repayment_schedule
         SET interest_paid = $1, principal_paid = $2, status = $3, paid_date = $4
         WHERE id = $5 AND organization_id = $6`,
        [st.interest_paid, st.principal_paid, st.status, st.paid_date, st.id, req.auth.organizationId]
      );
    }

    const loanAfterRes = await client.query(
      `UPDATE loans
       SET principal_paid = $1,
           interest_paid = $2,
           penalty_paid = $3,
           next_due_date = $4,
           status = $5
       WHERE id = $6 AND organization_id = $7
       RETURNING *`,
      [
        recomputed.principal_paid,
        recomputed.interest_paid,
        recomputed.penalty_paid,
        recomputed.next_due_date,
        recomputed.status,
        loanBefore.id,
        req.auth.organizationId,
      ]
    );
    const loanAfter = loanAfterRes.rows[0];

    await writeAuditLog(client, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'PAYMENT_REVERSED',
      resourceType: 'payment',
      resourceId: reversedPayment.id,
      reason: validReason,
      beforeState: {
        status: payment.status,
        loan_status: loanBefore.status,
        loan_principal_paid: loanBefore.principal_paid,
        loan_interest_paid: loanBefore.interest_paid,
      },
      afterState: {
        status: reversedPayment.status,
        loan_status: loanAfter.status,
        loan_principal_paid: loanAfter.principal_paid,
        loan_interest_paid: loanAfter.interest_paid,
      },
      metadata: {
        loan_id: loanBefore.id,
        receipt_number: payment.receipt_number,
        amount: Number(payment.amount),
      },
      req,
    });

    await client.query('COMMIT');
    return res.json({
      payment: reversedPayment,
      loan: loanAfter,
    });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
    return sendServerError(res, err, 'POST /api/payments/:id/reverse');
  } finally {
    client.release();
  }
});

router.patch('/*', authenticateToken, (_req, res) => {
  res.status(405).json({ error: 'Recorded payments are immutable and cannot be edited' });
});
router.put('/*', authenticateToken, (_req, res) => {
  res.status(405).json({ error: 'Recorded payments are immutable and cannot be edited' });
});

export default router;
