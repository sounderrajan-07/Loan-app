import express from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db/index.js';
import { requireGlobalCustomerAuth, signGlobalCustomerToken } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { sendServerError } from '../utils/httpErrors.js';

const router = express.Router();

const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20 });

export function normalizeEmail(raw) {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return null;
  return clean;
}

export function normalizePhone(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let digits = String(raw).trim().replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

function sanitizeBorrower(row) {
  return {
    id: row.id,
    full_name: row.full_name,
    email: row.email ?? null,
    phone: row.phone,
    city: row.city ?? null,
    area: row.area ?? null,
    pincode: row.pincode ?? null,
    must_change_password: Boolean(row.must_change_password),
  };
}

// POST /api/borrower-auth/register
router.post('/register', authLimiter, async (req, res) => {
  try {
    const { full_name, email, phone, password, city, area, pincode } = req.body || {};

    const cleanName = typeof full_name === 'string' ? full_name.trim() : '';
    if (!cleanName) {
      return res.status(400).json({ error: 'Full name is required' });
    }

    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) {
      return res.status(400).json({ error: 'Valid email address is required' });
    }

    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      return res.status(400).json({ error: 'Valid 10-digit Indian mobile number is required' });
    }

    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    const cleanCity = typeof city === 'string' && city.trim() ? city.trim() : null;
    const cleanArea = typeof area === 'string' && area.trim() ? area.trim() : null;
    const cleanPincode = typeof pincode === 'string' && pincode.trim() ? pincode.trim() : null;

    const passwordHash = await bcrypt.hash(password, 10);

    // Explicitly enforce non-null email uniqueness so partial index behavior is
    // consistent in both PostgreSQL and pg-mem test environments.
    if (normalizedEmail) {
      const dupEmail = await query(
        `SELECT id FROM customer_accounts WHERE email = $1 LIMIT 1`,
        [normalizedEmail]
      );
      if (dupEmail.rows[0]) {
        return res.status(409).json({ error: 'An account with this email or mobile number already exists' });
      }
    }

    const { rows } = await query(
      `INSERT INTO customer_accounts (full_name, email, phone, password_hash, city, area, pincode)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, full_name, email, phone, city, area, pincode`,
      [cleanName, normalizedEmail, normalizedPhone, passwordHash, cleanCity, cleanArea, cleanPincode]
    );

    const borrower = sanitizeBorrower(rows[0]);
    const token = signGlobalCustomerToken(borrower);
    return res.status(201).json({ token, borrower });
  } catch (err) {
    if (err?.code === '23505' || /unique constraint/i.test(String(err?.message || ''))) {
      return res.status(409).json({ error: 'An account with this email or mobile number already exists' });
    }
    return sendServerError(res, err, 'borrowerAuth.register');
  }
});

// POST /api/borrower-auth/login
router.post('/login', authLimiter, async (req, res) => {
  try {
    const { identifier, email, phone, password } = req.body || {};
    const rawIdentifier = identifier ?? email ?? phone;
    const rawStr = typeof rawIdentifier === 'string' ? rawIdentifier.trim() : '';

    if (!rawStr) {
      return res.status(400).json({ error: 'Enter a valid email or 10-digit mobile number.' });
    }

    const isEmail = rawStr.includes('@');
    let lookupColumn = null;
    let lookupValue = null;

    if (isEmail) {
      lookupValue = normalizeEmail(rawStr);
      if (!lookupValue) {
        return res.status(400).json({ error: 'Enter a valid email or 10-digit mobile number.' });
      }
      lookupColumn = 'email';
    } else {
      lookupValue = normalizePhone(rawStr);
      if (!lookupValue) {
        return res.status(400).json({ error: 'Enter a valid email or 10-digit mobile number.' });
      }
      lookupColumn = 'phone';
    }

    if (typeof password !== 'string' || !password) {
      return res.status(401).json({ error: 'Invalid email, mobile number, or password.' });
    }

    const { rows } = await query(
      `SELECT id, full_name, email, phone, password_hash, city, area, pincode, is_active, must_change_password
       FROM customer_accounts
       WHERE ${lookupColumn} = $1`,
      [lookupValue]
    );
    const account = rows[0];
    if (!account) {
      return res.status(401).json({ error: 'Invalid email, mobile number, or password.' });
    }

    const passwordOk = await bcrypt.compare(password, account.password_hash);
    if (!passwordOk || account.is_active !== true) {
      return res.status(401).json({ error: 'Invalid email, mobile number, or password.' });
    }

    await query(
      `UPDATE customer_accounts SET last_login_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [account.id]
    ).catch(() => {});

    const borrower = sanitizeBorrower(account);
    const token = signGlobalCustomerToken(borrower);
    return res.json({
      token,
      mustChangePassword: Boolean(account.must_change_password),
      borrower,
    });
  } catch (err) {
    return sendServerError(res, err, 'borrowerAuth.login');
  }
});

// POST /api/borrower-auth/change-password
router.post('/change-password', requireGlobalCustomerAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters' });
    }

    const existingRes = await query(
      `SELECT id, password_hash, must_change_password
       FROM customer_accounts
       WHERE id = $1 AND is_active = true`,
      [req.borrowerAccount.id]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Borrower account not found or inactive' });
    }

    if (!existing.must_change_password) {
      if (typeof currentPassword !== 'string' || !currentPassword) {
        return res.status(400).json({ error: 'Current password is required.' });
      }
      const match = await bcrypt.compare(currentPassword, existing.password_hash);
      if (!match) {
        return res.status(401).json({ error: 'Current password is incorrect.' });
      }
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const { rows } = await query(
      `UPDATE customer_accounts
       SET password_hash = $1,
           must_change_password = FALSE,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND is_active = true
       RETURNING id, full_name, email, phone, city, area, pincode, must_change_password`,
      [passwordHash, req.borrowerAccount.id]
    );
    const updated = rows[0];
    if (!updated) {
      return res.status(404).json({ error: 'Borrower account not found or inactive' });
    }

    const borrower = sanitizeBorrower(updated);
    const token = signGlobalCustomerToken(borrower);
    return res.json({ token, mustChangePassword: false, borrower });
  } catch (err) {
    return sendServerError(res, err, 'borrowerAuth.changePassword');
  }
});

// GET /api/borrower-auth/me
router.get('/me', requireGlobalCustomerAuth, (req, res) => {
  return res.json({
    borrower: req.borrowerAccount,
    mustChangePassword: Boolean(req.borrowerAccount?.must_change_password),
  });
});

// PATCH /api/borrower-auth/me (strict allow-list; protected login/system fields ignored)
router.patch('/me', requireGlobalCustomerAuth, async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const hasName = Object.prototype.hasOwnProperty.call(body, 'full_name')
      || Object.prototype.hasOwnProperty.call(body, 'name');
    const hasCity = Object.prototype.hasOwnProperty.call(body, 'city');
    const hasArea = Object.prototype.hasOwnProperty.call(body, 'area');
    const hasPincode = Object.prototype.hasOwnProperty.call(body, 'pincode');

    if (!hasName && !hasCity && !hasArea && !hasPincode) {
      return res.status(400).json({ error: 'No editable profile fields provided.' });
    }

    const fields = {};
    let nextName = req.borrowerAccount.full_name;
    let nextCity = req.borrowerAccount.city ?? null;
    let nextArea = req.borrowerAccount.area ?? null;
    let nextPincode = req.borrowerAccount.pincode ?? null;

    if (hasName) {
      const rawName = Object.prototype.hasOwnProperty.call(body, 'full_name')
        ? body.full_name
        : body.name;
      const cleanName = typeof rawName === 'string' ? rawName.trim() : '';
      if (!cleanName || cleanName.length < 2) {
        fields.full_name = 'Full name must be at least 2 characters.';
      } else if (cleanName.length > 120) {
        fields.full_name = 'Full name must be 120 characters or fewer.';
      } else {
        nextName = cleanName;
      }
    }

    if (hasCity) {
      if (body.city === null || body.city === '') {
        nextCity = null;
      } else if (typeof body.city !== 'string') {
        fields.city = 'City must be valid text.';
      } else {
        const cleanCity = body.city.trim();
        if (cleanCity.length > 80) {
          fields.city = 'City must be 80 characters or fewer.';
        } else {
          nextCity = cleanCity || null;
        }
      }
    }

    if (hasArea) {
      if (body.area === null || body.area === '') {
        nextArea = null;
      } else if (typeof body.area !== 'string') {
        fields.area = 'Area / locality must be valid text.';
      } else {
        const cleanArea = body.area.trim();
        if (cleanArea.length > 120) {
          fields.area = 'Area / locality must be 120 characters or fewer.';
        } else {
          nextArea = cleanArea || null;
        }
      }
    }

    if (hasPincode) {
      if (body.pincode === null || body.pincode === '') {
        nextPincode = null;
      } else if (typeof body.pincode !== 'string' && typeof body.pincode !== 'number') {
        fields.pincode = 'Enter a valid 6-digit pincode.';
      } else {
        const cleanPin = String(body.pincode).trim();
        if (!cleanPin) {
          nextPincode = null;
        } else if (!/^\d{6}$/.test(cleanPin)) {
          fields.pincode = 'Enter a valid 6-digit pincode.';
        } else {
          nextPincode = cleanPin;
        }
      }
    }

    if (Object.keys(fields).length > 0) {
      const firstMsg = Object.values(fields)[0];
      return res.status(400).json({ error: firstMsg, fields });
    }

    // Derive identity strictly from verified JWT (req.borrowerAccount.id).
    const { rows } = await query(
      `UPDATE customer_accounts
       SET full_name = $1,
           city = $2,
           area = $3,
           pincode = $4,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $5 AND is_active = true
       RETURNING id, full_name, email, phone, city, area, pincode, must_change_password`,
      [nextName, nextCity, nextArea, nextPincode, req.borrowerAccount.id]
    );
    const updated = rows[0];
    if (!updated) {
      return res.status(404).json({ error: 'Borrower account not found or inactive' });
    }

    const borrower = sanitizeBorrower(updated);
    return res.json({
      borrower,
      mustChangePassword: Boolean(updated.must_change_password),
    });
  } catch (err) {
    return sendServerError(res, err, 'borrowerAuth.updateProfile');
  }
});

export default router;
