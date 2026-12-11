import express from 'express';
import { query } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

router.get('/portfolio', authenticateToken, async (req, res) => {
  try {
    const byStatus = await query(`
      SELECT status,
             COUNT(*)::int AS count,
             COALESCE(SUM(principal_amount - principal_paid), 0)::numeric AS principal_outstanding,
             COALESCE(SUM(total_interest - interest_paid), 0)::numeric AS interest_outstanding
      FROM loans
      GROUP BY status
    `);

    const byMode = await query(`
      SELECT payment_mode,
             COUNT(*)::int AS count,
             COALESCE(SUM(amount), 0)::numeric AS total_amount
      FROM payments
      GROUP BY payment_mode
    `);

    const overdueDetails = await query(`
      SELECT l.loan_number, l.next_due_date, l.emi_amount,
             (l.principal_amount - l.principal_paid) AS principal_outstanding,
             (l.total_interest - l.interest_paid) AS interest_outstanding,
             c.full_name, c.tamil_name, c.phone, c.city
      FROM loans l
      JOIN customers c ON c.id = l.customer_id
      WHERE l.status = 'overdue'
      ORDER BY l.next_due_date ASC
    `);

    res.json({
      by_status: byStatus.rows,
      by_payment_mode: byMode.rows,
      overdue_accounts: overdueDetails.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/export-csv', authenticateToken, async (req, res) => {
  try {
    const { rows } = await query(`
      SELECT l.loan_number, c.full_name, c.phone, l.loan_type,
             l.principal_amount, l.principal_paid,
             (l.principal_amount - l.principal_paid) AS principal_outstanding,
             l.total_interest, l.interest_paid,
             (l.total_interest - l.interest_paid) AS interest_outstanding,
             l.interest_rate, l.rate_period, l.status, l.next_due_date
      FROM loans l
      JOIN customers c ON c.id = l.customer_id
      ORDER BY l.id ASC
    `);

    const headers = [
      'Loan Number',
      'Customer',
      'Phone',
      'Loan Type',
      'Principal',
      'Principal Paid',
      'Principal Outstanding',
      'Total Interest',
      'Interest Paid',
      'Interest Outstanding',
      'Rate',
      'Period',
      'Status',
      'Next Due Date',
    ];

    const csvLines = [headers.join(',')];
    for (const r of rows) {
      csvLines.push(
        [
          r.loan_number,
          `"${(r.full_name || '').replace(/"/g, '""')}"`,
          r.phone,
          `"${(r.loan_type || '').replace(/"/g, '""')}"`,
          r.principal_amount,
          r.principal_paid,
          r.principal_outstanding,
          r.total_interest,
          r.interest_paid,
          r.interest_outstanding,
          r.interest_rate,
          r.rate_period,
          r.status,
          r.next_due_date || '',
        ].join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="financepro-loan-ledger.csv"');
    res.send(csvLines.join('\n'));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
