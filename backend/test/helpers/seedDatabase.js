import bcrypt from 'bcryptjs';
import { seedOrganizationRoles, seedDefaultLoanProducts } from '../../src/db/index.js';
export async function seedDatabase(pool) {
  console.log('[DB] Seeding FinancePro sample portfolio...');
  const passwordHash = await bcrypt.hash('Finance@123', 10);

  const orgRes = await pool.query(
    `SELECT id FROM organizations WHERE slug = 'financepro-demo' LIMIT 1`
  );
  const orgId = orgRes.rows[0].id;
  const branchRes = await pool.query(
    `SELECT id FROM branches WHERE organization_id = $1 AND code = 'CHN-01' LIMIT 1`,
    [orgId]
  );
  const branchId = branchRes.rows[0].id;

  const roles = await seedOrganizationRoles(pool, orgId);
  await seedDefaultLoanProducts(pool, orgId);

  const userRes = await pool.query(
    `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name, preferred_lang)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [orgId, branchId, 'Arjun Kumar', 'admin@financepro.in', passwordHash, 'business_owner', 'Chennai Main Branch', 'en']
  );
  const adminUserId = userRes.rows[0].id;

  await pool.query(
    `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (organization_id, user_id, role_id) DO NOTHING`,
    [orgId, adminUserId, roles.business_owner.id, branchId]
  );

  const customersData = [
    [
      'FP-CUST-101',
      'Karthikeyan Subramanian',
      'கார்த்திகேயன் சுப்பிரமணியன்',
      '9840123456',
      '9840123456',
      'karthik.traders@gmail.com',
      '42, Anna Salai, T. Nagar',
      'Chennai',
      'Aadhaar',
      'XXXX-XXXX-4821',
      true,
      'ta',
      92,
      'Textile wholesale merchant, punctual payer',
    ],
    [
      'FP-CUST-102',
      'Meenakshi Sundaram',
      'மீனாட்சி சுந்தரம்',
      '9841223344',
      '9841223344',
      'meenakshi.silk@yahoo.com',
      '18, Gandhi Road, Kanchipuram',
      'Kanchipuram',
      'PAN',
      'ABCPM1234K',
      true,
      'ta',
      88,
      'Silk saree boutique owner',
    ],
    [
      'FP-CUST-103',
      'Senthil Nathan R',
      'செந்தில் நாதன்',
      '9443112299',
      '9443112299',
      'senthil.auto@gmail.com',
      '105, Avinashi Road, Peelamedu',
      'Coimbatore',
      'Aadhaar',
      'XXXX-XXXX-7732',
      true,
      'ta',
      64,
      'Auto spare parts shop — occasional 5-day delay',
    ],
    [
      'FP-CUST-104',
      'Priya Darshini V',
      'பிரியா தர்ஷினி',
      '9790887766',
      '9790887766',
      'priya.catering@gmail.com',
      '7, KK Nagar Main Rd',
      'Madurai',
      'Aadhaar',
      'XXXX-XXXX-9014',
      true,
      'en',
      95,
      'Catering & event supplies business',
    ],
    [
      'FP-CUST-105',
      'Muruganandam P',
      'முருகானந்தம் பி',
      '9962554433',
      '9962554433',
      'murugan.hardware@gmail.com',
      '29, Bazaar Street',
      'Salem',
      'Voter ID',
      'TN/14/289104',
      false,
      'ta',
      71,
      'Hardware store expansion loan',
    ],
  ];

  const customerIds = [];
  for (const c of customersData) {
    const res = await pool.query(
      `INSERT INTO customers
       (organization_id, branch_id, assigned_to, created_by, customer_code, full_name, tamil_name, phone, whatsapp_number, email, address, city, kyc_type, kyc_number, kyc_verified, preferred_language, trust_score, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
      [orgId, branchId, adminUserId, adminUserId, ...c]
    );
    customerIds.push(res.rows[0].id);
  }

  // Create 5 realistic loans with schedules & payments
  const loansSeed = [
    {
      loan_number: 'LN-2026-001',
      customer_id: customerIds[0],
      loan_type: 'Business Working Capital',
      principal_amount: 500000,
      interest_rate: 18,
      rate_period: 'annual',
      interest_type: 'reducing',
      tenure_months: 12,
      emi_amount: 45840,
      total_interest: 50080,
      principal_paid: 195000,
      interest_paid: 31200,
      disbursement_date: '2026-07-10',
      next_due_date: '2026-12-15',
      status: 'active',
      collateral_note: 'Shop lease & post-dated cheques',
      paidCount: 5,
      overdueCount: 0,
    },
    {
      loan_number: 'LN-2026-002',
      customer_id: customerIds[1],
      loan_type: 'Inventory Finance',
      principal_amount: 300000,
      interest_rate: 1.5,
      rate_period: 'monthly',
      interest_type: 'flat',
      tenure_months: 10,
      emi_amount: 34500,
      total_interest: 45000,
      principal_paid: 120000,
      interest_paid: 18000,
      disbursement_date: '2026-08-01',
      next_due_date: '2026-12-10',
      status: 'active',
      collateral_note: 'Gold ornament pledge receipt #G-441',
      paidCount: 4,
      overdueCount: 0,
    },
    {
      loan_number: 'LN-2026-003',
      customer_id: customerIds[2],
      loan_type: 'Vehicle / Machinery Loan',
      principal_amount: 250000,
      interest_rate: 21,
      rate_period: 'annual',
      interest_type: 'reducing',
      tenure_months: 12,
      emi_amount: 23278,
      total_interest: 29336,
      principal_paid: 56000,
      interest_paid: 12500,
      disbursement_date: '2026-07-05',
      next_due_date: '2026-11-05',
      status: 'overdue',
      collateral_note: 'Commercial vehicle RC hypothecation',
      paidCount: 3,
      overdueCount: 2,
    },
    {
      loan_number: 'LN-2026-004',
      customer_id: customerIds[3],
      loan_type: 'Equipment Loan',
      principal_amount: 150000,
      interest_rate: 16,
      rate_period: 'annual',
      interest_type: 'reducing',
      tenure_months: 6,
      emi_amount: 26181,
      total_interest: 7086,
      principal_paid: 150000,
      interest_paid: 7086,
      disbursement_date: '2026-06-01',
      next_due_date: null,
      status: 'closed',
      collateral_note: 'Personal guarantee',
      paidCount: 6,
      overdueCount: 0,
    },
    {
      loan_number: 'LN-2026-005',
      customer_id: customerIds[4],
      loan_type: 'Shop Expansion Loan',
      principal_amount: 400000,
      interest_rate: 1.75,
      rate_period: 'monthly',
      interest_type: 'flat',
      tenure_months: 12,
      emi_amount: 40333,
      total_interest: 84000,
      principal_paid: 66666,
      interest_paid: 14000,
      disbursement_date: '2026-09-12',
      next_due_date: '2026-12-02',
      status: 'overdue',
      collateral_note: 'Property title deed copy + 2 guarantors',
      paidCount: 2,
      overdueCount: 1,
    },
  ];

  const loanIds = [];
  for (const l of loansSeed) {
    const res = await pool.query(
      `INSERT INTO loans
       (organization_id, branch_id, assigned_to, loan_number, customer_id, loan_type, principal_amount, interest_rate, rate_period, interest_type, tenure_months, emi_amount, total_interest, principal_paid, interest_paid, disbursement_date, next_due_date, status, collateral_note, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id`,
      [
        orgId,
        branchId,
        adminUserId,
        l.loan_number,
        l.customer_id,
        l.loan_type,
        l.principal_amount,
        l.interest_rate,
        l.rate_period,
        l.interest_type,
        l.tenure_months,
        l.emi_amount,
        l.total_interest,
        l.principal_paid,
        l.interest_paid,
        l.disbursement_date,
        l.next_due_date,
        l.status,
        l.collateral_note,
        adminUserId,
      ]
    );
    const loanId = res.rows[0].id;
    loanIds.push(loanId);

    // Generate schedule rows
    const monthlyPrincipal = +(l.principal_amount / l.tenure_months).toFixed(2);
    const monthlyInterest = +(l.total_interest / l.tenure_months).toFixed(2);
    const baseDate = new Date(l.disbursement_date);

    for (let i = 1; i <= l.tenure_months; i++) {
      const due = new Date(baseDate);
      due.setMonth(due.getMonth() + i);
      const dueStr = due.toISOString().slice(0, 10);
      let rowStatus = 'upcoming';
      let pPaid = 0;
      let iPaid = 0;
      let paidDate = null;

      if (i <= l.paidCount) {
        rowStatus = 'paid';
        pPaid = monthlyPrincipal;
        iPaid = monthlyInterest;
        paidDate = dueStr;
      } else if (i <= l.paidCount + l.overdueCount) {
        rowStatus = 'overdue';
      }

      await pool.query(
        `INSERT INTO repayment_schedule
         (organization_id, loan_id, installment_no, due_date, principal_due, interest_due, total_due, principal_paid, interest_paid, status, paid_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          orgId,
          loanId,
          i,
          dueStr,
          monthlyPrincipal,
          monthlyInterest,
          +(monthlyPrincipal + monthlyInterest).toFixed(2),
          pPaid,
          iPaid,
          rowStatus,
          paidDate,
        ]
      );
    }
  }

  // Seed Payments
  const paymentsSeed = [
    ['FP-2026-0001', loanIds[0], customerIds[0], 45840, 39000, 6840, 'UPI', 'UPI/6289104421', '2026-11-15', 'November EMI received on time'],
    ['FP-2026-0002', loanIds[1], customerIds[1], 34500, 30000, 4500, 'NEFT', 'NEFT-SBIN004912', '2026-11-10', 'Monthly installment'],
    ['FP-2026-0003', loanIds[2], customerIds[2], 23278, 18800, 4478, 'Cash', 'CASH-BR-109', '2026-10-06', 'Paid at Chennai branch'],
    ['FP-2026-0004', loanIds[3], customerIds[3], 26181, 25000, 1181, 'UPI', 'UPI/6301198223', '2026-12-01', 'Final settlement EMI'],
    ['FP-2026-0005', loanIds[4], customerIds[4], 40333, 33333, 7000, 'UPI', 'UPI/6294401129', '2026-11-12', '2nd installment cleared'],
  ];

  for (const p of paymentsSeed) {
    await pool.query(
      `INSERT INTO payments
       (organization_id, branch_id, receipt_number, loan_id, customer_id, amount, principal_component, interest_component, allocation_penalty, allocation_interest, allocation_principal, status, payment_mode, reference_no, payment_date, notes, recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,0,$8,$7,'completed',$9,$10,$11,$12,$13)`,
      [orgId, branchId, ...p, adminUserId]
    );
  }
  await pool.query(
    `INSERT INTO receipt_counters (organization_id, year, last_seq)
     VALUES ($1, 2026, $2)
     ON CONFLICT (organization_id, year) DO UPDATE SET last_seq = GREATEST(receipt_counters.last_seq, EXCLUDED.last_seq)`,
    [orgId, paymentsSeed.length]
  );

  // Seed Communications & Promise-to-Pay
  const commsSeed = [
    [
      customerIds[2],
      loanIds[2],
      'WhatsApp',
      'outbound',
      'ta',
      'firm',
      'வணக்கம் செந்தில் நாதன், உங்கள் கடன் LN-2026-003 தவணை ₹23,278 நிலுவையில் உள்ளது. தயவுசெய்து விரைவில் செலுத்தவும்.',
      'Promise to Pay',
      'Arjun Kumar',
    ],
    [
      customerIds[4],
      loanIds[4],
      'Phone Call',
      'outbound',
      'ta',
      'polite',
      'Spoke with Muruganandam regarding Dec 2 installment (₹40,333). Requested 4 days extension due to supplier payment delay.',
      'Requested Extension',
      'Arjun Kumar',
    ],
    [
      customerIds[0],
      loanIds[0],
      'WhatsApp',
      'outbound',
      'bilingual',
      'receipt',
      'Thank you Karthikeyan! Received ₹45,840 for LN-2026-001. நன்றி! உங்கள் தவணை ₹45,840 பெறப்பட்டது.',
      'Paid',
      'Arjun Kumar',
    ],
  ];

  for (const cm of commsSeed) {
    await pool.query(
      `INSERT INTO communications
       (organization_id, created_by, customer_id, loan_id, channel, direction, language, tone, message_text, outcome, staff_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [orgId, adminUserId, ...cm]
    );
  }

  await pool.query(
    `INSERT INTO promise_to_pay (organization_id, assigned_to, created_by, customer_id, loan_id, promised_amount, promised_date, status, notes)
     VALUES
     ($1, $2, $2, $3, $4, 23278, '2026-12-12', 'pending', 'Borrower promised UPI transfer after 4 PM'),
     ($1, $2, $2, $5, $6, 40333, '2026-12-11', 'pending', 'Will clear via NEFT once hardware invoice settles')`,
    [orgId, adminUserId, customerIds[2], loanIds[2], customerIds[4], loanIds[4]]
  );
}

