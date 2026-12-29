import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

process.env.DB_MODE = 'memory';

import app from '../src/index.js';
import { resetDatabaseForTests, getPool, seedOrganizationRoles, seedDefaultLoanProducts } from '../src/db/index.js';
import { seedDatabase } from './helpers/seedDatabase.js';
import { signToken, signGlobalCustomerToken } from '../src/middleware/auth.js';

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
    agent: await mkUser(`agent@${slug}.in`, 'collection_agent'),
    auditor: await mkUser(`auditor@${slug}.in`, 'auditor'),
  };
}

async function createLoanWithSchedule(pool, { orgId, branchId, createdBy, assignedTo, dueDate = '2026-10-01', status = 'overdue' }) {
  const custCode = 'CUST-' + Math.floor(10000 + Math.random() * 89999);
  const customer = (
    await pool.query(
      `INSERT INTO customers (organization_id, branch_id, created_by, assigned_to, customer_code, full_name, tamil_name, phone)
       VALUES ($1, $2, $3, $4, $5, 'Murugan P', 'முருகன்', '9876543211') RETURNING *`,
      [orgId, branchId, createdBy, assignedTo, custCode]
    )
  ).rows[0];

  const loanNum = 'LN-' + Math.floor(100000 + Math.random() * 899999);
  const loan = (
    await pool.query(
      `INSERT INTO loans
       (organization_id, branch_id, created_by, assigned_to, loan_number, customer_id, loan_type,
        principal_amount, interest_rate, rate_period, interest_type, tenure_months, emi_amount,
        total_interest, principal_paid, interest_paid, penalty_paid, disbursement_date, next_due_date, status, pipeline_stage)
       VALUES ($1, $2, $3, $4, $5, $6, 'Business Loan', 10000, 12, 'annual', 'flat', 2, 5600, 1200, 0, 0, 0, '2026-09-01', $7, $8, 'active')
       RETURNING *`,
      [orgId, branchId, createdBy, assignedTo, loanNum, customer.id, dueDate, status]
    )
  ).rows[0];

  await pool.query(
    `INSERT INTO repayment_schedule
     (organization_id, loan_id, installment_no, due_date, principal_due, interest_due, total_due, principal_paid, interest_paid, status)
     VALUES ($1, $2, 1, $3, 5000, 600, 5600, 0, 0, $4),
            ($1, $2, 2, '2027-02-01', 5000, 600, 5600, 0, 0, 'upcoming')`,
    [orgId, loan.id, dueDate, status === 'overdue' ? 'overdue' : 'upcoming']
  );

  return { loan, customer };
}

describe('Phase 3 (Part 2) — Agent Cashbook, Handovers & Core Reports', () => {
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

  it('Cashbook excludes reversed/non-cash payments, deducts verified handovers, validates amount <= cash_in_hand, and enforces RBAC (403)', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Cashbook Org');
    const { loan } = await createLoanWithSchedule(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent.user.id,
      status: 'active',
      dueDate: '2027-01-15',
    });

    // Agent records 2 Cash payments (2000 + 1500) and 1 UPI payment (1000)
    const c1 = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'cb-c1' },
      body: { loan_id: loan.id, amount: 2000, payment_mode: 'Cash', payment_date: '2026-12-10' },
    });
    assert.equal(c1.status, 201);

    const c2 = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'cb-c2' },
      body: { loan_id: loan.id, amount: 1500, payment_mode: 'Cash', payment_date: '2026-12-11' },
    });
    assert.equal(c2.status, 201);

    const u1 = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'cb-u1' },
      body: { loan_id: loan.id, amount: 1000, payment_mode: 'UPI', payment_date: '2026-12-11' },
    });
    assert.equal(u1.status, 201);

    // Reverse c2 (1500 Cash) -> Cash collected must drop to 2000
    const rev = await api(`/api/payments/${c2.data.payment.id}/reverse`, {
      method: 'POST',
      token: org.manager.token,
      body: { reason: 'Wrong cash entry reversed' },
    });
    assert.equal(rev.status, 200);

    // Agent views own cashbook
    const cbRes = await api('/api/cashbook', { token: org.agent.token });
    assert.equal(cbRes.status, 200);
    assert.equal(cbRes.data.summary.cash_collected, 2000);
    assert.equal(cbRes.data.summary.cash_in_hand, 2000);

    // Agent cannot view another user's cashbook -> 403
    const cbOther = await api(`/api/cashbook?agent_id=${org.owner.user.id}`, { token: org.agent.token });
    assert.equal(cbOther.status, 403);

    // Handover exceeding cash_in_hand (2500 > 2000) -> 400
    const overHo = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      body: { amount: 2500, reference_note: 'Too much' },
    });
    assert.equal(overHo.status, 400);

    // Auditor blocked from creating handover -> 403
    const audHo = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.auditor.token,
      body: { agent_id: org.agent.user.id, amount: 500 },
    });
    assert.equal(audHo.status, 403);

    // Super admin in read_only mode blocked -> 403
    let saUser = (await pool.query(`SELECT * FROM users WHERE role IN ('super_admin', 'platform_super_admin') LIMIT 1`)).rows[0];
    if (!saUser) {
      const hash = await bcrypt.hash('Password@123', 10);
      saUser = (
        await pool.query(
          `INSERT INTO users (organization_id, name, email, password_hash, role) VALUES ($1, 'Super Admin', 'sa-cb@financepro.in', $2, 'super_admin') RETURNING *`,
          [org.orgId, hash]
        )
      ).rows[0];
    }
    const saToken = signToken(saUser);
    await api(`/api/organizations/${org.orgId}/support-access`, {
      method: 'POST',
      token: saToken,
      body: { reason: 'Read only cashbook check', duration_minutes: 15, scope: 'read_only' },
    });
    const saRoHo = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: saToken,
      headers: { 'X-Organization-Id': String(org.orgId) },
      body: { agent_id: org.agent.user.id, amount: 500 },
    });
    assert.equal(saRoHo.status, 403);

    // Agent submits valid handover of 1200 -> 201
    const hoRes = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      body: { amount: 1200, reference_note: 'Morning cash deposit' },
    });
    assert.equal(hoRes.status, 201);
    assert.equal(hoRes.data.status, 'pending');

    // Agent cannot verify own handover -> 403
    const agVerify = await api(`/api/cashbook/handovers/${hoRes.data.id}/verify`, {
      method: 'POST',
      token: org.agent.token,
      body: { status: 'verified' },
    });
    assert.equal(agVerify.status, 403);

    // Branch manager verifies handover -> 200
    const mgrVerify = await api(`/api/cashbook/handovers/${hoRes.data.id}/verify`, {
      method: 'POST',
      token: org.manager.token,
      body: { status: 'verified' },
    });
    assert.equal(mgrVerify.status, 200);
    assert.equal(mgrVerify.data.status, 'verified');

    // Cashbook now shows 2000 collected, 1200 handed over, 800 cash in hand
    const cbAfter = await api('/api/cashbook', { token: org.owner.token });
    assert.equal(cbAfter.status, 200);
    assert.equal(cbAfter.data.summary.cash_collected, 2000);
    assert.equal(cbAfter.data.summary.cash_handed_over, 1200);
    assert.equal(cbAfter.data.summary.cash_in_hand, 800);
  });

  it('Core Reports (collections, overdue, portfolio) compute accurate totals, enforce tenant isolation, and block customer tokens (403)', async () => {
    const pool = await getPool();
    const orgA = await createOrgWithUsers('Reports Org A');
    const orgB = await createOrgWithUsers('Reports Org B');

    const { loan: loanA, customer: custA } = await createLoanWithSchedule(pool, {
      orgId: orgA.orgId,
      branchId: orgA.branchId,
      createdBy: orgA.owner.user.id,
      assignedTo: orgA.agent.user.id,
      dueDate: '2026-10-01',
      status: 'overdue',
    });

    // Record 1 Cash (2000), 1 UPI (1000), 1 NEFT (500, then reversed)
    await api('/api/payments', {
      method: 'POST',
      token: orgA.owner.token,
      headers: { 'Idempotency-Key': 'rep-p1' },
      body: { loan_id: loanA.id, amount: 2000, payment_mode: 'Cash', payment_date: '2026-12-10' },
    });
    await api('/api/payments', {
      method: 'POST',
      token: orgA.owner.token,
      headers: { 'Idempotency-Key': 'rep-p2' },
      body: { loan_id: loanA.id, amount: 1000, payment_mode: 'UPI', payment_date: '2026-12-11' },
    });
    const p3 = await api('/api/payments', {
      method: 'POST',
      token: orgA.owner.token,
      headers: { 'Idempotency-Key': 'rep-p3' },
      body: { loan_id: loanA.id, amount: 500, payment_mode: 'NEFT', payment_date: '2026-12-12' },
    });
    await api(`/api/payments/${p3.data.payment.id}/reverse`, {
      method: 'POST',
      token: orgA.owner.token,
      body: { reason: 'NEFT bounced reversal' },
    });

    // Collections report (orgA)
    const colA = await api('/api/reports/collections?from_date=2026-12-01&to_date=2026-12-31', { token: orgA.auditor.token });
    assert.equal(colA.status, 200);
    assert.equal(colA.data.summary.total_collected, 3000);
    assert.equal(colA.data.summary.total_reversed, 500);
    assert.equal(colA.data.by_mode.cash, 2000);
    assert.equal(colA.data.by_mode.upi, 1000);

    // Tenant isolation: orgB sees 0
    const colB = await api('/api/reports/collections', { token: orgB.owner.token });
    assert.equal(colB.status, 200);
    assert.equal(colB.data.summary.total_collected, 0);
    assert.equal(colB.data.rows.length, 0);

    // Overdue report (orgA)
    const ovA = await api('/api/reports/overdue?as_of_date=2026-12-18', { token: orgA.owner.token });
    assert.equal(ovA.status, 200);
    assert.equal(ovA.data.summary.overdue_loans_count, 1);
    assert.ok(ovA.data.rows[0].days_past_due > 0);
    assert.equal(ovA.data.rows[0].loan_number, loanA.loan_number);

    const ovB = await api('/api/reports/overdue?as_of_date=2026-12-18', { token: orgB.owner.token });
    assert.equal(ovB.data.summary.overdue_loans_count, 0);

    // Portfolio report (orgA)
    const portA = await api('/api/reports/portfolio', { token: orgA.owner.token });
    assert.equal(portA.status, 200);
    assert.equal(portA.data.summary.active_loans_count, 1);
    assert.equal(portA.data.summary.total_disbursed, 10000);
    assert.equal(portA.data.summary.total_collected, 3000);

    // Customer token blocked with 403
    const custAcc = (
      await pool.query(
        `INSERT INTO customer_accounts (full_name, phone, password_hash, is_active)
         VALUES ('Test Customer', '9876543211', 'hash', TRUE) RETURNING *`
      )
    ).rows[0];
    await pool.query(
      `INSERT INTO customer_org_links (customer_account_id, organization_id, customer_id)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [custAcc.id, orgA.orgId, custA.id]
    );
    const custToken = signGlobalCustomerToken(custAcc);
    const custRep = await api('/api/reports/collections', { token: custToken });
    assert.equal(custRep.status, 403);
  });
});
