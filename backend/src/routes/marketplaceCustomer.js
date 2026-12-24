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
