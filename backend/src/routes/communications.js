import express from 'express';
import { query } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { generateBilingualReminder } from '../utils/loanMath.js';

const router = express.Router();

router.get('/', authenticateToken, async (req, res) => {
  try {
    const commsRes = await query(`
      SELECT cm.*, c.full_name AS customer_name, c.tamil_name AS customer_tamil_name, c.phone, c.whatsapp_number, l.loan_number
      FROM communications cm
      JOIN customers c ON c.id = cm.customer_id
      LEFT JOIN loans l ON l.id = cm.loan_id
      ORDER BY cm.created_at DESC, cm.id DESC
    `);

    const promisesRes = await query(`
      SELECT ptp.*, c.full_name AS customer_name, c.tamil_name AS customer_tamil_name, c.phone, l.loan_number
      FROM promise_to_pay ptp
      JOIN customers c ON c.id = ptp.customer_id
      JOIN loans l ON l.id = ptp.loan_id
      ORDER BY CASE WHEN ptp.status = 'pending' THEN 0 ELSE 1 END, ptp.promised_date ASC
    `);

    res.json({
      communications: commsRes.rows,
      promises: promisesRes.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/generate', authenticateToken, async (req, res) => {
  try {
    const { loan_id, tone = 'polite', language = 'bilingual' } = req.body;
    const loanRes = await query(
      `SELECT l.*, c.full_name, c.tamil_name, c.phone, c.whatsapp_number
       FROM loans l JOIN customers c ON c.id = l.customer_id
       WHERE l.id = $1`,
      [loan_id]
    );
    const loan = loanRes.rows[0];
    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    const nextRowRes = await query(
      `SELECT * FROM repayment_schedule
       WHERE loan_id = $1 AND status != 'paid'
       ORDER BY installment_no ASC LIMIT 1`,
      [loan_id]
    );

    const row = nextRowRes.rows[0];
    const principalDue = row
      ? Math.max(0, Number(row.principal_due) - Number(row.principal_paid))
      : Math.max(0, Number(loan.principal_amount) - Number(loan.principal_paid));
    const interestDue = row
      ? Math.max(0, Number(row.interest_due) - Number(row.interest_paid))
      : Math.max(0, Number(loan.total_interest) - Number(loan.interest_paid));
    const totalDue = +(principalDue + interestDue).toFixed(2);
    const dueDate = row ? String(row.due_date).slice(0, 10) : String(loan.next_due_date || 'Immediate');

    const message = generateBilingualReminder({
      customerName: loan.full_name,
      tamilName: loan.tamil_name,
      loanNumber: loan.loan_number,
      principalDue,
      interestDue,
      totalDue,
      dueDate,
      tone,
      language,
    });

    const cleanPhone = (loan.whatsapp_number || loan.phone || '').replace(/\D/g, '');
    const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

    res.json({
      message,
      whatsapp_url: `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`,
      breakdown: { principalDue, interestDue, totalDue, dueDate },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', authenticateToken, async (req, res) => {
  try {
    const {
      customer_id,
      loan_id,
      channel = 'WhatsApp',
      direction = 'outbound',
      language = 'bilingual',
      tone = 'polite',
      message_text,
      outcome = 'Sent',
      promised_amount,
      promised_date,
    } = req.body;

    if (!customer_id || !message_text) {
      return res.status(400).json({ error: 'customer_id and message_text are required' });
    }

    const cmRes = await query(
      `INSERT INTO communications
       (customer_id, loan_id, channel, direction, language, tone, message_text, outcome, staff_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [
        customer_id,
        loan_id || null,
        channel,
        direction,
        language,
        tone,
        message_text,
        outcome,
        req.user.name || 'Staff',
      ]
    );

    let promise = null;
    if (outcome === 'Promise to Pay' && loan_id && promised_amount && promised_date) {
      const ptpRes = await query(
        `INSERT INTO promise_to_pay (customer_id, loan_id, promised_amount, promised_date, status, notes)
         VALUES ($1,$2,$3,$4,'pending',$5) RETURNING *`,
        [customer_id, loan_id, promised_amount, promised_date, message_text.slice(0, 180)]
      );
      promise = ptpRes.rows[0];
    }

    res.status(201).json({ communication: cmRes.rows[0], promise });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/promises/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const { rows } = await query(
      'UPDATE promise_to_pay SET status = $1 WHERE id = $2 RETURNING *',
      [status, id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Promise record not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
