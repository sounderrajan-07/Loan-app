import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { initDatabase, seedOrganizationRoles, seedDefaultLoanProducts } from '../src/db/index.js';

function assertSafeLocalOrTestDb(connStr) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run perf-seed in NODE_ENV=production');
  }
  if ((process.env.DB_MODE || 'auto') === 'memory') {
    return;
  }
  const u = new URL(connStr.replace(/^postgres(ql)?:/i, 'http:'));
  const host = (u.hostname || '').toLowerCase();
  const dbName = u.pathname.replace(/^\//, '').toLowerCase();
  const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  const isTestDbName = /(test|perf|qa|local|dev)/i.test(dbName);
  if (!isLocalHost || !isTestDbName || /neon\.tech|supabase|rds\.amazonaws/i.test(host)) {
    throw new Error(`Refusing to seed non-local/non-test database (host=${host}, db=${dbName})`);
  }
}

const SCALES = {
  small: { orgs: 3, customers: 1000, loans: 3000, installmentsPerLoan: 12, payments: 15000 },
  large: { orgs: 3, customers: 5000, loans: 15000, installmentsPerLoan: 12, payments: 100000 },
};

async function main() {
  const scaleArg = process.argv.find((a) => a.startsWith('--scale='))?.split('=')[1] || 'small';
  const cfg = SCALES[scaleArg];
  if (!cfg) {
    throw new Error(`Unknown --scale=${scaleArg}. Use --scale=small or --scale=large`);
  }

  const connStr = process.env.DATABASE_URL || '';
  assertSafeLocalOrTestDb(connStr);

  process.env.DB_MODE = process.env.DB_MODE || 'postgres';
  const pool = await initDatabase();

  const existingOrgs = await pool.query(`SELECT COUNT(*)::int AS cnt FROM organizations WHERE slug LIKE 'perf-org-%'`);
  if (existingOrgs.rows[0].cnt >= cfg.orgs) {
    console.log(`[perf-seed] Already seeded (${scaleArg}). Skipping.`);
    await pool.end();
    return;
  }

  const t0 = performance.now();
  const pwHash = await bcrypt.hash('Perf@1234', 4);
  const orgIds = [];
  const branchIds = [];
  const userIds = [];

  for (let o = 1; o <= cfg.orgs; o += 1) {
    const orgRes = await pool.query(
      `INSERT INTO organizations (name, slug, operating_mode, status)
       VALUES ($1, $2, 'enterprise', 'active')
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [`Perf Org ${o}`, `perf-org-${o}`]
    );
    const orgId = orgRes.rows[0].id;
    orgIds.push(orgId);

    const brRes = await pool.query(
      `INSERT INTO branches (organization_id, name, code)
       VALUES ($1, $2, $3)
       ON CONFLICT (organization_id, code) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [orgId, `Perf Branch ${o}`, `PB-${o}`]
    );
    const branchId = brRes.rows[0].id;
    branchIds.push(branchId);

    const roles = await seedOrganizationRoles(pool, orgId);
    await seedDefaultLoanProducts(pool, orgId);

    const uRes = await pool.query(
      `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name, is_active)
       VALUES ($1, $2, $3, $4, $5, 'business_owner', $6, TRUE)
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [orgId, branchId, `Perf Owner ${o}`, `owner${o}@perf.local`, pwHash, `Perf Branch ${o}`]
    );
    const userId = uRes.rows[0].id;
    userIds.push(userId);

    await pool.query(
      `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (organization_id, user_id, role_id) DO NOTHING`,
      [orgId, userId, roles.business_owner.id, branchId]
    );
  }

  // Distribute customers, loans, schedules, and payments across orgs
  const custPerOrg = Math.ceil(cfg.customers / cfg.orgs);
  const loansPerOrg = Math.ceil(cfg.loans / cfg.orgs);
  const paysPerOrg = Math.ceil(cfg.payments / cfg.orgs);

  for (let idx = 0; idx < cfg.orgs; idx += 1) {
    const orgId = orgIds[idx];
    const branchId = branchIds[idx];
    const userId = userIds[idx];

    await pool.query(
      `INSERT INTO customers (organization_id, branch_id, created_by, assigned_to, customer_code, full_name, phone, city, kyc_verified, is_active)
       SELECT
         $1::int, $2::int, $3::int, $3::int,
         'PERF-C-' || $1::int || '-' || g,
         'Perf Customer ' || g,
         LPAD((9000000000 + (($1::int * 100000) + g))::text, 10, '9'),
         CASE WHEN g % 3 = 0 THEN 'Chennai' WHEN g % 3 = 1 THEN 'Madurai' ELSE 'Coimbatore' END,
         (g % 2 = 0),
         TRUE
       FROM generate_series(1, $4) AS g
       ON CONFLICT DO NOTHING`,
      [orgId, branchId, userId, custPerOrg]
    );

    await pool.query(
      `INSERT INTO customer_verifications (organization_id, customer_id, check_type, status, verified_by)
       SELECT
         $1, c.id, 'kyc_id',
         CASE WHEN c.id % 3 = 0 THEN 'verified' WHEN c.id % 3 = 1 THEN 'pending' ELSE 'rejected' END,
         $2
       FROM customers c
       WHERE c.organization_id = $1`,
      [orgId, userId]
    );

    const custRows = await pool.query(`SELECT id FROM customers WHERE organization_id = $1 ORDER BY id ASC`, [orgId]);
    const custIds = custRows.rows.map((r) => r.id);

    await pool.query(
      `INSERT INTO loans (
         organization_id, customer_id, branch_id, created_by, assigned_to,
         loan_number, loan_type, principal_amount, interest_rate, tenure_months,
         emi_amount, total_interest, principal_paid, interest_paid,
         disbursement_date, status, pipeline_stage
       )
       SELECT
         $1,
         ($5::int[])[(g - 1) % array_length($5::int[], 1) + 1],
         $2, $3, $3,
         'PERF-L-' || $1::int || '-' || g,
         'monthly_emi',
         50000, 18, 12,
         4584, 5000,
         CASE WHEN g % 5 = 0 THEN 50000 ELSE 10000 END,
         CASE WHEN g % 5 = 0 THEN 5000 ELSE 1000 END,
         (CURRENT_DATE - ((g % 90)::int)),
         CASE WHEN g % 5 = 0 THEN 'closed' WHEN g % 4 = 0 THEN 'overdue' ELSE 'active' END,
         CASE WHEN g % 10 = 0 THEN 'review' WHEN g % 5 = 0 THEN 'closed' ELSE 'active' END
       FROM generate_series(1, $4) AS g
       ON CONFLICT DO NOTHING`,
      [orgId, branchId, userId, loansPerOrg, custIds]
    );

    await pool.query(
      `INSERT INTO repayment_schedule (
         organization_id, loan_id, installment_no, due_date,
         principal_due, interest_due, total_due, principal_paid, interest_paid, status
       )
       SELECT
         $1, l.id, i,
         (CURRENT_DATE + ((i - 6) * 30)),
         4167, 417, 4584,
         CASE WHEN i <= 4 THEN 4167 ELSE 0 END,
         CASE WHEN i <= 4 THEN 417 ELSE 0 END,
         CASE
           WHEN i <= 4 THEN 'paid'
           WHEN i = 5 AND l.status = 'overdue' THEN 'overdue'
           ELSE 'upcoming'
         END
       FROM loans l
       CROSS JOIN generate_series(1, $2) AS i
       WHERE l.organization_id = $1`,
      [orgId, cfg.installmentsPerLoan]
    );

    const loanRows = await pool.query(`SELECT id, customer_id FROM loans WHERE organization_id = $1 ORDER BY id ASC`, [orgId]);
    const loanIds = loanRows.rows.map((r) => r.id);
    const loanCustIds = loanRows.rows.map((r) => r.customer_id);

    await pool.query(
      `INSERT INTO payments (
         organization_id, loan_id, customer_id, branch_id, recorded_by,
         receipt_number, amount, allocation_principal, allocation_interest,
         payment_mode, payment_date, status
       )
       SELECT
         $1,
         ($5::int[])[(g - 1) % array_length($5::int[], 1) + 1],
         ($6::int[])[(g - 1) % array_length($6::int[], 1) + 1],
         $2, $3,
         'PERF-R-' || $1::int || '-' || g,
         2500, 2000, 500,
         CASE WHEN g % 3 = 0 THEN 'Cash' WHEN g % 3 = 1 THEN 'UPI' ELSE 'NEFT' END,
         (CURRENT_DATE - ((g % 30)::int)),
         CASE WHEN g % 25 = 0 THEN 'reversed' ELSE 'completed' END
       FROM generate_series(1, $4) AS g
       ON CONFLICT DO NOTHING`,
      [orgId, branchId, userId, paysPerOrg, loanIds, loanCustIds]
    );
  }

  console.log(`[perf-seed] Completed (${scaleArg}) in ${(performance.now() - t0).toFixed(0)}ms`);
  await pool.end();
}

main().catch((err) => {
  console.error('[perf-seed] Failed:', err.message);
  process.exit(1);
});
