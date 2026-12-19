export function formatINR(amount) {
  const num = Number(amount || 0);
  return '₹' + num.toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

export function applyRounding(value, roundingRule = 'exact_paise') {
  const num = Number(value || 0);
  if (roundingRule === 'nearest_rupee') return Math.round(num);
  if (roundingRule === 'ceil_rupee') return Math.ceil(num);
  return +(num.toFixed(2));
}

function addInstallmentOffset(baseDate, index, frequency) {
  const due = new Date(baseDate);
  if (frequency === 'daily') {
    due.setUTCDate(due.getUTCDate() + index);
  } else if (frequency === 'weekly') {
    due.setUTCDate(due.getUTCDate() + index * 7);
  } else if (frequency === 'fortnightly') {
    due.setUTCDate(due.getUTCDate() + index * 14);
  } else {
    due.setUTCMonth(due.getUTCMonth() + index);
  }
  return due.toISOString().slice(0, 10);
}

function getPeriodicRate(rawRate, ratePeriod, frequency) {
  const annualRate = ratePeriod === 'monthly' ? rawRate * 12 : rawRate;
  if (frequency === 'daily') return annualRate / 365 / 100;
  if (frequency === 'weekly') return annualRate / 52 / 100;
  if (frequency === 'fortnightly') return annualRate / 26 / 100;
  return annualRate / 12 / 100;
}

export function calculateProcessingFee(principal, feeType = 'percent', feeValue = 0, roundingRule = 'exact_paise') {
  const P = Number(principal || 0);
  const val = Number(feeValue || 0);
  if (val <= 0) return 0;
  const raw = feeType === 'flat' ? val : (P * val) / 100;
  return applyRounding(raw, roundingRule);
}

export function calculateLoanSchedule({
  principal,
  interestRate,
  ratePeriod = 'annual',
  interestType,
  interestMethod,
  repaymentFrequency = 'monthly',
  tenureMonths,
  tenure,
  disbursementDate,
  processingFeeType = 'percent',
  processingFeeValue = 0,
  roundingRule = 'exact_paise',
}) {
  const P = Number(principal);
  const N = Number(tenure ?? tenureMonths);
  const rawRate = Number(interestRate || 0);
  const method = interestMethod || interestType || 'reducing';
  const frequency = ['daily', 'weekly', 'fortnightly', 'monthly'].includes(repaymentFrequency)
    ? repaymentFrequency
    : 'monthly';

  if (!P || P <= 0 || !N || N <= 0) {
    throw new Error('Principal and tenure must be positive numbers');
  }

  const periodicRate = getPeriodicRate(rawRate, ratePeriod, frequency);
  const processingFee = calculateProcessingFee(P, processingFeeType, processingFeeValue, roundingRule);
  const startDate = disbursementDate ? new Date(disbursementDate) : new Date();

  const schedule = [];
  let totalInterest = 0;
  let installmentAmount = 0;

  if (method === 'flat') {
    const perPeriodInterest = applyRounding(P * periodicRate, roundingRule);
    const perPeriodPrincipal = applyRounding(P / N, roundingRule);
    installmentAmount = applyRounding(perPeriodPrincipal + perPeriodInterest, roundingRule);

    let remainingP = P;
    for (let i = 1; i <= N; i++) {
      const dueDate = addInstallmentOffset(startDate, i, frequency);
      const pDue = i === N ? +(remainingP.toFixed(2)) : perPeriodPrincipal;
      const iDue = perPeriodInterest;
      const tDue = applyRounding(pDue + iDue, roundingRule);
      remainingP = Math.max(0, +(remainingP - pDue).toFixed(2));
      totalInterest = +(totalInterest + iDue).toFixed(2);

      schedule.push({
        installmentNumber: i,
        dueDate,
        principalDue: pDue,
        interestDue: iDue,
        totalDue: tDue,
        remainingPrincipal: remainingP,
        // Backward-compatible snake_case aliases
        installment_no: i,
        due_date: dueDate,
        principal_due: pDue,
        interest_due: iDue,
        total_due: tDue,
      });
    }
  } else {
    // Reducing balance
    if (periodicRate === 0) {
      installmentAmount = applyRounding(P / N, roundingRule);
    } else {
      const factor = Math.pow(1 + periodicRate, N);
      const rawEmi = (P * periodicRate * factor) / (factor - 1);
      installmentAmount = applyRounding(rawEmi, roundingRule);
    }

    let balance = P;
    for (let i = 1; i <= N; i++) {
      const dueDate = addInstallmentOffset(startDate, i, frequency);
      const iDue = applyRounding(balance * periodicRate, roundingRule);
      let pDue = i === N ? +(balance.toFixed(2)) : applyRounding(installmentAmount - iDue, roundingRule);
      if (pDue > balance) pDue = +(balance.toFixed(2));
      const tDue = applyRounding(pDue + iDue, roundingRule);
      balance = Math.max(0, +(balance - pDue).toFixed(2));
      totalInterest = +(totalInterest + iDue).toFixed(2);

      schedule.push({
        installmentNumber: i,
        dueDate,
        principalDue: pDue,
        interestDue: iDue,
        totalDue: tDue,
        remainingPrincipal: balance,
        // Backward-compatible snake_case aliases
        installment_no: i,
        due_date: dueDate,
        principal_due: pDue,
        interest_due: iDue,
        total_due: tDue,
      });
    }
  }

  const totalInterestRounded = +(totalInterest.toFixed(2));
  const totalPayable = +(P + totalInterestRounded + processingFee).toFixed(2);

  return {
    principal: P,
    totalInterest: totalInterestRounded,
    processingFee,
    totalPayable,
    installmentAmount,
    repaymentFrequency: frequency,
    interestMethod: method,
    roundingRule,
    // Backward-compatible aliases
    emi_amount: installmentAmount,
    total_interest: totalInterestRounded,
    total_payable: totalPayable,
    schedule,
  };
}

export function generateBilingualReminder({
  customerName,
  tamilName,
  loanNumber,
  principalDue,
  interestDue,
  totalDue,
  dueDate,
  tone = 'polite',
  language = 'bilingual',
}) {
  const pStr = formatINR(principalDue);
  const iStr = formatINR(interestDue);
  const tStr = formatINR(totalDue);
  const nameEn = customerName || 'Valued Customer';
  const nameTa = tamilName || customerName || 'வாடிக்கையாளர்';

  const enTemplates = {
    polite: `Dear ${nameEn}, gentle reminder from FinancePro: Your installment for Loan ${loanNumber} is due on ${dueDate}. Principal: ${pStr}, Interest: ${iStr}, Total Due: ${tStr}. Please pay via UPI or at our branch. Thank you!`,
    firm: `Hello ${nameEn}, your Loan ${loanNumber} payment of ${tStr} (Principal: ${pStr} + Interest: ${iStr}) due on ${dueDate} is currently overdue. Kindly clear it today to avoid late charges.`,
    final: `URGENT NOTICE - FinancePro: Dear ${nameEn}, Loan ${loanNumber} has an overdue balance of ${tStr} (Principal: ${pStr}, Interest: ${iStr}). Please settle immediately or contact our branch manager today.`,
    receipt: `Thank you ${nameEn}! FinancePro confirms receipt of ${tStr} toward Loan ${loanNumber} (Principal: ${pStr}, Interest: ${iStr}). We appreciate your timely payment.`,
  };

  const taTemplates = {
    polite: `வணக்கம் ${nameTa}, உங்கள் கடன் ${loanNumber}-க்கான தவணை (${dueDate}) செலுத்த வேண்டிய நினைவூட்டல். அசல்: ${pStr}, வட்டி: ${iStr}, மொத்த தொகை: ${tStr}. UPI அல்லது கிளையில் செலுத்தவும். நன்றி!`,
    firm: `வணக்கம் ${nameTa}, உங்கள் கடன் ${loanNumber}-க்கான தவணை ${tStr} (அசல்: ${pStr} + வட்டி: ${iStr}, தேதி: ${dueDate}) நிலுவையில் உள்ளது. தாமதக் கட்டணத்தைத் தவிர்க்க இன்றே செலுத்தவும்.`,
    final: `அவசர அறிவிப்பு - FinancePro: ${nameTa} அவர்களே, கடன் ${loanNumber}-இல் ${tStr} (அசல்: ${pStr}, வட்டி: ${iStr}) நிலுவையில் உள்ளது. தயவுசெய்து உடனே செலுத்தவும் அல்லது கிளை மேலாளரைத் தொடர்பு கொள்ளவும்.`,
    receipt: `நன்றி ${nameTa}! உங்கள் கடன் ${loanNumber}-க்கு ${tStr} (அசல்: ${pStr}, வட்டி: ${iStr}) வெற்றிகரமாக பெறப்பட்டது.`,
  };

  if (language === 'en') return enTemplates[tone] || enTemplates.polite;
  if (language === 'ta') return taTemplates[tone] || taTemplates.polite;
  return `${enTemplates[tone] || enTemplates.polite}\n\n${taTemplates[tone] || taTemplates.polite}`;
}

export function toPaise(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise) {
  return Math.round(Number(paise || 0)) / 100;
}

export function toIsoDate(val, fallback = null) {
  if (val === null || val === undefined || val === '') return fallback;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return fallback;
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return fallback;
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Deterministic overdue penalty calculation in integer paise.
 * Charges `latePenaltyRate`% on overdue unpaid installments past `gracePeriodDays`,
 * minus any `loan.penalty_paid` already collected.
 */
export function calculateOverduePenaltyPaise({
  loan,
  schedule = [],
  latePenaltyRate = 0,
  gracePeriodDays = 0,
  asOfDate = null,
}) {
  const rate = Number(latePenaltyRate ?? loan?.late_penalty_rate ?? 0);
  if (!rate || rate <= 0) return 0;

  const refDate = asOfDate ? new Date(asOfDate) : new Date();
  const refTime = Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate());
  const graceMs = Math.max(0, Number(gracePeriodDays ?? loan?.grace_period_days ?? 0)) * 86400000;

  let grossPenaltyPaise = 0;
  for (const inst of schedule) {
    if (inst.status === 'paid') continue;
    const due = new Date(inst.due_date);
    const dueTime = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
    const isOverdue = inst.status === 'overdue' || dueTime + graceMs < refTime;
    if (!isOverdue) continue;

    const remInt = Math.max(0, toPaise(inst.interest_due) - toPaise(inst.interest_paid));
    const remPrin = Math.max(0, toPaise(inst.principal_due) - toPaise(inst.principal_paid));
    const remTotal = remInt + remPrin;
    if (remTotal > 0) {
      grossPenaltyPaise += Math.round((remTotal * rate) / 100);
    }
  }

  const alreadyPaidPenaltyPaise = toPaise(loan?.penalty_paid || 0);
  return Math.max(0, grossPenaltyPaise - alreadyPaidPenaltyPaise);
}

/**
 * Shared payment allocation waterfall used by both /payments/preview and POST /payments.
 * Strict order: Penalty -> Interest -> Principal, computed in integer paise.
 */
export function allocatePayment({
  loan,
  schedule = [],
  amount,
  penaltyDue = null,
  latePenaltyRate = 0,
  gracePeriodDays = 0,
  asOfDate = null,
  paymentDate = null,
}) {
  const amountPaise = toPaise(amount);
  if (!Number.isFinite(Number(amount)) || amountPaise <= 0) {
    const err = new Error('Payment amount must be greater than zero');
    err.status = 400;
    throw err;
  }
  if (!loan) {
    const err = new Error('Loan is required');
    err.status = 404;
    throw err;
  }
  if (loan.status === 'closed') {
    const err = new Error('Loan is already closed');
    err.status = 400;
    throw err;
  }

  const payDateStr = toIsoDate(paymentDate, toIsoDate(new Date()));
  const unpaidSchedule = schedule
    .filter((r) => r.status !== 'paid')
    .sort((a, b) => Number(a.installment_no) - Number(b.installment_no));

  const penaltyPaise =
    penaltyDue !== null && penaltyDue !== undefined
      ? Math.max(0, toPaise(penaltyDue))
      : calculateOverduePenaltyPaise({
          loan,
          schedule: unpaidSchedule,
          latePenaltyRate,
          gracePeriodDays,
          asOfDate: asOfDate || payDateStr,
        });

  let remInterestPaise = 0;
  let remPrincipalPaise = 0;

  if (unpaidSchedule.length > 0) {
    for (const inst of unpaidSchedule) {
      remInterestPaise += Math.max(0, toPaise(inst.interest_due) - toPaise(inst.interest_paid));
      remPrincipalPaise += Math.max(0, toPaise(inst.principal_due) - toPaise(inst.principal_paid));
    }
  } else {
    remInterestPaise = Math.max(0, toPaise(loan.total_interest) - toPaise(loan.interest_paid));
    remPrincipalPaise = Math.max(0, toPaise(loan.principal_amount) - toPaise(loan.principal_paid));
  }

  const totalOutstandingPaise = penaltyPaise + remInterestPaise + remPrincipalPaise;
  if (amountPaise > totalOutstandingPaise) {
    const err = new Error(
      `Payment amount (${formatINR(fromPaise(amountPaise))}) exceeds total outstanding balance (${formatINR(fromPaise(totalOutstandingPaise))})`
    );
    err.status = 400;
    err.exceedsOutstanding = true;
    err.totalOutstanding = fromPaise(totalOutstandingPaise);
    throw err;
  }

  let remainingPaise = amountPaise;

  // 1. Penalty first
  const allocPenaltyPaise = Math.min(remainingPaise, penaltyPaise);
  remainingPaise -= allocPenaltyPaise;

  // 2. Settle unpaid installments sequentially: interest_due -> principal_due per installment
  let allocInterestPaise = 0;
  let allocPrincipalPaise = 0;
  const instState = unpaidSchedule.map((inst) => ({
    id: inst.id,
    installment_no: inst.installment_no,
    due_date: inst.due_date,
    original_status: inst.status,
    interest_due_p: toPaise(inst.interest_due),
    principal_due_p: toPaise(inst.principal_due),
    interest_paid_p: toPaise(inst.interest_paid),
    principal_paid_p: toPaise(inst.principal_paid),
    paid_date: inst.paid_date,
    changed: false,
  }));

  for (const st of instState) {
    if (remainingPaise <= 0) break;
    const remI = Math.max(0, st.interest_due_p - st.interest_paid_p);
    if (remI > 0) {
      const payI = Math.min(remainingPaise, remI);
      st.interest_paid_p += payI;
      allocInterestPaise += payI;
      remainingPaise -= payI;
      st.changed = true;
    }
    if (remainingPaise <= 0) break;
    const remP = Math.max(0, st.principal_due_p - st.principal_paid_p);
    if (remP > 0) {
      const payP = Math.min(remainingPaise, remP);
      st.principal_paid_p += payP;
      allocPrincipalPaise += payP;
      remainingPaise -= payP;
      st.changed = true;
    }
  }

  // 3. Apply any loan-level remainder (when no unpaid schedule rows remain)
  if (remainingPaise > 0 && unpaidSchedule.length === 0) {
    const payI = Math.min(remainingPaise, remInterestPaise);
    allocInterestPaise += payI;
    remainingPaise -= payI;
  }

  if (remainingPaise > 0) {
    allocPrincipalPaise += remainingPaise;
    remainingPaise = 0;
  }

  const installmentUpdates = [];
  for (const st of instState) {
    if (!st.changed) continue;
    const isFullyPaid =
      st.interest_paid_p >= st.interest_due_p && st.principal_paid_p >= st.principal_due_p;
    installmentUpdates.push({
      id: st.id,
      installment_no: st.installment_no,
      interest_paid: fromPaise(st.interest_paid_p),
      principal_paid: fromPaise(st.principal_paid_p),
      status: isFullyPaid ? 'paid' : 'partially_paid',
      paid_date: isFullyPaid ? payDateStr : toIsoDate(st.paid_date),
    });
  }

  const newOutstandingPaise = Math.max(0, totalOutstandingPaise - amountPaise);
  const willClose = newOutstandingPaise === 0;

  const newPrincipalPaidPaise = Math.min(
    toPaise(loan.principal_amount),
    toPaise(loan.principal_paid) + allocPrincipalPaise
  );
  const newInterestPaidPaise = Math.min(
    toPaise(loan.total_interest),
    toPaise(loan.interest_paid) + allocInterestPaise
  );
  const newPenaltyPaidPaise = toPaise(loan.penalty_paid || 0) + allocPenaltyPaise;

  return {
    penalty: fromPaise(allocPenaltyPaise),
    interest: fromPaise(allocInterestPaise),
    principal: fromPaise(allocPrincipalPaise),
    remaining_balance: fromPaise(newOutstandingPaise),
    will_close: willClose,
    total_outstanding_before: fromPaise(totalOutstandingPaise),
    new_principal_paid: fromPaise(newPrincipalPaidPaise),
    new_interest_paid: fromPaise(newInterestPaidPaise),
    new_penalty_paid: fromPaise(newPenaltyPaidPaise),
    installment_updates: installmentUpdates,
  };
}

/**
 * Deterministically recompute schedule and loan balances/status from remaining completed payments.
 * Used during payment reversal so reversing either the latest or an older payment stays exact.
 */
export function recomputeLoanFromPayments({ loan, schedule = [], completedPayments = [], asOfDate = null }) {
  const refDate = asOfDate ? new Date(asOfDate) : new Date();
  const refTime = Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate());

  const instStates = [...schedule]
    .sort((a, b) => Number(a.installment_no) - Number(b.installment_no))
    .map((inst) => {
      const due = new Date(inst.due_date);
      const dueTime = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
      return {
        id: inst.id,
        installment_no: inst.installment_no,
        due_date: inst.due_date,
        interest_due_p: toPaise(inst.interest_due),
        principal_due_p: toPaise(inst.principal_due),
        interest_paid_p: 0,
        principal_paid_p: 0,
        status: dueTime < refTime ? 'overdue' : 'upcoming',
        paid_date: null,
      };
    });

  let totalPenaltyPaidP = 0;
  let totalInterestPaidP = 0;
  let totalPrincipalPaidP = 0;

  const orderedPayments = [...completedPayments].sort((a, b) => {
    const da = toIsoDate(a.payment_date, '').localeCompare(toIsoDate(b.payment_date, ''));
    if (da !== 0) return da;
    return Number(a.id) - Number(b.id);
  });

  for (const p of orderedPayments) {
    const pPen = toPaise(p.allocation_penalty ?? 0);
    let pInt = toPaise(p.allocation_interest ?? p.interest_component ?? 0);
    let pPrin = toPaise(p.allocation_principal ?? p.principal_component ?? 0);
    const payDateStr = toIsoDate(p.payment_date, toIsoDate(new Date()));

    totalPenaltyPaidP += pPen;
    totalInterestPaidP += pInt;
    totalPrincipalPaidP += pPrin;

    for (const st of instStates) {
      if (pInt <= 0 && pPrin <= 0) break;
      const remI = Math.max(0, st.interest_due_p - st.interest_paid_p);
      if (pInt > 0 && remI > 0) {
        const takeI = Math.min(pInt, remI);
        st.interest_paid_p += takeI;
        pInt -= takeI;
      }
      const remP = Math.max(0, st.principal_due_p - st.principal_paid_p);
      if (pPrin > 0 && remP > 0) {
        const takeP = Math.min(pPrin, remP);
        st.principal_paid_p += takeP;
        pPrin -= takeP;
      }

      const fullyPaid = st.interest_paid_p >= st.interest_due_p && st.principal_paid_p >= st.principal_due_p;
      const anyPaid = st.interest_paid_p > 0 || st.principal_paid_p > 0;
      if (fullyPaid) {
        st.status = 'paid';
        st.paid_date = payDateStr;
      } else if (anyPaid) {
        const due = new Date(st.due_date);
        const dueTime = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
        st.status = dueTime < refTime ? 'overdue' : 'partially_paid';
      }
    }
  }

  const unpaid = instStates.filter((st) => st.status !== 'paid');
  let nextDueDate = null;
  let newStatus = 'active';
  if (instStates.length > 0) {
    if (unpaid.length === 0) {
      newStatus = 'closed';
    } else {
      nextDueDate = toIsoDate(unpaid[0].due_date);
      const hasOverdue = unpaid.some((st) => {
        const due = new Date(st.due_date);
        const dueTime = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
        return st.status === 'overdue' || dueTime < refTime;
      });
      newStatus = hasOverdue ? 'overdue' : 'active';
    }
  } else {
    const remP = Math.max(0, toPaise(loan.principal_amount) - totalPrincipalPaidP);
    const remI = Math.max(0, toPaise(loan.total_interest) - totalInterestPaidP);
    newStatus = remP === 0 && remI === 0 ? 'closed' : 'active';
  }

  return {
    principal_paid: fromPaise(Math.min(toPaise(loan.principal_amount), totalPrincipalPaidP)),
    interest_paid: fromPaise(Math.min(toPaise(loan.total_interest), totalInterestPaidP)),
    penalty_paid: fromPaise(totalPenaltyPaidP),
    next_due_date: nextDueDate,
    status: newStatus,
    schedule_states: instStates.map((st) => ({
      id: st.id,
      interest_paid: fromPaise(st.interest_paid_p),
      principal_paid: fromPaise(st.principal_paid_p),
      status: st.status,
      paid_date: st.paid_date,
    })),
  };
}
