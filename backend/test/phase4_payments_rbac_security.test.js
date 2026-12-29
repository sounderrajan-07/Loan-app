import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';

process.env.DB_MODE = 'memory';

import app from '../src/index.js';
import { resetDatabaseForTests, getPool, seedOrganizationRoles, seedDefaultLoanProducts } from '../src/db/index.js';
import { seedDatabase } from './helpers/seedDatabase.js';
import { signToken, signGlobalCustomerToken } from '../src/middleware/auth.js';
import { sendServerError } from '../src/utils/httpErrors.js';
import { buildAllowedOrigins, buildCorsOptions } from '../src/middleware/corsConfig.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

  const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body: payload });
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

  const mkUser = async (localPart, roleSlug) => {
    const email = `${localPart}@${slug}.in`;
    const user = (
      await pool.query(
        `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
         VALUES ($1, $2, $3, $4, $5, $6, 'Main Branch') RETURNING *`,
        [orgId, branchId, localPart, email, hash, roleSlug]
      )
    ).rows[0];
    await pool.query(
      `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
      [orgId, user.id, roles[roleSlug].id, branchId]
    );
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

async function createLoan(pool, { orgId, branchId, createdBy, assignedTo, dueDate = '2027-01-15', status = 'active' }) {
  const custCode = 'CUST-' + Math.floor(10000 + Math.random() * 89999);
  const customer = (
    await pool.query(
      `INSERT INTO customers (organization_id, branch_id, created_by, assigned_to, customer_code, full_name, tamil_name, phone)
       VALUES ($1, $2, $3, $4, $5, 'Karthikeyan S', 'கார்த்திகேயன்', '9876543210') RETURNING *`,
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
       VALUES ($1, $2, $3, $4, $5, $6, 'Business Loan', 10000, 12, 'annual', 'flat', 2, 5600, 1200, 0, 0, 0, '2026-09-01', $7, $8, 'active')
       RETURNING *`,
      [orgId, branchId, createdBy, assignedTo, loanNumber, customer.id, dueDate, status]
    )
  ).rows[0];

  await pool.query(
    `INSERT INTO repayment_schedule
     (organization_id, loan_id, installment_no, due_date, principal_due, interest_due, total_due, principal_paid, interest_paid, status)
     VALUES ($1, $2, 1, $3, 5000, 600, 5600, 0, 0, 'upcoming'),
            ($1, $2, 2, '2027-03-01', 5000, 600, 5600, 0, 0, 'upcoming')`,
    [orgId, loan.id, dueDate]
  );
  return { loan, customer };
}

async function createCustomerToken(pool, orgId, customer) {
  const existing = await pool.query(`SELECT * FROM customer_accounts WHERE phone = $1`, [customer.phone]);
  const account = existing.rows[0] || (
    await pool.query(
      `INSERT INTO customer_accounts (full_name, phone, password_hash, is_active)
       VALUES ($1, $2, 'hash', TRUE) RETURNING *`,
      [customer.full_name || 'Test Customer', customer.phone]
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

async function createOtherBranchManager(pool, org) {
  const branchId = (
    await pool.query(
      `INSERT INTO branches (organization_id, name, code) VALUES ($1, 'Second Branch', $2) RETURNING id`,
      [org.orgId, 'BR-' + Math.floor(1000 + Math.random() * 8999)]
    )
  ).rows[0].id;
  const roles = await seedOrganizationRoles(pool, org.orgId);
  const hash = await bcrypt.hash('Password@123', 10);
  const user = (
    await pool.query(
      `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
       VALUES ($1, $2, 'Other Branch Manager', $3, $4, 'branch_manager', 'Second Branch') RETURNING *`,
      [org.orgId, branchId, `mgr2-${Date.now()}-${Math.floor(Math.random() * 9999)}@${org.slug}.in`, hash]
    )
  ).rows[0];
  await pool.query(
    `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
    [org.orgId, user.id, roles.branch_manager.id, branchId]
  );
  return { user, token: signToken(user), branchId };
}

async function paymentSnapshot(pool, paymentId, loanId) {
  const payment = (await pool.query('SELECT * FROM payments WHERE id = $1', [paymentId])).rows[0];
  const loan = (await pool.query('SELECT id, status, principal_paid, interest_paid, penalty_paid, next_due_date FROM loans WHERE id = $1', [loanId])).rows[0];
  const paymentCount = (await pool.query('SELECT COUNT(*)::int AS c FROM payments')).rows[0].c;
  return { payment, loan, paymentCount };
}

describe('Phase 4 — Payments, RBAC, CORS & Error Hardening', () => {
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

  it('Payment creation & preview: rejects malformed amounts, identifiers, modes, dates and missing required fields with no DB mutation', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Payment Validation Org');
    const orgB = await createOrgWithUsers('Payment Validation Other Org');
    const { loan } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent.user.id,
      dueDate: '2027-01-15',
      status: 'active',
    });
    const otherLoan = await createLoan(pool, {
      orgId: orgB.orgId,
      branchId: orgB.branchId,
      createdBy: orgB.owner.user.id,
      assignedTo: orgB.agent.user.id,
      dueDate: '2027-01-15',
      status: 'active',
    });

    const countPayments = async () => (await pool.query('SELECT COUNT(*)::int AS c FROM payments')).rows[0].c;
    const loanBefore = (await pool.query('SELECT principal_paid, interest_paid, penalty_paid, status FROM loans WHERE id = $1', [loan.id])).rows[0];
    const beforeCount = await countPayments();

    const postPay = (key, body) =>
      api('/api/payments', {
        method: 'POST',
        token: org.owner.token,
        headers: key === null ? {} : { 'Idempotency-Key': key },
        body,
      });

    // Missing / empty idempotency key
    const noKey = await postPay(null, { loan_id: loan.id, amount: 100 });
    assert.equal(noKey.status, 400);
    const blankKey = await postPay('   ', { loan_id: loan.id, amount: 100 });
    assert.equal(blankKey.status, 400);
    const emptyKey = await postPay('', { loan_id: loan.id, amount: 100 });
    assert.equal(emptyKey.status, 400);

    const invalidBodies = [
      {},
      { amount: 100 },
      { loan_id: null, amount: 100 },
      { loan_id: 0, amount: 100 },
      { loan_id: -1, amount: 100 },
      { loan_id: 'abc', amount: 100 },
      { loan_id: 1.5, amount: 100 },
      { loan_id: '99999999999999', amount: 100 },
      { loan_id: loan.id },
      { loan_id: loan.id, amount: null },
      { loan_id: loan.id, amount: '' },
      { loan_id: loan.id, amount: '   ' },
      { loan_id: loan.id, amount: 'abc' },
      { loan_id: loan.id, amount: '12abc' },
      { loan_id: loan.id, amount: '1,000' },
      { loan_id: loan.id, amount: 0 },
      { loan_id: loan.id, amount: -1 },
      { loan_id: loan.id, amount: -0.01 },
      { loan_id: loan.id, amount: 10.123 },
      { loan_id: loan.id, amount: 1.005 },
      { loan_id: loan.id, amount: 1000000000001 },
      { loan_id: loan.id, amount: true },
      { loan_id: loan.id, amount: 100, payment_mode: '' },
      { loan_id: loan.id, amount: 100, payment_mode: '   ' },
      { loan_id: loan.id, amount: 100, payment_mode: null },
      { loan_id: loan.id, amount: 100, payment_mode: 123 },
      { loan_id: loan.id, amount: 100, payment_mode: 'crypto' },
      { loan_id: loan.id, amount: 100, payment_mode: 'UPI!' },
      { loan_id: loan.id, amount: 100, payment_date: '2026-02-30' },
      { loan_id: loan.id, amount: 100, payment_date: '2026-13-01' },
      { loan_id: loan.id, amount: 100, payment_date: 'not-a-date' },
      { loan_id: loan.id, amount: 100, payment_date: '' },
      { loan_id: loan.id, amount: 100, payment_date: 20261218 },
      { loan_id: loan.id, amount: 100, reference_no: {} },
      { loan_id: loan.id, amount: 100, notes: [] },
    ];

    let i = 0;
    for (const body of invalidBodies) {
      const res = await postPay(`val-${i++}`, body);
      assert.equal(res.status, 400, `Expected 400 for ${JSON.stringify(body)}, got ${res.status}`);
      assert.equal(res.data.success, false);
      assert.equal(typeof res.data.error, 'string');
      assert.equal(typeof res.data.errors, 'object');
    }

    // Valid format but non-existent loan / cross-tenant loan
    const missingLoan = await postPay('val-missing-loan', { loan_id: 999999, amount: 100 });
    assert.equal(missingLoan.status, 404);
    const crossTenant = await postPay('val-cross-tenant', { loan_id: otherLoan.loan.id, amount: 100 });
    assert.equal(crossTenant.status, 404);

    // Preview validation
    const invalidPreviews = [
      {},
      { loan_id: loan.id },
      { loan_id: loan.id, amount: 0 },
      { loan_id: loan.id, amount: -10 },
      { loan_id: loan.id, amount: 'abc' },
      { loan_id: loan.id, amount: 1.234 },
      { loan_id: 0, amount: 100 },
      { loan_id: 'abc', amount: 100 },
      { loan_id: loan.id, amount: 100, payment_date: '2026-02-30' },
    ];
    for (const body of invalidPreviews) {
      const res = await api('/api/payments/preview', { method: 'POST', token: org.owner.token, body });
      assert.equal(res.status, 400, `Expected preview 400 for ${JSON.stringify(body)}`);
    }
    const previewMissingLoan = await api('/api/payments/preview', {
      method: 'POST',
      token: org.owner.token,
      body: { loan_id: 999999, amount: 100 },
    });
    assert.equal(previewMissingLoan.status, 404);

    // No invalid request created a payment or modified the loan
    assert.equal(await countPayments(), beforeCount);
    const loanAfter = (await pool.query('SELECT principal_paid, interest_paid, penalty_paid, status FROM loans WHERE id = $1', [loan.id])).rows[0];
    assert.deepEqual(loanAfter, loanBefore);
  });

  it('Payment creation: accepts all supported modes, numeric strings, defaults to UPI, and preserves idempotency', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Payment Modes Org');
    const { loan } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent.user.id,
      dueDate: '2027-01-15',
      status: 'active',
    });
    const countPayments = async () => (await pool.query('SELECT COUNT(*)::int AS c FROM payments')).rows[0].c;
    const startCount = await countPayments();

    const modes = ['Cash', 'UPI', 'NEFT', 'Cheque', 'IMPS', 'RTGS', 'Bank'];
    let cashPaymentId = null;
    for (const mode of modes) {
      const res = await api('/api/payments', {
        method: 'POST',
        token: org.agent.token,
        headers: { 'Idempotency-Key': `mode-${mode}` },
        body: { loan_id: loan.id, amount: 100, payment_mode: mode, payment_date: '2026-12-10' },
      });
      assert.equal(res.status, 201, `Expected 201 for mode ${mode}`);
      assert.equal(res.data.payment.payment_mode, mode);
      assert.equal(res.data.payment.status, 'completed');
      if (mode === 'Cash') cashPaymentId = res.data.payment.id;
    }
    assert.equal(await countPayments(), startCount + modes.length);

    // Default mode when omitted
    const defaultMode = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'mode-default' },
      body: { loan_id: loan.id, amount: 125.5, payment_date: '2026-12-11' },
    });
    assert.equal(defaultMode.status, 201);
    assert.equal(defaultMode.data.payment.payment_mode, 'UPI');
    assert.equal(Number(defaultMode.data.payment.amount), 125.5);

    // Numeric string amount with 2 decimals
    const numericString = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'mode-numstr' },
      body: { loan_id: loan.id, amount: '50.25', payment_mode: 'Cash', payment_date: '2026-12-12' },
    });
    assert.equal(numericString.status, 201);
    assert.equal(Number(numericString.data.payment.amount), 50.25);

    const countAfterValid = await countPayments();

    // Replay same key + same request returns 200 with same payment, no new row
    const replay = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'mode-Cash' },
      body: { loan_id: loan.id, amount: 100, payment_mode: 'Cash', payment_date: '2026-12-10' },
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.data.payment.id, cashPaymentId);
    assert.equal(await countPayments(), countAfterValid);

    // Same key + different payload -> 422, no new row
    const mismatch = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'mode-Cash' },
      body: { loan_id: loan.id, amount: 101, payment_mode: 'Cash', payment_date: '2026-12-10' },
    });
    assert.equal(mismatch.status, 422);
    assert.equal(await countPayments(), countAfterValid);
  });

  it('Payment reversal: enforces RBAC and input validation, preserves transaction/DB state on all rejected attempts', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Reversal Security Org', { superAdmin: true });
    const orgB = await createOrgWithUsers('Reversal Other Org', { superAdmin: true });
    const { loan, customer } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent.user.id,
      dueDate: '2027-01-15',
      status: 'active',
    });
    const customerToken = await createCustomerToken(pool, org.orgId, customer);
    const otherManager = await createOtherBranchManager(pool, org);

    const created = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'rev-sec-1' },
      body: { loan_id: loan.id, amount: 1000, payment_mode: 'Cash', payment_date: '2026-12-10' },
    });
    assert.equal(created.status, 201);
    const paymentId = created.data.payment.id;
    const initial = await paymentSnapshot(pool, paymentId, loan.id);
    assert.equal(initial.payment.status, 'completed');

    // Unauthorized / unauthenticated / forbidden actors
    const unauth = await api(`/api/payments/${paymentId}/reverse`, {
      method: 'POST',
      body: { reason: 'Unauthorized no token' },
    });
    assert.equal(unauth.status, 401);

    for (const [label, token] of [
      ['customer', customerToken],
      ['auditor', org.auditor.token],
      ['loan_officer', org.officer.token],
      ['collection_agent', org.agent.token],
    ]) {
      const res = await api(`/api/payments/${paymentId}/reverse`, {
        method: 'POST',
        token,
        body: { reason: `Blocked reversal by ${label}` },
      });
      assert.equal(res.status, 403, `${label} expected 403, got ${res.status}`);
      assert.deepEqual(await paymentSnapshot(pool, paymentId, loan.id), initial);
    }

    // Cross-tenant actor cannot see/modify payment
    const crossTenant = await api(`/api/payments/${paymentId}/reverse`, {
      method: 'POST',
      token: orgB.owner.token,
      body: { reason: 'Cross tenant reversal attempt' },
    });
    assert.equal(crossTenant.status, 404);
    assert.deepEqual(await paymentSnapshot(pool, paymentId, loan.id), initial);

    // Branch manager in another branch cannot see/modify main branch payment
    const otherBranch = await api(`/api/payments/${paymentId}/reverse`, {
      method: 'POST',
      token: otherManager.token,
      body: { reason: 'Other branch reversal attempt' },
    });
    assert.equal(otherBranch.status, 404);
    assert.deepEqual(await paymentSnapshot(pool, paymentId, loan.id), initial);

    // Super admin without support session
    const saNoSession = await api(`/api/payments/${paymentId}/reverse`, {
      method: 'POST',
      token: org.superAdmin.token,
      headers: { 'X-Organization-Id': String(orgB.orgId) },
      body: { reason: 'Super admin no support session' },
    });
    assert.equal(saNoSession.status, 403);

    // Super admin read_only support session
    const roSession = await addSupportSession(org.superAdmin.token, org.orgId, 'read_only');
    assert.equal(roSession.status, 201);
    const saReadOnly = await api(`/api/payments/${paymentId}/reverse`, {
      method: 'POST',
      token: org.superAdmin.token,
      headers: { 'X-Organization-Id': String(org.orgId) },
      body: { reason: 'Read only support reversal attempt' },
    });
    assert.equal(saReadOnly.status, 403);
    assert.deepEqual(await paymentSnapshot(pool, paymentId, loan.id), initial);

    // Invalid IDs
    for (const badId of ['abc', '0', '-1', '1.5', '2147483648']) {
      const res = await api(`/api/payments/${badId}/reverse`, {
        method: 'POST',
        token: org.owner.token,
        body: { reason: 'Invalid payment id check' },
      });
      assert.equal(res.status, 400, `Expected 400 for payment id ${badId}`);
    }
    const missingPayment = await api('/api/payments/999999/reverse', {
      method: 'POST',
      token: org.owner.token,
      body: { reason: 'Non existent payment check' },
    });
    assert.equal(missingPayment.status, 404);

    // Invalid reason / body
    const badBodies = [
      {},
      { reason: '' },
      { reason: '   ' },
      { reason: 'abc' },
      { reason: 12345 },
      { reason: null },
      { reason: { text: 'Duplicate cash entry' } },
    ];
    for (const body of badBodies) {
      const res = await api(`/api/payments/${paymentId}/reverse`, {
        method: 'POST',
        token: org.owner.token,
        body,
      });
      assert.equal(res.status, 400, `Expected 400 for reverse body ${JSON.stringify(body)}`);
    }
    const malformed = await api(`/api/payments/${paymentId}/reverse`, {
      method: 'POST',
      token: org.owner.token,
      rawBody: '{"reason": "broken json"',
    });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.data.error, 'Invalid JSON body');

    assert.deepEqual(await paymentSnapshot(pool, paymentId, loan.id), initial);

    // Successful reversal preserves allocation fields and follows existing transaction behavior
    const ok = await api(`/api/payments/${paymentId}/reverse`, {
      method: 'POST',
      token: org.owner.token,
      body: { reason: 'Customer dispute recorded reversal' },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.payment.status, 'reversed');
    assert.equal(ok.data.payment.reversed_by, org.owner.user.id);
    assert.equal(ok.data.payment.reversal_reason, 'Customer dispute recorded reversal');
    assert.ok(ok.data.payment.reversed_at);
    for (const key of ['amount', 'principal_component', 'interest_component', 'allocation_penalty', 'allocation_interest', 'allocation_principal']) {
      assert.deepEqual(ok.data.payment[key], initial.payment[key], `Reversal must not alter ${key}`);
    }
    const afterSuccess = await paymentSnapshot(pool, paymentId, loan.id);
    assert.equal(afterSuccess.payment.status, 'reversed');
    assert.equal(afterSuccess.loan.id, initial.loan.id);

    // Duplicate reversal rejected with no further state change
    const duplicate = await api(`/api/payments/${paymentId}/reverse`, {
      method: 'POST',
      token: org.owner.token,
      body: { reason: 'Second reversal should be rejected' },
    });
    assert.equal(duplicate.status, 400);
    assert.deepEqual(await paymentSnapshot(pool, paymentId, loan.id), afterSuccess);

    // Unauthorized attempt on an already reversed payment still returns 403 and no mutation
    const audAfter = await api(`/api/payments/${paymentId}/reverse`, {
      method: 'POST',
      token: org.auditor.token,
      body: { reason: 'Auditor duplicate reversal attempt' },
    });
    assert.equal(audAfter.status, 403);
    assert.deepEqual(await paymentSnapshot(pool, paymentId, loan.id), afterSuccess);
  });

  it('RBAC: super_admin read_only, auditor and customer receive 403 on all restricted financial writes with zero DB mutation', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('RBAC Matrix Org', { superAdmin: true });
    const { loan, customer } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent.user.id,
      dueDate: '2027-01-15',
      status: 'active',
    });
    const customerToken = await createCustomerToken(pool, org.orgId, customer);

    const pay = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'rbac-matrix-pay' },
      body: { loan_id: loan.id, amount: 1000, payment_mode: 'Cash', payment_date: '2026-12-10' },
    });
    assert.equal(pay.status, 201);
    const payId = pay.data.payment.id;

    const ho = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      body: { amount: 100, handover_date: '2026-12-12' },
    });
    assert.equal(ho.status, 201);
    const hoId = ho.data.id;

    const roSession = await addSupportSession(org.superAdmin.token, org.orgId, 'read_only');
    assert.equal(roSession.status, 201);

    const snap = async () => ({
      payments: (await pool.query('SELECT * FROM payments ORDER BY id')).rows,
      handovers: (await pool.query('SELECT * FROM cash_handovers ORDER BY id')).rows,
      paymentCount: (await pool.query('SELECT COUNT(*)::int AS c FROM payments')).rows[0].c,
      handoverCount: (await pool.query('SELECT COUNT(*)::int AS c FROM cash_handovers')).rows[0].c,
      loan: (await pool.query('SELECT status, principal_paid, interest_paid, penalty_paid, next_due_date FROM loans WHERE id = $1', [loan.id])).rows[0],
    });
    const before = await snap();

    const actors = [
      {
        label: 'super_admin_read_only',
        token: org.superAdmin.token,
        headers: { 'X-Organization-Id': String(org.orgId) },
      },
      { label: 'auditor', token: org.auditor.token, headers: {} },
      { label: 'customer', token: customerToken, headers: {} },
    ];

    const restrictedCalls = (label, index) => [
      {
        name: 'record payment',
        method: 'POST',
        url: '/api/payments',
        headers: { 'Idempotency-Key': `rbac-blocked-${label}-${index}` },
        body: { loan_id: loan.id, amount: 100, payment_mode: 'Cash', payment_date: '2026-12-15' },
      },
      {
        name: 'reverse payment',
        method: 'POST',
        url: `/api/payments/${payId}/reverse`,
        headers: {},
        body: { reason: 'Restricted role reverse attempt' },
      },
      {
        name: 'submit handover',
        method: 'POST',
        url: '/api/cashbook/handovers',
        headers: {},
        body: { agent_id: org.agent.user.id, amount: 100, handover_date: '2026-12-15' },
      },
      {
        name: 'verify handover',
        method: 'POST',
        url: `/api/cashbook/handovers/${hoId}/verify`,
        headers: {},
        body: { status: 'verified' },
      },
    ];

    for (const actor of actors) {
      const calls = restrictedCalls(actor.label, 1);
      for (const call of calls) {
        const res = await api(call.url, {
          method: call.method,
          token: actor.token,
          headers: { ...actor.headers, ...call.headers },
          body: call.body,
        });
        assert.equal(res.status, 403, `${actor.label} should get 403 on ${call.name}, got ${res.status}`);
        assert.equal(typeof res.data.error, 'string');
        assert.equal(res.data.success, undefined);
        const bodyText = JSON.stringify(res.data);
        assert.ok(!bodyText.toLowerCase().includes('stack'));
        assert.ok(!bodyText.toLowerCase().includes('select '));
        assert.deepEqual(await snap(), before, `${actor.label} ${call.name} must not mutate DB`);
      }
    }

    // Unauthenticated requests remain 401 (not 403)
    for (const call of restrictedCalls('anon', 2)) {
      const res = await api(call.url, { method: call.method, headers: call.headers, body: call.body });
      assert.equal(res.status, 401, `Anonymous ${call.name} should get 401`);
    }
    assert.deepEqual(await snap(), before);
  });

  it('RBAC: permitted roles continue to work (owner, branch manager, loan officer, agent, auditor read access)', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('RBAC Permitted Org');
    const { loan } = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.owner.user.id,
      assignedTo: org.agent.user.id,
      dueDate: '2027-01-15',
      status: 'active',
    });
    const officerLoan = await createLoan(pool, {
      orgId: org.orgId,
      branchId: org.branchId,
      createdBy: org.officer.user.id,
      assignedTo: org.officer.user.id,
      dueDate: '2027-01-15',
      status: 'active',
    });

    // Owner records and reverses payment
    const ownerPay = await api('/api/payments', {
      method: 'POST',
      token: org.owner.token,
      headers: { 'Idempotency-Key': 'perm-owner-1' },
      body: { loan_id: loan.id, amount: 500, payment_mode: 'Cash', payment_date: '2026-12-10' },
    });
    assert.equal(ownerPay.status, 201);
    const ownerRev = await api(`/api/payments/${ownerPay.data.payment.id}/reverse`, {
      method: 'POST',
      token: org.owner.token,
      body: { reason: 'Owner permitted reversal' },
    });
    assert.equal(ownerRev.status, 200);

    // Branch manager records payment and verifies handover
    const mgrPay = await api('/api/payments', {
      method: 'POST',
      token: org.manager.token,
      headers: { 'Idempotency-Key': 'perm-mgr-1' },
      body: { loan_id: loan.id, amount: 400, payment_mode: 'UPI', payment_date: '2026-12-11' },
    });
    assert.equal(mgrPay.status, 201);

    const agentPay = await api('/api/payments', {
      method: 'POST',
      token: org.agent.token,
      headers: { 'Idempotency-Key': 'perm-agent-1' },
      body: { loan_id: loan.id, amount: 300, payment_mode: 'Cash', payment_date: '2026-12-12' },
    });
    assert.equal(agentPay.status, 201);

    const agentHo = await api('/api/cashbook/handovers', {
      method: 'POST',
      token: org.agent.token,
      body: { amount: 100, handover_date: '2026-12-12' },
    });
    assert.equal(agentHo.status, 201);
    const mgrVerify = await api(`/api/cashbook/handovers/${agentHo.data.id}/verify`, {
      method: 'POST',
      token: org.manager.token,
      body: { status: 'verified' },
    });
    assert.equal(mgrVerify.status, 200);

    // Collection agent can record/submit but cannot reverse/verify
    const agentRev = await api(`/api/payments/${agentPay.data.payment.id}/reverse`, {
      method: 'POST',
      token: org.agent.token,
      body: { reason: 'Agent reverse must be blocked' },
    });
    assert.equal(agentRev.status, 403);
    const agentVerify = await api(`/api/cashbook/handovers/${agentHo.data.id}/verify`, {
      method: 'POST',
      token: org.agent.token,
      body: { status: 'verified' },
    });
    assert.equal(agentVerify.status, 403);

    // Loan officer can record payment on own/assigned loan but cannot reverse
    const offPay = await api('/api/payments', {
      method: 'POST',
      token: org.officer.token,
      headers: { 'Idempotency-Key': 'perm-officer-1' },
      body: { loan_id: officerLoan.loan.id, amount: 200, payment_mode: 'NEFT', payment_date: '2026-12-13' },
    });
    assert.equal(offPay.status, 201);
    const offRev = await api(`/api/payments/${offPay.data.payment.id}/reverse`, {
      method: 'POST',
      token: org.officer.token,
      body: { reason: 'Officer reverse must be blocked' },
    });
    assert.equal(offRev.status, 403);

    // Auditor retains read access but not mutations
    const audList = await api('/api/payments', { token: org.auditor.token });
    assert.equal(audList.status, 200);
    assert.ok(Array.isArray(audList.data));
    const audCashbook = await api('/api/cashbook', { token: org.auditor.token });
    assert.equal(audCashbook.status, 200);
  });

  it('CORS: approved origins get exact headers, preflight works, and unapproved/malformed origins are rejected', async () => {
    const approvedOrigin = 'http://localhost:5173';
    const preflight = await fetch(`${baseUrl}/api/payments`, {
      method: 'OPTIONS',
      headers: {
        Origin: approvedOrigin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type,idempotency-key',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), approvedOrigin);
    assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');
    assert.ok(preflight.headers.get('access-control-allow-methods').includes('POST'));
    const allowHeaders = (preflight.headers.get('access-control-allow-headers') || '').toLowerCase();
    for (const h of ['authorization', 'content-type', 'idempotency-key']) {
      assert.ok(allowHeaders.includes(h), `allow-headers should include ${h}`);
    }

    const approvedGet = await fetch(`${baseUrl}/api/health`, { headers: { Origin: approvedOrigin } });
    assert.equal(approvedGet.status, 200);
    assert.equal(approvedGet.headers.get('access-control-allow-origin'), approvedOrigin);
    assert.equal(approvedGet.headers.get('access-control-allow-origin'), approvedOrigin);

    const blockedOrigins = [
      'https://evil.example',
      'http://localhost:5173.evil.com',
      'http://evil.localhost:5173',
      'https://localhost:5173',
      'http://localhost:9999',
      'http://127.0.0.1:5173.evil.com',
      'null',
      'not-an-origin',
    ];
    for (const origin of blockedOrigins) {
      const res = await fetch(`${baseUrl}/api/health`, { headers: { Origin: origin } });
      assert.equal(res.status, 403, `Origin ${origin} should be rejected with 403`);
      assert.equal(res.headers.get('access-control-allow-origin'), null);
      const data = await res.json();
      assert.equal(data.success, false);
      assert.equal(data.error, 'CORS origin not allowed');

      const opt = await fetch(`${baseUrl}/api/payments`, {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'GET' },
      });
      assert.equal(opt.status, 403, `Preflight origin ${origin} should be rejected`);
      assert.equal(opt.headers.get('access-control-allow-origin'), null);
    }

    // Unsupported method in preflight
    const badMethod = await fetch(`${baseUrl}/api/payments`, {
      method: 'OPTIONS',
      headers: { Origin: approvedOrigin, 'Access-Control-Request-Method': 'TRACE' },
    });
    assert.equal(badMethod.status, 403);
    assert.equal((await badMethod.json()).error, 'CORS method not allowed');

    // Unsupported header in preflight
    const badHeader = await fetch(`${baseUrl}/api/payments`, {
      method: 'OPTIONS',
      headers: {
        Origin: approvedOrigin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,x-evil-header',
      },
    });
    assert.equal(badHeader.status, 403);
    assert.equal((await badHeader.json()).error, 'CORS header not allowed');

    // Non-browser requests without Origin still work
    const noOrigin = await fetch(`${baseUrl}/api/health`);
    assert.equal(noOrigin.status, 200);

    // Production configuration: explicit origins only, wildcard never allowed, no localhost by default
    const prodOrigins = buildAllowedOrigins({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://app.example.com, *, https://staging.example.com, http://localhost:5173',
    });
    assert.ok(prodOrigins.includes('https://app.example.com'));
    assert.ok(prodOrigins.includes('https://staging.example.com'));
    assert.ok(prodOrigins.includes('http://localhost:5173')); // only when explicitly configured
    assert.ok(!prodOrigins.includes('*'));

    const prodEmpty = buildAllowedOrigins({ NODE_ENV: 'production' });
    assert.deepEqual(prodEmpty, []);

    const prodOnlyLocalhost = buildAllowedOrigins({ NODE_ENV: 'production' });
    assert.ok(!prodOnlyLocalhost.some((o) => o.includes('localhost')));

    const devOptions = buildCorsOptions({ NODE_ENV: 'development' });
    assert.ok(devOptions.allowedOrigins.has('http://localhost:5173'));
    assert.ok(!devOptions.allowedOrigins.has('*'));
    assert.equal(devOptions.options.credentials, true);

    const prodOptions = buildCorsOptions({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://app.example.com',
    });
    assert.equal(prodOptions.allowedOrigins.size, 1);
    assert.ok(prodOptions.allowedOrigins.has('https://app.example.com'));

    // Native Capacitor & Tauri origins are allowed only when explicitly listed; arbitrary custom schemes rejected
    const nativeOrigins = buildAllowedOrigins({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://localhost, http://tauri.localhost, tauri://localhost, tauri://evil.example, *',
    });
    assert.ok(nativeOrigins.includes('https://localhost'));
    assert.ok(nativeOrigins.includes('http://tauri.localhost'));
    assert.ok(nativeOrigins.includes('tauri://localhost'));
    assert.ok(!nativeOrigins.includes('tauri://evil.example'));
    assert.ok(!nativeOrigins.includes('*'));
  });

  it('Error handling: malformed JSON, unknown routes and server errors return clean JSON without leaking internals', async () => {
    const pool = await getPool();
    const org = await createOrgWithUsers('Error Handling Org');

    const malformed = await api('/api/payments', {
      method: 'POST',
      token: org.owner.token,
      headers: { 'Idempotency-Key': 'err-json-1' },
      rawBody: '{"loan_id": 1, "amount": ',
    });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.data.success, false);
    assert.equal(malformed.data.error, 'Invalid JSON body');
    const malformedText = JSON.stringify(malformed.data);
    assert.ok(!malformedText.includes('SyntaxError'));
    assert.ok(!malformedText.includes('/home/'));
    assert.ok(!malformedText.includes('node_modules'));

    const unknownRoute = await api('/api/definitely-not-a-route', { token: org.owner.token });
    assert.equal(unknownRoute.status, 404);
    assert.equal(unknownRoute.data.success, false);
    assert.equal(unknownRoute.data.error, 'Not found');

    // Capture console.error so test output stays clean and assert raw error stays server-side
    let logged = '';
    const origError = console.error;
    console.error = (...args) => {
      logged += args.map((a) => (a instanceof Error ? a.stack || a.message : String(a))).join(' ');
    };
    try {
      const fakeRes = {
        statusCode: null,
        payload: null,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(obj) {
          this.payload = obj;
          return this;
        },
      };
      const internal = new Error('relation "secret_payments_table" does not exist at /srv/app/src/db.js');
      sendServerError(fakeRes, internal, 'test');
      assert.equal(fakeRes.statusCode, 500);
      assert.deepEqual(fakeRes.payload, { success: false, error: 'Internal server error' });
      assert.ok(logged.includes('secret_payments_table'));
      assert.ok(!JSON.stringify(fakeRes.payload).includes('secret_payments_table'));
      assert.ok(!JSON.stringify(fakeRes.payload).includes('/srv/app'));
    } finally {
      console.error = origError;
    }

    // Static check: no route returns raw err.message in a 500 response
    const routesDir = path.resolve(__dirname, '../src/routes');
    const files = fs.readdirSync(routesDir).filter((f) => f.endsWith('.js'));
    for (const file of files) {
      const source = fs.readFileSync(path.join(routesDir, file), 'utf-8');
      assert.ok(
        !/status\(500\)\.json\(\{\s*error:\s*err\.message/.test(source),
        `${file} must not expose err.message in a 500 response`
      );
      assert.ok(
        !/status\(err\.status \|\| 500\)\.json\(\{\s*error:\s*err\.message/.test(source),
        `${file} must not expose err.message in a 500 response`
      );
    }
    const indexSource = fs.readFileSync(path.resolve(__dirname, '../src/index.js'), 'utf-8');
    const httpErrorsSource = fs.readFileSync(path.resolve(__dirname, '../src/utils/httpErrors.js'), 'utf-8');
    assert.ok(indexSource.includes('sendServerError'));
    assert.ok(httpErrorsSource.includes('Internal server error'));
    assert.ok(!/res\.status\(500\)\.json\(\{\s*error:\s*err\.message/.test(indexSource));
  });
});
