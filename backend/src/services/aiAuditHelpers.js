import { query } from '../db/index.js';
import { calculateLoanSchedule, toIsoDate, toPaise, fromPaise } from '../utils/loanMath.js';
import { getIstToday } from './aiContextBuilder.js';

/**
 * Deterministic borrower risk signal computation.
 * Score: 0 (lowest risk) .. 100 (highest risk).
 */
export async function computeBorrowerRiskSignals({ loanId, organizationId }) {
  const today = getIstToday();
  const [schedRes, payRes] = await Promise.all([
    query(
      `SELECT installment_no, due_date, principal_due, interest_due, total_due, principal_paid, interest_paid, status, paid_date
       FROM repayment_schedule
       WHERE loan_id = $1 AND organization_id = $2
       ORDER BY installment_no ASC`,
      [loanId, organizationId]
    ),
    query(
      `SELECT id, amount, payment_date, status
       FROM payments
       WHERE loan_id = $1 AND organization_id = $2 AND COALESCE(status, 'completed') = 'completed'
       ORDER BY payment_date ASC`,
      [loanId, organizationId]
    ),
  ]);

  const schedule = schedRes.rows;
  let consecutiveMissedEmis = 0;
  let currentStreak = 0;
  let partialPaymentCount = 0;
  let overdueCount = 0;
  let latePaidCount = 0;
  let totalDueToDate = 0;
  let maxDaysPastDue = 0;
  const todayMs = Date.parse(`${today}T00:00:00Z`);

  for (const row of schedule) {
    const dueStr = toIsoDate(row.due_date);
    const dueMs = dueStr ? Date.parse(`${dueStr}T00:00:00Z`) : null;
    const isPastOrToday = dueMs !== null && dueMs <= todayMs;

    if (row.status === 'partially_paid') partialPaymentCount += 1;

    if (isPastOrToday) {
      totalDueToDate += 1;
      if (row.status !== 'paid') {
        overdueCount += 1;
        currentStreak += 1;
        consecutiveMissedEmis = Math.max(consecutiveMissedEmis, currentStreak);
        if (dueMs !== null) {
          const dpd = Math.max(0, Math.round((todayMs - dueMs) / 86400000));
          maxDaysPastDue = Math.max(maxDaysPastDue, dpd);
        }
      } else {
        currentStreak = 0;
        const paidStr = toIsoDate(row.paid_date);
        if (paidStr && dueMs !== null) {
          const paidMs = Date.parse(`${paidStr}T00:00:00Z`);
          if (paidMs > dueMs) latePaidCount += 1;
        }
      }
    }
  }

  const latePaymentRatio =
    totalDueToDate > 0 ? Math.round(((latePaidCount + overdueCount) / totalDueToDate) * 100) / 100 : 0;

  let score = 0;
  score += Math.min(40, consecutiveMissedEmis * 18);
  score += Math.min(20, partialPaymentCount * 8);
  score += Math.min(25, Math.round(latePaymentRatio * 25));
  if (maxDaysPastDue >= 30) score += 20;
  else if (maxDaysPastDue >= 15) score += 12;
  else if (maxDaysPastDue >= 4) score += 6;
  else if (maxDaysPastDue >= 1) score += 3;

  score = Math.max(0, Math.min(100, score));
  const tier = score >= 60 ? 'High Risk' : score >= 25 ? 'Watch' : 'Low Risk';

  return {
    tier,
    score,
    signals: {
      consecutiveMissedEmis,
      partialPaymentCount,
      latePaymentRatio,
      daysPastDue: maxDaysPastDue,
      overdueInstallments: overdueCount,
      completedPayments: payRes.rows.length,
    },
  };
}

/**
 * Deterministic organization-wide fraud/anomaly detection (Owner / Admin ONLY).
 */
export async function detectOrgAnomalies({ organizationId, days = 7 }) {
  const safeDays = Math.min(90, Math.max(1, Number(days) || 7));
  const cutoffDate = new Date(Date.now() - safeDays * 86400000);
  const cutoffIso = toIsoDate(cutoffDate);

  const [recentPayRes, cashSpikeRes, overridesRes] = await Promise.all([
    query(
      `SELECT id, receipt_number, payment_date, created_at, amount, payment_mode, loan_id, reference_no
       FROM payments
       WHERE organization_id = $1
         AND COALESCE(status, 'completed') = 'completed'
         AND payment_date >= $2
       ORDER BY payment_date ASC, id ASC
       LIMIT 2000`,
      [organizationId, cutoffIso]
    ),
    query(
      `SELECT payment_date, COALESCE(SUM(amount), 0)::numeric AS cash_total, COUNT(*)::int AS cash_count
       FROM payments
       WHERE organization_id = $1
         AND COALESCE(status, 'completed') = 'completed'
         AND LOWER(payment_mode) = 'cash'
         AND payment_date >= $2
       GROUP BY payment_date
       ORDER BY cash_total DESC
       LIMIT 30`,
      [organizationId, cutoffIso]
    ),
    query(
      `SELECT id, action, resource_type, resource_id, reason, created_at
       FROM audit_logs
       WHERE organization_id = $1
         AND created_at >= $2
         AND (
           action ILIKE '%reverse%'
           OR action ILIKE '%override%'
           OR action ILIKE '%penalty%'
           OR action ILIKE '%term%'
         )
       ORDER BY created_at DESC
       LIMIT 15`,
      [organizationId, cutoffDate.toISOString()]
    ).catch((err) => {
      console.error('[aiAuditHelpers] audit_logs query failed:', err?.message || err);
      return { rows: [] };
    }),
  ]);

  const alerts = [];

  const byRef = new Map();
  const backdatedItems = [];
  for (const row of recentPayRes.rows) {
    const ref = typeof row.reference_no === 'string' ? row.reference_no.trim() : '';
    if (ref) {
      if (!byRef.has(ref)) {
        byRef.set(ref, { referenceNo: ref, dupCount: 0, receipts: [], totalAmount: 0 });
      }
      const bucket = byRef.get(ref);
      bucket.dupCount += 1;
      bucket.receipts.push(row.receipt_number);
      bucket.totalAmount += Number(row.amount || 0);
    }

    const pDate = toIsoDate(row.payment_date);
    const cDate = toIsoDate(row.created_at);
    const lag = pDate && cDate ? Math.round((Date.parse(`${cDate}T00:00:00Z`) - Date.parse(`${pDate}T00:00:00Z`)) / 86400000) : 0;
    if (lag > 3) {
      backdatedItems.push({ b: row, pDate, cDate, lag });
    }
  }

  const dupItems = Array.from(byRef.values())
    .filter((d) => d.dupCount > 1)
    .sort((a, b) => b.dupCount - a.dupCount)
    .slice(0, 10);

  for (const d of dupItems) {
    alerts.push({
      type: 'duplicate_utr',
      severity: 'high',
      title: `Duplicate UTR / Ref: ${d.referenceNo}`,
      detail: `${d.dupCount} payments share reference ${d.referenceNo} (${d.receipts.join(', ')}) totalling ₹${Number(d.totalAmount).toLocaleString('en-IN')}.`,
      referenceNo: d.referenceNo,
      count: d.dupCount,
    });
  }

  backdatedItems.sort((a, b) => b.lag - a.lag);
  for (const { b, pDate, cDate, lag } of backdatedItems.slice(0, 10)) {
    alerts.push({
      type: 'backdated_entry',
      severity: lag > 7 ? 'high' : 'medium',
      title: `Backdated Payment: ${b.receipt_number}`,
      detail: `Payment dated ${pDate} was recorded on ${cDate} (${lag} days later) for ₹${Number(b.amount).toLocaleString('en-IN')}.`,
      receiptNumber: b.receipt_number,
      daysBackdated: lag,
    });
  }

  if (cashSpikeRes.rows.length >= 2) {
    const totals = cashSpikeRes.rows.map((r) => Number(r.cash_total || 0));
    const avg = totals.reduce((a, b) => a + b, 0) / totals.length;
    for (const r of cashSpikeRes.rows) {
      const val = Number(r.cash_total || 0);
      if (avg > 0 && val > avg * 2.2 && val >= 25000) {
        alerts.push({
          type: 'cash_spike',
          severity: 'medium',
          title: `Cash Collection Spike (${toIsoDate(r.payment_date)})`,
          detail: `₹${val.toLocaleString('en-IN')} cash collected across ${r.cash_count} entries vs ₹${Math.round(avg).toLocaleString('en-IN')} period daily average.`,
          date: toIsoDate(r.payment_date),
          amount: val,
        });
      }
    }
  }

  for (const o of overridesRes.rows) {
    alerts.push({
      type: 'audit_override',
      severity: o.action.includes('reverse') ? 'medium' : 'low',
      title: `Sensitive Action: ${o.action}`,
      detail: `${o.resource_type} #${o.resource_id || '—'}${o.reason ? ` — Reason: ${o.reason}` : ''}`,
      date: toIsoDate(o.created_at),
    });
  }

  return alerts;
}

/**
 * Deterministic prepayment simulation using `calculateLoanSchedule` from `loanMath.js`.
 * Never uses AI for arithmetic.
 */
export function simulatePrepayment({ loan, extraAmount }) {
  const extraPaise = toPaise(extraAmount);
  if (!Number.isFinite(Number(extraAmount)) || extraPaise <= 0) {
    const err = new Error('Extra payment amount must be positive');
    err.status = 400;
    throw err;
  }

  const remPrincipalPaise = Math.max(0, toPaise(loan.principal_amount) - toPaise(loan.principal_paid));
  const remInterestPaise = Math.max(0, toPaise(loan.total_interest) - toPaise(loan.interest_paid));
  if (remPrincipalPaise <= 0) {
    return {
      currentRemainingPrincipal: 0,
      currentRemainingInterest: fromPaise(remInterestPaise),
      extraAmount: fromPaise(extraPaise),
      newPrincipalAfterPrepay: 0,
      monthsSaved: 0,
      interestSaved: 0,
      originalMonthsRemaining: 0,
      newMonthsRemaining: 0,
      emiAmount: Number(loan.emi_amount || 0),
    };
  }

  const appliedExtraPaise = Math.min(extraPaise, remPrincipalPaise);
  const newPrincipalPaise = Math.max(0, remPrincipalPaise - appliedExtraPaise);
  const annualRate = loan.rate_period === 'monthly' ? Number(loan.interest_rate) * 12 : Number(loan.interest_rate);
  const emi = Math.max(1, Number(loan.emi_amount || 0));
  const monthlyRate = annualRate / 12 / 100;

  const estimateRemainingMonths = (principalAmt) => {
    if (principalAmt <= 0) return { months: 0, totalInterest: 0 };
    if (monthlyRate <= 0) {
      const m = Math.ceil(principalAmt / emi);
      return { months: m, totalInterest: 0 };
    }
    const minInterest = principalAmt * monthlyRate;
    if (emi <= minInterest) {
      const m = Math.max(1, Number(loan.tenure_months || 12));
      const sched = calculateLoanSchedule({
        principal: principalAmt,
        interestRate: annualRate,
        ratePeriod: 'annual',
        interestMethod: loan.interest_type === 'flat' ? 'flat' : 'reducing',
        tenure: m,
      });
      return { months: m, totalInterest: sched.totalInterest };
    }
    let bal = principalAmt;
    let totalInt = 0;
    let months = 0;
    while (bal > 0.01 && months < 600) {
      const interest = +(bal * monthlyRate).toFixed(2);
      const principalPart = Math.min(bal, Math.max(0.01, +(emi - interest).toFixed(2)));
      bal = Math.max(0, +(bal - principalPart).toFixed(2));
      totalInt = +(totalInt + interest).toFixed(2);
      months += 1;
    }
    return { months, totalInterest: +(totalInt.toFixed(2)) };
  };

  const baseline = estimateRemainingMonths(fromPaise(remPrincipalPaise));
  const afterPrepay = estimateRemainingMonths(fromPaise(newPrincipalPaise));

  return {
    currentRemainingPrincipal: fromPaise(remPrincipalPaise),
    currentRemainingInterest: fromPaise(remInterestPaise),
    extraAmount: fromPaise(appliedExtraPaise),
    newPrincipalAfterPrepay: fromPaise(newPrincipalPaise),
    emiAmount: emi,
    originalMonthsRemaining: baseline.months,
    newMonthsRemaining: afterPrepay.months,
    monthsSaved: Math.max(0, baseline.months - afterPrepay.months),
    interestSaved: Math.max(0, +((baseline.totalInterest - afterPrepay.totalInterest).toFixed(2))),
  };
}

/**
 * Determine reminder tone tier deterministically from days past due.
 */
export function resolveReminderToneTier(daysPastDue = 0) {
  const d = Number(daysPastDue || 0);
  if (d >= 30) return { tier: 'formal_notice', label: '30+ DPD · Formal Notice', tone: 'final' };
  if (d >= 15) return { tier: 'firm_reminder', label: '15–29 DPD · Firm Reminder', tone: 'firm' };
  if (d >= 4) return { tier: 'polite_followup', label: '4–14 DPD · Polite Follow-up', tone: 'polite' };
  return { tier: 'friendly_nudge', label: '1–3 DPD · Friendly Nudge', tone: 'polite' };
}
