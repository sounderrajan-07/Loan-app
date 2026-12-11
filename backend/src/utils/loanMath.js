export function formatINR(amount) {
  const num = Number(amount || 0);
  return '₹' + num.toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

export function calculateLoanSchedule({
  principal,
  interestRate,
  ratePeriod = 'annual',
  interestType = 'reducing',
  tenureMonths,
  disbursementDate,
}) {
  const P = Number(principal);
  const N = Number(tenureMonths);
  const rawRate = Number(interestRate);

  const monthlyRate =
    ratePeriod === 'monthly' ? rawRate / 100 : rawRate / 12 / 100;

  const schedule = [];
  let totalInterest = 0;
  let emi = 0;

  const startDate = disbursementDate ? new Date(disbursementDate) : new Date();

  if (interestType === 'flat') {
    const monthlyInterest = +(P * monthlyRate).toFixed(2);
    const monthlyPrincipal = +(P / N).toFixed(2);
    emi = +(monthlyPrincipal + monthlyInterest).toFixed(2);
    totalInterest = +(monthlyInterest * N).toFixed(2);

    let remainingP = P;
    for (let i = 1; i <= N; i++) {
      const due = new Date(startDate);
      due.setMonth(due.getMonth() + i);
      const pDue = i === N ? +remainingP.toFixed(2) : monthlyPrincipal;
      remainingP = +(remainingP - pDue).toFixed(2);
      schedule.push({
        installment_no: i,
        due_date: due.toISOString().slice(0, 10),
        principal_due: pDue,
        interest_due: monthlyInterest,
        total_due: +(pDue + monthlyInterest).toFixed(2),
      });
    }
  } else {
    // Reducing balance EMI
    if (monthlyRate === 0) {
      emi = +(P / N).toFixed(2);
    } else {
      const factor = Math.pow(1 + monthlyRate, N);
      emi = +((P * monthlyRate * factor) / (factor - 1)).toFixed(2);
    }

    let balance = P;
    for (let i = 1; i <= N; i++) {
      const due = new Date(startDate);
      due.setMonth(due.getMonth() + i);
      const iDue = +(balance * monthlyRate).toFixed(2);
      let pDue = +(emi - iDue).toFixed(2);
      if (i === N) {
        pDue = +balance.toFixed(2);
      }
      balance = Math.max(0, +(balance - pDue).toFixed(2));
      totalInterest = +(totalInterest + iDue).toFixed(2);
      schedule.push({
        installment_no: i,
        due_date: due.toISOString().slice(0, 10),
        principal_due: pDue,
        interest_due: iDue,
        total_due: +(pDue + iDue).toFixed(2),
      });
    }
  }

  return {
    emi_amount: emi,
    total_interest: +totalInterest.toFixed(2),
    total_payable: +(P + totalInterest).toFixed(2),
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
