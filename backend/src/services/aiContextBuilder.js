import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query } from '../db/index.js';
import { buildScopeFilter } from '../middleware/authz.js';
import { calculateLoanSchedule, toIsoDate, fromPaise, toPaise } from '../utils/loanMath.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const KB_DIR = path.resolve(__dirname, '../data');

function loadKbFile(filename) {
  try {
    return fs.readFileSync(path.join(KB_DIR, filename), 'utf-8').trim();
  } catch {
    return '';
  }
}

// Load and cache role-separated Markdown Knowledge Bases once at startup
const KB_CACHE = {
  public: loadKbFile('public_kb.md'),
  customer: loadKbFile('customer_kb.md'),
  staff: loadKbFile('staff_kb.md'),
};

const OWNER_ROLE_SLUGS = new Set(['owner', 'admin', 'super_admin', 'platform_super_admin', 'business_owner']);

/**
 * Strictly return ONLY the Markdown KB allowed for the server-verified role.
 * Never mixes customer_kb and staff_kb, and never leaks staff_kb to public/customer.
 */
export function getKnowledgeBaseForRole(role = 'public') {
  const normalized = String(role || 'public').toLowerCase();
  if (normalized === 'customer' || normalized === 'global_customer') {
    return [KB_CACHE.public, KB_CACHE.customer].filter(Boolean).join('\n\n---\n\n');
  }
  if (
    [
      'staff',
      'owner',
      'admin',
      'super_admin',
      'platform_super_admin',
      'business_owner',
      'branch_manager',
      'loan_officer',
      'collection_agent',
      'auditor',
      'manager',
    ].includes(normalized)
  ) {
    return [KB_CACHE.public, KB_CACHE.staff].filter(Boolean).join('\n\n---\n\n');
  }
  return KB_CACHE.public;
}

export const PUBLIC_FAQ_GUIDE = [
  {
    q: 'How is EMI calculated?',
    a: 'Your EMI depends on the loan amount, interest rate, and tenure (months/installments). Use the EMI Calculator for an instant indicative estimate.',
  },
  {
    q: 'What repayment frequencies are supported?',
    a: 'Daily, weekly, fortnightly, and monthly schedules.',
  },
  {
    q: 'How can borrowers contact support or raise a payment dispute?',
    a: 'Visit the Contact page to reach your lender branch with your loan number, amount, payment date, and UTR reference.',
  },
  {
    q: 'Who built FinancePro?',
    a: 'FinancePro is lending and collection management software built by Atriowings Technologies.',
  },
];

export function formatIndianRupee(value) {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return '₹0.00';
  return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function getIstToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/**
 * Resolve linked (organizationId, customerId) pairs for a global borrower account.
 */
export async function getBorrowerCustomerLinks(borrowerAccountId) {
  if (!borrowerAccountId) return [];
  const { rows } = await query(
    `SELECT organization_id, customer_id
     FROM customer_org_links
     WHERE customer_account_id = $1`,
    [borrowerAccountId]
  );
  return rows;
}

/**
 * Build strictly scoped public context (zero DB queries).
 */
export function buildPublicContext(pageContext = {}) {
  const safeCalc = {};
  if (pageContext && typeof pageContext === 'object') {
    const p = Number(pageContext.principal);
    const r = Number(pageContext.annualRate ?? pageContext.interestRate);
    const n = Math.floor(Number(pageContext.tenureMonths ?? pageContext.tenure));
    const freq = ['daily', 'weekly', 'fortnightly', 'monthly'].includes(pageContext.frequency)
      ? pageContext.frequency
      : 'monthly';
    const method = pageContext.interestMethod === 'flat' ? 'flat' : 'reducing';
    if (Number.isFinite(p) && p > 0 && Number.isFinite(n) && n > 0 && Number.isFinite(r) && r >= 0 && n <= 360) {
      try {
        const calc = calculateLoanSchedule({
          principal: p,
          interestRate: r,
          ratePeriod: 'annual',
          interestMethod: method,
          repaymentFrequency: freq,
          tenure: n,
        });
        safeCalc.calculatorInput = { principal: p, annualRate: r, tenureMonths: n, frequency: freq, interestMethod: method };
        safeCalc.calculatorResult = {
          emiAmount: calc.installmentAmount,
          totalInterest: calc.totalInterest,
          totalPayable: calc.totalPayable,
        };
      } catch {
        // Ignore invalid optional calculator params
      }
    }
  }

  return {
    role: 'public',
    page: typeof pageContext?.page === 'string' ? pageContext.page.slice(0, 60) : '/',
    ...safeCalc,
    knowledgeBase: getKnowledgeBaseForRole('public'),
    faqGuide: PUBLIC_FAQ_GUIDE,
  };
}

/**
 * Build strictly isolated customer context:
 * - Own loans + EMI schedule summary (paid/remaining/overdue/DPD)
 * - Last 5 completed receipts
 * - Own loan requests (total + pending/approved/rejected counts + latest status)
 * - public_kb + customer_kb ONLY (never staff_kb, never org totals, never audit alerts)
 */
export async function buildCustomerContext(identity) {
  const today = getIstToday();
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  let pairs = [];
  let displayName = 'Customer';
  let borrowerAccountIds = [];

  if (identity.role === 'customer' && identity.organizationId && identity.customerId) {
    pairs = [{ organization_id: identity.organizationId, customer_id: identity.customerId }];
    const [cRes, linkRes] = await Promise.all([
      query(
        `SELECT full_name, tamil_name, customer_code, city, preferred_language
         FROM customers
         WHERE id = $1 AND organization_id = $2`,
        [identity.customerId, identity.organizationId]
      ),
      query(
        `SELECT customer_account_id
         FROM customer_org_links
         WHERE organization_id = $1 AND customer_id = $2`,
        [identity.organizationId, identity.customerId]
      ).catch(() => ({ rows: [] })),
    ]);
    if (cRes.rows[0]) displayName = cRes.rows[0].full_name;
    borrowerAccountIds = linkRes.rows.map((r) => r.customer_account_id).filter(Boolean);
  } else if (identity.role === 'global_customer' && identity.borrowerAccountId) {
    pairs = await getBorrowerCustomerLinks(identity.borrowerAccountId);
    displayName = identity.name || 'Customer';
    borrowerAccountIds = [identity.borrowerAccountId];
  }

  // Own loan requests summary (strictly scoped to this customer only)
  let loanRequestsSummary = {
    allTimeTotal: 0,
    pendingCount: 0,
    approvedCount: 0,
    rejectedCount: 0,
    latestRequest: null,
  };
  try {
    const reqClauses = [];
    const reqParams = [];
    if (borrowerAccountIds.length > 0) {
      reqParams.push(borrowerAccountIds);
      reqClauses.push(`customer_account_id = ANY($${reqParams.length}::int[])`);
    }
    if (pairs.length > 0) {
      for (const pair of pairs) {
        reqParams.push(pair.organization_id, pair.customer_id);
        reqClauses.push(`(organization_id = $${reqParams.length - 1} AND converted_customer_id = $${reqParams.length})`);
      }
    }
    if (reqClauses.length > 0) {
      const lrRes = await query(
        `SELECT id, loan_type, requested_amount, tenure_months, status, created_at
         FROM loan_requests
         WHERE ${reqClauses.join(' OR ')}
         ORDER BY created_at DESC, id DESC
         LIMIT 50`,
        reqParams
      );
      const reqRows = lrRes.rows;
      loanRequestsSummary = {
        allTimeTotal: reqRows.length,
        pendingCount: reqRows.filter((r) => r.status === 'pending').length,
        approvedCount: reqRows.filter((r) => r.status === 'approved').length,
        rejectedCount: reqRows.filter((r) => r.status === 'rejected').length,
        latestRequest: reqRows[0]
          ? {
              id: reqRows[0].id,
              loanType: reqRows[0].loan_type,
              requestedAmount: Number(reqRows[0].requested_amount || 0),
              tenureMonths: Number(reqRows[0].tenure_months || 0),
              status: reqRows[0].status,
              date: toIsoDate(reqRows[0].created_at),
            }
          : null,
      };
    }
  } catch {
    // Keep empty summary if table unavailable
  }

  if (pairs.length === 0) {
    return {
      role: 'customer',
      customerName: displayName,
      today,
      loans: [],
      recentPayments: [],
      loanRequests: loanRequestsSummary,
      knowledgeBase: getKnowledgeBaseForRole('customer'),
      faqGuide: PUBLIC_FAQ_GUIDE,
    };
  }

  const orClauses = [];
  const params = [];
  for (const pair of pairs) {
    params.push(pair.organization_id, pair.customer_id);
    orClauses.push(`(l.organization_id = $${params.length - 1} AND l.customer_id = $${params.length})`);
  }

  const payOrClauses = orClauses.map((c) => c.replace(/\bl\./g, 'p.'));
  const schedOrClauses = orClauses.map((c) => c.replace(/\bl\./g, 'rs.'));

  const [loansRes, paymentsRes, schedRes] = await Promise.all([
    query(
      `SELECT l.id, l.loan_number, l.loan_type, l.principal_amount, l.interest_rate, l.rate_period,
              l.interest_type, l.tenure_months, l.emi_amount, l.total_interest,
              l.principal_paid, l.interest_paid, COALESCE(l.penalty_paid, 0) AS penalty_paid,
              l.disbursement_date, l.next_due_date, l.status
       FROM loans l
       WHERE ${orClauses.join(' OR ')}
       ORDER BY l.id DESC
       LIMIT 15`,
      params
    ),
    query(
      `SELECT p.id, p.receipt_number, p.loan_id, p.amount,
              COALESCE(p.allocation_principal, p.principal_component) AS principal_component,
              COALESCE(p.allocation_interest, p.interest_component) AS interest_component,
              COALESCE(p.allocation_penalty, 0) AS penalty_component,
              p.payment_mode, p.reference_no, p.payment_date, p.status
       FROM payments p
       WHERE (${payOrClauses.join(' OR ')}) AND COALESCE(p.status, 'completed') = 'completed'
       ORDER BY p.payment_date DESC, p.id DESC
       LIMIT 5`,
      params
    ),
    query(
      `SELECT rs.loan_id, rs.due_date, rs.total_due, rs.principal_paid, rs.interest_paid, rs.status
       FROM repayment_schedule rs
       JOIN loans l ON l.id = rs.loan_id AND l.organization_id = rs.organization_id
       WHERE ${orClauses.join(' OR ')}
       ORDER BY rs.loan_id ASC, rs.installment_no ASC`,
      params
    ).catch(() => ({ rows: [] })),
  ]);

  const schedByLoan = new Map();
  for (const s of schedRes.rows) {
    if (!schedByLoan.has(s.loan_id)) {
      schedByLoan.set(s.loan_id, {
        paidEmis: 0,
        remainingEmis: 0,
        overdueAmountPaise: 0,
        maxDaysPastDue: 0,
        lastDueDate: null,
      });
    }
    const agg = schedByLoan.get(s.loan_id);
    const dueStr = toIsoDate(s.due_date);
    if (dueStr && (!agg.lastDueDate || dueStr > agg.lastDueDate)) agg.lastDueDate = dueStr;
    if (s.status === 'paid') {
      agg.paidEmis += 1;
    } else {
      agg.remainingEmis += 1;
      const remP = Math.max(0, toPaise(s.total_due) - toPaise(s.principal_paid) - toPaise(s.interest_paid));
      if (s.status === 'overdue' || (dueStr && dueStr < today)) {
        agg.overdueAmountPaise += remP;
        const dpd = dueStr ? Math.max(0, Math.round((todayMs - Date.parse(`${dueStr}T00:00:00Z`)) / 86400000)) : 0;
        agg.maxDaysPastDue = Math.max(agg.maxDaysPastDue, dpd);
      }
    }
  }

  return {
    role: 'customer',
    customerName: displayName,
    today,
    knowledgeBase: getKnowledgeBaseForRole('customer'),
    loans: loansRes.rows.map((l) => {
      const sAgg = schedByLoan.get(l.id) || {
        paidEmis: 0,
        remainingEmis: 0,
        overdueAmountPaise: 0,
        maxDaysPastDue: 0,
        lastDueDate: null,
      };
      return {
        id: l.id,
        loanNumber: l.loan_number,
        loanType: l.loan_type,
        status: l.status,
        principalAmount: Number(l.principal_amount || 0),
        interestRate: Number(l.interest_rate || 0),
        tenureMonths: Number(l.tenure_months || 0),
        emiAmount: Number(l.emi_amount || 0),
        principalRemaining: fromPaise(Math.max(0, toPaise(l.principal_amount) - toPaise(l.principal_paid))),
        interestRemaining: fromPaise(Math.max(0, toPaise(l.total_interest) - toPaise(l.interest_paid))),
        nextDueDate: toIsoDate(l.next_due_date),
        paidEmis: sAgg.paidEmis,
        remainingEmis: sAgg.remainingEmis,
        overdueAmount: fromPaise(sAgg.overdueAmountPaise),
        daysPastDue: sAgg.maxDaysPastDue,
        estimatedCloseDate: sAgg.lastDueDate,
      };
    }),
    recentPayments: paymentsRes.rows.map((p) => ({
      id: p.id,
      receiptNumber: p.receipt_number,
      loanId: p.loan_id,
      amount: Number(p.amount || 0),
      principal: Number(p.principal_component || 0),
      interest: Number(p.interest_component || 0),
      penalty: Number(p.penalty_component || 0),
      mode: p.payment_mode,
      date: toIsoDate(p.payment_date),
    })),
    loanRequests: loanRequestsSummary,
  };
}

/**
 * Build staff/owner context strictly scoped by `auth.organizationId` and `auth.recordScope`.
 * - Includes live loan request stats, live KPI totals, payment breakdowns, top overdue list
 * - Injects Owner/Admin-only Audit Guard anomaly summary ONLY when role is owner/admin
 */
export async function buildStaffSummaryContext(auth) {
  const today = getIstToday();
  const todayUtc = Date.parse(`${today}T00:00:00Z`);
  const weekStart = toIsoDate(new Date(todayUtc - 6 * 86400000));
  const lastWeekStart = toIsoDate(new Date(todayUtc - 13 * 86400000));
  const lastWeekEnd = toIsoDate(new Date(todayUtc - 7 * 86400000));
  const monthStart = `${today.slice(0, 7)}-01`;
  const effectiveRole = auth?.isSuperAdmin ? 'super_admin' : auth?.roleSlug || auth?.user?.role || 'staff';
  const normalizedEffectiveRole = String(effectiveRole).toLowerCase();
  const isOwner = Boolean(auth?.isSuperAdmin) || OWNER_ROLE_SLUGS.has(normalizedEffectiveRole);
  const canViewLoanRequests = normalizedEffectiveRole !== 'auditor';

  const loanScope = buildScopeFilter({
    auth,
    alias: 'l',
    userColumn: 'created_by',
    assigneeColumn: 'assigned_to',
    branchColumn: 'branch_id',
    startIndex: 1,
  });

  const custScope = buildScopeFilter({
    auth,
    alias: 'c',
    userColumn: 'created_by',
    assigneeColumn: 'assigned_to',
    branchColumn: 'branch_id',
    startIndex: 1,
  });

  const [
    kpiRes,
    custRes,
    dueTodayRes,
    overdueTotalRes,
    topOverdueRes,
    todayCollectedRes,
    periodCollectionsRes,
    loanReqRes,
    recentModeRes,
  ] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total_loans,
         COALESCE(SUM(CASE WHEN l.status = 'active' THEN 1 ELSE 0 END), 0)::int AS active_loans,
         COALESCE(SUM(CASE WHEN l.status = 'overdue' THEN 1 ELSE 0 END), 0)::int AS overdue_loans,
         COALESCE(SUM(CASE WHEN l.status = 'closed' THEN 1 ELSE 0 END), 0)::int AS closed_loans,
         COALESCE(SUM(l.principal_amount), 0)::numeric AS principal_disbursed,
         COALESCE(SUM(l.principal_paid + l.interest_paid + COALESCE(l.penalty_paid, 0)), 0)::numeric AS total_collected,
         COALESCE(SUM(CASE WHEN l.status != 'closed' THEN (l.principal_amount - l.principal_paid) ELSE 0 END), 0)::numeric AS principal_outstanding,
         COALESCE(SUM(CASE WHEN l.status != 'closed' THEN (l.total_interest - l.interest_paid) ELSE 0 END), 0)::numeric AS interest_outstanding
       FROM loans l
       WHERE ${loanScope.clause}`,
      loanScope.params
    ),
    query(
      `SELECT COUNT(*)::int AS total_borrowers FROM customers c WHERE ${custScope.clause}`,
      custScope.params
    ).catch(() => ({ rows: [{ total_borrowers: 0 }] })),
    query(
      `SELECT COUNT(*)::int AS count,
              COALESCE(SUM(GREATEST(0, rs.total_due - rs.principal_paid - rs.interest_paid)), 0)::numeric AS amount
       FROM repayment_schedule rs
       JOIN loans l ON l.id = rs.loan_id AND l.organization_id = rs.organization_id
       WHERE rs.status != 'paid' AND rs.due_date = $${loanScope.nextIndex} AND ${loanScope.clause}`,
      [...loanScope.params, today]
    ),
    query(
      `SELECT COALESCE(SUM(GREATEST(0, rs.total_due - rs.principal_paid - rs.interest_paid)), 0)::numeric AS overdue_amount,
              COUNT(DISTINCT rs.loan_id)::int AS overdue_accounts_count
       FROM repayment_schedule rs
       JOIN loans l ON l.id = rs.loan_id AND l.organization_id = rs.organization_id
       WHERE rs.status = 'overdue' AND l.status != 'closed' AND ${loanScope.clause}`,
      loanScope.params
    ).catch(() => ({ rows: [{ overdue_amount: 0, overdue_accounts_count: 0 }] })),
    query(
      `SELECT l.id, l.loan_number, l.emi_amount, l.next_due_date, l.status,
              c.full_name, c.city,
              COALESCE(SUM(GREATEST(0, rs.total_due - rs.principal_paid - rs.interest_paid)), 0)::numeric AS overdue_amount,
              MIN(rs.due_date) AS oldest_due_date
       FROM loans l
       JOIN customers c ON c.id = l.customer_id AND c.organization_id = l.organization_id
       LEFT JOIN repayment_schedule rs
         ON rs.loan_id = l.id AND rs.organization_id = l.organization_id
        AND rs.status != 'paid' AND rs.due_date < $${loanScope.nextIndex}
       WHERE l.status = 'overdue' AND ${loanScope.clause}
       GROUP BY l.id, l.loan_number, l.emi_amount, l.next_due_date, l.status, c.full_name, c.city
       ORDER BY overdue_amount DESC, oldest_due_date ASC
       LIMIT 10`,
      [...loanScope.params, today]
    ),
    query(
      `SELECT COUNT(*)::int AS count,
              COALESCE(SUM(p.amount), 0)::numeric AS amount
       FROM payments p
       JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
       WHERE COALESCE(p.status, 'completed') = 'completed'
         AND p.payment_date = $${loanScope.nextIndex}
         AND ${loanScope.clause}`,
      [...loanScope.params, today]
    ),
    query(
      `SELECT
         COALESCE(SUM(CASE WHEN p.payment_date >= $${loanScope.nextIndex} AND p.payment_date <= $${loanScope.nextIndex + 1} THEN p.amount ELSE 0 END), 0)::numeric AS this_week,
         COALESCE(SUM(CASE WHEN p.payment_date >= $${loanScope.nextIndex + 2} AND p.payment_date <= $${loanScope.nextIndex + 3} THEN p.amount ELSE 0 END), 0)::numeric AS last_week,
         COALESCE(SUM(CASE WHEN p.payment_date >= $${loanScope.nextIndex + 4} AND p.payment_date <= $${loanScope.nextIndex + 1} THEN p.amount ELSE 0 END), 0)::numeric AS this_month
       FROM payments p
       JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
       WHERE COALESCE(p.status, 'completed') = 'completed' AND ${loanScope.clause}`,
      [...loanScope.params, weekStart, today, lastWeekStart, lastWeekEnd, monthStart]
    ).catch(() => ({ rows: [{ this_week: 0, last_week: 0, this_month: 0 }] })),
    canViewLoanRequests
      ? query(
          `SELECT id, loan_type, requested_amount, tenure_months, status, created_at, purpose
           FROM loan_requests
           WHERE organization_id = $1
           ORDER BY created_at DESC, id DESC`,
          [auth.organizationId]
        )
      : Promise.resolve({ rows: [] }),
    query(
      `SELECT p.payment_mode, COUNT(*)::int AS count, COALESCE(SUM(p.amount), 0)::numeric AS amount
       FROM payments p
       JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
       WHERE COALESCE(p.status, 'completed') = 'completed'
         AND p.payment_date >= $${loanScope.nextIndex}
         AND ${loanScope.clause}
       GROUP BY p.payment_mode`,
      [...loanScope.params, weekStart]
    ).catch(() => ({ rows: [] })),
  ]);

  const k = kpiRes.rows[0] || {};
  const dt = dueTodayRes.rows[0] || {};
  const ov = overdueTotalRes.rows[0] || {};
  const tc = todayCollectedRes.rows[0] || {};
  const pc = periodCollectionsRes.rows[0] || {};
  const allReqs = loanReqRes.rows || [];

  const loanRequests = {
    todayCount: allReqs.filter((r) => toIsoDate(r.created_at) === today).length,
    allTimeTotal: allReqs.length,
    pendingCount: allReqs.filter((r) => r.status === 'pending').length,
    approvedCount: allReqs.filter((r) => r.status === 'approved').length,
    rejectedCount: allReqs.filter((r) => r.status === 'rejected').length,
    latest5Requests: allReqs.slice(0, 5).map((r) => ({
      id: r.id,
      loanType: r.loan_type,
      requestedAmount: Number(r.requested_amount || 0),
      tenureMonths: Number(r.tenure_months || 0),
      status: r.status,
      date: toIsoDate(r.created_at),
    })),
  };

  let aged1to29 = 0;
  let aged30to59 = 0;
  let aged60Plus = 0;
  const topOverdue = topOverdueRes.rows.map((r) => {
    const oldest = toIsoDate(r.oldest_due_date || r.next_due_date);
    let daysPastDue = 0;
    if (oldest) {
      daysPastDue = Math.max(0, Math.round((todayUtc - Date.parse(`${oldest}T00:00:00Z`)) / 86400000));
    }
    if (daysPastDue >= 60) aged60Plus += 1;
    else if (daysPastDue >= 30) aged30to59 += 1;
    else if (daysPastDue >= 1) aged1to29 += 1;
    return {
      loanId: r.id,
      loanNumber: r.loan_number,
      customerName: r.full_name,
      city: r.city || 'Unassigned',
      overdueAmount: Number(r.overdue_amount || 0),
      daysPastDue,
      oldestDueDate: oldest,
    };
  });

  const principalDisbursed = Number(k.principal_disbursed || 0);
  const totalCollected = Number(k.total_collected || 0);
  const collectionRatePct = principalDisbursed > 0 ? Math.round((totalCollected / principalDisbursed) * 1000) / 10 : 0;

  const context = {
    today,
    knowledgeBase: getKnowledgeBaseForRole(effectiveRole),
    stats: {
      totalLoans: Number(k.total_loans || 0),
      activeLoans: Number(k.active_loans || 0),
      overdueLoans: Number(k.overdue_loans || 0),
      overdueAccountsCount: Number(ov.overdue_accounts_count || k.overdue_loans || 0),
      closedLoans: Number(k.closed_loans || 0),
      totalBorrowers: Number(custRes.rows[0]?.total_borrowers || 0),
      principalDisbursed,
      totalCollected,
      collectionRatePct,
      principalOutstanding: Number(k.principal_outstanding || 0),
      interestOutstanding: Number(k.interest_outstanding || 0),
      overdueAmount: Number(ov.overdue_amount || 0),
      expectedTodayCount: Number(dt.count || 0),
      dueTodayCount: Number(dt.count || 0),
      expectedTodayAmount: Number(dt.amount || 0),
      collectedTodayCount: Number(tc.count || 0),
      collectedTodayAmount: Number(tc.amount || 0),
      collectedThisWeek: Number(pc.this_week || 0),
      collectedLastWeek: Number(pc.last_week || 0),
      collectedThisMonth: Number(pc.this_month || 0),
    },
    paymentModesThisWeek: recentModeRes.rows.map((m) => ({
      mode: m.payment_mode,
      count: Number(m.count || 0),
      amount: Number(m.amount || 0),
    })),
    overdueAging: {
      days1to29: aged1to29,
      days30to59: aged30to59,
      days60Plus: aged60Plus,
    },
    loanRequests,
    topOverdue,
  };

  // Strictly Owner / Admin ONLY: inject Audit Guard anomaly summary counts
  if (isOwner) {
    try {
      const cutoffDate = toIsoDate(new Date(todayUtc - 7 * 86400000));
      const cutoffIso = new Date(todayUtc - 7 * 86400000).toISOString();
      const [recentPayRes, ovrRes] = await Promise.all([
        query(
          `SELECT payment_date, created_at, reference_no FROM payments
           WHERE organization_id = $1 AND COALESCE(status, 'completed') = 'completed'
             AND payment_date >= $2
           LIMIT 2000`,
          [auth.organizationId, cutoffDate]
        ),
        query(
          `SELECT COUNT(*)::int AS cnt FROM audit_logs
           WHERE organization_id = $1 AND created_at >= $2
             AND (action ILIKE '%reverse%' OR action ILIKE '%override%' OR action ILIKE '%penalty%' OR action ILIKE '%term%')`,
          [auth.organizationId, cutoffIso]
        ),
      ]);

      const refCounts = new Map();
      let backCount = 0;
      for (const row of recentPayRes.rows) {
        const ref = typeof row.reference_no === 'string' ? row.reference_no.trim() : '';
        if (ref) refCounts.set(ref, (refCounts.get(ref) || 0) + 1);
        const pDate = toIsoDate(row.payment_date);
        const cDate = toIsoDate(row.created_at);
        if (pDate && cDate) {
          const lag = Math.round((Date.parse(`${cDate}T00:00:00Z`) - Date.parse(`${pDate}T00:00:00Z`)) / 86400000);
          if (lag > 3) backCount += 1;
        }
      }
      let dupCount = 0;
      for (const count of refCounts.values()) {
        if (count > 1) dupCount += 1;
      }
      const ovrCount = Number(ovrRes.rows[0]?.cnt || 0);
      context.auditGuardSummary = {
        windowDays: 7,
        totalAlerts: dupCount + backCount + ovrCount,
        duplicateUtrCount: dupCount,
        backdatedCount: backCount,
        overrideOrReversalCount: ovrCount,
      };
    } catch (err) {
      console.error('[aiContextBuilder] Failed to compute auditGuardSummary:', err?.message || err);
      context.auditGuardSummary = {
        windowDays: 7,
        totalAlerts: 0,
        duplicateUtrCount: 0,
        backdatedCount: 0,
        overrideOrReversalCount: 0,
      };
    }
  }

  return context;
}

/**
 * Load a single loan securely verifying tenant + customer (or staff scope) isolation.
 * Returns null if not found or forbidden.
 */
export async function loadAuthorizedLoan({ loanId, identity, auth }) {
  const id = Number(loanId);
  if (!Number.isInteger(id) || id <= 0) return null;

  if (identity.role === 'customer') {
    const { rows } = await query(
      `SELECT l.*, c.full_name, c.tamil_name, c.phone, c.whatsapp_number, c.city, c.preferred_language
       FROM loans l
       JOIN customers c ON c.id = l.customer_id AND c.organization_id = l.organization_id
       WHERE l.id = $1 AND l.organization_id = $2 AND l.customer_id = $3`,
      [id, identity.organizationId, identity.customerId]
    );
    return rows[0] || null;
  }

  if (identity.role === 'global_customer') {
    const pairs = await getBorrowerCustomerLinks(identity.borrowerAccountId);
    if (!pairs.length) return null;
    const orClauses = [];
    const params = [id];
    for (const pair of pairs) {
      params.push(pair.organization_id, pair.customer_id);
      orClauses.push(`(l.organization_id = $${params.length - 1} AND l.customer_id = $${params.length})`);
    }
    const { rows } = await query(
      `SELECT l.*, c.full_name, c.tamil_name, c.phone, c.whatsapp_number, c.city, c.preferred_language
       FROM loans l
       JOIN customers c ON c.id = l.customer_id AND c.organization_id = l.organization_id
       WHERE l.id = $1 AND (${orClauses.join(' OR ')})`,
      params
    );
    return rows[0] || null;
  }

  if (!auth?.organizationId) return null;
  const scope = buildScopeFilter({
    auth,
    alias: 'l',
    userColumn: 'created_by',
    assigneeColumn: 'assigned_to',
    branchColumn: 'branch_id',
    startIndex: 2,
  });
  const { rows } = await query(
    `SELECT l.*, c.full_name, c.tamil_name, c.phone, c.whatsapp_number, c.city, c.preferred_language
     FROM loans l
     JOIN customers c ON c.id = l.customer_id AND c.organization_id = l.organization_id
     WHERE l.id = $1 AND ${scope.clause}`,
    [id, ...scope.params]
  );
  return rows[0] || null;
}

/**
 * Load a single payment receipt securely verifying tenant + customer (or staff scope) isolation.
 * Returns null if not found or forbidden.
 */
export async function loadAuthorizedReceipt({ receiptId, identity, auth }) {
  const id = Number(receiptId);
  if (!Number.isInteger(id) || id <= 0) return null;

  if (identity.role === 'customer') {
    const { rows } = await query(
      `SELECT p.*, l.loan_number, l.loan_type, l.emi_amount, l.principal_amount, l.total_interest,
              l.principal_paid, l.interest_paid, l.status AS loan_status, c.full_name, c.tamil_name
       FROM payments p
       JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
       JOIN customers c ON c.id = p.customer_id AND c.organization_id = p.organization_id
       WHERE p.id = $1 AND p.organization_id = $2 AND p.customer_id = $3`,
      [id, identity.organizationId, identity.customerId]
    );
    return rows[0] || null;
  }

  if (identity.role === 'global_customer') {
    const pairs = await getBorrowerCustomerLinks(identity.borrowerAccountId);
    if (!pairs.length) return null;
    const orClauses = [];
    const params = [id];
    for (const pair of pairs) {
      params.push(pair.organization_id, pair.customer_id);
      orClauses.push(`(p.organization_id = $${params.length - 1} AND p.customer_id = $${params.length})`);
    }
    const { rows } = await query(
      `SELECT p.*, l.loan_number, l.loan_type, l.emi_amount, l.principal_amount, l.total_interest,
              l.principal_paid, l.interest_paid, l.status AS loan_status, c.full_name, c.tamil_name
       FROM payments p
       JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
       JOIN customers c ON c.id = p.customer_id AND c.organization_id = p.organization_id
       WHERE p.id = $1 AND (${orClauses.join(' OR ')})`,
      params
    );
    return rows[0] || null;
  }

  if (!auth?.organizationId) return null;
  const scope = buildScopeFilter({
    auth,
    alias: 'l',
    userColumn: 'created_by',
    assigneeColumn: 'assigned_to',
    branchColumn: 'branch_id',
    startIndex: 2,
  });
  const { rows } = await query(
    `SELECT p.*, l.loan_number, l.loan_type, l.emi_amount, l.principal_amount, l.total_interest,
            l.principal_paid, l.interest_paid, l.status AS loan_status, c.full_name, c.tamil_name
     FROM payments p
     JOIN loans l ON l.id = p.loan_id AND l.organization_id = p.organization_id
     JOIN customers c ON c.id = p.customer_id AND c.organization_id = p.organization_id
     WHERE p.id = $1 AND ${scope.clause}`,
    [id, ...scope.params]
  );
  return rows[0] || null;
}

/**
 * Privacy-safe audit logging into `ai_usage_logs`.
 * Never logs prompts, OCR content, base64 images, or customer PII.
 */
export async function logAiUsage({
  organizationId = null,
  userId = null,
  customerId = null,
  role = 'public',
  endpoint,
  latencyMs = 0,
  success = true,
  errorCode = null,
}) {
  try {
    await query(
      `INSERT INTO ai_usage_logs
       (organization_id, user_id, customer_id, role, endpoint, latency_ms, success, error_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        organizationId,
        userId,
        customerId,
        String(role || 'public').slice(0, 32),
        String(endpoint || '').slice(0, 80),
        Math.max(0, Math.round(Number(latencyMs || 0))),
        Boolean(success),
        errorCode ? String(errorCode).slice(0, 64) : null,
      ]
    );
  } catch {
    // Logging must never break AI or core app requests
  }
}
