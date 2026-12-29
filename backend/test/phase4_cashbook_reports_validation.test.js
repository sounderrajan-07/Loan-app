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

async function api(urlPath, { method = 'GET', token, body, rawBody, headers: extraHeaders = {} } = {}) {
  const headers = { ...extraHeaders };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  let payload;
  if (rawBody !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = rawBody;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: payload,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json().catch(() => null) : await res.text();
  return { status: res.status, data, headers: res.headers };
}

async function createOrgWithUsers(name, { superAdmin = false } = {}) {
  const pool = await getPool();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Math.floor(10000 + Math.random() * 89999);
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

  const mkUser = async (localPart, roleSlug, branch = branchId) => {
    const email = `${localPart}@${slug}.in`;
    const user = (
      await pool.query(
        `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
         VALUES ($1, $2, $3, $4, $5, $6, 'Main Branch') RETURNING *`,
        [orgId, branch, localPart, email, hash, roleSlug]
      )
    ).rows[0];
    if (roles[roleSlug]) {
      await pool.query(
        `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
        [orgId, user.id, roles[roleSlug].id, branch]
      );
    }
    return { user, token: signToken(user) };
  };

  const result = {
    orgId,
    branchId,
    slug,
    owner: await mkUser('owner', 'business_owner'),
    manager: await mkUser('manager', 'branch_manager'),
    officer: await mkUser('officer', 'loan_officer'),
    agent: await mkUser('agent', 'collection_agent'),
    agent2: await mkUser('agent2', 'collection_agent'),
    auditor: await mkUser('auditor', 'auditor'),
  };

  if (superAdmin) {
    const sa = (
      await pool.query(
        `INSERT INTO users (organization_id, name, email, password_hash, role)
         VALUES ($1, 'Super Admin', $2, $3, 'super_admin') RETURNING *`,
        [orgId, `sa-${slug}@financepro.in`, hash]
      )
    ).rows[0];
    result.superAdmin = { user: sa, token: signToken(sa) };
  }

  return result;
}

async function createBranchManager(pool, org) {
  const branchId = (
    await pool.query(
      `INSERT INTO branches (organization_id, name, code) VALUES ($1, 'Second Branch', $2) RETURNING id`,
      [org.orgId, 'BR-' + Math.floor(1000 + Math.random() * 8999)]
    )
  ).rows[0].id;
  const roles = await getPool().then(() => seedOrganizationRoles(pool, org.orgId));
  const hash = await bcrypt.hash('Password@123', 10);
  const email = `manager2-${Date.now()}-${Math.floor(Math.random() * 9999)}@${org.slug}.in`;
  const user = (
    await pool.query(
      `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
       VALUES ($1, $2, 'Branch 2 Manager', $3, $4, 'branch_manager', 'Second Branch') RETURNING *`,
      [org.orgId, branchId, email, hash]
    )
  ).rows[0];
  await pool.query(
    `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
    [org.orgId, user.id, roles.branch_manager.id, branchId]
  );
  return { user, token: signToken(user), branchId };
}

async function createLoan(
  pool,
  { orgId, branchId, createdBy, assignedTo, dueDate = '2026-10-01', status = 'active', installment1Status = 'upcoming', principal = 10000, interest = 1200 }
) {
  const custCode = 'CUST-' + Math.floor(10000 + Math.random() * 89999);
  const customer = (
    await pool.query(
      `INSERT INTO customers (organization_id, branch_id, created_by, assigned_to, customer_code, full_name, tamil_name, phone)
       VALUES ($1, $2, $3, $4, $5, 'Murugan P', 'முருகன்', '9876543211') RETURNING *`,
      [orgId, branchId, createdBy, assignedTo, custCode]
    )
  ).rows[0];

  const loanNumber = 'LN-' + Math.floor(100000 + Math.random() * 899999);
  const loan = (
    await pool.query(
      `INSERT INTO loans
       (organization_id, branch_id, created_by, assigned_to, loan_number, customer_id, loan_type,
        principal_amount, interest_rate, rate_period, interest_type, tenure_months, emi_amount,
        total_interest, principal_paid, interest_paid, penalty_paid, disbursement_date, next_due_date, status, pipeline_stage)
       VALUES ($1, $2, $3, $4, $5, $6, 'Business Loan', $7, 12, 'annual', 'flat', 2, 5600, $8, 0, 0, 0, '2026-09-01', $9, $10, 'active')
       RETURNING *`,
      [orgId, branchId, createdBy, assignedTo, loanNumber, customer.id, principal, interest, dueDate, status]
    )
  ).rows[0];

  await pool.query(
    `INSERT INTO repayment_schedule
     (organization_id, loan_id, installment_no, due_date, principal_due, interest_due, total_due, principal_paid, interest_paid, status)
     VALUES ($1, $2, 1, $3, 5000, 600, 5600, 0, 0, $4),
            ($1, $2, 2, '2027-02-01', 5000, 600, 5600, 0, 0, 'upcoming')`,
    [orgId, loan.id, dueDate, installment1Status]
  );

  return { loan, customer };
}

async function createCustomerToken(pool, orgId, customer) {
  const phone = customer.phone || '9876543211';
  const existing = await pool.query(`SELECT * FROM customer_accounts WHERE phone = $1`, [phone]);
  const account = existing.rows[0] || (
    await pool.query(
      `INSERT INTO customer_accounts (full_name, phone, password_hash, is_active)
       VALUES ($1, $2, 'hash', TRUE) RETURNING *`,
      [customer.full_name || 'Test Customer', phone]
    )
  ).rows[0];
  await pool.query(
    `INSERT INTO customer_org_links (customer_account_id, organization_id, customer_id)
     VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [account.id, orgId, customer.id]
  );
  return signGlobalCustomerToken(account);
}

async function addSupportSession(token, orgId, scope) {
  return api(`/api/organizations/${orgId}/support-access`, {
    method: 'POST',
    token,
    body: { reason: `Support access ${scope} verification`, duration_minutes: 15, scope },
  });
}

describe('Phase 4 — Cashbook, Handovers & Reports validation coverage', () => {
  before(async () => {
    const seedPool = await resetDatabaseForTests();
    await seedDatabase(seedPool);
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('Cashbook: valid requests, filters, date boundaries, agent access and tenant isolation', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Cashbook Query Org');
    const orgB = await createOrgWithUsers('Cashbook Other Org');
    const { loan } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent.user.id,
      dueDate: '2027-01-15',
    });

    const p1 = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'cbq-1' },
      body: { loan_id: loan.id, amount: 2000, payment_mode: 'Cash', payment_date: '2026-12-10' },
    });
    assert.equal(p1.status, 201);

    const p2 = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'cbq-2' },
      body: { loan_id: loan.id, amount: 1500, payment_mode: 'Cash', payment_date: '2026-12-11' },
    });
    assert.equal(p2.status, 201);

    const upi = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'cbq-upi' },
      body: { loan_id: loan.id, amount: 1000, payment_mode: 'UPI', payment_date: '2026-12-11' },
    });
    assert.equal(upi.status, 201);

    const pRev = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'cbq-rev' },
      body: { loan_id: loan.id, amount: 500, payment_mode: 'Cash', payment_date: '2026-12-12' },
    });
    assert.equal(pRev.status, 201);
    const rev = await api(`/api/payments/${pRev.data.payment.id}/reverse`, {
      method: 'POST',
      token: org.owner.token,
      body: { reason: 'Duplicate cash entered twice' },
    });
    assert.equal(rev.status, 200);

    const ho1 = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      body: { amount: 500, handover_date: '2026-12-11', reference_note: 'Verified deposit' },
    });
    assert.equal(ho1.status, 201);
    const hoVerify = await api(`/api/cashbook/handovers/${ho1.data.id}/verify`, {
      method: 'POST',
      token: org.owner.token,
      body: { status: 'verified' },
    });
    assert.equal(hoVerify.status, 200);

    const ho2 = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      body: { amount: 1000, handover_date: '2026-12-12', reference_note: 'Pending deposit' },
    });
    assert.equal(ho2.status, 201);

    // Owner filtered view with agent + date range (inclusive boundaries)
    const filtered = await api(
      `/api/cashbook?from_date=2026-12-10&to_date=2026-12-11&agent_id=${org.agent.user.id}`,
      { token: org.owner.token }
    );
    assert.equal(filtered.status, 200);
    const body = filtered.data;
    assert.deepEqual(Object.keys(body).sort(), ['agents', 'cash_payments', 'handovers', 'summary']);
    assert.equal(body.summary.cash_collected, 3500);
    assert.equal(body.summary.cash_handed_over, 500);
    assert.equal(body.summary.pending_handover, 0);
    assert.equal(body.summary.cash_in_hand, 3000);
    for (const key of ['cash_collected', 'cash_handed_over', 'pending_handover', 'cash_in_hand']) {
      assert.equal(typeof body.summary[key], 'number');
    }
    assert.ok(Array.isArray(body.agents));
    assert.ok(Array.isArray(body.cash_payments));
    assert.ok(Array.isArray(body.handovers));
    assert.equal(body.cash_payments.length, 2);
    assert.equal(body.handovers.length, 1);
    for (const p of body.cash_payments) {
      assert.equal(typeof p.receipt_number, 'string');
      assert.equal(typeof p.amount, 'number');
      assert.ok(p.payment_date.slice(0, 10) >= '2026-12-10');
      assert.ok(p.payment_date.slice(0, 10) <= '2026-12-11');
      assert.equal(p.loan_id, loan.id);
    }
    const agentRow = body.agents.find((a) => a.agent_id === org.agent.user.id);
    assert.equal(agentRow.cash_collected, 3500);
    assert.equal(agentRow.cash_in_hand, 3000);

    // Equal from/to date boundary returns only that day's cash payment
    const sameDay = await api('/api/cashbook?from_date=2026-12-10&to_date=2026-12-10', { token: org.owner.token });
    assert.equal(sameDay.status, 200);
    assert.equal(sameDay.data.cash_payments.length, 1);
    assert.equal(sameDay.data.summary.cash_collected, 2000);

    // Date range with zero results
    const emptyRange = await api('/api/cashbook?from_date=2030-01-01&to_date=2030-01-31', {
      token: org.owner.token,
    });
    assert.equal(emptyRange.status, 200);
    assert.deepEqual(emptyRange.data.cash_payments, []);
    assert.deepEqual(emptyRange.data.handovers, []);
    assert.equal(emptyRange.data.summary.cash_collected, 0);
    assert.equal(emptyRange.data.summary.cash_in_hand, 0);

    // Agent can view own cashbook, with or without explicit own id
    const own = await api('/api/cashbook', { token: org.agent.token });
    assert.equal(own.status, 200);
    assert.equal(own.data.summary.pending_handover, 1000);
    const ownExplicit = await api(`/api/cashbook?agent_id=${org.agent.user.id}`, { token: org.agent.token });
    assert.equal(ownExplicit.status, 200);

    // Agent cannot view another agent's restricted records
    const forbidden = await api(`/api/cashbook?agent_id=${org.owner.user.id}`, { token: org.agent.token });
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.data.rows, undefined);
    assert.equal(typeof forbidden.data.error, 'string');

    // Agent with no transactions sees clean empty data
    const noTx = await api(`/api/cashbook?agent_id=${org.agent2.user.id}`, { token: org.owner.token });
    assert.equal(noTx.status, 200);
    assert.deepEqual(noTx.data.cash_payments, []);
    assert.deepEqual(noTx.data.handovers, []);
    assert.equal(noTx.data.summary.cash_collected, 0);

    // Cross-tenant isolation
    const otherTenant = await api('/api/cashbook', { token: orgB.owner.token });
    assert.equal(otherTenant.status, 200);
    assert.deepEqual(otherTenant.data.cash_payments, []);
    assert.deepEqual(otherTenant.data.handovers, []);
    assert.equal(otherTenant.data.summary.cash_collected, 0);

    // Missing authentication
    const unauth = await api('/api/cashbook');
    assert.equal(unauth.status, 401);
  });

  it('Cashbook: invalid dates, identifiers, modes and unexpected query parameters return 400 without leaking internals', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Cashbook Invalid Org');
    const cases = [
      'from_date=2026-13-01',
      'from_date=2026-02-30',
      'from_date=not-a-date',
      'from_date=12%2F10%2F2026',
      'from_date=',
      'from_date=%20%20',
      'to_date=2026-00-10',
      'to_date=2026-12-32',
      'from_date=2026-12-31&to_date=2026-12-01',
      'agent_id=0',
      'agent_id=-5',
      'agent_id=abc',
      'agent_id=1.5',
      'agent_id=',
      'agent_id=null',
      'agent_id=999999999999999999999',
      'foo=bar',
      'mode=cash',
      'page=1',
      'from_date=2026-01-01&from_date=2026-01-02',
    ];

    for (const qs of cases) {
      const res = await api(`/api/cashbook?${qs}`, { token: org.owner.token });
      assert.equal(res.status, 400, `Expected 400 for ?${qs}, got ${res.status}`);
      assert.equal(res.data.success, false);
      assert.equal(typeof res.data.error, 'string');
      assert.equal(typeof res.data.errors, 'object');
      assert.ok(!JSON.stringify(res.data).toLowerCase().includes('stack'));
      assert.ok(!JSON.stringify(res.data).toLowerCase().includes('select '));
    }

    // Authentication still takes precedence on invalid query values
    const unauth = await api('/api/cashbook?from_date=bad', {});
    assert.equal(unauth.status, 401);
    // Auditor can read cashbook (view permission)
    const audRead = await api('/api/cashbook', { token: org.auditor.token });
    assert.equal(audRead.status, 200);
  });

  it('Handovers: submission validation, ownership, cash-in-hand limits and verified duplicate rejection', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Handover Submit Org');
    const { loan } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent.user.id,
      dueDate: '2027-01-15',
    });
    const cash = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'ho-cash-1' },
      body: { loan_id: loan.id, amount: 700, payment_mode: 'Cash', payment_date: '2026-12-10' },
    });
    assert.equal(cash.status, 201);

    const countRows = async () => (await pool.query('SELECT COUNT(*)::int AS c FROM cash_handovers WHERE organization_id = $1', [org.orgId])).rows[0].c;
    const startCount = await countRows();

    const invalidBodies = [
      {},
      { amount: null },
      { amount: '' },
      { amount: '   ' },
      { amount: 'abc' },
      { amount: 0 },
      { amount: -100 },
      { amount: 0.001 },
      { amount: 10.123 },
      { amount: true },
      { amount: 1000000000001 },
      { amount: '1,000' },
      { agent_id: 'abc', amount: 100 },
      { agent_id: -1, amount: 100 },
      { agent_id: 0, amount: 100 },
      { agent_id: 1.5, amount: 100 },
      { agent_id: null, amount: 100 },
      { amount: 100, handover_date: '2026-02-30' },
      { amount: 100, handover_date: '' },
      { amount: 100, handover_date: 20261212 },
      { amount: 100, reference_note: { text: 'bad' } },
      { amount: 100, reference_note: 12345 },
    ];
    for (const body of invalidBodies) {
      const res = await api('/api/cashbook/handovers', {
        method: 'POST',
        token: org.agent.token,
        body,
      });
      assert.equal(res.status, 400, `Expected 400 for ${JSON.stringify(body)}, got ${res.status}`);
      assert.equal(res.data.success, false);
      assert.equal(typeof res.data.error, 'string');
    }

    // Malformed JSON
    const malformed = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      rawBody: '{"amount": 100,',
    });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.data.error, 'Invalid JSON body');

    // Collection agent cannot submit for another agent
    const crossAgent = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      body: { agent_id: org.agent2.user.id, amount: 100 },
    });
    assert.equal(crossAgent.status, 403);

    // Valid but non-existent agent id
    const missingAgent = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.owner.token,
      body: { agent_id: 999999, amount: 100 },
    });
    assert.equal(missingAgent.status, 404);

    // Exceeds cash in hand
    const over = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      body: { amount: 1500 },
    });
    assert.equal(over.status, 400);

    // Unauthorized roles cannot submit
    for (const token of [org.auditor.token]) {
      const res = await api('/api/cashbook/handovers', {
        method: 'POST',
        token,
        body: { agent_id: org.agent.user.id, amount: 100 },
      });
      assert.equal(res.status, 403);
    }
    assert.equal(await countRows(), startCount);

    // Valid submission by agent for self
    const ok = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      body: { amount: 600, handover_date: '2026-12-12', reference_note: '  Deposit  ' },
    });
    assert.equal(ok.status, 201);
    assert.equal(ok.data.status, 'pending');
    assert.equal(Number(ok.data.amount), 600);
    assert.equal(ok.data.reference_note, 'Deposit');
    assert.equal(await countRows(), startCount + 1);

    // Valid submission by owner on behalf of agent
    const onBehalf = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.owner.token,
      body: { agent_id: org.agent.user.id, amount: 100, handover_date: '2026-12-13' },
    });
    assert.equal(onBehalf.status, 201);
    assert.equal(await countRows(), startCount + 2);

    // Verify owner submission; duplicate identical submission afterwards must fail cash-in-hand validation
    const verifyOne = await api(`/api/cashbook/handovers/${ok.data.id}/verify`, {
      method: 'POST',
      token: org.owner.token,
      body: { status: 'verified' },
    });
    assert.equal(verifyOne.status, 200);

    const duplicate = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      body: { amount: 600, handover_date: '2026-12-12', reference_note: 'Deposit' },
    });
    assert.equal(duplicate.status, 400);
    assert.equal(await countRows(), startCount + 2);

    // Handover with zero cash in hand is rejected too
    const verifyTwo = await api(`/api/cashbook/handovers/${onBehalf.data.id}/verify`, {
      method: 'POST',
      token: org.owner.token,
      body: { status: 'verified' },
    });
    assert.equal(verifyTwo.status, 200);
    const zeroCash = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      body: { amount: 1 },
    });
    assert.equal(zeroCash.status, 400);
    assert.equal(await countRows(), startCount + 2);
  });

  it('Handovers: verification transitions, role restrictions, branch scope and invalid data', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Handover Verify Org', { superAdmin: true });
    const { loan, customer } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent.user.id,
      dueDate: '2027-01-15',
    });
    const customerToken = await createCustomerToken(pool, org.orgId, customer);
    const cash = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'hov-cash-1' },
      body: { loan_id: loan.id, amount: 1000, payment_mode: 'Cash', payment_date: '2026-12-10' },
    });
    assert.equal(cash.status, 201);

    const ho = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      body: { amount: 400, handover_date: '2026-12-12' },
    });
    assert.equal(ho.status, 201);
    const hid = ho.data.id;
    const statusOf = async (id) =>
      (await pool.query('SELECT status, received_by FROM cash_handovers WHERE id = $1', [id])).rows[0];

    // Unauthorized roles
    const noAuth = await api(`/api/cashbook/handovers/${hid}/verify`, {
      method: 'POST',
      body: { status: 'verified' },
    });
    assert.equal(noAuth.status, 401);

    for (const [label, token] of [
      ['customer', customerToken],
      ['auditor', org.auditor.token],
      ['collection_agent', org.agent.token],
      ['loan_officer', org.officer.token],
    ]) {
      const res = await api(`/api/cashbook/handovers/${hid}/verify`, {
        method: 'POST',
        token,
        body: { status: 'verified' },
      });
      assert.equal(res.status, 403, `${label} should get 403, got ${res.status}`);
    }

    // Super admin in read_only support mode
    const roSession = await addSupportSession(org.superAdmin.token, org.orgId, 'read_only');
    assert.equal(roSession.status, 201);
    const saRo = await api(`/api/cashbook/handovers/${hid}/verify`, {
      method: 'POST',
      token: org.superAdmin.token,
      headers: { 'X-Organization-Id': String(org.orgId) },
      body: { status: 'verified' },
    });
    assert.equal(saRo.status, 403);

    assert.equal((await statusOf(hid)).status, 'pending');

    // Invalid id / status / non-existent
    for (const badId of ['abc', '0', '-1', '1.5', '2147483648']) {
      const res = await api(`/api/cashbook/handovers/${badId}/verify`, {
        method: 'POST',
        token: org.manager.token,
        body: { status: 'verified' },
      });
      assert.equal(res.status, 400, `Expected 400 for bad id ${badId}`);
    }

    const missing = await api('/api/cashbook/handovers/999999/verify', {
      method: 'POST',
      token: org.manager.token,
      body: { status: 'verified' },
    });
    assert.equal(missing.status, 404);

    for (const body of [{}, { status: 'approved' }, { status: '' }, { status: '  ' }, { status: 1 }, { status: 'verified', reference_note: {} }]) {
      const res = await api(`/api/cashbook/handovers/${hid}/verify`, {
        method: 'POST',
        token: org.manager.token,
        body,
      });
      assert.equal(res.status, 400, `Expected 400 for verify body ${JSON.stringify(body)}`);
    }
    assert.equal((await statusOf(hid)).status, 'pending');

    // Branch scoping: manager from another branch cannot verify
    const otherManager = await createBranchManager(pool, org);
    const otherBranchVerify = await api(`/api/cashbook/handovers/${hid}/verify`, {
      method: 'POST',
      token: otherManager.token,
      body: { status: 'verified' },
    });
    assert.equal(otherBranchVerify.status, 403);
    assert.equal((await statusOf(hid)).status, 'pending');

    // Valid verification by branch manager
    const verified = await api(`/api/cashbook/handovers/${hid}/verify`, {
      method: 'POST',
      token: org.manager.token,
      body: { status: 'verified', reference_note: 'Received in branch' },
    });
    assert.equal(verified.status, 200);
    assert.equal(verified.data.status, 'verified');
    assert.equal(verified.data.received_by, org.manager.user.id);
    assert.equal(verified.data.reference_note, 'Received in branch');

    // Re-verifying an already verified handover is rejected
    const again = await api(`/api/cashbook/handovers/${hid}/verify`, {
      method: 'POST',
      token: org.owner.token,
      body: { status: 'rejected' },
    });
    assert.equal(again.status, 400);
    assert.equal((await statusOf(hid)).status, 'verified');

    // Rejected transition works and is final
    const ho2 = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      body: { amount: 200, handover_date: '2026-12-13' },
    });
    assert.equal(ho2.status, 201);
    const rejected = await api(`/api/cashbook/handovers/${ho2.data.id}/verify`, {
      method: 'POST',
      token: org.owner.token,
      body: { status: 'rejected' },
    });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.data.status, 'rejected');
    const afterReject = await api(`/api/cashbook/handovers/${ho2.data.id}/verify`, {
      method: 'POST',
      token: org.owner.token,
      body: { status: 'verified' },
    });
    assert.equal(afterReject.status, 400);
  });

  it('Reports collections: totals, filters, date boundaries, modes, empty results and validation', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Reports Collections Org');
    const orgB = await createOrgWithUsers('Reports Collections Other Org');

    const { loan: loan1, customer: cust1 } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent.user.id,
      dueDate: '2026-10-01',
      status: 'overdue',
      installment1Status: 'overdue',
    });
    const { loan: loan2 } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent2.user.id,
      dueDate: '2027-02-01',
      status: 'active',
      installment1Status: 'upcoming',
    });
    const customerToken = await createCustomerToken(pool, org.orgId, cust1);

    const mkPayment = (key, token, body) =>
      api('/api/payments', { method: 'POST', token, headers: { 'Idempotency-Key': key }, body });

    assert.equal((await mkPayment('rc-1', org.agent.token, { loan_id: loan1.id, amount: 2000, payment_mode: 'Cash', payment_date: '2026-12-10' })).status, 201);
    assert.equal((await mkPayment('rc-2', org.agent.token, { loan_id: loan1.id, amount: 1000, payment_mode: 'UPI', payment_date: '2026-12-11' })).status, 201);
    const p3 = await mkPayment('rc-3', org.agent.token, { loan_id: loan1.id, amount: 500, payment_mode: 'Cheque', payment_date: '2026-12-12' });
    assert.equal(p3.status, 201);
    assert.equal(
      (
        await api(`/api/payments/${p3.data.payment.id}/reverse`, {
          method: 'POST',
          token: org.owner.token,
          body: { reason: 'Cheque bounced after deposit' },
        })
      ).status,
      200
    );
    assert.equal((await mkPayment('rc-4', org.agent2.token, { loan_id: loan2.id, amount: 700, payment_mode: 'NEFT', payment_date: '2026-12-13' })).status, 201);
    assert.equal((await mkPayment('rc-5', org.agent2.token, { loan_id: loan2.id, amount: 300, payment_mode: 'IMPS', payment_date: '2026-12-14' })).status, 201);

    const all = await api('/api/reports/collections', { token: org.owner.token });
    assert.equal(all.status, 200);
    const c = all.data;
    assert.ok(c.summary && c.by_mode && Array.isArray(c.rows));
    assert.equal(c.summary.total_collected, 4000);
    assert.equal(c.summary.total_reversed, 500);
    assert.equal(c.summary.completed_count, 4);
    assert.equal(c.summary.reversed_count, 1);
    assert.equal(c.by_mode.cash, 2000);
    assert.equal(c.by_mode.upi, 1000);
    assert.equal(c.by_mode.bank, 1000);
    assert.equal(c.by_mode.other, 0);
    assert.equal(c.rows.length, 5);
    for (const row of c.rows) {
      for (const key of ['amount', 'allocation_penalty', 'allocation_interest', 'allocation_principal']) {
        assert.ok(row[key] !== undefined && row[key] !== null);
      }
      assert.equal(typeof row.receipt_number, 'string');
      assert.ok(row.customer_name);
    }

    // Date range filtering is inclusive and excludes out-of-range rows
    const ranged = await api('/api/reports/collections?from_date=2026-12-10&to_date=2026-12-11', {
      token: org.owner.token,
    });
    assert.equal(ranged.status, 200);
    assert.equal(ranged.data.rows.length, 2);
    assert.equal(ranged.data.summary.total_collected, 3000);
    assert.equal(ranged.data.summary.total_reversed, 0);
    for (const row of ranged.data.rows) {
      const d = row.payment_date.slice(0, 10);
      assert.ok(d >= '2026-12-10' && d <= '2026-12-11');
    }

    const sameDay = await api('/api/reports/collections?from_date=2026-12-10&to_date=2026-12-10', {
      token: org.owner.token,
    });
    assert.equal(sameDay.status, 200);
    assert.equal(sameDay.data.rows.length, 1);
    assert.equal(sameDay.data.summary.total_collected, 2000);

    const emptyRange = await api('/api/reports/collections?from_date=2030-01-01&to_date=2030-01-31', {
      token: org.owner.token,
    });
    assert.equal(emptyRange.status, 200);
    assert.deepEqual(emptyRange.data.rows, []);
    assert.equal(emptyRange.data.summary.total_collected, 0);
    assert.equal(emptyRange.data.by_mode.cash, 0);

    // Agent filtering
    const agent1 = await api(`/api/reports/collections?agent_id=${org.agent.user.id}`, { token: org.owner.token });
    assert.equal(agent1.status, 200);
    assert.equal(agent1.data.rows.length, 3);
    assert.equal(agent1.data.summary.total_collected, 3000);
    assert.equal(agent1.data.summary.total_reversed, 500);
    for (const row of agent1.data.rows) assert.equal(row.recorded_by, org.agent.user.id);

    const agent2 = await api(`/api/reports/collections?agent_id=${org.agent2.user.id}`, { token: org.owner.token });
    assert.equal(agent2.status, 200);
    assert.equal(agent2.data.rows.length, 2);
    assert.equal(agent2.data.summary.total_collected, 1000);
    for (const row of agent2.data.rows) assert.notEqual(row.recorded_by, org.agent.user.id);

    const noAgent = await api('/api/reports/collections?agent_id=999999', { token: org.owner.token });
    assert.equal(noAgent.status, 200);
    assert.deepEqual(noAgent.data.rows, []);
    assert.equal(noAgent.data.summary.total_collected, 0);

    // Mode filters
    for (const [mode, expectedRows, expectedCollected] of [
      ['cash', 1, 2000],
      ['CASH', 1, 2000],
      ['upi', 1, 1000],
      ['neft', 1, 700],
      ['bank', 3, 1000],
      ['all', 5, 4000],
    ]) {
      const res = await api(`/api/reports/collections?mode=${mode}`, { token: org.owner.token });
      assert.equal(res.status, 200, `mode=${mode}`);
      assert.equal(res.data.rows.length, expectedRows, `rows for mode=${mode}`);
      assert.equal(res.data.summary.total_collected, expectedCollected, `collected for mode=${mode}`);
    }

    // Tenant isolation
    const other = await api('/api/reports/collections', { token: orgB.owner.token });
    assert.equal(other.status, 200);
    assert.deepEqual(other.data.rows, []);
    assert.equal(other.data.summary.total_collected, 0);
    const otherFiltered = await api(`/api/reports/collections?agent_id=${org.agent.user.id}`, {
      token: orgB.owner.token,
    });
    assert.equal(otherFiltered.data.rows.length, 0);

    // Customer token blocked
    const custRes = await api('/api/reports/collections', { token: customerToken });
    assert.equal(custRes.status, 403);

    // Invalid filters
    const invalidQueries = [
      'from_date=2026-13-01',
      'from_date=2026-02-29',
      'to_date=invalid',
      'from_date=',
      'from_date=%20',
      'from_date=2026-12-31&to_date=2026-12-01',
      'agent_id=0',
      'agent_id=-1',
      'agent_id=abc',
      'agent_id=',
      'agent_id=1.25',
      'agent_id=99999999999999999999',
      'mode=crypto',
      'mode=',
      'mode=%20',
      'mode=null',
      'mode=cash&mode=upi',
      'foo=bar',
      'payment_mode=cash',
      'from_date=2026-01-01&from_date=2026-12-31',
    ];
    for (const qs of invalidQueries) {
      const res = await api(`/api/reports/collections?${qs}`, { token: org.owner.token });
      assert.equal(res.status, 400, `Expected 400 for ?${qs}, got ${res.status}`);
      assert.equal(res.data.success, false);
      assert.equal(typeof res.data.error, 'string');
      assert.equal(typeof res.data.errors, 'object');
    }
  });

  it('Reports overdue: accurate overdue detection, boundary dates, agent filter, empty results and validation', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Reports Overdue Org');
    const orgEmpty = await createOrgWithUsers('Reports Overdue Empty Org');

    const { loan: overdueLoan } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent.user.id,
      dueDate: '2026-10-01',
      status: 'overdue',
      installment1Status: 'overdue',
    });
    const { loan: futureLoan } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent2.user.id,
      dueDate: '2026-11-15',
      status: 'active',
      installment1Status: 'upcoming',
    });
    await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent2.user.id,
      dueDate: '2027-03-01',
      status: 'active',
      installment1Status: 'upcoming',
    });

    const asOf = await api('/api/reports/overdue?as_of_date=2026-12-18', { token: org.owner.token });
    assert.equal(asOf.status, 200);
    assert.equal(asOf.data.as_of_date, '2026-12-18');
    assert.equal(typeof asOf.data.summary.overdue_loans_count, 'number');
    assert.equal(typeof asOf.data.summary.total_overdue_amount, 'number');
    assert.ok(Array.isArray(asOf.data.rows));
    const overdueIds = asOf.data.rows.map((r) => r.loan_id);
    assert.ok(overdueIds.includes(overdueLoan.id));
    assert.ok(overdueIds.includes(futureLoan.id));
    const overdueRow = asOf.data.rows.find((r) => r.loan_id === overdueLoan.id);
    assert.equal(overdueRow.loan_number, overdueLoan.loan_number);
    assert.equal(overdueRow.agent_id, org.agent.user.id);
    assert.ok(overdueRow.days_past_due > 0);
    assert.equal(overdueRow.overdue_amount, 5600);
    assert.equal(asOf.data.summary.total_overdue_amount, 11200);

    // Boundary: as_of date equal to due date -> not overdue; one day after -> overdue by 1 day
    const onDue = await api('/api/reports/overdue?as_of_date=2026-11-15', { token: org.owner.token });
    assert.equal(onDue.status, 200);
    assert.ok(!onDue.data.rows.some((r) => r.loan_id === futureLoan.id));

    const dayAfter = await api('/api/reports/overdue?as_of_date=2026-11-16', { token: org.owner.token });
    assert.equal(dayAfter.status, 200);
    const boundaryRow = dayAfter.data.rows.find((r) => r.loan_id === futureLoan.id);
    assert.ok(boundaryRow);
    assert.equal(boundaryRow.days_past_due, 1);

    assert.ok(!asOf.data.rows.some((r) => r.loan_id !== overdueLoan.id && r.loan_id !== futureLoan.id && r.overdue_amount <= 0));

    // Agent filtering
    const agent1 = await api(`/api/reports/overdue?as_of_date=2026-12-18&agent_id=${org.agent.user.id}`, {
      token: org.owner.token,
    });
    assert.equal(agent1.status, 200);
    assert.deepEqual(agent1.data.rows.map((r) => r.loan_id), [overdueLoan.id]);

    const agent2 = await api(`/api/reports/overdue?as_of_date=2026-12-18&agent_id=${org.agent2.user.id}`, {
      token: org.owner.token,
    });
    assert.equal(agent2.status, 200);
    assert.ok(agent2.data.rows.length >= 1);
    for (const r of agent2.data.rows) assert.equal(r.agent_id, org.agent2.user.id);
    assert.ok(!agent2.data.rows.some((r) => r.loan_id === overdueLoan.id));

    const noAgent = await api('/api/reports/overdue?as_of_date=2026-12-18&agent_id=999999', {
      token: org.owner.token,
    });
    assert.equal(noAgent.status, 200);
    assert.deepEqual(noAgent.data.rows, []);
    assert.equal(noAgent.data.summary.overdue_loans_count, 0);

    // Empty organization
    const empty = await api('/api/reports/overdue?as_of_date=2026-12-18', { token: orgEmpty.owner.token });
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.data.rows, []);
    assert.equal(empty.data.summary.overdue_loans_count, 0);
    assert.equal(empty.data.summary.total_overdue_amount, 0);

    // Tenant isolation
    const isolated = await api('/api/reports/overdue?as_of_date=2026-12-18', { token: orgEmpty.owner.token });
    assert.equal(isolated.data.rows.length, 0);

    for (const qs of [
      'as_of_date=2026-13-01',
      'as_of_date=2026-02-30',
      'as_of_date=',
      'as_of_date=%20',
      'as_of_date=not-a-date',
      'agent_id=0',
      'agent_id=-1',
      'agent_id=abc',
      'agent_id=',
      'agent_id=1.5',
      'agent_id=99999999999999999999',
      'from_date=2026-01-01',
      'to_date=2026-12-31',
      'mode=cash',
      'foo=bar',
    ]) {
      const res = await api(`/api/reports/overdue?${qs}`, { token: org.owner.token });
      assert.equal(res.status, 400, `Expected 400 for overdue ?${qs}, got ${res.status}`);
      assert.equal(res.data.success, false);
      assert.equal(typeof res.data.error, 'string');
    }
  });

  it('Reports portfolio & export-csv: structure, aggregates, empty org, strict params and RBAC', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Reports Portfolio Org');
    const orgEmpty = await createOrgWithUsers('Reports Portfolio Empty Org');

    const { loan } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent.user.id,
      dueDate: '2027-01-15',
      status: 'active',
      installment1Status: 'upcoming',
    });
    const { loan: overdueLoan } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent.user.id,
      dueDate: '2026-10-01',
      status: 'overdue',
      installment1Status: 'overdue',
    });
    const pay = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'rp-1' },
      body: { loan_id: loan.id, amount: 2000, payment_mode: 'Cash', payment_date: '2026-12-10' },
    });
    assert.equal(pay.status, 201);

    const port = await api('/api/reports/portfolio', { token: org.owner.token });
    assert.equal(port.status, 200);
    assert.ok(Array.isArray(port.data.by_status));
    assert.ok(Array.isArray(port.data.by_payment_mode));
    assert.ok(Array.isArray(port.data.overdue_accounts));
    assert.equal(port.data.summary.active_loans_count, 2);
    assert.equal(port.data.summary.overdue_loans_count, 1);
    assert.equal(port.data.summary.total_disbursed, 20000);
    assert.equal(port.data.summary.total_collected, 2000);
    for (const key of [
      'active_loans_count',
      'closed_loans_count',
      'overdue_loans_count',
      'total_disbursed',
      'total_collected',
      'total_outstanding_principal',
      'total_outstanding_interest',
      'total_outstanding_penalty',
      'collection_efficiency_pct',
    ]) {
      assert.equal(typeof port.data.summary[key], 'number', `summary.${key} should be numeric`);
    }
    assert.equal(port.data.overdue_accounts.length, 1);
    assert.equal(port.data.overdue_accounts[0].loan_number, overdueLoan.loan_number);

    const col = await api('/api/reports/collections', { token: org.owner.token });
    assert.equal(port.data.summary.total_collected, col.data.summary.total_collected);

    const empty = await api('/api/reports/portfolio', { token: orgEmpty.owner.token });
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.data.by_status, []);
    assert.deepEqual(empty.data.by_payment_mode, []);
    assert.deepEqual(empty.data.overdue_accounts, []);
    assert.equal(empty.data.summary.active_loans_count, 0);
    assert.equal(empty.data.summary.total_disbursed, 0);
    assert.equal(empty.data.summary.total_collected, 0);

    for (const qs of ['agent_id=1', 'from_date=2026-01-01', 'to_date=2026-12-31', 'mode=cash', 'foo=bar', 'agent_id=abc']) {
      const res = await api(`/api/reports/portfolio?${qs}`, { token: org.owner.token });
      assert.equal(res.status, 400, `Expected 400 for portfolio ?${qs}, got ${res.status}`);
      assert.equal(res.data.success, false);
    }

    // Export CSV: allowed for owner, forbidden for auditor (no reports:export), rejects query params
    const csv = await api('/api/reports/export-csv', { token: org.owner.token });
    assert.equal(csv.status, 200);
    assert.ok(String(csv.headers.get('content-type')).includes('text/csv'));
    const csvRawRes = await fetch(`${baseUrl}/api/reports/export-csv`, {
      headers: { Authorization: `Bearer ${org.owner.token}` },
    });
    const csvBytes = Buffer.from(await csvRawRes.arrayBuffer());
    assert.deepEqual([...csvBytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    const csvText = csvBytes.toString('utf-8');
    assert.ok(csvText.includes(loan.loan_number));
    assert.ok(csvText.includes(overdueLoan.loan_number));

    const csvAud = await api('/api/reports/export-csv', { token: org.auditor.token });
    assert.equal(csvAud.status, 403);

    const csvBad = await api('/api/reports/export-csv?foo=bar', { token: org.owner.token });
    assert.equal(csvBad.status, 400);

    const csvEmpty = await api('/api/reports/export-csv', { token: orgEmpty.owner.token });
    assert.equal(csvEmpty.status, 200);
    assert.ok(!String(csvEmpty.data).includes(loan.loan_number));
  });
});
