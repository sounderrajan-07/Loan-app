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
    email: row.email,
    phone: row.phone,
    city: row.city ?? null,
    area: row.area ?? null,
    pincode: row.pincode ?? null,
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
      `SELECT id, full_name, email, phone, password_hash, city, area, pincode, is_active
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

    const borrower = sanitizeBorrower(account);
    const token = signGlobalCustomerToken(borrower);
    return res.json({ token, borrower });
  } catch (err) {
    return sendServerError(res, err, 'borrowerAuth.login');
  }
});

// GET /api/borrower-auth/me
router.get('/me', requireGlobalCustomerAuth, (req, res) => {
  return res.json({ borrower: req.borrowerAccount });
});

export default router;
