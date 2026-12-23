import express from 'express';
import { query, getDbEngine } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission, buildScopeFilter } from '../middleware/authz.js';
import { sendServerError } from '../utils/httpErrors.js';
import { isPerfEnabled } from '../utils/perf.js';

const router = express.Router();

router.get('/summary', authenticateToken, requirePermission('dashboard', 'view'), async (req, res) => {
  try {
    const dbT0 = performance.now();
    const loanScope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 1,
    });

    const loansRes = await query(
      `SELECT
        COUNT(*)::int AS total_loans,
        COALESCE(SUM(CASE WHEN l.status = 'active' THEN 1 ELSE 0 END), 0)::int AS active_loans,
        COALESCE(SUM(CASE WHEN l.status = 'overdue' THEN 1 ELSE 0 END), 0)::int AS overdue_loans,
        COALESCE(SUM(CASE WHEN l.status = 'closed' THEN 1 ELSE 0 END), 0)::int AS closed_loans,
        COALESCE(SUM(l.principal_amount), 0)::numeric AS total_disbursed,
        COALESCE(SUM(CASE WHEN l.status != 'closed' THEN l.principal_amount - l.principal_paid ELSE 0 END), 0)::numeric AS principal_outstanding,
        COALESCE(SUM(CASE WHEN l.status != 'closed' THEN l.total_interest - l.interest_paid ELSE 0 END), 0)::numeric AS interest_outstanding,
        COALESCE(SUM(l.principal_paid), 0)::numeric AS total_principal_collected,
        COALESCE(SUM(l.interest_paid), 0)::numeric AS total_interest_collected
      FROM loans l
      WHERE ${loanScope.clause}`,
      loanScope.params
    );

    const custScope = buildScopeFilter({
      auth: req.auth,
      alias: 'c',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 1,
    });

    const customersRes = await query(
      `SELECT COUNT(*)::int AS total_customers,
              COALESCE(SUM(CASE WHEN c.kyc_verified = true THEN 1 ELSE 0 END), 0)::int AS kyc_verified_count
       FROM customers c
       WHERE ${custScope.clause}`,
      custScope.params
    );

    const overdueScheduleRes = await query(
      `SELECT COALESCE(SUM(rs.total_due - rs.principal_paid - rs.interest_paid), 0)::numeric AS overdue_amount,
              COUNT(*)::int AS overdue_installments
       FROM repayment_schedule rs
       JOIN loans l ON l.id = rs.loan_id AND l.organization_id = rs.organization_id
       WHERE rs.status = 'overdue' AND ${loanScope.clause}`,
      loanScope.params
    );

    const upcomingDueRes = await query(
      `SELECT rs.id, rs.loan_id, rs.installment_no, rs.due_date, rs.principal_due, rs.interest_due, rs.total_due, rs.status,
              l.loan_number, c.id AS customer_id, c.full_name, c.tamil_name, c.phone, c.preferred_language
       FROM repayment_schedule rs
       JOIN loans l ON l.id = rs.loan_id AND l.organization_id = rs.organization_id
       JOIN customers c ON c.id = l.customer_id AND c.organization_id = l.organization_id
       WHERE rs.status IN ('overdue', 'upcoming', 'partially_paid') AND ${loanScope.clause}
       ORDER BY CASE WHEN rs.status = 'overdue' THEN 0 ELSE 1 END, rs.due_date ASC
       LIMIT 6`,
      loanScope.params
    );

    const recentPaymentsRes = await query(
      `SELECT p.*, l.loan_number, c.full_name, c.tamil_name
       FROM payments p
       JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
       JOIN customers c ON c.id = p.customer_id AND c.organization_id = p.organization_id
       WHERE ${loanScope.clause} AND p.status = 'completed'
       ORDER BY p.payment_date DESC, p.id DESC
       LIMIT 5`,
      loanScope.params
    );

    const ptpRes = await query(
      `SELECT ptp.*, l.loan_number, c.full_name, c.tamil_name, c.phone
       FROM promise_to_pay ptp
       JOIN loans l ON l.id = ptp.loan_id AND l.organization_id = ptp.organization_id
       JOIN customers c ON c.id = ptp.customer_id AND c.organization_id = ptp.organization_id
       WHERE ptp.status = 'pending' AND ${loanScope.clause}
       ORDER BY ptp.promised_date ASC
       LIMIT 5`,
      loanScope.params
    );

    const stats = loansRes.rows[0];
    if (isPerfEnabled()) {
      console.log(`[perf] dashboard.summary db=${(performance.now() - dbT0).toFixed(1)}ms`);
    }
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
    return sendServerError(res, err, 'dashboard');
  }
});

export default router;
