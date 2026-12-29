import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { newDb } from 'pg-mem';

process.env.DB_MODE = 'memory';

import app from '../src/index.js';
import { resetDatabaseForTests, getPool, seedOrganizationRoles, seedDefaultLoanProducts } from '../src/db/index.js';
import { seedDatabase } from './helpers/seedDatabase.js';
import { runMigrations, rollbackMigration } from '../src/db/migrate.js';
import { signToken, signGlobalCustomerToken } from '../src/middleware/auth.js';
import { allocatePayment, recomputeLoanFromPayments, toIsoDate } from '../src/utils/loanMath.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let server;
let baseUrl;

async function api(urlPath, { method = 'GET', token, body, headers: extraHeaders = {} } = {}) {
  const headers = { ...extraHeaders };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data };
}

async function createOrgWithUsers(name) {
  const pool = await getPool();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Math.floor(1000 + Math.random() * 9000);
  const orgId = (
    await pool.query(
      `INSERT INTO organizations (name, slug, operating_mode) VALUES ($1, $2, 'medium') RETURNING id`,
      [name, slug]
    )
  ).rows[0].id;
  const branchId = (
    await pool.query(
      `INSERT INTO branches (organization_id, name, code) VALUES ($1, 'Main Branch', 'MAIN-01') RETURNING id`,
      [orgId]
    )
  ).rows[0].id;
  const roles = await seedOrganizationRoles(pool, orgId);
  await seedDefaultLoanProducts(pool, orgId);
  const hash = await bcrypt.hash('Password@123', 10);

  const mkUser = async (email, roleSlug) => {
    const u = (
      await pool.query(
        `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
         VALUES ($1, $2, $3, $4, $5, $6, 'Main Branch') RETURNING *`,
        [orgId, branchId, email.split('@')[0], email, hash, roleSlug]
      )
    ).rows[0];
    await pool.query(
      `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
      [orgId, u.id, roles[roleSlug].id, branchId]
    );
    return { user: u, token: signToken(u) };
  };

  return {
    orgId,
    branchId,
    owner: await mkUser(`owner@${slug}.in`, 'business_owner'),
    manager: await mkUser(`mgr@${slug}.in`, 'branch_manager'),
    officer: await mkUser(`officer@${slug}.in`, 'loan_officer'),
    agent: await mkUser(`agent@${slug}.in`, 'collection_agent'),
    auditor: await mkUser(`auditor@${slug}.in`, 'auditor'),
  };
}

async function createActiveLoan(pool, { orgId, branchId, createdBy, assignedTo, principal = 10000, interest = 1200, installments = 2 }) {
  const custCode = 'CUST-' + Math.floor(10000 + Math.random() * 89999);
  const custRes = await pool.query(
    `INSERT INTO customers (organization_id, branch_id, created_by, assigned_to, customer_code, full_name, tamil_name, phone)
     VALUES ($1, $2, $3, $4, $5, 'Karthikeyan S', 'கார்த்திகேயன்', '9876543210') RETURNING *`,
    [orgId, branchId, createdBy, assignedTo, custCode]
  );
  const customer = custRes.rows[0];

  const loanNum = 'LN-' + Math.floor(100000 + Math.random() * 899999);
  const pPerInst = +(principal / installments).toFixed(2);
  const iPerInst = +(interest / installments).toFixed(2);
  const emi = +(pPerInst + iPerInst).toFixed(2);

  const loanRes = await pool.query(
    `INSERT INTO loans
     (organization_id, branch_id, created_by, assigned_to, loan_number, customer_id, loan_type,
      principal_amount, interest_rate, rate_period, interest_type, tenure_months, emi_amount,
      total_interest, principal_paid, interest_paid, penalty_paid, disbursement_date, next_due_date, status, pipeline_stage)
     VALUES ($1, $2, $3, $4, $5, $6, 'Business Loan', $7, 12, 'annual', 'flat', $8, $9, $10, 0, 0, 0, '2026-10-01', '2026-11-01', 'active', 'active')
     RETURNING *`,
    [orgId, branchId, createdBy, assignedTo, loanNum, customer.id, principal, installments, emi, interest]
  );
  const loan = loanRes.rows[0];

  for (let i = 1; i <= installments; i++) {
    const dueStr = new Date(Date.UTC(2026, 9 + i, 1)).toISOString().slice(0, 10);
    await pool.query(
      `INSERT INTO repayment_schedule
       (organization_id, loan_id, installment_no, due_date, principal_due, interest_due, total_due, principal_paid, interest_paid, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 0, 0, 'upcoming')`,
      [orgId, loan.id, i, dueStr, pPerInst, iPerInst, emi]
    );
  }

  return { loan, customer };
}

describe('Phase 3 (Part 1) — Payments, Idempotency, Reversal & Migrations', () => {
  before(async () => {
    const seedPool = await resetDatabaseForTests();
    await seedDatabase(seedPool);
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('allocatePayment unit tests: penalty -> interest -> principal, partial, exact interest, closure, overpayment, rounding', () => {
    const baseLoan = {
      id: 1,
      principal_amount: 1000.00,
      total_interest: 100.33,
      principal_paid: 0,
      interest_paid: 0,
      penalty_paid: 0,
      status: 'overdue',
    };
    const schedule = [
      { id: 10, installment_no: 1, due_date: '2026-10-01', principal_due: 500.00, interest_due: 50.17, principal_paid: 0, interest_paid: 0, status: 'overdue' },
      { id: 11, installment_no: 2, due_date: '2026-11-01', principal_due: 500.00, interest_due: 50.16, principal_paid: 0, interest_paid: 0, status: 'upcoming' },
    ];

    // 1. Penalty only
    const penOnly = allocatePayment({ loan: baseLoan, schedule, amount: 40, penaltyDue: 50 });
    assert.equal(penOnly.penalty, 40);
    assert.equal(penOnly.interest, 0);
    assert.equal(penOnly.principal, 0);
    assert.equal(penOnly.will_close, false);

    // 2. Sequential installment allocation: clears installment #1 interest (50.17) then #1 principal (50.16)
    const exactInt = allocatePayment({ loan: baseLoan, schedule, amount: 100.33, penaltyDue: 0 });
    assert.equal(exactInt.penalty, 0);
    assert.equal(exactInt.interest, 50.17);
    assert.equal(exactInt.principal, 50.16);
    assert.equal(exactInt.remaining_balance, 1000);

    // 3. Partial payment with penalty + installment #1 interest + installment #1 principal + rounding
    const partial = allocatePayment({ loan: baseLoan, schedule, amount: 200.67, penaltyDue: 25.00 });
    assert.equal(partial.penalty, 25);
    assert.equal(partial.interest, 50.17);
    assert.equal(partial.principal, 125.5);
    assert.equal(+(partial.penalty + partial.interest + partial.principal).toFixed(2), 200.67);
    assert.equal(partial.remaining_balance, 924.66);
    assert.equal(partial.will_close, false);

    // 4. Full closure
    const full = allocatePayment({ loan: baseLoan, schedule, amount: 1150.33, penaltyDue: 50.00 });
    assert.equal(full.penalty, 50);
    assert.equal(full.interest, 100.33);
    assert.equal(full.principal, 1000);
    assert.equal(full.remaining_balance, 0);
    assert.equal(full.will_close, true);

    // 5. Overpayment rejection
    assert.throws(
      () => allocatePayment({ loan: baseLoan, schedule, amount: 1200, penaltyDue: 50.00 }),
      (err) => err.status === 400 && err.exceedsOutstanding === true
    );
  });

  it('POST /api/payments/preview is read-only, has no DB/audit side effects, and enforces tenant isolation (404)', async () => {
    const pool = await getPool();
    const orgA = await createOrgWithUsers('Preview Org A');
    const orgB = await createOrgWithUsers('Preview Org B');
    const { loan } = await createActiveLoan(pool, {
      orgId: orgA.orgId,
      branchId: orgA.branchId,
      createdBy: orgA.officer.user.id,
      assignedTo: orgA.officer.user.id,
    });

    const beforePayCnt = (await pool.query('SELECT COUNT(*)::int AS cnt FROM payments WHERE organization_id = $1', [orgA.orgId])).rows[0].cnt;
    const beforeAuditCnt = (await pool.query('SELECT COUNT(*)::int AS cnt FROM audit_logs WHERE organization_id = $1', [orgA.orgId])).rows[0].cnt;

    const okPreview = await api('/api/payments/preview', {
      method: 'POST',
      token: orgA.owner.token,
      body: { loan_id: loan.id, amount: 5600 },
    });
    assert.equal(okPreview.status, 200);
    assert.equal(okPreview.data.interest, 600);
    assert.equal(okPreview.data.principal, 5000);
    assert.equal(okPreview.data.remaining_balance, 5600);
    assert.equal(okPreview.data.will_close, false);

    // Cross-tenant preview returns 404
    const crossPreview = await api('/api/payments/preview', {
      method: 'POST',
      token: orgB.owner.token,
      body: { loan_id: loan.id, amount: 5600 },
    });
    assert.equal(crossPreview.status, 404);

    // Overpayment returns 400
    const overPreview = await api('/api/payments/preview', {
      method: 'POST',
      token: orgA.owner.token,
      body: { loan_id: loan.id, amount: 99999 },
    });
    assert.equal(overPreview.status, 400);

    const afterPayCnt = (await pool.query('SELECT COUNT(*)::int AS cnt FROM payments WHERE organization_id = $1', [orgA.orgId])).rows[0].cnt;
    const afterAuditCnt = (await pool.query('SELECT COUNT(*)::int AS cnt FROM audit_logs WHERE organization_id = $1', [orgA.orgId])).rows[0].cnt;
    assert.equal(afterPayCnt, beforePayCnt);
    assert.equal(afterAuditCnt, beforeAuditCnt);
  });

  it('POST /api/payments enforces idempotency (replay 200, 10 parallel requests, 422 mismatch) and sequential receipt numbers', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Idempotency Org');
    const { loan } = await createActiveLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.officer.user.id,
      assignedTo: org.officer.user.id,
      principal: 10000,
      interest: 1200,
      installments: 4,
    });

    // Missing idempotency key -> 400
    const noKey = await api('/api/payments', {
      method: 'POST',
      token: org.owner.token,
      body: { loan_id: loan.id, amount: 1000, payment_mode: 'UPI' },
    });
    assert.equal(noKey.status, 400);

    // 10 parallel requests with the SAME idempotency key -> exactly 1 payment created
    const sharedKey = 'idem-parallel-1';
    const parallelSame = await Promise.all(
      Array.from({ length: 10 }).map(() =>
        api('/api/payments', {
          method: 'POST',
          token: org.owner.token,
          headers: { 'Idempotency-Key': sharedKey },
          body: { loan_id: loan.id, amount: 2800, payment_mode: 'UPI', payment_date: '2026-12-18' },
        })
      )
    );
    const statuses = parallelSame.map((r) => r.status);
    assert.ok(
      statuses.every((s) => s === 201 || s === 200),
      `Unexpected statuses: ${JSON.stringify(parallelSame.map((r) => ({ s: r.status, err: r.data?.error })))}`
    );
    const receiptNums = new Set(parallelSame.map((r) => r.data.receipt_number));
    assert.equal(receiptNums.size, 1);

    // Replay same key -> 200 with identical receipt
    const replay = await api('/api/payments', {
      method: 'POST',
      token: org.owner.token,
      headers: { 'Idempotency-Key': sharedKey },
      body: { loan_id: loan.id, amount: 2800, payment_mode: 'UPI', payment_date: '2026-12-18' },
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.data.receipt_number, [...receiptNums][0]);

    // Same key with different amount -> 422
    const mismatch = await api('/api/payments', {
      method: 'POST',
      token: org.owner.token,
      headers: { 'Idempotency-Key': sharedKey },
      body: { loan_id: loan.id, amount: 2900, payment_mode: 'UPI', payment_date: '2026-12-18' },
    });
    assert.equal(mismatch.status, 422);

    // Parallel distinct keys -> unique sequential receipt numbers
    const seqCalls = await Promise.all(
      [1, 2, 3].map((idx) =>
        api('/api/payments', {
          method: 'POST',
          token: org.owner.token,
          headers: { 'Idempotency-Key': `idem-seq-${idx}` },
          body: { loan_id: loan.id, amount: 1000, payment_mode: 'Cash', payment_date: '2026-12-18' },
        })
      )
    );
    assert.ok(seqCalls.every((r) => r.status === 201));
    const allReceipts = seqCalls.map((r) => r.data.receipt_number).sort();
    assert.equal(new Set(allReceipts).size, 3);
    const seqNums = allReceipts.map((r) => Number(r.split('-')[2]));
    assert.ok(allReceipts.every((r) => /^FP-2026-\d{4}$/.test(r)));
    assert.equal(seqNums[1], seqNums[0] + 1);
    assert.equal(seqNums[2], seqNums[1] + 1);
  });

  it('POST /api/payments/:id/reverse restores closed loan, handles older payment reversal, logs audit diff, and rejects double reversal / short reason', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Reversal Org');
    const orgOther = await createOrgWithUsers('Other Reversal Org');
    const { loan } = await createActiveLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.officer.user.id,
      assignedTo: org.officer.user.id,
      principal: 10000,
      interest: 1200,
      installments: 2,
    });

    // Payment 1 (partial)
    const p1 = await api('/api/payments', {
      method: 'POST',
      token: org.owner.token,
      headers: { 'Idempotency-Key': 'rev-p1' },
      body: { loan_id: loan.id, amount: 5600, payment_mode: 'UPI', payment_date: '2026-11-05' },
    });
    assert.equal(p1.status, 201);

    // Payment 2 (closes the loan)
    const p2 = await api('/api/payments', {
      method: 'POST',
      token: org.owner.token,
      headers: { 'Idempotency-Key': 'rev-p2' },
      body: { loan_id: loan.id, amount: 5600, payment_mode: 'NEFT', payment_date: '2026-12-05' },
    });
    assert.equal(p2.status, 201);
    assert.equal(p2.data.updated_loan_status, 'closed');

    // Short reason -> 400
    const shortReason = await api(`/api/payments/${p1.data.payment.id}/reverse`, {
      method: 'POST',
      token: org.owner.token,
      body: { reason: 'oops' },
    });
    assert.equal(shortReason.status, 400);

    // Cross-tenant -> 404
    const crossRev = await api(`/api/payments/${p1.data.payment.id}/reverse`, {
      method: 'POST',
      token: orgOther.owner.token,
      body: { reason: 'Cross tenant attempt' },
    });
    assert.equal(crossRev.status, 404);

    // Reverse OLDER payment (p1) while p2 remains completed -> loan reopens with p2's allocation intact!
    const rev1 = await api(`/api/payments/${p1.data.payment.id}/reverse`, {
      method: 'POST',
      token: org.manager.token,
      body: { reason: 'Duplicate UPI entry verified with bank' },
    });
    assert.equal(rev1.status, 200);
    assert.equal(rev1.data.payment.status, 'reversed');
    assert.notEqual(rev1.data.loan.status, 'closed');
    assert.equal(Number(rev1.data.loan.principal_paid), Number(p2.data.payment.allocation_principal));
    assert.equal(Number(rev1.data.loan.interest_paid), Number(p2.data.payment.allocation_interest));

    // Double reversal -> 400
    const doubleRev = await api(`/api/payments/${p1.data.payment.id}/reverse`, {
      method: 'POST',
      token: org.owner.token,
      body: { reason: 'Second attempt' },
    });
    assert.equal(doubleRev.status, 400);

    // Verify PAYMENT_REVERSED audit log with diff and reason
    const auditRes = await pool.query(
      `SELECT * FROM audit_logs WHERE organization_id = $1 AND action = 'PAYMENT_REVERSED' AND resource_id = $2`,
      [org.orgId, p1.data.payment.id]
    );
    assert.equal(auditRes.rows.length, 1);
    assert.equal(auditRes.rows[0].reason, 'Duplicate UPI entry verified with bank');
    assert.ok(auditRes.rows[0].metadata?.changes?.status);
  });

  it('RBAC matrix: blocks auditor, customer, and super_admin in read_only support mode (403); allows permitted roles', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('RBAC Payments Org');
    const { loan, customer } = await createActiveLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.officer.user.id,
      assignedTo: org.agent.user.id,
    });

    // Customer token -> 403
    const custAcc = (
      await pool.query(
        `INSERT INTO customer_accounts (full_name, phone, password_hash, is_active)
         VALUES ('Test Customer', '9876543210', 'hash', TRUE) RETURNING *`
      )
    ).rows[0];
    await pool.query(
      `INSERT INTO customer_org_links (customer_account_id, organization_id, customer_id)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [custAcc.id, org.orgId, customer.id]
    );
    const custToken = signGlobalCustomerToken(custAcc);

    const custPay = await api('/api/payments', {
      method: 'POST',
      token: custToken,
      headers: { 'Idempotency-Key': 'rbac-cust' },
      body: { loan_id: loan.id, amount: 500 },
    });
    assert.equal(custPay.status, 403);

    // Auditor -> 403
    const audPay = await api('/api/payments', {
      method: 'POST',
      token: org.auditor.token,
      headers: { 'Idempotency-Key': 'rbac-aud' },
      body: { loan_id: loan.id, amount: 500 },
    });
    assert.equal(audPay.status, 403);

    // Super admin in read_only support mode -> 403
    let saUser = (await pool.query(`SELECT * FROM users WHERE role IN ('super_admin', 'platform_super_admin') LIMIT 1`)).rows[0];
    if (!saUser) {
      const hash = await bcrypt.hash('Password@123', 10);
      saUser = (
        await pool.query(
          `INSERT INTO users (organization_id, name, email, password_hash, role) VALUES ($1, 'Super Admin', 'sa-test@financepro.in', $2, 'super_admin') RETURNING *`,
          [org.orgId, hash]
        )
      ).rows[0];
    }
    const saToken = signToken(saUser);
    const roSession = await api(`/api/organizations/${org.orgId}/support-access`, {
      method: 'POST',
      token: saToken,
      body: { reason: 'Inspecting payments read only', duration_minutes: 15, scope: 'read_only' },
    });
    assert.equal(roSession.status, 201);

    const saRoPay = await api('/api/payments', {
      method: 'POST',
      token: saToken,
      headers: { 'Idempotency-Key': 'rbac-sa-ro', 'X-Organization-Id': String(org.orgId) },
      body: { loan_id: loan.id, amount: 500 },
    });
    assert.equal(saRoPay.status, 403);

    // Collection agent records payment -> 201, but cannot reverse -> 403
    const agPay = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'rbac-agent-1' },
      body: { loan_id: loan.id, amount: 1000, payment_mode: 'Cash' },
    });
    assert.equal(agPay.status, 201);

    const agRev = await api(`/api/payments/${agPay.data.payment.id}/reverse`, {
      method: 'POST',
      token: org.agent.token,
      body: { reason: 'Agent should not reverse' },
    });
    assert.equal(agRev.status, 403);

    // Loan officer cannot reverse -> 403
    const loRev = await api(`/api/payments/${agPay.data.payment.id}/reverse`, {
      method: 'POST',
      token: org.officer.token,
      body: { reason: 'Officer should not reverse' },
    });
    assert.equal(loRev.status, 403);

    // Super admin in full_support mode CAN reverse -> 200
    await api(`/api/organizations/${org.orgId}/support-access/revoke`, { method: 'POST', token: saToken });
    const fullSession = await api(`/api/organizations/${org.orgId}/support-access`, {
      method: 'POST',
      token: saToken,
      body: { reason: 'Full support reversal test', duration_minutes: 15, scope: 'full_support' },
    });
    assert.equal(fullSession.status, 201);

    const saFullRev = await api(`/api/payments/${agPay.data.payment.id}/reverse`, {
      method: 'POST',
      token: saToken,
      headers: { 'X-Organization-Id': String(org.orgId) },
      body: { reason: 'Authorized full support reversal' },
    });
    assert.equal(saFullRev.status, 200);
  });

  it('Migration 008 up and down works cleanly on a fresh DB copy with legacy payment backfill', async () => {
    const mem = newDb({ autoCreateForeignKeyIndices: true });
    const pgAdapter = mem.adapters.createPg();
    const copyPool = new pgAdapter.Pool();

    const schemaSql = fs.readFileSync(path.resolve(__dirname, '../src/db/schema.sql'), 'utf-8');
    await copyPool.query(schemaSql);

    // Run migrations 001..007 manually first
    const migDir = path.resolve(__dirname, '../migrations');
    await copyPool.query(`CREATE TABLE schema_migrations (filename VARCHAR(255) PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
    const preFiles = fs.readdirSync(migDir).filter((f) => f.endsWith('.sql') && !f.endsWith('.down.sql') && !f.startsWith('008_')).sort();
    for (const f of preFiles) {
      const sql = fs.readFileSync(path.join(migDir, f), 'utf-8').replace(/--\s*PG_ONLY_START[\s\S]*?--\s*PG_ONLY_END/g, '');
      await copyPool.query(sql);
      await copyPool.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [f]);
    }

    // Insert a legacy payment before 008 runs
    const orgId = (await copyPool.query(`INSERT INTO organizations (name, slug) VALUES ('Copy Org', 'copy-org') RETURNING id`)).rows[0].id;
    const custId = (await copyPool.query(`INSERT INTO customers (organization_id, customer_code, full_name, phone) VALUES ($1, 'C-1', 'Legacy User', '9876543210') RETURNING id`, [orgId])).rows[0].id;
    const loanId = (await copyPool.query(`INSERT INTO loans (organization_id, loan_number, customer_id, principal_amount, interest_rate, tenure_months, emi_amount, total_interest, disbursement_date) VALUES ($1, 'LN-1', $2, 1000, 12, 2, 550, 100, '2026-01-01') RETURNING id`, [orgId, custId])).rows[0].id;
    await copyPool.query(
      `INSERT INTO payments (organization_id, receipt_number, loan_id, customer_id, amount, principal_component, interest_component, payment_date)
       VALUES ($1, 'RCPT-OLD-1', $2, $3, 550, 500, 50, '2026-02-01')`,
      [orgId, loanId, custId]
    );

    // Run up migration (008)
    const applied = await runMigrations(copyPool, 'memory');
    assert.deepEqual(applied, ['008_phase3_payments.sql']);

    const backfilled = (await copyPool.query(`SELECT * FROM payments WHERE loan_id = $1`, [loanId])).rows[0];
    assert.equal(backfilled.status, 'completed');
    assert.equal(Number(backfilled.allocation_interest), 50);
    assert.equal(Number(backfilled.allocation_principal), 500);

    // Run down migration (008)
    await rollbackMigration(copyPool, '008_phase3_payments.sql', 'memory');
    const colCheck = await copyPool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'payments' AND column_name = 'idempotency_key'`
    );
    assert.equal(colCheck.rows.length, 0);
  });

  it('recomputeLoanFromPayments & toIsoDate handle JS Date objects from pg without producing "Sat Oct 10"', () => {
    const oct10 = new Date(2026, 9, 10); // String(oct10).slice(0, 10) === "Sat Oct 10"
    const nov10 = new Date(2026, 10, 10);
    assert.equal(toIsoDate(oct10), '2026-10-10');
    assert.equal(toIsoDate(nov10), '2026-11-10');

    const recomputed = recomputeLoanFromPayments({
      loan: { id: 1, principal_amount: 1000, total_interest: 100 },
      schedule: [
        { id: 1, installment_no: 1, due_date: oct10, principal_due: 500, interest_due: 50 },
        { id: 2, installment_no: 2, due_date: nov10, principal_due: 500, interest_due: 50 },
      ],
      completedPayments: [
        {
          id: 10,
          payment_date: oct10,
          allocation_penalty: 0,
          allocation_interest: 50,
          allocation_principal: 500,
        },
      ],
      asOfDate: new Date(2026, 9, 15),
    });

    assert.equal(recomputed.next_due_date, '2026-11-10');
    assert.equal(recomputed.schedule_states[0].paid_date, '2026-10-10');
    assert.equal(recomputed.schedule_states[0].status, 'paid');
    assert.equal(recomputed.schedule_states[1].paid_date, null);
  });
});
