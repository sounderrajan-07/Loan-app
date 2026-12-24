import crypto from 'node:crypto';
import express from 'express';
import { getPool } from '../db/index.js';
import { authenticateToken, requireGlobalCustomerAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authz.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

const STAFF_CLAIM_ROLES = [
  'platform_super_admin',
  'super_admin',
  'business_owner',
  'branch_manager',
  'loan_officer',
];

const CLAIM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const linkCodeLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 15 });

function generateClaimCode(length = 6) {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += CLAIM_CODE_ALPHABET[crypto.randomInt(0, CLAIM_CODE_ALPHABET.length)];
  }
  return out;
}

function hashClaimCode(code) {
  return crypto.createHash('sha256').update(code).digest('hex');
}

// POST /api/staff/customers/:customerId/claim-code
router.post(
  '/staff/customers/:customerId/claim-code',
  authenticateToken,
  requirePermission('customers', 'edit'),
  async (req, res) => {
    const roleSlug = req.auth?.roleSlug || req.auth?.user?.role || req.user?.role;
    if (!STAFF_CLAIM_ROLES.includes(roleSlug)) {
      return res.status(403).json({ error: 'Forbidden: role cannot generate customer claim codes' });
    }

    const customerId = Number(req.params.customerId);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      return res.status(400).json({ error: 'Invalid customerId' });
    }

    const orgId = Number(req.user?.organization_id);
    if (!Number.isInteger(orgId) || orgId <= 0) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    let client;
    try {
      const pool = await getPool();
      client = await pool.connect();

      const custRes = await client.query(
        `SELECT id, full_name FROM customers WHERE id = $1 AND organization_id = $2`,
        [customerId, orgId]
      );
      if (custRes.rows.length === 0) {
        return res.status(404).json({ error: 'Customer not found' });
      }

      const code = generateClaimCode(6);
      const codeHash = hashClaimCode(code);
      const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

      await client.query('BEGIN');
      await client.query(
        `UPDATE customer_claim_codes
         SET used_at = NOW()
         WHERE customer_id = $1 AND organization_id = $2 AND used_at IS NULL`,
        [customerId, orgId]
      );
      const insertRes = await client.query(
        `INSERT INTO customer_claim_codes
         (organization_id, customer_id, code_hash, expires_at, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING expires_at`,
        [orgId, customerId, codeHash, expiresAt, req.user.id]
      );
      await client.query('COMMIT');

      return res.status(201).json({
        code,
        expires_at: insertRes.rows[0].expires_at,
      });
    } catch (err) {
      if (client) {
        await client.query('ROLLBACK').catch(() => {});
      }
      return sendServerError(res, err, 'claimCodes.generate');
    } finally {
      if (client) client.release();
    }
  }
);

// POST /api/borrower-portal/link-claim-code
router.post('/borrower-portal/link-claim-code', requireGlobalCustomerAuth, linkCodeLimiter, async (req, res) => {
  const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
  if (!rawCode) {
    return res.status(400).json({ error: 'Invalid or expired code' });
  }

  const codeHash = hashClaimCode(rawCode);
  let client;
  try {
    const pool = await getPool();
    client = await pool.connect();

    await client.query('BEGIN');
    const matchRes = await client.query(
      `SELECT id, organization_id, customer_id
       FROM customer_claim_codes
       WHERE code_hash = $1 AND used_at IS NULL AND expires_at > NOW()
       FOR UPDATE`,
      [codeHash]
    );
    const claimRow = matchRes.rows[0];
    if (!claimRow) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Invalid or expired code' });
    }

    const existingLink = await client.query(
      `SELECT customer_account_id FROM customer_org_links WHERE organization_id = $1 AND customer_id = $2`,
      [claimRow.organization_id, claimRow.customer_id]
    );
    if (existingLink.rows[0] && existingLink.rows[0].customer_account_id !== req.borrowerAccount.id) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'This customer record is already linked to another borrower account' });
    }

    await client.query(
      `INSERT INTO customer_org_links
       (customer_account_id, organization_id, customer_id, link_method)
       VALUES ($1, $2, $3, 'claim_code')
       ON CONFLICT (customer_account_id, organization_id) DO NOTHING`,
      [req.borrowerAccount.id, claimRow.organization_id, claimRow.customer_id]
    );

    await client.query(
      `UPDATE customer_claim_codes SET used_at = NOW() WHERE id = $1`,
      [claimRow.id]
    );

    const lenderRes = await client.query(
      `SELECT COALESCE(ldp.display_name, o.name) AS lender_name
       FROM organizations o
       LEFT JOIN lender_directory_profiles ldp ON ldp.organization_id = o.id
       WHERE o.id = $1`,
      [claimRow.organization_id]
    );
    await client.query('COMMIT');

    return res.json({
      linked: true,
      lender_name: lenderRes.rows[0]?.lender_name || null,
    });
  } catch (err) {
    if (client) {
      await client.query('ROLLBACK').catch(() => {});
    }
    return sendServerError(res, err, 'claimCodes.link');
  } finally {
    if (client) client.release();
  }
});

export default router;
