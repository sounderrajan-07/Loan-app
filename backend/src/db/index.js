import 'dotenv/config';
import dns from 'node:dns';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import { runMigrations } from './migrate.js';
import { isPerfEnabled, wrapPoolForPerf } from '../utils/perf.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { Pool, types } = pg;

// Return PostgreSQL DATE (OID 1082) columns as raw 'YYYY-MM-DD' strings
// instead of JS Date objects to avoid UTC/timezone off-by-one shifts.
types.setTypeParser(1082, (val) => val);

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
    const coldStartT0 = performance.now();
    const mode = process.env.DB_MODE || 'auto';
    const isProduction = process.env.NODE_ENV === 'production';
    if (isProduction && mode === 'memory') {
      throw new Error('DB_MODE=memory (pg-mem) is disabled in production');
    }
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
          const tSelect = performance.now();
          await pool.query('SELECT 1');
          if (isPerfEnabled()) {
            console.log(`[perf] db.select1 ${(performance.now() - tSelect).toFixed(1)}ms`);
          }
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
        if (mode === 'postgres' || isProduction) {
          console.error('[DB] Failed to connect to PostgreSQL (pg-mem fallback disabled):', err.message);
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
    wrapPoolForPerf(activePool);
    const tSchema = performance.now();
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8');
    await activePool.query(schemaSql);
    if (isPerfEnabled()) {
      console.log(`[perf] db.schema ${(performance.now() - tSchema).toFixed(1)}ms`);
    }
    const tMig = performance.now();
    await runMigrations(activePool, dbEngine === 'postgres' ? 'postgres' : 'memory');
    if (isPerfEnabled()) {
      console.log(`[perf] db.migrations ${(performance.now() - tMig).toFixed(1)}ms`);
    }

    const tSeed = performance.now();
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
    if (isPerfEnabled()) {
      console.log(`[perf] db.permSeed ${(performance.now() - tSeed).toFixed(1)}ms`);
      console.log(`[perf] db.coldStart ${(performance.now() - coldStartT0).toFixed(1)}ms`);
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
