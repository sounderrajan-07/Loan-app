import express from 'express';
import { query } from '../db/index.js';
import { requireGlobalCustomerAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

const loanRequestLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20 });

router.use(requireGlobalCustomerAuth);

// GET /api/borrower-portal/summary
router.get('/summary', async (req, res) => {
  try {
    const accountId = req.borrowerAccount.id;

    const [loanStatsRes, linkCountRes, pendingReqRes] = await Promise.all([
      query(
        `SELECT
           COUNT(DISTINCT l.organization_id)::int AS lender_count,
           COUNT(l.id)::int AS total_loans_count,
           COUNT(l.id) FILTER (WHERE l.status IN ('active', 'overdue', 'partially_paid'))::int AS active_loans_count
         FROM customer_org_links col
         JOIN loans l
           ON l.customer_id = col.customer_id
          AND l.organization_id = col.organization_id
         WHERE col.customer_account_id = $1`,
        [accountId]
      ),
      query(
        `SELECT COUNT(*)::int AS linked_lender_count
         FROM customer_org_links
         WHERE customer_account_id = $1`,
        [accountId]
      ),
      query(
        `SELECT COUNT(*)::int AS pending_requests_count
         FROM loan_requests
         WHERE customer_account_id = $1 AND status = 'pending'`,
        [accountId]
      ),
    ]);

    const stats = loanStatsRes.rows[0] || {};
    return res.json({
      lender_count: Number(stats.lender_count || 0),
      linked_lender_count: Number(linkCountRes.rows[0]?.linked_lender_count || 0),
      total_loans_count: Number(stats.total_loans_count || 0),
      active_loans_count: Number(stats.active_loans_count || 0),
      pending_requests_count: Number(pendingReqRes.rows[0]?.pending_requests_count || 0),
    });
  } catch (err) {
    return sendServerError(res, err, 'borrowerPortal.summary');
  }
});

// GET /api/borrower-portal/loans
router.get('/loans', async (req, res) => {
  try {
    const accountId = req.borrowerAccount.id;
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const { rows } = await query(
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
       ORDER BY COALESCE(ldp.display_name, o.name) ASC, l.created_at DESC, l.id DESC
       LIMIT $2 OFFSET $3`,
      [accountId, limit, offset]
    );

    const loans = rows.map((l) => {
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

    return res.json({ loans });
  } catch (err) {
    return sendServerError(res, err, 'borrowerPortal.loans');
  }
});

// POST /api/borrower-portal/loan-requests
router.post('/loan-requests', loanRequestLimiter, async (req, res) => {
  try {
    const { organization_id, requested_amount, tenure_months, loan_type, purpose } = req.body || {};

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

    const cleanPurpose = typeof purpose === 'string' && purpose.trim() ? purpose.trim() : null;

    // Must be an actively listed lender in the directory
    const lenderRes = await query(
      `SELECT organization_id, display_name
       FROM lender_directory_profiles
       WHERE organization_id = $1 AND is_listed = true`,
      [orgId]
    );
    if (lenderRes.rows.length === 0) {
      return res.status(404).json({ error: 'Listed lender not found' });
    }

    // Prevent duplicate pending request to the same lender for the same loan_type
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
       (customer_account_id, organization_id, requested_amount, tenure_months, loan_type, purpose, customer_city, customer_area)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, customer_account_id, organization_id, requested_amount, tenure_months, loan_type, purpose,
                 customer_city, customer_area, status, lender_note, created_at, updated_at`,
      [
        req.borrowerAccount.id,
        orgId,
        amount,
        tenure,
        cleanLoanType,
        cleanPurpose,
        req.borrowerAccount.city || null,
        req.borrowerAccount.area || null,
      ]
    );

    return res.status(201).json({
      request: {
        ...rows[0],
        lender_name: lenderRes.rows[0].display_name,
      },
    });
  } catch (err) {
    return sendServerError(res, err, 'borrowerPortal.createLoanRequest');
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
         lr.status,
         lr.lender_note,
         lr.created_at
       FROM loan_requests lr
       JOIN organizations o ON o.id = lr.organization_id
       LEFT JOIN lender_directory_profiles ldp ON ldp.organization_id = lr.organization_id
       WHERE lr.customer_account_id = $1
       ORDER BY lr.created_at DESC, lr.id DESC
       LIMIT $2 OFFSET $3`,
      [req.borrowerAccount.id, limit, offset]
    );

    return res.json({ requests: rows });
  } catch (err) {
    return sendServerError(res, err, 'borrowerPortal.listLoanRequests');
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
       RETURNING id, organization_id, requested_amount, tenure_months, loan_type, purpose, status, lender_note, created_at, updated_at`,
      [requestId, req.borrowerAccount.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Pending loan request not found' });
    }

    return res.json({ request: rows[0] });
  } catch (err) {
    return sendServerError(res, err, 'borrowerPortal.cancelLoanRequest');
  }
});

export default router;
