import crypto from 'node:crypto';
import express from 'express';
import { getPool, query } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authz.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

const STAFF_DECISION_ROLES = [
  'platform_super_admin',
  'super_admin',
  'business_owner',
  'branch_manager',
  'loan_officer',
];

const VALID_STATUS_FILTERS = new Set(['pending', 'approved', 'rejected', 'cancelled']);

router.use(authenticateToken);

// GET /api/staff/loan-requests
router.get('/', requirePermission('loans', 'view'), async (req, res) => {
  const orgId = Number(req.user?.organization_id);
  if (!Number.isInteger(orgId) || orgId <= 0) {
    return res.status(400).json({ error: 'Organization context required' });
  }

  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const params = [orgId];
    const whereClauses = ['lr.organization_id = $1'];
    if (statusFilter) {
      if (!VALID_STATUS_FILTERS.has(statusFilter)) {
        return res.status(400).json({ error: 'Invalid status filter' });
      }
      params.push(statusFilter);
      whereClauses.push(`lr.status = $${params.length}`);
    }

    params.push(limit, offset);
    const limitIdx = params.length - 1;
    const offsetIdx = params.length;

    const { rows } = await query(
      `SELECT
         lr.id,
         lr.customer_account_id,
         lr.organization_id,
         lr.requested_amount,
         lr.tenure_months,
         lr.loan_type,
         lr.purpose,
         lr.customer_city,
         lr.customer_area,
         lr.status,
         lr.lender_note,
         lr.converted_customer_id,
         lr.converted_loan_id,
         lr.reviewed_by,
         lr.reviewed_at,
         lr.created_at,
         lr.updated_at,
         ca.full_name,
         ca.phone
       FROM loan_requests lr
       JOIN customer_accounts ca ON ca.id = lr.customer_account_id
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY lr.created_at DESC, lr.id DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      params
    );

    return res.json({ requests: rows });
  } catch (err) {
    return sendServerError(res, err, 'staffLoanRequests.list');
  }
});

// PATCH /api/staff/loan-requests/:id/decision
router.patch('/:id/decision', requirePermission('customers', 'edit'), async (req, res) => {
  const roleSlug = req.auth?.roleSlug || req.auth?.user?.role || req.user?.role;
  if (!STAFF_DECISION_ROLES.includes(roleSlug)) {
    return res.status(403).json({ error: 'Forbidden: role cannot decide loan requests' });
  }

  const orgId = Number(req.user?.organization_id);
  if (!Number.isInteger(orgId) || orgId <= 0) {
    return res.status(400).json({ error: 'Organization context required' });
  }

  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    return res.status(404).json({ error: 'Pending loan request not found' });
  }

  const { decision, lender_note } = req.body || {};
  if (decision !== 'approved' && decision !== 'rejected') {
    return res.status(400).json({ error: "decision must be 'approved' or 'rejected'" });
  }
  const cleanNote = typeof lender_note === 'string' && lender_note.trim() ? lender_note.trim() : null;

  let client;
  try {
    const pool = await getPool();
    client = await pool.connect();
    await client.query('BEGIN');

    const lockRes = await client.query(
      `SELECT *
       FROM loan_requests
       WHERE id = $1 AND organization_id = $2 AND status = 'pending'
       FOR UPDATE`,
      [requestId, orgId]
    );
    const loanReq = lockRes.rows[0];
    if (!loanReq) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Pending loan request not found' });
    }

    if (decision === 'rejected') {
      const rejRes = await client.query(
        `UPDATE loan_requests
         SET status = 'rejected',
             lender_note = $1,
             reviewed_by = $2,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE id = $3 AND organization_id = $4
         RETURNING *`,
        [cleanNote, req.user.id, requestId, orgId]
      );
      await client.query('COMMIT');
      return res.json({ request: rejRes.rows[0], converted_customer_id: null });
    }

    // decision === 'approved': find/create org-scoped customer and link cleanly
    const caRes = await client.query(
      `SELECT id, full_name, phone, email, city, area
       FROM customer_accounts
       WHERE id = $1`,
      [loanReq.customer_account_id]
    );
    const borrower = caRes.rows[0];
    if (!borrower) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Borrower account not found' });
    }

    let convertedCustomerId = null;

    const existingLinkRes = await client.query(
      `SELECT customer_id
       FROM customer_org_links
       WHERE customer_account_id = $1 AND organization_id = $2`,
      [loanReq.customer_account_id, orgId]
    );
    if (existingLinkRes.rows.length > 0) {
      convertedCustomerId = existingLinkRes.rows[0].customer_id;
    } else {
      const phoneMatchRes = await client.query(
        `SELECT id, phone
         FROM customers
         WHERE organization_id = $1
           AND (phone = $2 OR phone LIKE $3)
         ORDER BY id ASC`,
        [orgId, borrower.phone, `%${borrower.phone.slice(-10)}`]
      );
      const matchedCustomer = phoneMatchRes.rows.find((r) => {
        const digits = String(r.phone || '').replace(/\D/g, '').slice(-10);
        return digits === borrower.phone;
      });

      if (matchedCustomer) {
        convertedCustomerId = matchedCustomer.id;
      } else {
        const branchId = Number.isInteger(Number(req.user?.branch_id)) && Number(req.user.branch_id) > 0
          ? Number(req.user.branch_id)
          : null;
        const customerCode = `FP-CUST-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const cityVal = borrower.city || loanReq.customer_city || 'Chennai';
        const addressVal = borrower.area || loanReq.customer_area || '';

        const newCustRes = await client.query(
          `INSERT INTO customers
           (organization_id, branch_id, assigned_to, created_by, customer_code, full_name, phone, whatsapp_number, email, address, city, kyc_type, kyc_verified, preferred_language)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'Aadhaar', false, 'ta')
           RETURNING id`,
          [
            orgId,
            branchId,
            req.user.id,
            req.user.id,
            customerCode,
            borrower.full_name,
            borrower.phone,
            borrower.phone,
            borrower.email || '',
            addressVal,
            cityVal,
          ]
        );
        convertedCustomerId = newCustRes.rows[0].id;
      }

      await client.query(
        `INSERT INTO customer_org_links
         (customer_account_id, organization_id, customer_id, link_method)
         VALUES ($1, $2, $3, 'request_approved')
         ON CONFLICT DO NOTHING`,
        [loanReq.customer_account_id, orgId, convertedCustomerId]
      );
    }

    const appRes = await client.query(
      `UPDATE loan_requests
       SET status = 'approved',
           converted_customer_id = $1,
           lender_note = $2,
           reviewed_by = $3,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $4 AND organization_id = $5
       RETURNING *`,
      [convertedCustomerId, cleanNote, req.user.id, requestId, orgId]
    );

    await client.query('COMMIT');
    return res.json({
      request: appRes.rows[0],
      converted_customer_id: convertedCustomerId,
    });
  } catch (err) {
    if (client) {
      await client.query('ROLLBACK').catch(() => {});
    }
    return sendServerError(res, err, 'staffLoanRequests.decision');
  } finally {
    if (client) client.release();
  }
});

export default router;
