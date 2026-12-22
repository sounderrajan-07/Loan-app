// Public EMI maths — a pure frontend mirror of the backend calculator
// (backend/src/utils/loanMath.js calculateLoanSchedule, monthly frequency).
// Verified against POST /api/loans/preview by scripts/check-emi.mjs for:
//   reducing 18% p.a. x 12m, flat 12% p.a. x 12m, 2% monthly x 24m (Rs 3,00,000)
// Do not diverge: change backend maths -> update here + re-run the check.

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function periodicRate(interestRate, ratePeriod) {
  const annualRate = ratePeriod === 'monthly' ? Number(interestRate || 0) * 12 : Number(interestRate || 0);
  return annualRate / 12 / 100;
}

export function calculatePublicEmi({
  principal,
  interestRate = 0,
  ratePeriod = 'annual',
  interestMethod = 'reducing',
  tenureMonths,
} = {}) {
  const P = Number(principal);
  const N = Math.floor(Number(tenureMonths));
  if (!Number.isFinite(P) || P <= 0 || !Number.isFinite(N) || N <= 0) {
    throw new Error('Principal and tenure must be positive numbers');
  }
  const rateValue = Number(interestRate ?? 0);
  if (!Number.isFinite(rateValue) || rateValue < 0) {
    throw new Error('Interest rate must be a non-negative number');
  }
  const r = periodicRate(rateValue, ratePeriod);
  const schedule = [];
  let totalInterest = 0;

  if (interestMethod === 'flat') {
    const perPeriodInterest = round2(P * r);
    const perPeriodPrincipal = round2(P / N);
    const installment = round2(perPeriodPrincipal + perPeriodInterest);
    let remaining = P;
    for (let i = 1; i <= N; i += 1) {
      const principalDue = i === N ? round2(remaining) : perPeriodPrincipal;
      const interestDue = perPeriodInterest;
      remaining = round2(Math.max(0, remaining - principalDue));
      totalInterest = round2(totalInterest + interestDue);
      schedule.push({
        installment_no: i,
        principal_due: principalDue,
        interest_due: interestDue,
        total_due: round2(principalDue + interestDue),
        remaining_principal: remaining,
      });
    }
    return { emi_amount: installment, total_interest: round2(totalInterest), total_payable: round2(P + totalInterest), schedule };
  }

  let emi;
  if (r === 0) {
    emi = round2(P / N);
  } else {
    const factor = Math.pow(1 + r, N);
    emi = round2((P * r * factor) / (factor - 1));
  }
  let balance = P;
  for (let i = 1; i <= N; i += 1) {
    const interestDue = round2(balance * r);
    let principalDue = i === N ? round2(balance) : round2(emi - interestDue);
    if (principalDue > balance) principalDue = round2(balance);
    const totalDue = round2(principalDue + interestDue);
    balance = round2(Math.max(0, balance - principalDue));
    totalInterest = round2(totalInterest + interestDue);
    schedule.push({
      installment_no: i,
      principal_due: principalDue,
      interest_due: interestDue,
      total_due: totalDue,
      remaining_principal: balance,
    });
  }
  return { emi_amount: emi, total_interest: round2(totalInterest), total_payable: round2(P + totalInterest), schedule };
}
