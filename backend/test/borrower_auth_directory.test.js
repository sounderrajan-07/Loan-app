import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

process.env.DB_MODE = 'memory';

import app from '../src/index.js';
import { resetDatabaseForTests, getPool, seedOrganizationRoles, seedDefaultLoanProducts } from '../src/db/index.js';
import { signToken, signCustomerToken } from '../src/middleware/auth.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';

let server;
let baseUrl;

async function api(path, { method = 'GET', token, body, headers: extraHeaders = {} } = {}) {
  const headers = { ...extraHeaders };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data };
}

async function createOrgWithStaffAndCustomer(orgName, custPhone) {
  const pool = await getPool();
  const slug = `${orgName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.floor(1000 + Math.random() * 9000)}`;
  const orgId = (
    await pool.query(`INSERT INTO organizations (name, slug, operating_mode) VALUES ($1, $2, 'medium') RETURNING id`, [orgName, slug])
  ).rows[0].id;
  const branchId = (
    await pool.query(`INSERT INTO branches (organization_id, name, code) VALUES ($1, 'Main Branch', 'MAIN-01') RETURNING id`, [orgId])
  ).rows[0].id;
  const roles = await seedOrganizationRoles(pool, orgId);
  await seedDefaultLoanProducts(pool, orgId);
  const hash = await bcrypt.hash('Password@123', 10);

  const userRes = await pool.query(
    `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
     VALUES ($1, $2, 'Manager', $3, $4, 'branch_manager', 'Main Branch') RETURNING *`,
    [orgId, branchId, `mgr.${slug}@test.in`, hash]
  );
  const user = userRes.rows[0];
  await pool.query(
    `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
    [orgId, user.id, roles.branch_manager.id, branchId]
  );

  const token = signToken({
    id: user.id,
    organization_id: orgId,
    branch_id: branchId,
    email: user.email,
    name: user.name,
    role: 'branch_manager',
    branch_name: user.branch_name,
  });

  const custRes = await pool.query(
    `INSERT INTO customers (organization_id, branch_id, created_by, customer_code, full_name, phone)
     VALUES ($1, $2, $3, $4, 'Test Customer', $5) RETURNING *`,
    [orgId, branchId, user.id, `FP-TEST-${orgId}`, custPhone]
  );

  return { orgId, user, token, customer: custRes.rows[0] };
}

describe('Global Borrower Email+Password Auth & 3-Way JWT Isolation', () => {
  before(async () => {
    await resetDatabaseForTests();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('registers & logs in with Email+Password, avoids auto-linking by phone, and rejects duplicates with 409', async () => {
    const orgA = await createOrgWithStaffAndCustomer('Lender Alpha', '9876501111');

    // Missing email rejected with 400
    const noEmail = await api('/api/borrower-auth/register', {
      method: 'POST',
      body: { full_name: 'Karthik', phone: '9876501111', password: 'Password@123' },
    });
    assert.equal(noEmail.status, 400);

    const reg = await api('/api/borrower-auth/register', {
      method: 'POST',
      body: {
        full_name: 'Karthik Borrower',
        email: '  Karthik@Example.com ',
        phone: '+91 98765 01111',
        password: 'Password@123',
        city: 'Chennai',
        area: 'Adyar',
        pincode: '600020',
      },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.equal(reg.data.borrower.email, 'karthik@example.com');
    assert.equal(reg.data.borrower.phone, '9876501111');
    assert.equal(reg.data.borrower.password_hash, undefined);

    // Must NOT auto-link existing customer row by phone
    const pool = await getPool();
    const linksRes = await pool.query(
      `SELECT * FROM customer_org_links WHERE customer_account_id = $1`,
      [reg.data.borrower.id]
    );
    assert.equal(linksRes.rows.length, 0);

    // Duplicate phone returns 409
    const dupPhone = await api('/api/borrower-auth/register', {
      method: 'POST',
      body: { full_name: 'Other', email: 'other@example.com', phone: '9876501111', password: 'Password@123' },
    });
    assert.equal(dupPhone.status, 409);

    // Duplicate email (case-insensitive) returns 409
    const dupEmail = await api('/api/borrower-auth/register', {
      method: 'POST',
      body: { full_name: 'Other', email: 'KARTHIK@example.com', phone: '9876502222', password: 'Password@123' },
    });
    assert.equal(dupEmail.status, 409);

    // Wrong password returns 401
    const badLogin = await api('/api/borrower-auth/login', {
      method: 'POST',
      body: { email: 'karthik@example.com', password: 'WrongPassword' },
    });
    assert.equal(badLogin.status, 401);

    // Valid Email+Password login succeeds
    const okLogin = await api('/api/borrower-auth/login', {
      method: 'POST',
      body: { email: 'KARTHIK@example.com', password: 'Password@123' },
    });
    assert.equal(okLogin.status, 200);
    assert.ok(okLogin.data.token);

    // Valid 10-digit phone login succeeds
    const phoneLogin = await api('/api/borrower-auth/login', {
      method: 'POST',
      body: { phone: '9876501111', password: 'Password@123' },
    });
    assert.equal(phoneLogin.status, 200);
    assert.ok(phoneLogin.data.token);

    // Valid +91 prefixed phone login via identifier succeeds
    const prefixedLogin = await api('/api/borrower-auth/login', {
      method: 'POST',
      body: { identifier: '+91 98765 01111', password: 'Password@123' },
    });
    assert.equal(prefixedLogin.status, 200);
    assert.ok(prefixedLogin.data.token);

    // Invalid identifier format returns 400
    const badFormatLogin = await api('/api/borrower-auth/login', {
      method: 'POST',
      body: { identifier: '12345', password: 'Password@123' },
    });
    assert.equal(badFormatLogin.status, 400);

    const me = await api('/api/borrower-auth/me', { token: okLogin.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.borrower.id, reg.data.borrower.id);
    assert.equal(me.data.borrower.password_hash, undefined);
    assert.ok(orgA.orgId > 0);
  });

  it('enforces strict 3-way JWT tokenType isolation across staff, legacy customer, and global_customer routes', async () => {
    const orgA = await createOrgWithStaffAndCustomer('Isolation Lender', '9876503333');

    const reg = await api('/api/borrower-auth/register', {
      method: 'POST',
      body: { full_name: 'Isolated Borrower', email: 'isolated@example.com', phone: '9876504444', password: 'Password@123' },
    });
    assert.equal(reg.status, 201);
    const globalToken = reg.data.token;

    const legacyCustomerToken = signCustomerToken({
      id: 999,
      customer_id: orgA.customer.id,
      organization_id: orgA.orgId,
      must_change_password: false,
    });

    // global_customer gets 403 on staff & legacy portal endpoints
    assert.equal((await api('/api/loans', { token: globalToken })).status, 403);
    assert.equal((await api('/api/customers', { token: globalToken })).status, 403);
    assert.equal((await api('/api/portal/me', { token: globalToken })).status, 403);

    // staff token gets 403 on global borrower endpoints & directory search
    assert.equal((await api('/api/borrower-auth/me', { token: orgA.token })).status, 403);
    assert.equal((await api('/api/lender-directory/search', { token: orgA.token })).status, 403);

    // legacy customer token gets 403 on global borrower & staff endpoints
    assert.equal((await api('/api/borrower-auth/me', { token: legacyCustomerToken })).status, 403);
    assert.equal((await api('/api/lender-directory/search', { token: legacyCustomerToken })).status, 403);
    assert.equal((await api('/api/loans', { token: legacyCustomerToken })).status, 403);
  });

  it('rate limiter blocks excess requests with 429', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2 });
    const req = { ip: '127.0.0.1', baseUrl: '/api/borrower-auth', path: '/login' };
    let nextCount = 0;
    let statusSent = null;
    let jsonSent = null;
    const res = {
      status(code) { statusSent = code; return this; },
      json(body) { jsonSent = body; return this; },
    };

    limiter(req, res, () => { nextCount += 1; });
    limiter(req, res, () => { nextCount += 1; });
    limiter(req, res, () => { nextCount += 1; });

    assert.equal(nextCount, 2);
    assert.equal(statusSent, 429);
    assert.equal(jsonSent?.error, 'Too many requests. Please try again later.');
  });
});
