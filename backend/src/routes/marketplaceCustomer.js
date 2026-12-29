import fs from 'node:fs';
import express from 'express';
import { query } from '../db/index.js';
import { requireGlobalCustomerAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { resolveProofPath } from '../lib/privateUploads.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

const loanRequestLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20 });

router.use(requireGlobalCustomerAuth);

function sanitizeBorrowerRequest(row) {
  if (!row) return row;
  const { proof_file_name, ...rest } = row;
  return {
    ...rest,
    has_proof: Boolean(proof_file_name),
  };
}

// GET /api/borrower-portal/overview
router.get('/overview', async (req, res) => {
  try {
    const accountId = req.borrowerAccount.id;

    const [loansRes, pendingReqRes] = await Promise.all([
      query(
        `SELECT
           l.id,
           col.organization_id,
           COALESCE(ldp.display_name, o.name) AS lender_name,
           l.loan_number,
           l.loan_type,
           l.principal_amount,
           l.principal_paid,
           l.total_interest,
           l.interest_paid,
           l.emi_amount,
           l.interest_rate,
           l.rate_period,
           l.interest_type,
           l.repayment_frequency,
           l.tenure_months,
           l.disbursement_date,
           l.next_due_date,
           l.status,
           l.pipeline_stage,
           l.created_at
         FROM customer_org_links col
         JOIN loans l
           ON l.customer_id = col.customer_id
          AND l.organization_id = col.organization_id
         JOIN organizations o
           ON o.id = col.organization_id
         LEFT JOIN lender_directory_profiles ldp
           ON ldp.organization_id = col.organization_id
         WHERE col.customer_account_id = $1
         ORDER BY COALESCE(ldp.display_name, o.name) ASC, l.created_at DESC, l.id DESC`,
        [accountId]
      ),
      query(
        `SELECT COUNT(*)::int AS pending_requests_count
         FROM loan_requests
         WHERE customer_account_id = $1 AND status = 'pending'`,
        [accountId]
      ),
    ]);

    const loans = loansRes.rows.map((l) => {
      const isClosed = l.status === 'closed' || l.status === 'rejected';
      const principalOut = isClosed ? 0 : Math.max(0, Number(l.principal_amount || 0) - Number(l.principal_paid || 0));
      const interestOut = isClosed ? 0 : Math.max(0, Number(l.total_interest || 0) - Number(l.interest_paid || 0));
      return {
        ...l,
        principal_outstanding: +principalOut.toFixed(2),
        interest_outstanding: +interestOut.toFixed(2),
        total_outstanding: +(principalOut + interestOut).toFixed(2),
      };
    });

    const distinctLenders = new Set(loans.map((l) => l.organization_id));
    const activeLoansCount = loans.filter((l) => ['active', 'overdue', 'partially_paid'].includes(l.status)).length;

    return res.json({
      lender_count: distinctLenders.size,
      total_loans_count: loans.length,
      active_loans_count: activeLoansCount,
      pending_requests_count: Number(pendingReqRes.rows[0]?.pending_requests_count || 0),
      loans,
    });
  } catch (err) {
    return sendServerError(res, err, 'marketplaceCustomer.overview');
  }
});

// GET /api/borrower-portal/loans/:loanId (read-only, strictly ownership-scoped via customer_org_links)
router.get('/loans/:loanId', async (req, res) => {
  try {
    const loanId = Number(req.params.loanId);
    if (!Number.isInteger(loanId) || loanId <= 0) {
      return res.status(404).json({ error: 'Loan not found' });
    }

    const accountId = req.borrowerAccount.id;

    const loanRes = await query(
      `SELECT
         l.id,
         col.organization_id,
         l.customer_id,
         l.loan_number,
         l.loan_type,
         l.principal_amount,
         l.principal_paid,
         l.total_interest,
         l.interest_paid,
         l.penalty_paid,
         l.processing_fee,
         l.emi_amount,
         l.interest_rate,
         l.rate_period,
         l.interest_type,
         l.repayment_frequency,
         l.tenure_months,
         l.disbursement_date,
         l.next_due_date,
         l.closed_at,
         l.collateral_note,
         l.status,
         l.pipeline_stage,
         l.created_at,
         o.name AS org_name,
         o.phone AS org_phone,
         o.address AS org_address,
         o.currency AS org_currency,
         ldp.display_name AS lender_display_name,
         ldp.city AS lender_city,
         ldp.area AS lender_area,
         ldp.pincode AS lender_pincode,
         ldp.address AS lender_address,
         ldp.working_hours AS lender_working_hours,
         ldp.is_verified AS lender_is_verified,
         b.name AS branch_name,
         b.code AS branch_code,
         c.customer_code,
         c.full_name AS borrower_name,
         c.tamil_name AS borrower_tamil_name,
         c.phone AS borrower_phone,
         c.city AS borrower_city
       FROM customer_org_links col
       JOIN loans l
         ON l.customer_id = col.customer_id
        AND l.organization_id = col.organization_id
       JOIN organizations o
         ON o.id = col.organization_id
       JOIN customers c
         ON c.id = col.customer_id
        AND c.organization_id = col.organization_id
       LEFT JOIN lender_directory_profiles ldp
         ON ldp.organization_id = col.organization_id
       LEFT JOIN branches b
         ON b.id = l.branch_id
        AND b.organization_id = col.organization_id
       WHERE l.id = $1
         AND col.customer_account_id = $2
       LIMIT 1`,
      [loanId, accountId]
    );

    const row = loanRes.rows[0];
    if (!row) {
      return res.status(404).json({ error: 'Loan not found' });
    }

    const [schedRes, payRes, colRes] = await Promise.all([
      query(
        `SELECT id, installment_no, due_date, principal_due, interest_due, total_due,
                principal_paid, interest_paid, status, paid_date
         FROM repayment_schedule
         WHERE loan_id = $1 AND organization_id = $2
         ORDER BY installment_no ASC`,
        [row.id, row.organization_id]
      ),
      query(
        `SELECT id, receipt_number, amount, principal_component, interest_component,
                allocation_penalty, allocation_interest, allocation_principal,
                payment_mode, reference_no, payment_date, notes, status,
                reversed_at, reversal_reason, created_at
         FROM payments
         WHERE loan_id = $1 AND organization_id = $2
         ORDER BY payment_date DESC, id DESC`,
        [row.id, row.organization_id]
      ),
      query(
        `SELECT id, asset_type, description, estimated_value, valuation_date, document_ref, status
         FROM loan_collateral
         WHERE loan_id = $1 AND organization_id = $2
         ORDER BY id ASC`,
        [row.id, row.organization_id]
      ),
    ]);

    let runningPrincipal = Number(row.principal_amount || 0);
    const schedule = schedRes.rows.map((s) => {
      const pDue = Number(s.principal_due || 0);
      runningPrincipal = Math.max(0, +(runningPrincipal - pDue).toFixed(2));
      return {
        id: s.id,
        installment_no: s.installment_no,
        due_date: s.due_date,
        principal_due: Number(s.principal_due || 0),
        interest_due: Number(s.interest_due || 0),
        total_due: Number(s.total_due || 0),
        principal_paid: Number(s.principal_paid || 0),
        interest_paid: Number(s.interest_paid || 0),
        balance_after: runningPrincipal,
        status: s.status,
        paid_date: s.paid_date,
      };
    });

    const isClosed = row.status === 'closed' || row.status === 'rejected';
    const principalAmount = Number(row.principal_amount || 0);
    const principalPaid = Number(row.principal_paid || 0);
    const totalInterest = Number(row.total_interest || 0);
    const interestPaid = Number(row.interest_paid || 0);
    const principalOut = isClosed ? 0 : Math.max(0, principalAmount - principalPaid);
    const interestOut = isClosed ? 0 : Math.max(0, totalInterest - interestPaid);
    const totalPayable = +(principalAmount + totalInterest).toFixed(2);
    const totalPaid = +(principalPaid + interestPaid).toFixed(2);
    const totalOut = +(principalOut + interestOut).toFixed(2);
    const repaidPercent = totalPayable > 0
      ? Math.max(0, Math.min(100, Math.round((totalPaid / totalPayable) * 100)))
      : null;

    const installmentsTotal = schedule.length;
    const installmentsPaid = schedule.filter((s) => s.status === 'paid').length;
    const overdueRows = schedule.filter((s) => s.status === 'overdue');
    const installmentsOverdue = overdueRows.length;

    let overdueDays = null;
    if (!isClosed && overdueRows.length > 0 && overdueRows[0].due_date) {
      const dueStr = String(overdueRows[0].due_date).slice(0, 10);
      const dueDate = new Date(`${dueStr}T00:00:00`);
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const diff = Math.round((today - dueDate) / 86400000);
      if (diff > 0) overdueDays = diff;
    }

    const firstDueDate = schedule.length > 0 ? schedule[0].due_date : null;
    const maturityDate = schedule.length > 0 ? schedule[schedule.length - 1].due_date : null;

    const payments = payRes.rows.map((p) => ({
      id: p.id,
      receipt_number: p.receipt_number,
      amount: Number(p.amount || 0),
      principal_component: Number(p.allocation_principal ?? p.principal_component ?? 0),
      interest_component: Number(p.allocation_interest ?? p.interest_component ?? 0),
      penalty_component: Number(p.allocation_penalty || 0),
      payment_mode: p.payment_mode,
      reference_no: p.reference_no || null,
      payment_date: p.payment_date,
      notes: p.notes || null,
      status: p.status || 'completed',
      reversed_at: p.reversed_at || null,
      reversal_reason: p.reversal_reason || null,
      created_at: p.created_at,
    }));

    return res.json({
      loan: {
        id: row.id,
        organization_id: row.organization_id,
        loan_number: row.loan_number,
        loan_type: row.loan_type,
        status: row.status,
        pipeline_stage: row.pipeline_stage,
        principal_amount: principalAmount,
        principal_paid: principalPaid,
        principal_outstanding: +principalOut.toFixed(2),
        total_interest: totalInterest,
        interest_paid: interestPaid,
        interest_outstanding: +interestOut.toFixed(2),
        penalty_paid: Number(row.penalty_paid || 0),
        processing_fee: row.processing_fee != null ? Number(row.processing_fee) : null,
        total_payable: totalPayable,
        total_paid: totalPaid,
        total_outstanding: totalOut,
        repaid_percent: repaidPercent,
        emi_amount: Number(row.emi_amount || 0),
        interest_rate: row.interest_rate != null ? Number(row.interest_rate) : null,
        rate_period: row.rate_period || 'annual',
        interest_type: row.interest_type || 'reducing',
        repayment_frequency: row.repayment_frequency || 'monthly',
        tenure_months: row.tenure_months,
        disbursement_date: row.disbursement_date,
        first_due_date: firstDueDate,
        next_due_date: row.next_due_date,
        maturity_date: maturityDate,
        closed_at: row.closed_at || null,
        collateral_note: row.collateral_note && row.collateral_note.trim() ? row.collateral_note.trim() : null,
        installments_total: installmentsTotal,
        installments_paid: installmentsPaid,
        installments_overdue: installmentsOverdue,
        overdue_days: overdueDays,
        currency: row.org_currency || 'INR',
      },
      lender: {
        organization_id: row.organization_id,
        name: row.org_name,
        display_name: row.lender_display_name || row.org_name,
        phone: row.org_phone || null,
        address: row.lender_address || row.org_address || null,
        city: row.lender_city || null,
        area: row.lender_area || null,
        pincode: row.lender_pincode || null,
        working_hours: row.lender_working_hours || null,
        branch_name: row.branch_name || null,
        branch_code: row.branch_code || null,
        is_verified: Boolean(row.lender_is_verified),
      },
      borrower: {
        customer_code: row.customer_code,
        full_name: row.borrower_name,
        tamil_name: row.borrower_tamil_name || null,
        phone: row.borrower_phone,
        city: row.borrower_city || null,
      },
      schedule,
      payments,
      collateral: colRes.rows.map((c) => ({
        id: c.id,
        asset_type: c.asset_type,
        description: c.description || null,
        estimated_value: c.estimated_value != null ? Number(c.estimated_value) : null,
        valuation_date: c.valuation_date || null,
        document_ref: c.document_ref || null,
        status: c.status || null,
      })),
    });
  } catch (err) {
    return sendServerError(res, err, 'marketplaceCustomer.loanDetail');
  }
});

// POST /api/borrower-portal/loan-requests
router.post('/loan-requests', loanRequestLimiter, async (req, res) => {
  try {
    const { organization_id, requested_amount, tenure_months, loan_type, purpose, monthly_income, employment_type } =
      req.body || {};

    const orgId = Number(organization_id);
    if (!Number.isInteger(orgId) || orgId <= 0) {
      return res.status(400).json({ error: 'Valid organization_id is required' });
    }

    const amount = Number(requested_amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'requested_amount must be greater than 0' });
    }

    const tenure = Number(tenure_months);
    if (!Number.isInteger(tenure) || tenure < 1 || tenure > 120) {
      return res.status(400).json({ error: 'tenure_months must be an integer between 1 and 120' });
    }

    const cleanLoanType = typeof loan_type === 'string' ? loan_type.trim() : '';
    if (!cleanLoanType) {
      return res.status(400).json({ error: 'loan_type is required' });
    }

    let incomeVal = null;
    if (monthly_income !== undefined && monthly_income !== null && String(monthly_income).trim() !== '') {
      incomeVal = Number(monthly_income);
      if (!Number.isFinite(incomeVal) || incomeVal < 0) {
        return res.status(400).json({ error: 'monthly_income must be a non-negative number' });
      }
    }

    const cleanPurpose = typeof purpose === 'string' && purpose.trim() ? purpose.trim() : null;
    const cleanEmpType = typeof employment_type === 'string' && employment_type.trim() ? employment_type.trim() : null;

    const lenderRes = await query(
      `SELECT organization_id, display_name
       FROM lender_directory_profiles
       WHERE organization_id = $1 AND is_listed = true`,
      [orgId]
    );
    if (lenderRes.rows.length === 0) {
      return res.status(404).json({ error: 'Listed lender not found' });
    }

    const dupRes = await query(
      `SELECT id
       FROM loan_requests
       WHERE customer_account_id = $1
         AND organization_id = $2
         AND LOWER(loan_type) = LOWER($3)
         AND status = 'pending'`,
      [req.borrowerAccount.id, orgId, cleanLoanType]
    );
    if (dupRes.rows.length > 0) {
      return res.status(409).json({
        error: 'You already have a pending request with this lender for this loan type',
      });
    }

    const { rows } = await query(
      `INSERT INTO loan_requests
       (customer_account_id, organization_id, requested_amount, tenure_months, loan_type, purpose,
        monthly_income, employment_type, customer_city, customer_area)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id, customer_account_id, organization_id, requested_amount, tenure_months, loan_type, purpose,
                 monthly_income, employment_type, customer_city, customer_area, status, lender_note,
                 disbursed_amount, disbursement_mode, utr_ref, handover_note, proof_file_name, proof_mime_type,
                 disbursed_at, handover_status, customer_confirmed_at, created_at, updated_at`,
      [
        req.borrowerAccount.id,
        orgId,
        amount,
        tenure,
        cleanLoanType,
        cleanPurpose,
        incomeVal,
        cleanEmpType,
        req.borrowerAccount.city || null,
        req.borrowerAccount.area || null,
      ]
    );

    return res.status(201).json({
      request: sanitizeBorrowerRequest({
        ...rows[0],
        lender_name: lenderRes.rows[0].display_name,
      }),
    });
  } catch (err) {
    if (err?.code === '23505' || /idx_loan_requests_unique_pending|unique constraint/i.test(String(err?.message || ''))) {
      return res.status(409).json({
        error: 'You already have a pending request with this lender for this loan type',
      });
    }
    return sendServerError(res, err, 'marketplaceCustomer.createLoanRequest');
  }
});

// GET /api/borrower-portal/loan-requests
router.get('/loan-requests', async (req, res) => {
  try {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const { rows } = await query(
      `SELECT
         lr.id,
         lr.organization_id,
         COALESCE(ldp.display_name, o.name) AS lender_name,
         lr.requested_amount,
         lr.tenure_months,
         lr.loan_type,
         lr.purpose,
         lr.monthly_income,
         lr.employment_type,
         lr.customer_city,
         lr.customer_area,
         lr.status,
         lr.lender_note,
         lr.converted_customer_id,
         lr.converted_loan_id,
         lr.reviewed_at,
         lr.disbursed_amount,
         lr.disbursement_mode,
         lr.utr_ref,
         lr.handover_note,
         lr.proof_file_name,
         lr.proof_mime_type,
         lr.disbursed_at,
         lr.handover_status,
         lr.customer_confirmed_at,
         lr.created_at,
         lr.updated_at
       FROM loan_requests lr
       JOIN organizations o ON o.id = lr.organization_id
       LEFT JOIN lender_directory_profiles ldp ON ldp.organization_id = lr.organization_id
       WHERE lr.customer_account_id = $1
       ORDER BY lr.created_at DESC, lr.id DESC
       LIMIT $2 OFFSET $3`,
      [req.borrowerAccount.id, limit, offset]
    );

    return res.json({ requests: rows.map(sanitizeBorrowerRequest) });
  } catch (err) {
    return sendServerError(res, err, 'marketplaceCustomer.listLoanRequests');
  }
});

// PATCH /api/borrower-portal/loan-requests/:id/cancel
router.patch('/loan-requests/:id/cancel', async (req, res) => {
  try {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(404).json({ error: 'Pending loan request not found' });
    }

    const { rows } = await query(
      `UPDATE loan_requests
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1 AND customer_account_id = $2 AND status = 'pending'
       RETURNING id, organization_id, requested_amount, tenure_months, loan_type, purpose,
                 monthly_income, employment_type, status, lender_note, handover_status, created_at, updated_at`,
      [requestId, req.borrowerAccount.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Pending loan request not found' });
    }

    return res.json({ request: rows[0] });
  } catch (err) {
    return sendServerError(res, err, 'marketplaceCustomer.cancelLoanRequest');
  }
});

// POST /api/borrower-portal/loan-requests/:id/confirm-received
router.post('/loan-requests/:id/confirm-received', async (req, res) => {
  try {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(404).json({ error: 'Loan request not found' });
    }

    const existingRes = await query(
      `SELECT id, status, handover_status
       FROM loan_requests
       WHERE id = $1 AND customer_account_id = $2`,
      [requestId, req.borrowerAccount.id]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Loan request not found' });
    }
    if (existing.status !== 'approved' || existing.handover_status !== 'pending_confirmation') {
      return res.status(409).json({
        error:
          existing.handover_status === 'confirmed'
            ? 'Handover receipt is already confirmed'
            : 'Handover cannot be confirmed until approved and disbursed by the lender',
      });
    }

    const { rows } = await query(
      `UPDATE loan_requests
       SET handover_status = 'confirmed',
           customer_confirmed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1 AND customer_account_id = $2 AND status = 'approved' AND handover_status = 'pending_confirmation'
       RETURNING id, organization_id, requested_amount, tenure_months, loan_type, purpose,
                 status, lender_note, disbursed_amount, disbursement_mode, utr_ref, handover_note,
                 proof_file_name, proof_mime_type, disbursed_at, handover_status, customer_confirmed_at,
                 created_at, updated_at`,
      [requestId, req.borrowerAccount.id]
    );

    if (rows.length === 0) {
      return res.status(409).json({ error: 'Handover state changed; please refresh' });
    }

    return res.json({ request: sanitizeBorrowerRequest(rows[0]) });
  } catch (err) {
    return sendServerError(res, err, 'marketplaceCustomer.confirmReceived');
  }
});

// GET /api/borrower-portal/loan-requests/:id/proof
router.get('/loan-requests/:id/proof', async (req, res) => {
  try {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(404).json({ error: 'Proof not found' });
    }

    const { rows } = await query(
      `SELECT proof_file_name, proof_mime_type
       FROM loan_requests
       WHERE id = $1 AND customer_account_id = $2 AND proof_file_name IS NOT NULL`,
      [requestId, req.borrowerAccount.id]
    );
    const row = rows[0];
    if (!row) {
      return res.status(404).json({ error: 'Proof not found' });
    }

    const filePath = resolveProofPath(row.proof_file_name);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Proof file missing' });
    }

    res.setHeader('Content-Type', row.proof_mime_type || 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    return sendServerError(res, err, 'marketplaceCustomer.getProof');
  }
});

export default router;
