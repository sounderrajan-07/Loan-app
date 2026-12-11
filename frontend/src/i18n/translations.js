export const translations = {
  en: {
    brandSub: 'Enterprise Loan Ops',
    nav: {
      dashboard: 'Dashboard',
      loans: 'Loans',
      customers: 'Customers',
      payments: 'Payments',
      communications: 'Comm Hub',
      calculator: 'EMI Calculator',
      reports: 'Reports',
    },
    actions: {
      createLoan: 'Create New Loan',
      recordPayment: 'Record Payment',
      addCustomer: 'Add Customer',
      sendReminder: 'Send Reminder',
      exportCsv: 'Export CSV',
      signOut: 'Sign Out',
    },
    kpis: {
      totalOutstanding: 'Total Outstanding',
      principalOutstanding: 'Principal Outstanding',
      interestOutstanding: 'Interest Outstanding',
      totalCollected: 'Total Collected',
      overdueAmount: 'Overdue Amount',
      activeLoans: 'Active Loans',
      customers: 'Borrowers',
    },
    status: {
      active: 'Active',
      overdue: 'Overdue',
      closed: 'Closed',
      paid: 'Paid',
      upcoming: 'Upcoming',
      partially_paid: 'Partially Paid',
      pending: 'Pending',
      fulfilled: 'Fulfilled',
      broken: 'Broken',
    },
  },
  ta: {
    brandSub: 'நிறுவன கடன் மேலாண்மை',
    nav: {
      dashboard: 'முகப்பு',
      loans: 'கடன்கள்',
      customers: 'வாடிக்கையாளர்கள்',
      payments: 'வசூல் பதிவு',
      communications: 'தொடர்பு மையம்',
      calculator: 'EMI கணிப்பான்',
      reports: 'அறிக்கைகள்',
    },
    actions: {
      createLoan: 'புதிய கடன் உருவாக்கு',
      recordPayment: 'தவணை பதிவு செய்',
      addCustomer: 'வாடிக்கையாளர் சேர்',
      sendReminder: 'நினைவூட்டல் அனுப்பு',
      exportCsv: 'CSV பதிவிறக்கம்',
      signOut: 'வெளியேறு',
    },
    kpis: {
      totalOutstanding: 'மொத்த நிலுவை',
      principalOutstanding: 'அசல் நிலுவை',
      interestOutstanding: 'வட்டி நிலுவை',
      totalCollected: 'மொத்த வசூல்',
      overdueAmount: 'தவணைத் தவறிய தொகை',
      activeLoans: 'செயலில் உள்ள கடன்கள்',
      customers: 'வாடிக்கையாளர்கள்',
    },
    status: {
      active: 'செயலில்',
      overdue: 'நிலுவையில்',
      closed: 'முடிந்தது',
      paid: 'செலுத்தப்பட்டது',
      upcoming: 'வரவிருக்கும்',
      partially_paid: 'பகுதி செலுத்தல்',
      pending: 'நிலுவை வாக்குறுதி',
      fulfilled: 'நிறைவேறியது',
      broken: 'மீறப்பட்டது',
    },
  },
};

export function formatINR(amount) {
  const num = Number(amount || 0);
  return '₹' + num.toLocaleString('en-IN', { maximumFractionDigits: 0 });
}
