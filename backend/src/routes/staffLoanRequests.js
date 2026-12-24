import crypto from 'node:crypto';
import fs from 'node:fs';
import express from 'express';
import { getPool, query } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import {
  withSingleProofUpload,
  saveProofFile,
  resolveProofPath,
  deleteProofFile,
} from '../lib/privateUploads.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

// Confirmed non-viewer operational roles (Owner/Admin + Staff/Agents; excludes auditor/customer)
const STAFF_LOAN_REQUEST_ROLES = [
  'platform_super_admin',
  'super_admin',
  'business_owner',
  'branch_manager',
  'loan_officer',
  'collection_agent',
];

const VALID_STATUS_FILTERS = new Set(['pending', 'approved', 'rejected', 'cancelled']);

function sanitizeStaffRequest(row) {
  if (!row) return row;
  const { proof_file_name, ...rest } = row;
  return {
    ...rest,
    has_proof: Boolean(proof_file_name),
  };
}

router.use(authenticateToken);
router.use((req, res, next) => {
  const roleSlug = req.auth?.roleSlug || req.auth?.user?.role || req.user?.role;
  if (!STAFF_LOAN_REQUEST_ROLES.includes(roleSlug)) {
    return res.status(403).json({ error: 'Forbidden: role cannot access loan requests' });
  }
  const orgId = Number(req.user?.organization_id);
  if (!Number.isInteger(orgId) || orgId <= 0) {
    return res.status(400).json({ error: 'Organization context required' });
  }
  return next();
});

// GET /api/staff/loan-requests
router.get('/', async (req, res) => {
  const orgId = Number(req.user.organization_id);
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
         lr.monthly_income,
         lr.employment_type,
         lr.customer_city,
         lr.customer_area,
         lr.status,
         lr.lender_note,
         lr.converted_customer_id,
         lr.converted_loan_id,
         lr.reviewed_by,
         lr.reviewed_at,
         lr.disbursed_amount,
         lr.disbursement_mode,
         lr.utr_ref,
         lr.handover_note,
         lr.proof_file_name,
         lr.proof_mime_type,
         lr.disbursed_by,
         lr.disbursed_at,
         lr.handover_status,
         lr.customer_confirmed_at,
         lr.created_at,
         lr.updated_at,
         ca.full_name,
         ca.phone,
         ca.email
       FROM loan_requests lr
       JOIN customer_accounts ca ON ca.id = lr.customer_account_id
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY lr.created_at DESC, lr.id DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      params
    );

    return res.json({ requests: rows.map(sanitizeStaffRequest) });
  } catch (err) {
    return sendServerError(res, err, 'staffLoanRequests.list');
  }
});

// PATCH /api/staff/loan-requests/:id/reject
router.patch('/:id/reject', async (req, res) => {
  const orgId = Number(req.user.organization_id);
  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    return res.status(404).json({ error: 'Pending loan request not found' });
  }

  const cleanNote =
    typeof req.body?.lender_note === 'string' && req.body.lender_note.trim() ? req.body.lender_note.trim() : null;

  try {
    const { rows } = await query(
      `UPDATE loan_requests
       SET status = 'rejected',
           lender_note = $1,
           reviewed_by = $2,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $3 AND organization_id = $4 AND status = 'pending'
       RETURNING *`,
      [cleanNote, req.user.id, requestId, orgId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Pending loan request not found' });
    }
    return res.json({ request: sanitizeStaffRequest(rows[0]) });
  } catch (err) {
    return sendServerError(res, err, 'staffLoanRequests.reject');
  }
});

// POST /api/staff/loan-requests/:id/approve
router.post('/:id/approve', withSingleProofUpload, async (req, res) => {
  const orgId = Number(req.user.organization_id);
  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    return res.status(404).json({ error: 'Pending loan request not found' });
  }

  const { disbursed_amount, disbursement_mode, utr_ref, handover_note, lender_note } = req.body || {};
  const disbursedAmount = Number(disbursed_amount);
  if (!Number.isFinite(disbursedAmount) || disbursedAmount <= 0) {
    return res.status(400).json({ error: 'disbursed_amount must be greater than 0' });
  }

  const mode = typeof disbursement_mode === 'string' ? disbursement_mode.trim().toLowerCase() : '';
  if (mode !== 'upi' && mode !== 'cash') {
    return res.status(400).json({ error: "disbursement_mode must be 'upi' or 'cash'" });
  }

  const cleanUtr = typeof utr_ref === 'string' && utr_ref.trim() ? utr_ref.trim() : null;
  if (mode === 'upi' && !cleanUtr) {
    return res.status(400).json({ error: 'utr_ref is required when disbursement_mode is upi' });
  }

  const cleanHandoverNote = typeof handover_note === 'string' && handover_note.trim() ? handover_note.trim() : null;
  const cleanLenderNote = typeof lender_note === 'string' && lender_note.trim() ? lender_note.trim() : null;

  let savedProof = null;
  let client;
  let committed = false;
  try {
    if (req.file) {
      savedProof = await saveProofFile(req.file.buffer, req.file.mimetype);
    }

    const pool = await getPool();
    client = await pool.connect();
    await client.query('BEGIN');

    const lockRes = await client.query(
      `SELECT lr.*, ca.full_name, ca.phone, ca.email, ca.city, ca.area, ca.pincode
       FROM loan_requests lr
       JOIN customer_accounts ca ON ca.id = lr.customer_account_id
       WHERE lr.id = $1 AND lr.organization_id = $2 AND lr.status = 'pending'
       FOR UPDATE`,
      [requestId, orgId]
    );
    const loanReq = lockRes.rows[0];
    if (!loanReq) {
      await client.query('ROLLBACK');
      await deleteProofFile(savedProof?.fileName);
      return res.status(404).json({ error: 'Pending loan request not found' });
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
        [orgId, loanReq.phone, `%${String(loanReq.phone).slice(-10)}`]
      );
      const matchedCustomer = phoneMatchRes.rows.find((r) => {
        const digits = String(r.phone || '').replace(/\D/g, '').slice(-10);
        return digits === loanReq.phone;
      });

      if (matchedCustomer) {
        convertedCustomerId = matchedCustomer.id;
      } else {
        const branchId =
          Number.isInteger(Number(req.user?.branch_id)) && Number(req.user.branch_id) > 0
            ? Number(req.user.branch_id)
            : null;
        const customerCode = `FP-CUST-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const cityVal = loanReq.city || loanReq.customer_city || 'Chennai';
        const addressVal = loanReq.area || loanReq.customer_area || '';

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
            loanReq.full_name,
            loanReq.phone,
            loanReq.phone,
            loanReq.email || '',
            addressVal,
            cityVal,
          ]
        );
        convertedCustomerId = newCustRes.rows[0].id;
      }

      await client.query(
        `INSERT INTO customer_org_links (customer_account_id, organization_id, customer_id)
         VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [loanReq.customer_account_id, orgId, convertedCustomerId]
      );
    }

    const updateRes = await client.query(
      `UPDATE loan_requests
       SET status = 'approved',
           converted_customer_id = $1,
           lender_note = $2,
           reviewed_by = $3,
           reviewed_at = NOW(),
           disbursed_amount = $4,
           disbursement_mode = $5,
           utr_ref = $6,
           handover_note = $7,
           proof_file_name = $8,
           proof_mime_type = $9,
           disbursed_by = $3,
           disbursed_at = NOW(),
           handover_status = 'pending_confirmation',
           updated_at = NOW()
       WHERE id = $10 AND organization_id = $11
       RETURNING *`,
      [
        convertedCustomerId,
        cleanLenderNote,
        req.user.id,
        disbursedAmount,
        mode,
        cleanUtr,
        cleanHandoverNote,
        savedProof?.fileName || null,
        savedProof?.mimeType || null,
        requestId,
        orgId,
      ]
    );

    await client.query('COMMIT');
    committed = true;

    return res.json({
      request: sanitizeStaffRequest(updateRes.rows[0]),
      converted_customer_id: convertedCustomerId,
    });
  } catch (err) {
    if (client) {
      await client.query('ROLLBACK').catch(() => {});
    }
    if (!committed) {
      await deleteProofFile(savedProof?.fileName);
    }
    if (err?.status && err.status < 500) {
      return res.status(err.status).json({ error: err.message });
    }
    return sendServerError(res, err, 'staffLoanRequests.approve');
  } finally {
    if (client) client.release();
  }
});

// PATCH /api/staff/loan-requests/:id/handover-proof
router.patch('/:id/handover-proof', withSingleProofUpload, async (req, res) => {
  const orgId = Number(req.user.organization_id);
  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    return res.status(404).json({ error: 'Loan request not found' });
  }

  let savedProof = null;
  let client;
  let committed = false;
  try {
    const body = req.body || {};
    let nextAmount = null;
    if (body.disbursed_amount !== undefined && String(body.disbursed_amount).trim() !== '') {
      nextAmount = Number(body.disbursed_amount);
      if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
        return res.status(400).json({ error: 'disbursed_amount must be greater than 0' });
      }
    }

    let nextMode = null;
    if (body.disbursement_mode !== undefined && String(body.disbursement_mode).trim() !== '') {
      nextMode = String(body.disbursement_mode).trim().toLowerCase();
      if (nextMode !== 'upi' && nextMode !== 'cash') {
        return res.status(400).json({ error: "disbursement_mode must be 'upi' or 'cash'" });
      }
    }

    if (req.file) {
      savedProof = await saveProofFile(req.file.buffer, req.file.mimetype);
    }

    const pool = await getPool();
    client = await pool.connect();
    await client.query('BEGIN');

    const lockRes = await client.query(
      `SELECT * FROM loan_requests WHERE id = $1 AND organization_id = $2 FOR UPDATE`,
      [requestId, orgId]
    );
    const existing = lockRes.rows[0];
    if (!existing) {
      await client.query('ROLLBACK');
      await deleteProofFile(savedProof?.fileName);
      return res.status(404).json({ error: 'Loan request not found' });
    }
    if (existing.status !== 'approved') {
      await client.query('ROLLBACK');
      await deleteProofFile(savedProof?.fileName);
      return res.status(409).json({ error: 'Only approved requests can update handover proof' });
    }
    if (existing.handover_status === 'confirmed') {
      await client.query('ROLLBACK');
      await deleteProofFile(savedProof?.fileName);
      return res.status(409).json({ error: 'Handover proof is locked after customer confirmation.' });
    }

    const finalAmount = nextAmount !== null ? nextAmount : Number(existing.disbursed_amount);
    const finalMode = nextMode !== null ? nextMode : existing.disbursement_mode;
    const finalUtr =
      body.utr_ref !== undefined
        ? (typeof body.utr_ref === 'string' && body.utr_ref.trim() ? body.utr_ref.trim() : null)
        : existing.utr_ref;
    if (finalMode === 'upi' && !finalUtr) {
      await client.query('ROLLBACK');
      await deleteProofFile(savedProof?.fileName);
      return res.status(400).json({ error: 'utr_ref is required when disbursement_mode is upi' });
    }

    const finalNote =
      body.handover_note !== undefined
        ? (typeof body.handover_note === 'string' && body.handover_note.trim() ? body.handover_note.trim() : null)
        : existing.handover_note;

    const finalFileName = savedProof ? savedProof.fileName : existing.proof_file_name;
    const finalMimeType = savedProof ? savedProof.mimeType : existing.proof_mime_type;

    const { rows } = await client.query(
      `UPDATE loan_requests
       SET disbursed_amount = $1,
           disbursement_mode = $2,
           utr_ref = $3,
           handover_note = $4,
           proof_file_name = $5,
           proof_mime_type = $6,
           updated_at = NOW()
       WHERE id = $7 AND organization_id = $8
       RETURNING *`,
      [finalAmount, finalMode, finalUtr, finalNote, finalFileName, finalMimeType, requestId, orgId]
    );

    await client.query('COMMIT');
    committed = true;

    if (savedProof && existing.proof_file_name && existing.proof_file_name !== savedProof.fileName) {
      await deleteProofFile(existing.proof_file_name);
    }

    return res.json({ request: sanitizeStaffRequest(rows[0]) });
  } catch (err) {
    if (client) {
      await client.query('ROLLBACK').catch(() => {});
    }
    if (!committed) {
      await deleteProofFile(savedProof?.fileName);
    }
    if (err?.status && err.status < 500) {
      return res.status(err.status).json({ error: err.message });
    }
    return sendServerError(res, err, 'staffLoanRequests.handoverProof');
  } finally {
    if (client) client.release();
  }
});

// PATCH /api/staff/loan-requests/:id/link-loan
router.patch('/:id/link-loan', async (req, res) => {
  const orgId = Number(req.user.organization_id);
  const requestId = Number(req.params.id);
  const loanId = Number(req.body?.loan_id);

  if (!Number.isInteger(requestId) || requestId <= 0) {
    return res.status(404).json({ error: 'Loan request not found' });
  }
  if (!Number.isInteger(loanId) || loanId <= 0) {
    return res.status(400).json({ error: 'Valid loan_id is required' });
  }

  try {
    const loanRes = await query(
      `SELECT id FROM loans WHERE id = $1 AND organization_id = $2`,
      [loanId, orgId]
    );
    if (loanRes.rows.length === 0) {
      return res.status(404).json({ error: 'Loan not found in this organization' });
    }

    const { rows } = await query(
      `UPDATE loan_requests
       SET converted_loan_id = $1, updated_at = NOW()
       WHERE id = $2 AND organization_id = $3 AND status = 'approved'
       RETURNING *`,
      [loanId, requestId, orgId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Approved loan request not found' });
    }

    return res.json({ request: sanitizeStaffRequest(rows[0]) });
  } catch (err) {
    return sendServerError(res, err, 'staffLoanRequests.linkLoan');
  }
});

// GET /api/staff/loan-requests/:id/proof
router.get('/:id/proof', async (req, res) => {
  const orgId = Number(req.user.organization_id);
  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    return res.status(404).json({ error: 'Proof not found' });
  }

  try {
    const { rows } = await query(
      `SELECT proof_file_name, proof_mime_type
       FROM loan_requests
       WHERE id = $1 AND organization_id = $2 AND proof_file_name IS NOT NULL`,
      [requestId, orgId]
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
    return sendServerError(res, err, 'staffLoanRequests.getProof');
  }
});

export default router;
