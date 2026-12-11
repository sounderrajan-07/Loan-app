import express from 'express';
import { query } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { calculateLoanSchedule } from '../utils/loanMath.js';

const router = express.Router();

router.post('/preview', authenticateToken, (req, res) => {
  try {
    const {
      principal_amount,
      interest_rate,
      rate_period = 'annual',
      interest_type = 'reducing',
      tenure_months,
      disbursement_date,
    } = req.body;

    if (!principal_amount || !tenure_months) {
      return res.status(400).json({ error: 'Principal and tenure are required' });
    }

    const result = calculateLoanSchedule({
      principal: principal_amount,
      interestRate: interest_rate || 0,
      ratePeriod: rate_period,
      interestType: interest_type,
      tenureMonths: tenure_months,
      disbursementDate: disbursement_date,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/', authenticateToken, async (req, res) => {
  try {
    const { status, search } = req.query;
    const conditions = [];
    const params = [];

    if (status && status !== 'all') {
      params.push(status);
      conditions.push(`l.status = $${params.length}`);
    }
    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      conditions.push(
        `(l.loan_number ILIKE $${params.length} OR c.full_name ILIKE $${params.length} OR c.tamil_name ILIKE $${params.length} OR c.phone ILIKE $${params.length})`
      );
    }

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const { rows } = await query(
      `SELECT l.*,
              c.full_name AS customer_name,
              c.tamil_name AS customer_tamil_name,
              c.phone AS customer_phone,
              c.preferred_language,
              (l.principal_amount - l.principal_paid) AS principal_outstanding,
              (l.total_interest - l.interest_paid) AS interest_outstanding,
              ((l.principal_amount - l.principal_paid) + (l.total_interest - l.interest_paid)) AS total_outstanding
       FROM loans l
       JOIN customers c ON c.id = l.customer_id
       ${where}
       ORDER BY l.id DESC`,
      params
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const loanRes = await query(
      `SELECT l.*,
              c.full_name AS customer_name,
              c.tamil_name AS customer_tamil_name,
              c.phone AS customer_phone,
              c.whatsapp_number,
              c.city,
              c.preferred_language,
              (l.principal_amount - l.principal_paid) AS principal_outstanding,
              (l.total_interest - l.interest_paid) AS interest_outstanding,
              ((l.principal_amount - l.principal_paid) + (l.total_interest - l.interest_paid)) AS total_outstanding
       FROM loans l
       JOIN customers c ON c.id = l.customer_id
       WHERE l.id = $1`,
      [id]
    );
    if (!loanRes.rows[0]) return res.status(404).json({ error: 'Loan not found' });

    const scheduleRes = await query(
      'SELECT * FROM repayment_schedule WHERE loan_id = $1 ORDER BY installment_no ASC',
      [id]
    );
    const paymentsRes = await query(
      'SELECT * FROM payments WHERE loan_id = $1 ORDER BY payment_date DESC, id DESC',
      [id]
    );
    const commsRes = await query(
      'SELECT * FROM communications WHERE loan_id = $1 ORDER BY created_at DESC',
      [id]
    );

    res.json({
      loan: loanRes.rows[0],
      schedule: scheduleRes.rows,
      payments: paymentsRes.rows,
      communications: commsRes.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', authenticateToken, async (req, res) => {
  try {
    const {
      customer_id,
      loan_type = 'Business Working Capital',
      principal_amount,
      interest_rate,
      rate_period = 'annual',
      interest_type = 'reducing',
      tenure_months,
      disbursement_date,
      collateral_note = '',
    } = req.body;

    if (!customer_id || !principal_amount || !tenure_months) {
      return res.status(400).json({ error: 'Customer, principal amount, and tenure are required' });
    }

    const disbDate = disbursement_date || new Date().toISOString().slice(0, 10);
    const calc = calculateLoanSchedule({
      principal: principal_amount,
      interestRate: interest_rate || 0,
      ratePeriod: rate_period,
      interestType: interest_type,
      tenureMonths: tenure_months,
      disbursementDate: disbDate,
    });

    const loanNumber = 'LN-2026-' + Math.floor(100 + Math.random() * 899);
    const firstDueDate = calc.schedule[0]?.due_date || disbDate;

    const loanRes = await query(
      `INSERT INTO loans
       (loan_number, customer_id, loan_type, principal_amount, interest_rate, rate_period, interest_type, tenure_months, emi_amount, total_interest, disbursement_date, next_due_date, status, collateral_note, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'active',$13,$14)
       RETURNING *`,
      [
        loanNumber,
        customer_id,
        loan_type,
        principal_amount,
        interest_rate || 0,
        rate_period,
        interest_type,
        tenure_months,
        calc.emi_amount,
        calc.total_interest,
        disbDate,
        firstDueDate,
        collateral_note,
        req.user.id,
      ]
    );

    const loan = loanRes.rows[0];

    for (const row of calc.schedule) {
      await query(
        `INSERT INTO repayment_schedule
         (loan_id, installment_no, due_date, principal_due, interest_due, total_due, status)
         VALUES ($1,$2,$3,$4,$5,$6,'upcoming')`,
        [loan.id, row.installment_no, row.due_date, row.principal_due, row.interest_due, row.total_due]
      );
    }

    res.status(201).json({ loan, schedule: calc.schedule });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
