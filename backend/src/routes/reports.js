import express from 'express';
import { query } from '../db/index.js';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission, buildScopeFilter } from '../middleware/authz.js';
import { writeAuditLog } from '../utils/audit.js';
import { toPaise, fromPaise, toIsoDate, calculateOverduePenaltyPaise } from '../utils/loanMath.js';
import { buildLoanLedgerWorkbook, DEFAULT_XLSX_ROW_CAP, getKolkataTodayDate } from '../utils/xlsxLedger.js';
import { renderCollectionsReportPdfBuffer } from '../utils/reportRenderer.js';
import { sendServerError } from '../utils/httpErrors.js';
import {
  validateQueryKeys,
  validateDateQuery,
  validateDateRange,
  validatePositiveInt,
  validateModeQuery,
  sendValidationError,
} from '../utils/validation.js';

const router = express.Router();

function makeValidationError(errors) {
  const err = new Error('Invalid request parameters');
  err.status = 400;
  err.validationErrors = errors;
  return err;
}

function handleReportError(res, err, context) {
  if (err && err.validationErrors) {
    return res.status(err.status || 400).json({
      success: false,
      error: err.message || 'Invalid request parameters',
      errors: err.validationErrors,
    });
  }
  return sendServerError(res, err, context);
}

async function fetchCollectionsRows(req) {
  const loanScope = buildScopeFilter({
    auth: req.auth,
    alias: 'l',
    userColumn: 'created_by',
    assigneeColumn: 'assigned_to',
    branchColumn: 'branch_id',
    startIndex: 1,
  });

  const keyErrors = validateQueryKeys(req.query, ['from_date', 'to_date', 'agent_id', 'mode']);
  if (keyErrors) throw makeValidationError(keyErrors);
  const fromRes = validateDateQuery(req.query.from_date, 'from_date');
  const toRes = validateDateQuery(req.query.to_date, 'to_date');
  const agentRes = validatePositiveInt(req.query.agent_id, 'agent_id');
  const modeRes = validateModeQuery(req.query.mode);
  const filterErrors = {};
  if (fromRes.error) filterErrors.from_date = fromRes.error;
  if (toRes.error) filterErrors.to_date = toRes.error;
  if (agentRes.error) filterErrors.agent_id = agentRes.error;
  if (modeRes.error) filterErrors.mode = modeRes.error;
  if (!Object.keys(filterErrors).length) {
    const rangeErr = validateDateRange(fromRes.value, toRes.value);
    if (rangeErr) filterErrors[rangeErr.field] = rangeErr.error;
  }
  if (Object.keys(filterErrors).length) throw makeValidationError(filterErrors);

  const params = [...loanScope.params];
  let extraWhere = '';

  const fromDate = fromRes.value;
  const toDate = toRes.value;
  const agentId = agentRes.value;
  const mode = modeRes.value;

  if (fromDate) {
    params.push(fromDate);
    extraWhere += ` AND p.payment_date >= $${params.length}`;
  }
  if (toDate) {
    params.push(toDate);
    extraWhere += ` AND p.payment_date <= $${params.length}`;
  }
  if (agentId) {
    params.push(agentId);
    extraWhere += ` AND p.recorded_by = $${params.length}`;
  }
  if (mode && mode !== 'all') {
    if (mode === 'bank') {
      extraWhere += ` AND LOWER(p.payment_mode) IN ('neft', 'imps', 'cheque', 'bank', 'rtgs')`;
    } else {
      params.push(mode);
      extraWhere += ` AND LOWER(p.payment_mode) = $${params.length}`;
    }
  }

  const { rows } = await query(
    `SELECT p.id, p.receipt_number, p.loan_id, p.customer_id, p.amount,
            p.allocation_penalty, p.allocation_interest, p.allocation_principal,
            p.principal_component, p.interest_component,
            p.payment_mode, p.reference_no, p.payment_date, p.status,
            p.reversal_reason, p.recorded_by,
            l.loan_number,
            c.full_name AS customer_name, c.tamil_name AS customer_tamil_name, c.phone,
            u.name AS agent_name
     FROM payments p
     JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
     JOIN customers c ON c.id = p.customer_id AND c.organization_id = p.organization_id
     LEFT JOIN users u ON u.id = p.recorded_by
     WHERE ${loanScope.clause}${extraWhere}
     ORDER BY p.payment_date DESC, p.id DESC`,
    params
  );

  return { rows, fromDate, toDate };
}

router.get('/collections', authenticateToken, requirePermission('reports', 'view'), async (req, res) => {
  try {
    const { rows } = await fetchCollectionsRows(req);

    let totalCollectedP = 0;
    let totalReversedP = 0;
    let completedCount = 0;
    let reversedCount = 0;
    let cashP = 0;
    let upiP = 0;
    let bankP = 0;
    let otherP = 0;

    for (const r of rows) {
      const amtP = toPaise(r.amount);
      if (r.status === 'reversed') {
        totalReversedP += amtP;
        reversedCount += 1;
      } else {
        totalCollectedP += amtP;
        completedCount += 1;
        const m = String(r.payment_mode || '').trim().toLowerCase();
        if (m === 'cash') cashP += amtP;
        else if (m === 'upi') upiP += amtP;
        else if (['neft', 'imps', 'cheque', 'bank', 'rtgs'].includes(m)) bankP += amtP;
        else otherP += amtP;
      }
    }

    return res.json({
      summary: {
        total_collected: fromPaise(totalCollectedP),
        total_reversed: fromPaise(totalReversedP),
        completed_count: completedCount,
        reversed_count: reversedCount,
      },
      by_mode: {
        cash: fromPaise(cashP),
        upi: fromPaise(upiP),
        bank: fromPaise(bankP),
        other: fromPaise(otherP),
      },
      rows,
    });
  } catch (err) {
    return handleReportError(res, err, 'GET /api/reports/collections');
  }
});

router.get('/collections.pdf', authenticateToken, requirePermission('reports', 'export'), async (req, res) => {
  try {
    const [{ rows, fromDate, toDate }, orgRes] = await Promise.all([
      fetchCollectionsRows(req),
      query(`SELECT name FROM organizations WHERE id = $1`, [req.auth.organizationId]),
    ]);

    const orgName = orgRes.rows[0]?.name || 'FinancePro';
    const { iso } = getKolkataTodayDate();
    const dateRangeLabel = `${fromDate || 'Start'} to ${toDate || 'Today'}`;

    const pdfBuffer = await renderCollectionsReportPdfBuffer({
      orgName,
      dateRangeLabel,
      rows,
    });

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'report.exported',
      resourceType: 'report',
      resourceId: 'collections-pdf',
      afterState: { format: 'pdf', rowCount: rows.length, recordScope: req.auth.recordScope },
      req,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="financepro-collections-report-${iso}.pdf"`);
    return res.send(pdfBuffer);
  } catch (err) {
    return handleReportError(res, err, 'GET /api/reports/collections.pdf');
  }
});

router.get('/overdue', authenticateToken, requirePermission('reports', 'view'), async (req, res) => {
  try {
    const loanScope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 1,
    });

    const keyErrors = validateQueryKeys(req.query, ['as_of_date', 'agent_id']);
    if (keyErrors) return sendValidationError(res, keyErrors);
    const asOfRes = validateDateQuery(req.query.as_of_date, 'as_of_date');
    const agentRes = validatePositiveInt(req.query.agent_id, 'agent_id');
    const filterErrors = {};
    if (asOfRes.error) filterErrors.as_of_date = asOfRes.error;
    if (agentRes.error) filterErrors.agent_id = agentRes.error;
    if (Object.keys(filterErrors).length) return sendValidationError(res, filterErrors);

    const asOfDateStr = asOfRes.value || toIsoDate(new Date());
    const asOfMs = Date.parse(`${asOfDateStr}T00:00:00Z`);
    const agentId = agentRes.value;

    const params = [...loanScope.params];
    let agentClause = '';
    if (agentId) {
      params.push(agentId);
      agentClause = ` AND l.assigned_to = $${params.length}`;
    }

    const loansRes = await query(
      `SELECT l.id, l.loan_number, l.status, l.next_due_date, l.emi_amount,
              l.principal_amount, l.principal_paid, l.total_interest, l.interest_paid, l.penalty_paid,
              l.assigned_to,
              c.full_name AS customer_name, c.tamil_name AS customer_tamil_name, c.phone, c.city,
              u.name AS agent_name
       FROM loans l
       JOIN customers c ON c.id = l.customer_id AND c.organization_id = l.organization_id
       LEFT JOIN users u ON u.id = l.assigned_to
       WHERE l.status != 'closed' AND ${loanScope.clause}${agentClause}
       ORDER BY l.next_due_date ASC NULLS LAST`,
      params
    );

    const loanIds = loansRes.rows.map((l) => l.id);
    const schedByLoan = new Map();

    if (loanIds.length > 0) {
      const placeholders = loanIds.map((_, i) => `$${i + 2}`).join(',');
      const schedRes = await query(
        `SELECT * FROM repayment_schedule
         WHERE organization_id = $1 AND loan_id IN (${placeholders}) AND status != 'paid'
         ORDER BY installment_no ASC`,
        [req.auth.organizationId, ...loanIds]
      );
      for (const s of schedRes.rows) {
        if (!schedByLoan.has(s.loan_id)) schedByLoan.set(s.loan_id, []);
        schedByLoan.get(s.loan_id).push(s);
      }
    }

    const overdueRows = [];
    let totalOverdueAmountP = 0;

    for (const l of loansRes.rows) {
      const unpaid = schedByLoan.get(l.id) || [];
      const overdueInsts = unpaid.filter((inst) => {
        const dStr = toIsoDate(inst.due_date, null);
        return inst.status === 'overdue' || (dStr && Date.parse(`${dStr}T00:00:00Z`) < asOfMs);
      });

      if (overdueInsts.length === 0 && l.status !== 'overdue') continue;

      let overdueAmtP = 0;
      let earliestDueStr = toIsoDate(l.next_due_date, null);

      for (const inst of overdueInsts) {
        const dStr = toIsoDate(inst.due_date, null);
        if (dStr && (!earliestDueStr || dStr < earliestDueStr)) earliestDueStr = dStr;
        const remP = Math.max(0, toPaise(inst.principal_due) - toPaise(inst.principal_paid));
        const remI = Math.max(0, toPaise(inst.interest_due) - toPaise(inst.interest_paid));
        overdueAmtP += remP + remI;
      }

      if (overdueInsts.length === 0 && l.status === 'overdue') {
        const remP = Math.max(0, toPaise(l.principal_amount) - toPaise(l.principal_paid));
        const remI = Math.max(0, toPaise(l.total_interest) - toPaise(l.interest_paid));
        overdueAmtP = remP + remI;
      }

      const dpd = earliestDueStr
        ? Math.max(0, Math.floor((asOfMs - Date.parse(`${earliestDueStr}T00:00:00Z`)) / 86400000))
        : 0;

      totalOverdueAmountP += overdueAmtP;

      overdueRows.push({
        loan_id: l.id,
        loan_number: l.loan_number,
        customer_name: l.customer_name,
        customer_tamil_name: l.customer_tamil_name,
        phone: l.phone,
        city: l.city,
        agent_id: l.assigned_to,
        agent_name: l.agent_name || 'Unassigned',
        overdue_installments: overdueInsts.length || 1,
        earliest_due_date: earliestDueStr,
        days_past_due: dpd,
        overdue_amount: fromPaise(overdueAmtP),
      });
    }

    overdueRows.sort((a, b) => b.days_past_due - a.days_past_due);

    return res.json({
      as_of_date: asOfDateStr,
      summary: {
        overdue_loans_count: overdueRows.length,
        total_overdue_amount: fromPaise(totalOverdueAmountP),
      },
      rows: overdueRows,
    });
  } catch (err) {
    return sendServerError(res, err, 'GET /api/reports/overdue');
  }
});

router.get('/portfolio', authenticateToken, requirePermission('reports', 'view'), async (req, res) => {
  try {
    const keyErrors = validateQueryKeys(req.query, []);
    if (keyErrors) return sendValidationError(res, keyErrors);
    const loanScope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 1,
    });

    const byStatus = await query(
      `SELECT l.status,
              COUNT(*)::int AS count,
              COALESCE(SUM(l.principal_amount - l.principal_paid), 0)::numeric AS principal_outstanding,
              COALESCE(SUM(l.total_interest - l.interest_paid), 0)::numeric AS interest_outstanding
       FROM loans l
       WHERE ${loanScope.clause}
       GROUP BY l.status`,
      loanScope.params
    );

    const byMode = await query(
      `SELECT p.payment_mode,
              COUNT(*)::int AS count,
              COALESCE(SUM(p.amount), 0)::numeric AS total_amount
       FROM payments p
       JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
       WHERE ${loanScope.clause} AND p.status = 'completed'
       GROUP BY p.payment_mode`,
      loanScope.params
    );

    const overdueDetails = await query(
      `SELECT l.loan_number, l.next_due_date, l.emi_amount,
              (l.principal_amount - l.principal_paid) AS principal_outstanding,
              (l.total_interest - l.interest_paid) AS interest_outstanding,
              c.full_name, c.tamil_name, c.phone, c.city
       FROM loans l
       JOIN customers c ON c.id = l.customer_id AND c.organization_id = l.organization_id
       WHERE l.status = 'overdue' AND ${loanScope.clause}
       ORDER BY l.next_due_date ASC`,
      loanScope.params
    );

    const allLoansRes = await query(
      `SELECT l.id, l.status, l.principal_amount, l.principal_paid, l.total_interest, l.interest_paid, l.penalty_paid,
              lp.late_penalty_rate, lp.grace_period_days
       FROM loans l
       LEFT JOIN loan_products lp ON lp.id = l.product_id AND lp.organization_id = l.organization_id
       WHERE ${loanScope.clause}`,
      loanScope.params
    );

    let activeCount = 0;
    let closedCount = 0;
    let overdueCount = 0;
    let totalDisbursedP = 0;
    let totalExpectedP = 0;
    let outPrincipalP = 0;
    let outInterestP = 0;
    let outPenaltyP = 0;

    const openLoanIds = [];
    for (const l of allLoansRes.rows) {
      if (l.status === 'closed') {
        closedCount += 1;
      } else {
        activeCount += 1;
        if (l.status === 'overdue') overdueCount += 1;
        outPrincipalP += Math.max(0, toPaise(l.principal_amount) - toPaise(l.principal_paid));
        outInterestP += Math.max(0, toPaise(l.total_interest) - toPaise(l.interest_paid));
        if (Number(l.late_penalty_rate || 0) > 0) openLoanIds.push(l.id);
      }
      totalDisbursedP += toPaise(l.principal_amount);
      totalExpectedP += toPaise(l.principal_amount) + toPaise(l.total_interest);
    }

    if (openLoanIds.length > 0) {
      const placeholders = openLoanIds.map((_, i) => `$${i + 2}`).join(',');
      const schedRes = await query(
        `SELECT * FROM repayment_schedule
         WHERE organization_id = $1 AND loan_id IN (${placeholders}) AND status != 'paid'`,
        [req.auth.organizationId, ...openLoanIds]
      );
      const schedMap = new Map();
      for (const s of schedRes.rows) {
        if (!schedMap.has(s.loan_id)) schedMap.set(s.loan_id, []);
        schedMap.get(s.loan_id).push(s);
      }
      for (const l of allLoansRes.rows) {
        if (l.status !== 'closed' && Number(l.late_penalty_rate || 0) > 0) {
          outPenaltyP += calculateOverduePenaltyPaise({
            loan: l,
            schedule: schedMap.get(l.id) || [],
            latePenaltyRate: l.late_penalty_rate,
            gracePeriodDays: l.grace_period_days || 0,
          });
        }
      }
    }

    const totalCollectedP = byMode.rows.reduce((s, m) => s + toPaise(m.total_amount), 0);
    const efficiencyPct = totalExpectedP > 0 ? +((totalCollectedP / totalExpectedP) * 100).toFixed(2) : 0;

    res.json({
      summary: {
        active_loans_count: activeCount,
        closed_loans_count: closedCount,
        overdue_loans_count: overdueCount,
        total_disbursed: fromPaise(totalDisbursedP),
        total_collected: fromPaise(totalCollectedP),
        total_outstanding_principal: fromPaise(outPrincipalP),
        total_outstanding_interest: fromPaise(outInterestP),
        total_outstanding_penalty: fromPaise(outPenaltyP),
        collection_efficiency_pct: efficiencyPct,
      },
      by_status: byStatus.rows,
      by_payment_mode: byMode.rows,
      overdue_accounts: overdueDetails.rows,
    });
  } catch (err) {
    return sendServerError(res, err, 'GET /api/reports/portfolio');
  }
});

router.get('/export-xlsx', authenticateToken, requirePermission('reports', 'export'), async (req, res) => {
  try {
    const keyErrors = validateQueryKeys(req.query, ['row_cap']);
    if (keyErrors) return sendValidationError(res, keyErrors);
    if (req.query.row_cap !== undefined) {
      const rowCapRes = validatePositiveInt(req.query.row_cap, 'row_cap');
      if (rowCapRes.error) return sendValidationError(res, { row_cap: rowCapRes.error });
    }
    const loanScope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 1,
    });

    const rowCap = Number(req.query.row_cap) > 0 ? Math.min(DEFAULT_XLSX_ROW_CAP, Number(req.query.row_cap)) : DEFAULT_XLSX_ROW_CAP;

    const [orgRes, rowsRes, colRes] = await Promise.all([
      query(`SELECT name FROM organizations WHERE id = $1`, [req.auth.organizationId]),
      query(
        `SELECT l.loan_number, c.full_name, c.tamil_name, c.phone, l.loan_type,
                l.principal_amount, l.principal_paid,
                l.total_interest, l.interest_paid,
                l.interest_rate, l.rate_period, l.status, l.next_due_date
         FROM loans l
         JOIN customers c ON c.id = l.customer_id AND c.organization_id = l.organization_id
         WHERE ${loanScope.clause}
         ORDER BY l.id ASC
         LIMIT ${rowCap + 1}`,
        loanScope.params
      ),
      query(
        `SELECT COALESCE(SUM(p.amount), 0)::numeric AS total_collected
         FROM payments p
         JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
         WHERE ${loanScope.clause} AND p.status = 'completed'`,
        loanScope.params
      ),
    ]);

    const organizationName = orgRes.rows[0]?.name || 'FinancePro';
    const totalCompletedCollected = Number(colRes.rows[0]?.total_collected || 0);

    const { workbook, filename } = await buildLoanLedgerWorkbook({
      organizationName,
      rows: rowsRes.rows,
      totalCompletedCollected,
      rowCap,
    });

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'report.exported',
      resourceType: 'report',
      resourceId: 'loan-ledger-xlsx',
      afterState: {
        format: 'xlsx',
        rowCount: Math.min(rowsRes.rows.length, rowCap),
        capped: rowsRes.rows.length > rowCap,
        recordScope: req.auth.recordScope,
      },
      req,
    });

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    await workbook.xlsx.write(res);
    return res.end();
  } catch (err) {
    return sendServerError(res, err, 'GET /api/reports/export-xlsx');
  }
});

router.get('/export-csv', authenticateToken, requirePermission('reports', 'export'), async (req, res) => {
  try {
    const keyErrors = validateQueryKeys(req.query, []);
    if (keyErrors) return sendValidationError(res, keyErrors);
    const loanScope = buildScopeFilter({
      auth: req.auth,
      alias: 'l',
      userColumn: 'created_by',
      assigneeColumn: 'assigned_to',
      branchColumn: 'branch_id',
      startIndex: 1,
    });

    const { rows } = await query(
      `SELECT l.loan_number, c.full_name, c.phone, l.loan_type,
              l.principal_amount, l.principal_paid,
              (l.principal_amount - l.principal_paid) AS principal_outstanding,
              l.total_interest, l.interest_paid,
              (l.total_interest - l.interest_paid) AS interest_outstanding,
              l.interest_rate, l.rate_period, l.status, l.next_due_date
       FROM loans l
       JOIN customers c ON c.id = l.customer_id AND c.organization_id = l.organization_id
       WHERE ${loanScope.clause}
       ORDER BY l.id ASC`,
      loanScope.params
    );

    await writeAuditLog(null, {
      organizationId: req.auth.organizationId,
      actorUserId: req.auth.userId,
      action: 'report.exported',
      resourceType: 'report',
      resourceId: 'loan-ledger-csv',
      afterState: { format: 'csv', rowCount: rows.length, recordScope: req.auth.recordScope },
      req,
    });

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
          toIsoDate(r.next_due_date, ''),
        ].join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="financepro-loan-ledger.csv"');
    res.send('\uFEFF' + csvLines.join('\n'));
  } catch (err) {
    return sendServerError(res, err, 'GET /api/reports/export-csv');
  }
});

export default router;
