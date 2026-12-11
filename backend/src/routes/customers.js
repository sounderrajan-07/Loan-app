import express from 'express';
import { query } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

router.get('/', authenticateToken, async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    let sql = `
      SELECT c.*,
        COUNT(l.id)::int AS loan_count,
        COALESCE(SUM(CASE WHEN l.status != 'closed' THEN l.principal_amount - l.principal_paid ELSE 0 END), 0)::numeric AS principal_outstanding,
        COALESCE(SUM(CASE WHEN l.status != 'closed' THEN l.total_interest - l.interest_paid ELSE 0 END), 0)::numeric AS interest_outstanding
      FROM customers c
      LEFT JOIN loans l ON l.customer_id = c.id
    `;
    const params = [];
    if (search) {
      params.push(`%${search}%`);
      sql += ` WHERE c.full_name ILIKE $1 OR c.tamil_name ILIKE $1 OR c.phone ILIKE $1 OR c.customer_code ILIKE $1 OR c.city ILIKE $1`;
    }
    sql += ` GROUP BY c.id ORDER BY c.id DESC`;

    const { rows } = await query(sql, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const custRes = await query('SELECT * FROM customers WHERE id = $1', [id]);
    if (!custRes.rows[0]) return res.status(404).json({ error: 'Customer not found' });

    const loansRes = await query('SELECT * FROM loans WHERE customer_id = $1 ORDER BY id DESC', [id]);
    const paymentsRes = await query(
      `SELECT p.*, l.loan_number FROM payments p JOIN loans l ON l.id = p.loan_id WHERE p.customer_id = $1 ORDER BY p.payment_date DESC`,
      [id]
    );
    const commsRes = await query(
      `SELECT cm.*, l.loan_number FROM communications cm LEFT JOIN loans l ON l.id = cm.loan_id WHERE cm.customer_id = $1 ORDER BY cm.created_at DESC`,
      [id]
    );
    const ptpRes = await query(
      `SELECT ptp.*, l.loan_number FROM promise_to_pay ptp JOIN loans l ON l.id = ptp.loan_id WHERE ptp.customer_id = $1 ORDER BY ptp.promised_date DESC`,
      [id]
    );

    res.json({
      customer: custRes.rows[0],
      loans: loansRes.rows,
      payments: paymentsRes.rows,
      communications: commsRes.rows,
      promises: ptpRes.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', authenticateToken, async (req, res) => {
  try {
    const {
      full_name,
      tamil_name,
      phone,
      whatsapp_number,
      email,
      address,
      city = 'Chennai',
      kyc_type = 'Aadhaar',
      kyc_number,
      kyc_verified = false,
      preferred_language = 'ta',
      notes,
    } = req.body;

    if (!full_name || !phone) {
      return res.status(400).json({ error: 'Full name and phone number are required' });
    }

    const code = 'FP-CUST-' + Math.floor(100 + Math.random() * 899);
    const { rows } = await query(
      `INSERT INTO customers
       (customer_code, full_name, tamil_name, phone, whatsapp_number, email, address, city, kyc_type, kyc_number, kyc_verified, preferred_language, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING *`,
      [
        code,
        full_name,
        tamil_name || full_name,
        phone,
        whatsapp_number || phone,
        email || '',
        address || '',
        city,
        kyc_type,
        kyc_number || '',
        Boolean(kyc_verified),
        preferred_language,
        notes || '',
      ]
    );

    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { kyc_verified, trust_score, preferred_language, notes } = req.body;
    const { rows } = await query(
      `UPDATE customers
       SET kyc_verified = COALESCE($1, kyc_verified),
           trust_score = COALESCE($2, trust_score),
           preferred_language = COALESCE($3, preferred_language),
           notes = COALESCE($4, notes)
       WHERE id = $5 RETURNING *`,
      [kyc_verified, trust_score, preferred_language, notes, id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Customer not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
