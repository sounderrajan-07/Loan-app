import express from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db/index.js';
import { requireCustomerAuth, signCustomerToken } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';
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

// POST /api/customer-auth/login
router.post('/customer-auth/login', async (req, res) => {
  try {
    const { phone, password } = req.body || {};
    const normalizedPhone = normalizeIndianPhone(phone);
    if (!normalizedPhone || !password) {
      return res.status(400).json({ error: 'Valid 10-digit mobile number and password are required' });
    }

    const { rows } = await query(
      `SELECT cpa.*, c.full_name, c.tamil_name, c.customer_code,
              o.name AS organization_name, o.currency AS organization_currency
       FROM customer_portal_accounts cpa
       JOIN customers c ON c.id = cpa.customer_id AND c.organization_id = cpa.organization_id
       JOIN organizations o ON o.id = cpa.organization_id
       WHERE cpa.login_phone = $1
       ORDER BY cpa.id DESC`,
      [normalizedPhone]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid mobile number or password' });
    }

    let matched = null;
    for (const row of rows) {
      const ok = await bcrypt.compare(String(password), row.password_hash);
      if (ok) {
        matched = row;
        break;
      }
    }
    if (!matched) {
      return res.status(401).json({ error: 'Invalid mobile number or password' });
    }
    if (matched.is_active === false) {
      return res.status(403).json({ error: 'Portal access is disabled. Contact your branch.' });
    }

    await query(`UPDATE customer_portal_accounts SET last_login_at = CURRENT_TIMESTAMP WHERE id = $1`, [matched.id]);

    await writeAuditLog(null, {
      organizationId: matched.organization_id,
      actorUserId: null,
      action: 'customer_portal.login',
      resourceType: 'customer_portal',
      resourceId: matched.customer_id,
      afterState: { login_phone: matched.login_phone, customer_id: matched.customer_id },
      req,
    });

    const token = signCustomerToken(matched);
    res.json({
      token,
      mustChangePassword: Boolean(matched.must_change_password),
      customer: {
        id: matched.customer_id,
        full_name: matched.full_name,
        tamil_name: matched.tamil_name,
        customer_code: matched.customer_code,
        phone: matched.login_phone,
      },
      organization: {
        id: matched.organization_id,
        name: matched.organization_name,
        currency: matched.organization_currency || 'INR',
      },
    });
  } catch (err) {
    return sendServerError(res, err, 'customerPortal');
  }
});

// POST /api/customer-auth/change-password
router.post('/customer-auth/change-password', requireCustomerAuth, async (req, res) => {
  try {
    const { newPassword } = req.body || {};
    if (!newPassword || String(newPassword).length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters' });
    }

    const hash = await bcrypt.hash(String(newPassword), 10);
    const { rows } = await query(
      `UPDATE customer_portal_accounts
       SET password_hash = $1,
           must_change_password = FALSE,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND customer_id = $3 AND organization_id = $4
       RETURNING id, organization_id, customer_id, login_phone, must_change_password, is_active`,
      [hash, req.customerAuth.accountId, req.customerAuth.customerId, req.customerAuth.organizationId]
    );
    const updated = rows[0];

    await writeAuditLog(null, {
      organizationId: req.customerAuth.organizationId,
      actorUserId: null,
      action: 'customer_portal.password_changed',
      resourceType: 'customer_portal',
      resourceId: req.customerAuth.customerId,
      afterState: { must_change_password: false },
      req,
    });

    const token = signCustomerToken(updated);
    res.json({ token, mustChangePassword: false });
  } catch (err) {
    return sendServerError(res, err, 'customerPortal');
  }
});

// GET /api/portal/me (Read-only customer self-service portal)
router.get('/portal/me', requireCustomerAuth, async (req, res) => {
  try {
    if (req.customerAuth.mustChangePassword) {
      return res.status(403).json({
        error: 'Password change required before accessing portal',
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
    }

    const { customerId, organizationId } = req.customerAuth;
    const [custRes, orgRes, verifRes, loansRes, schedRes, payRes] = await Promise.all([
      query(
        `SELECT id, customer_code, full_name, tamil_name, phone, city, address, kyc_type, kyc_number, kyc_verified
         FROM customers
         WHERE id = $1 AND organization_id = $2`,
        [customerId, organizationId]
      ),
      query(`SELECT id, name, currency, settings FROM organizations WHERE id = $1`, [organizationId]),
      query(
        `SELECT status FROM customer_verifications
         WHERE customer_id = $1 AND organization_id = $2 AND check_type = 'kyc_id'
         ORDER BY id DESC LIMIT 1`,
        [customerId, organizationId]
      ),
      query(
        `SELECT id, loan_number, loan_type, principal_amount, principal_paid, total_interest, interest_paid,
                interest_rate, rate_period, interest_type, repayment_frequency, tenure_months, emi_amount,
                disbursement_date, next_due_date, status, pipeline_stage
         FROM loans
         WHERE customer_id = $1 AND organization_id = $2
         ORDER BY id DESC`,
        [customerId, organizationId]
      ),
      query(
        `SELECT rs.id, rs.loan_id, rs.installment_no, rs.due_date, rs.principal_due, rs.interest_due, rs.total_due, rs.status,
                l.loan_number
         FROM repayment_schedule rs
         JOIN loans l ON l.id = rs.loan_id AND l.organization_id = rs.organization_id
         WHERE l.customer_id = $1 AND l.organization_id = $2
         ORDER BY rs.due_date ASC, rs.installment_no ASC`,
        [customerId, organizationId]
      ),
      query(
        `SELECT p.id, p.receipt_number, p.loan_id, p.amount, p.principal_component, p.interest_component,
                p.payment_mode, p.reference_no, p.payment_date, l.loan_number
         FROM payments p
         JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
         WHERE p.customer_id = $1 AND p.organization_id = $2
         ORDER BY p.payment_date DESC, p.id DESC`,
        [customerId, organizationId]
      ),
    ]);

    const customer = custRes.rows[0];
    if (!customer) return res.status(404).json({ error: 'Customer profile not found' });

    const kycStatus = verifRes.rows[0]?.status || 'pending';
    const principalOut = loansRes.rows.reduce(
      (acc, l) => (l.status !== 'closed' ? acc + (Number(l.principal_amount) - Number(l.principal_paid)) : acc),
      0
    );
    const interestOut = loansRes.rows.reduce(
      (acc, l) => (l.status !== 'closed' ? acc + (Number(l.total_interest) - Number(l.interest_paid)) : acc),
      0
    );

    res.json({
      customer: {
        ...customer,
        kyc_status: kycStatus,
        kyc_verified: kycStatus === 'verified',
      },
      organization: orgRes.rows[0] || null,
      summary: {
        principal_outstanding: +principalOut.toFixed(2),
        interest_outstanding: +interestOut.toFixed(2),
        total_outstanding: +(principalOut + interestOut).toFixed(2),
        active_loans: loansRes.rows.filter((l) => l.status !== 'closed' && l.status !== 'rejected').length,
      },
      loans: loansRes.rows,
      schedule: schedRes.rows,
      payments: payRes.rows,
    });
  } catch (err) {
    return sendServerError(res, err, 'customerPortal');
  }
});

export default router;
