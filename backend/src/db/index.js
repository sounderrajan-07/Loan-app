import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { Pool } = pg;

let activePool = null;
let initPromise = null;
let dbEngine = 'postgres';

export function getDbEngine() {
  return dbEngine;
}

export async function initDatabase() {
  if (activePool) return activePool;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const mode = process.env.DB_MODE || 'auto';
    const connectionString =
      process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/financepro';

    if (mode !== 'memory') {
      try {
        const pool = new Pool({
          connectionString,
          connectionTimeoutMillis: 2500,
        });
        await pool.query('SELECT 1');
        activePool = pool;
        dbEngine = 'postgres';
        console.log('[DB] Connected to PostgreSQL:', connectionString.replace(/:[^:@]+@/, ':***@'));
      } catch (err) {
        if (mode === 'postgres') {
          console.error('[DB] Failed to connect to PostgreSQL and DB_MODE=postgres:', err.message);
          throw err;
        }
        console.warn(
          `[DB] PostgreSQL not reachable (${err.message}). Starting embedded PostgreSQL engine (pg-mem) for seamless local operation.`
        );
      }
    }

    if (!activePool) {
      const { newDb } = await import('pg-mem');
      const mem = newDb({ autoCreateForeignKeyIndices: true });
      const pgAdapter = mem.adapters.createPg();
      activePool = new pgAdapter.Pool();
      dbEngine = 'pg-mem (PostgreSQL-compatible in-memory)';
    }

    // Run schema
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8');
    await activePool.query(schemaSql);

    // Seed if users table is empty
    const { rows } = await activePool.query('SELECT COUNT(*)::int AS cnt FROM users');
    if (rows[0].cnt === 0) {
      await seedDatabase(activePool);
    }

    return activePool;
  })();

  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

export async function query(text, params = []) {
  const pool = await initDatabase();
  return pool.query(text, params);
}

async function seedDatabase(pool) {
  console.log('[DB] Seeding FinancePro sample portfolio...');
  const passwordHash = await bcrypt.hash('Finance@123', 10);

  await pool.query(
    `INSERT INTO users (name, email, password_hash, role, branch_name, preferred_lang)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    ['Arjun Kumar', 'admin@financepro.in', passwordHash, 'admin', 'Chennai Main Branch', 'en']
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
       (customer_code, full_name, tamil_name, phone, whatsapp_number, email, address, city, kyc_type, kyc_number, kyc_verified, preferred_language, trust_score, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      c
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
       (loan_number, customer_id, loan_type, principal_amount, interest_rate, rate_period, interest_type, tenure_months, emi_amount, total_interest, principal_paid, interest_paid, disbursement_date, next_due_date, status, collateral_note, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,1) RETURNING id`,
      [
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
         (loan_id, installment_no, due_date, principal_due, interest_due, total_due, principal_paid, interest_paid, status, paid_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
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
    ['RCPT-2601', loanIds[0], customerIds[0], 45840, 39000, 6840, 'UPI', 'UPI/6289104421', '2026-11-15', 'November EMI received on time'],
    ['RCPT-2602', loanIds[1], customerIds[1], 34500, 30000, 4500, 'NEFT', 'NEFT-SBIN004912', '2026-11-10', 'Monthly installment'],
    ['RCPT-2603', loanIds[2], customerIds[2], 23278, 18800, 4478, 'Cash', 'CASH-BR-109', '2026-10-06', 'Paid at Chennai branch'],
    ['RCPT-2604', loanIds[3], customerIds[3], 26181, 25000, 1181, 'UPI', 'UPI/6301198223', '2026-12-01', 'Final settlement EMI'],
    ['RCPT-2605', loanIds[4], customerIds[4], 40333, 33333, 7000, 'UPI', 'UPI/6294401129', '2026-11-12', '2nd installment cleared'],
  ];

  for (const p of paymentsSeed) {
    await pool.query(
      `INSERT INTO payments
       (receipt_number, loan_id, customer_id, amount, principal_component, interest_component, payment_mode, reference_no, payment_date, notes, recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,1)`,
      p
    );
  }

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
       (customer_id, loan_id, channel, direction, language, tone, message_text, outcome, staff_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      cm
    );
  }

  await pool.query(
    `INSERT INTO promise_to_pay (customer_id, loan_id, promised_amount, promised_date, status, notes)
     VALUES
     ($1, $2, 23278, '2026-12-12', 'pending', 'Borrower promised UPI transfer after 4 PM'),
     ($3, $4, 40333, '2026-12-11', 'pending', 'Will clear via NEFT once hardware invoice settles')`,
    [customerIds[2], loanIds[2], customerIds[4], loanIds[4]]
  );
}
