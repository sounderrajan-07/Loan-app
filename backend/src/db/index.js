import 'dotenv/config';
import dns from 'node:dns';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { runMigrations } from './migrate.js';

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
        const needsSsl = /neon\.tech|sslmode=require/i.test(connectionString);
        const sanitizedConn = connectionString.replace(/([?&])channel_binding=require(&?)/i, (m, p1, p2) =>
          p2 ? p1 : ''
        );
        let pool = new Pool({
          connectionString: sanitizedConn,
          connectionTimeoutMillis: 30000,
          ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
        });
        try {
          await pool.query('SELECT 1');
        } catch (connErr) {
          if (connErr?.code === 'ENOTFOUND' && connErr?.hostname) {
            await pool.end().catch(() => {});
            const resolver = new dns.Resolver();
            resolver.setServers(['8.8.8.8', '1.1.1.1']);
            const addrs = await new Promise((resolve, reject) =>
              resolver.resolve4(connErr.hostname, (e, ips) => (e ? reject(e) : resolve(ips)))
            );
            const parsedUrl = new URL(sanitizedConn);
            let lastErr = connErr;
            let connectedPool = null;
            for (const ip of addrs) {
              const candidate = new Pool({
                host: ip,
                port: Number(parsedUrl.port || 5432),
                user: decodeURIComponent(parsedUrl.username),
                password: decodeURIComponent(parsedUrl.password),
                database: parsedUrl.pathname.replace(/^\//, ''),
                connectionTimeoutMillis: 30000,
                ssl: { rejectUnauthorized: false, servername: connErr.hostname },
              });
              try {
                await candidate.query('SELECT 1');
                connectedPool = candidate;
                break;
              } catch (ipErr) {
                lastErr = ipErr;
                await candidate.end().catch(() => {});
              }
            }
            if (!connectedPool) throw lastErr;
            pool = connectedPool;
          } else {
            throw connErr;
          }
        }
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
      const rawPool = new pgAdapter.Pool();

      // Enforce append-only immutability on audit_logs in pg-mem (mirrors PostgreSQL triggers)
      const guardAuditMutation = (sqlText) => {
        if (typeof sqlText === 'string' && /^\s*(UPDATE|DELETE)\b[\s\S]*\baudit_logs\b/i.test(sqlText)) {
          throw new Error('audit_logs is append-only: UPDATE and DELETE operations are forbidden');
        }
      };
      const origPoolQuery = rawPool.query.bind(rawPool);
      rawPool.query = async (text, params) => {
        guardAuditMutation(typeof text === 'string' ? text : text?.text);
        return origPoolQuery(text, params);
      };
      const origConnect = rawPool.connect.bind(rawPool);
      rawPool.connect = async () => {
        const client = await origConnect();
        const origClientQuery = client.query.bind(client);
        client.query = async (text, params) => {
          guardAuditMutation(typeof text === 'string' ? text : text?.text);
          return origClientQuery(text, params);
        };
        return client;
      };

      activePool = rawPool;
      dbEngine = 'pg-mem (PostgreSQL-compatible in-memory)';
    }

    // Run base schema then Phase 1+ migrations
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8');
    await activePool.query(schemaSql);
    await runMigrations(activePool, dbEngine === 'postgres' ? 'postgres' : 'memory');

    // Ensure Phase 1 & Phase 2 permissions exist and are granted to system roles
    await activePool.query(`
      INSERT INTO permissions (module, action, description) VALUES
        ('employees', 'view', 'View staff and user accounts'),
        ('employees', 'create', 'Provision new staff and user accounts'),
        ('employees', 'update', 'Activate or deactivate staff accounts'),
        ('employees', 'delete', 'Delete zero-activity staff accounts'),
        ('customers', 'delete', 'Delete zero-history customer records'),
        ('loan_products', 'view', 'View loan product templates'),
        ('loan_products', 'create', 'Create loan product templates'),
        ('loan_products', 'edit', 'Update loan product templates'),
        ('loans', 'edit', 'Edit draft loans and advance pipeline stages'),
        ('payments', 'reverse', 'Reverse a completed payment with mandatory audit reason')
      ON CONFLICT (module, action) DO NOTHING
    `);
    await activePool.query(`
      INSERT INTO role_permissions (role_id, permission_id)
      SELECT r.id, p.id
      FROM roles r
      JOIN permissions p ON (
        (p.module = 'employees' AND p.action IN ('view', 'create', 'update', 'delete'))
        OR (p.module = 'customers' AND p.action = 'delete')
        OR (p.module = 'loan_products' AND p.action IN ('view', 'create', 'edit'))
        OR (p.module = 'loans' AND p.action = 'edit')
        OR (p.module = 'payments' AND p.action = 'reverse')
      )
      WHERE r.slug = 'business_owner'
      ON CONFLICT (role_id, permission_id) DO NOTHING
    `);
    await activePool.query(`
      INSERT INTO role_permissions (role_id, permission_id)
      SELECT r.id, p.id
      FROM roles r
      JOIN permissions p ON (
        (p.module = 'loan_products' AND p.action = 'view')
        OR (p.module = 'loans' AND p.action = 'edit')
      )
      WHERE r.slug IN ('branch_manager', 'loan_officer')
      ON CONFLICT (role_id, permission_id) DO NOTHING
    `);
    await activePool.query(`
      INSERT INTO role_permissions (role_id, permission_id)
      SELECT r.id, p.id
      FROM roles r
      JOIN permissions p ON (
        (p.module = 'loan_products' AND p.action = 'view')
        OR (p.module = 'customers' AND p.action = 'edit')
      )
      WHERE r.slug = 'collection_agent'
      ON CONFLICT (role_id, permission_id) DO NOTHING
    `);
    await activePool.query(`
      INSERT INTO role_permissions (role_id, permission_id)
      SELECT r.id, p.id
      FROM roles r
      JOIN permissions p ON (p.module = 'loan_products' AND p.action = 'view')
      WHERE r.slug = 'auditor'
      ON CONFLICT (role_id, permission_id) DO NOTHING
    `);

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

export async function getPool() {
  return initDatabase();
}

export async function resetDatabaseForTests() {
  activePool = null;
  initPromise = null;
  return initDatabase();
}

export async function seedOrganizationRoles(pool, organizationId) {
  const roleDefs = [
    {
      name: 'Business Owner',
      slug: 'business_owner',
      record_scope: 'org',
      approval_limit: 100000000,
      is_system: true,
      perms: '*',
    },
    {
      name: 'Branch Manager',
      slug: 'branch_manager',
      record_scope: 'branch',
      approval_limit: 500000,
      is_system: true,
      perms: [
        ['dashboard', 'view'],
        ['customers', 'view'],
        ['customers', 'create'],
        ['customers', 'edit'],
        ['loans', 'view'],
        ['loans', 'create'],
        ['loans', 'edit'],
        ['loans', 'approve'],
        ['loan_products', 'view'],
        ['payments', 'view'],
        ['payments', 'create'],
        ['payments', 'reverse'],
        ['communications', 'view'],
        ['communications', 'create'],
        ['communications', 'edit'],
        ['reports', 'view'],
        ['reports', 'export'],
        ['settings', 'view'],
        ['audit', 'view'],
      ],
    },
    {
      name: 'Loan Officer',
      slug: 'loan_officer',
      record_scope: 'assigned',
      approval_limit: 100000,
      is_system: true,
      perms: [
        ['dashboard', 'view'],
        ['customers', 'view'],
        ['customers', 'create'],
        ['customers', 'edit'],
        ['loans', 'view'],
        ['loans', 'create'],
        ['loans', 'edit'],
        ['loan_products', 'view'],
        ['payments', 'view'],
        ['payments', 'create'],
        ['payments', 'reverse'],
        ['communications', 'view'],
        ['communications', 'create'],
        ['communications', 'edit'],
        ['reports', 'view'],
        ['settings', 'view'],
      ],
    },
    {
      name: 'Collection Agent',
      slug: 'collection_agent',
      record_scope: 'assigned',
      approval_limit: 0,
      is_system: true,
      perms: [
        ['dashboard', 'view'],
        ['customers', 'view'],
        ['customers', 'edit'],
        ['loans', 'view'],
        ['loan_products', 'view'],
        ['payments', 'view'],
        ['payments', 'create'],
        ['payments', 'reverse'],
        ['communications', 'view'],
        ['communications', 'create'],
        ['communications', 'edit'],
      ],
    },
    {
      name: 'Auditor',
      slug: 'auditor',
      record_scope: 'org',
      approval_limit: 0,
      is_system: true,
      perms: [
        ['dashboard', 'view'],
        ['customers', 'view'],
        ['customers', 'edit'],
        ['loans', 'view'],
        ['loan_products', 'view'],
        ['payments', 'view'],
        ['communications', 'view'],
        ['reports', 'view'],
        ['settings', 'view'],
        ['audit', 'view'],
      ],
    },
  ];

  const { rows: allPerms } = await pool.query('SELECT id, module, action FROM permissions');
  const permMap = new Map(allPerms.map((p) => [`${p.module}:${p.action}`, p.id]));
  const createdRoles = {};

  for (const r of roleDefs) {
    const res = await pool.query(
      `INSERT INTO roles (organization_id, name, slug, record_scope, approval_limit, is_system)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (organization_id, slug) DO UPDATE SET name = EXCLUDED.name
       RETURNING *`,
      [organizationId, r.name, r.slug, r.record_scope, r.approval_limit, r.is_system]
    );
    const role = res.rows[0];
    createdRoles[r.slug] = role;

    const targetPerms =
      r.perms === '*' ? allPerms.map((p) => p.id) : r.perms.map(([m, a]) => permMap.get(`${m}:${a}`)).filter(Boolean);

    for (const permId of targetPerms) {
      await pool.query(
        `INSERT INTO role_permissions (role_id, permission_id)
         VALUES ($1, $2) ON CONFLICT (role_id, permission_id) DO NOTHING`,
        [role.id, permId]
      );
    }
  }

  return createdRoles;
}

export async function seedDefaultLoanProducts(pool, organizationId) {
  const templates = [
    {
      name: 'Daily Collection Loan',
      code: 'DAILY-100',
      product_type: 'daily_collection',
      min_principal: 5000,
      max_principal: 200000,
      default_interest_rate: 18,
      interest_method: 'flat',
      repayment_frequency: 'daily',
      min_tenure: 30,
      max_tenure: 180,
      processing_fee_type: 'percent',
      processing_fee_value: 2,
      grace_period_days: 1,
      late_penalty_rate: 2,
      rounding_rule: 'nearest_rupee',
    },
    {
      name: 'Weekly Collection Loan',
      code: 'WEEKLY-52',
      product_type: 'weekly_collection',
      min_principal: 10000,
      max_principal: 300000,
      default_interest_rate: 20,
      interest_method: 'flat',
      repayment_frequency: 'weekly',
      min_tenure: 12,
      max_tenure: 52,
      processing_fee_type: 'percent',
      processing_fee_value: 1.5,
      grace_period_days: 2,
      late_penalty_rate: 2,
      rounding_rule: 'nearest_rupee',
    },
    {
      name: 'Monthly EMI Loan',
      code: 'MONTHLY-EMI',
      product_type: 'monthly_emi',
      min_principal: 25000,
      max_principal: 2500000,
      default_interest_rate: 18,
      interest_method: 'reducing',
      repayment_frequency: 'monthly',
      min_tenure: 3,
      max_tenure: 60,
      processing_fee_type: 'percent',
      processing_fee_value: 1,
      grace_period_days: 3,
      late_penalty_rate: 2,
      rounding_rule: 'exact_paise',
    },
    {
      name: 'Monthly Interest Loan',
      code: 'MONTHLY-INT',
      product_type: 'monthly_interest',
      min_principal: 50000,
      max_principal: 2000000,
      default_interest_rate: 18,
      interest_method: 'flat',
      repayment_frequency: 'monthly',
      min_tenure: 3,
      max_tenure: 36,
      processing_fee_type: 'flat',
      processing_fee_value: 1000,
      grace_period_days: 5,
      late_penalty_rate: 1.5,
      rounding_rule: 'nearest_rupee',
    },
    {
      name: 'Business Working Capital',
      code: 'BIZ-WC',
      product_type: 'business',
      min_principal: 50000,
      max_principal: 5000000,
      default_interest_rate: 16,
      interest_method: 'reducing',
      repayment_frequency: 'monthly',
      min_tenure: 6,
      max_tenure: 48,
      processing_fee_type: 'percent',
      processing_fee_value: 1.25,
      grace_period_days: 3,
      late_penalty_rate: 2,
      rounding_rule: 'nearest_rupee',
    },
  ];

  const created = [];
  for (const t of templates) {
    const res = await pool.query(
      `INSERT INTO loan_products
       (organization_id, name, code, product_type, min_principal, max_principal, default_interest_rate, interest_method, repayment_frequency, min_tenure, max_tenure, processing_fee_type, processing_fee_value, grace_period_days, late_penalty_rate, rounding_rule)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       ON CONFLICT (organization_id, code) DO NOTHING
       RETURNING *`,
      [
        organizationId,
        t.name,
        t.code,
        t.product_type,
        t.min_principal,
        t.max_principal,
        t.default_interest_rate,
        t.interest_method,
        t.repayment_frequency,
        t.min_tenure,
        t.max_tenure,
        t.processing_fee_type,
        t.processing_fee_value,
        t.grace_period_days,
        t.late_penalty_rate,
        t.rounding_rule,
      ]
    );
    if (res.rows[0]) created.push(res.rows[0]);
  }
  return created;
}

async function seedDatabase(pool) {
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
