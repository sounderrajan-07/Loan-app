import express from 'express';
import { query, getDbEngine } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

router.get('/summary', authenticateToken, async (req, res) => {
  try {
    const loansRes = await query(`
      SELECT
        COUNT(*)::int AS total_loans,
        COALESCE(SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END), 0)::int AS active_loans,
        COALESCE(SUM(CASE WHEN status = 'overdue' THEN 1 ELSE 0 END), 0)::int AS overdue_loans,
        COALESCE(SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END), 0)::int AS closed_loans,
        COALESCE(SUM(principal_amount), 0)::numeric AS total_disbursed,
        COALESCE(SUM(CASE WHEN status != 'closed' THEN principal_amount - principal_paid ELSE 0 END), 0)::numeric AS principal_outstanding,
        COALESCE(SUM(CASE WHEN status != 'closed' THEN total_interest - interest_paid ELSE 0 END), 0)::numeric AS interest_outstanding,
        COALESCE(SUM(principal_paid), 0)::numeric AS total_principal_collected,
        COALESCE(SUM(interest_paid), 0)::numeric AS total_interest_collected
      FROM loans
    `);

    const customersRes = await query(`
      SELECT COUNT(*)::int AS total_customers,
             COALESCE(SUM(CASE WHEN kyc_verified = true THEN 1 ELSE 0 END), 0)::int AS kyc_verified_count
      FROM customers
    `);

    const overdueScheduleRes = await query(`
      SELECT COALESCE(SUM(total_due - principal_paid - interest_paid), 0)::numeric AS overdue_amount,
             COUNT(*)::int AS overdue_installments
      FROM repayment_schedule
      WHERE status = 'overdue'
    `);

    const upcomingDueRes = await query(`
      SELECT rs.id, rs.loan_id, rs.installment_no, rs.due_date, rs.principal_due, rs.interest_due, rs.total_due, rs.status,
             l.loan_number, c.id AS customer_id, c.full_name, c.tamil_name, c.phone, c.preferred_language
      FROM repayment_schedule rs
      JOIN loans l ON l.id = rs.loan_id
      JOIN customers c ON c.id = l.customer_id
      WHERE rs.status IN ('overdue', 'upcoming', 'partially_paid')
      ORDER BY CASE WHEN rs.status = 'overdue' THEN 0 ELSE 1 END, rs.due_date ASC
      LIMIT 6
    `);

    const recentPaymentsRes = await query(`
      SELECT p.*, l.loan_number, c.full_name, c.tamil_name
      FROM payments p
      JOIN loans l ON l.id = p.loan_id
      JOIN customers c ON c.id = p.customer_id
      ORDER BY p.payment_date DESC, p.id DESC
      LIMIT 5
    `);

    const ptpRes = await query(`
      SELECT ptp.*, l.loan_number, c.full_name, c.tamil_name, c.phone
      FROM promise_to_pay ptp
      JOIN loans l ON l.id = ptp.loan_id
      JOIN customers c ON c.id = ptp.customer_id
      WHERE ptp.status = 'pending'
      ORDER BY ptp.promised_date ASC
      LIMIT 5
    `);

    const stats = loansRes.rows[0];
    const principalOut = Number(stats.principal_outstanding);
    const interestOut = Number(stats.interest_outstanding);

    res.json({
      kpis: {
        total_loans: stats.total_loans,
        active_loans: stats.active_loans,
        overdue_loans: stats.overdue_loans,
        closed_loans: stats.closed_loans,
        total_disbursed: Number(stats.total_disbursed),
        principal_outstanding: principalOut,
        interest_outstanding: interestOut,
        total_outstanding: +(principalOut + interestOut).toFixed(2),
        total_collected: +(
          Number(stats.total_principal_collected) + Number(stats.total_interest_collected)
        ).toFixed(2),
        overdue_amount: Number(overdueScheduleRes.rows[0].overdue_amount),
        overdue_installments: overdueScheduleRes.rows[0].overdue_installments,
        total_customers: customersRes.rows[0].total_customers,
        kyc_verified_count: customersRes.rows[0].kyc_verified_count,
      },
      upcoming_dues: upcomingDueRes.rows,
      recent_payments: recentPaymentsRes.rows,
      pending_promises: ptpRes.rows,
      dbEngine: getDbEngine(),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
