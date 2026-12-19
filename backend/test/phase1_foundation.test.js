import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

process.env.DB_MODE = 'memory';

import app from '../src/index.js';
import { resetDatabaseForTests, getPool, seedOrganizationRoles } from '../src/db/index.js';
import { seedDatabase } from './helpers/seedDatabase.js';
import { signToken } from '../src/middleware/auth.js';

let server;
let baseUrl;

async function api(path, { method = 'GET', token, body } = {}) {
  const headers = {};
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

async function provisionOrgAndOwner({ name, email, password, businessName, operatingMode = 'small' }) {
  const pool = await getPool();
  const slug =
    businessName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') +
    '-' +
    Math.floor(1000 + Math.random() * 9000);
  const orgId = (
    await pool.query(
      `INSERT INTO organizations (name, slug, operating_mode) VALUES ($1, $2, $3) RETURNING id`,
      [businessName, slug, operatingMode]
    )
  ).rows[0].id;
  const branchId = (
    await pool.query(
      `INSERT INTO branches (organization_id, name, code) VALUES ($1, 'Main Branch', 'MAIN-01') RETURNING id`,
      [orgId]
    )
  ).rows[0].id;
  const roles = await seedOrganizationRoles(pool, orgId);
  const hash = await bcrypt.hash(password, 10);
  const user = (
    await pool.query(
      `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
       VALUES ($1, $2, $3, $4, $5, 'business_owner', 'Main Branch') RETURNING *`,
      [orgId, branchId, name, email, hash]
    )
  ).rows[0];
  await pool.query(
    `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
    [orgId, user.id, roles.business_owner.id, branchId]
  );
  return { orgId, branchId, user, token: signToken(user) };
}

describe('Phase 1 — Secure Adaptive Foundation', () => {
  before(async () => {
    const seedPool = await resetDatabaseForTests();
    await seedDatabase(seedPool);
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('blocks public self-registration (403) and allows admin-provisioned user login', async () => {
    const pubReg = await api('/api/auth/register', {
      method: 'POST',
      body: { name: 'Attacker', email: 'attacker@evil.in', password: 'Password@123' },
    });
    assert.equal(pubReg.status, 403);

    const orgOwner = await provisionOrgAndOwner({
      name: 'Provision Owner',
      email: 'prov.owner@kaveri.in',
      password: 'Password@123',
      businessName: 'Provision Lending',
    });

    // Business owner cannot assign business_owner role
    const escalateRes = await api('/api/users', {
      method: 'POST',
      token: orgOwner.token,
      body: {
        name: 'Rogue Owner',
        email: 'rogue@kaveri.in',
        password: 'Password@123',
        role_slug: 'business_owner',
      },
    });
    assert.equal(escalateRes.status, 403);

    // Business owner provisions a collection_agent
    const createAgent = await api('/api/users', {
      method: 'POST',
      token: orgOwner.token,
      body: {
        name: 'Field Agent New',
        email: 'new.agent@kaveri.in',
        password: 'Password@123',
        role_slug: 'collection_agent',
        branch_id: orgOwner.branchId,
      },
    });
    assert.equal(createAgent.status, 201);
    assert.equal(createAgent.data.user.organization_id, orgOwner.orgId);

    // Newly provisioned agent can immediately log in
    const agentLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'new.agent@kaveri.in', password: 'Password@123' },
    });
    assert.equal(agentLogin.status, 200);
    assert.ok(agentLogin.data.token);
  });

  it('enforces strict cross-tenant isolation across list, detail, update, and export', async () => {
    const regA = await provisionOrgAndOwner({
      name: 'Owner A',
      email: 'ownera@orga.in',
      password: 'Password@123',
      businessName: 'Org A Lending',
    });
    const tokenA = regA.token;

    const regB = await provisionOrgAndOwner({
      name: 'Owner B',
      email: 'ownerb@orgb.in',
      password: 'Password@123',
      businessName: 'Org B Lending',
    });
    const tokenB = regB.token;

    // Owner A creates a customer (even if body tries to spoof organization_id)
    const custA = await api('/api/customers', {
      method: 'POST',
      token: tokenA,
      body: {
        organization_id: regB.orgId, // spoof attempt must be ignored
        full_name: 'Org A Customer',
        phone: '9000000001',
      },
    });
    assert.equal(custA.status, 201);
    assert.equal(custA.data.organization_id, regA.orgId);

    // Owner A creates a loan for that customer
    const loanA = await api('/api/loans', {
      method: 'POST',
      token: tokenA,
      body: {
        customer_id: custA.data.id,
        principal_amount: 100000,
        interest_rate: 12,
        tenure_months: 6,
      },
    });
    assert.equal(loanA.status, 201);

    // Owner B cannot list, view by ID, update, or export Org A's records
    const listB = await api(`/api/customers?organization_id=${regA.orgId}`, {
      token: tokenB,
    });
    assert.equal(listB.status, 200);
    assert.equal(listB.data.length, 0);

    const detailCustB = await api(`/api/customers/${custA.data.id}`, { token: tokenB });
    assert.equal(detailCustB.status, 404);

    const patchCustB = await api(`/api/customers/${custA.data.id}`, {
      method: 'PATCH',
      token: tokenB,
      body: { notes: 'tampered' },
    });
    assert.equal(patchCustB.status, 404);

    const detailLoanB = await api(`/api/loans/${loanA.data.loan.id}`, { token: tokenB });
    assert.equal(detailLoanB.status, 404);

    const exportB = await api('/api/reports/export-csv', { token: tokenB });
    assert.equal(exportB.status, 200);
    assert.ok(!exportB.data.includes(loanA.data.loan.loan_number));
  });

  it('enforces RBAC permissions, temporary role expiry, and record scopes (own, assigned, branch, org)', async () => {
    const pool = await getPool();
    const orgRes = await pool.query(
      `INSERT INTO organizations (name, slug, operating_mode)
       VALUES ('Scope Test Org', 'scope-test-org', 'enterprise') RETURNING id`
    );
    const orgId = orgRes.rows[0].id;

    const br1 = (
      await pool.query(
        `INSERT INTO branches (organization_id, name, code) VALUES ($1, 'Branch 1', 'BR-1') RETURNING id`,
        [orgId]
      )
    ).rows[0].id;
    const br2 = (
      await pool.query(
        `INSERT INTO branches (organization_id, name, code) VALUES ($1, 'Branch 2', 'BR-2') RETURNING id`,
        [orgId]
      )
    ).rows[0].id;

    const roles = await seedOrganizationRoles(pool, orgId);
    const hash = await bcrypt.hash('Pass@123', 10);

    const createUser = async (email, branchId, roleKey, expiresAt = null) => {
      const u = (
        await pool.query(
          `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
          [orgId, branchId, email.split('@')[0], email, hash, roleKey, `Branch ${branchId}`]
        )
      ).rows[0];
      await pool.query(
        `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id, expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [orgId, u.id, roles[roleKey].id, branchId, expiresAt]
      );
      return { user: u, token: signToken(u) };
    };

    const agentOwn = await createUser('agent@scope.in', br1, 'collection_agent');
    const officerAssigned = await createUser('officer@scope.in', br1, 'loan_officer');
    const mgrBranch1 = await createUser('mgr1@scope.in', br1, 'branch_manager');
    const ownerOrg = await createUser('owner@scope.in', br1, 'business_owner');
    const expiredUser = await createUser(
      'expired@scope.in',
      br1,
      'business_owner',
      new Date(Date.now() - 3600 * 1000).toISOString()
    );

    // Seed 3 customers in Scope Test Org:
    // c1: Branch 1, created_by agentOwn, assigned_to agentOwn
    // c2: Branch 1, created_by mgrBranch1, assigned_to officerAssigned
    // c3: Branch 2, created_by ownerOrg, assigned_to ownerOrg
    const c1 = (
      await pool.query(
        `INSERT INTO customers (organization_id, branch_id, assigned_to, created_by, customer_code, full_name, phone)
         VALUES ($1, $2, $3, $3, 'SC-1', 'Cust Own', '9111111111') RETURNING id`,
        [orgId, br1, agentOwn.user.id]
      )
    ).rows[0].id;
    const c2 = (
      await pool.query(
        `INSERT INTO customers (organization_id, branch_id, assigned_to, created_by, customer_code, full_name, phone)
         VALUES ($1, $2, $3, $4, 'SC-2', 'Cust Assigned', '9222222222') RETURNING id`,
        [orgId, br1, officerAssigned.user.id, mgrBranch1.user.id]
      )
    ).rows[0].id;
    const c3 = (
      await pool.query(
        `INSERT INTO customers (organization_id, branch_id, assigned_to, created_by, customer_code, full_name, phone)
         VALUES ($1, $2, $3, $3, 'SC-3', 'Cust Branch2', '9333333333') RETURNING id`,
        [orgId, br2, ownerOrg.user.id]
      )
    ).rows[0].id;

    // 1. Expired role -> deny-by-default (403)
    const expRes = await api('/api/customers', { token: expiredUser.token });
    assert.equal(expRes.status, 403);

    // 2. RBAC denial: collection_agent cannot create customers or export CSV
    const denyCreate = await api('/api/customers', {
      method: 'POST',
      token: agentOwn.token,
      body: { full_name: 'Blocked', phone: '9999999999' },
    });
    assert.equal(denyCreate.status, 403);

    const denyExport = await api('/api/reports/export-csv', { token: agentOwn.token });
    assert.equal(denyExport.status, 403);

    // 3. 'own' scope: agentOwn sees only c1
    const listOwn = await api('/api/customers', { token: agentOwn.token });
    assert.deepEqual(
      listOwn.data.map((r) => r.id),
      [c1]
    );

    // 4. 'assigned' scope: officerAssigned sees only c2
    const listAssigned = await api('/api/customers', { token: officerAssigned.token });
    assert.deepEqual(
      listAssigned.data.map((r) => r.id),
      [c2]
    );

    // 5. 'branch' scope: mgrBranch1 sees c2 and c1 (Branch 1), not c3 (Branch 2)
    const listBranch = await api('/api/customers', { token: mgrBranch1.token });
    assert.deepEqual(
      listBranch.data.map((r) => r.id).sort((a, b) => a - b),
      [c1, c2].sort((a, b) => a - b)
    );

    // 6. 'org' scope: ownerOrg sees all 3 (c1, c2, c3)
    const listOrg = await api('/api/customers', { token: ownerOrg.token });
    assert.deepEqual(
      listOrg.data.map((r) => r.id).sort((a, b) => a - b),
      [c1, c2, c3].sort((a, b) => a - b)
    );
  });

  it('returns filtered workspace & navigation and preserves historical data when changing operating_mode', async () => {
    const reg = await provisionOrgAndOwner({
      name: 'Mode Tester',
      email: 'mode@financepro.in',
      password: 'Password@123',
      businessName: 'Mode Lending',
      operatingMode: 'small',
    });
    const token = reg.token;

    const cust = await api('/api/customers', {
      method: 'POST',
      token,
      body: { full_name: 'Mode Customer', phone: '9888888888' },
    });
    assert.equal(cust.status, 201);

    const ws1 = await api('/api/me/workspace', { token });
    assert.equal(ws1.status, 200);
    assert.equal(ws1.data.organization.operating_mode, 'small');
    assert.equal(ws1.data.organization.currency, 'INR');
    assert.equal(ws1.data.record_scope, 'org');
    assert.ok(ws1.data.navigation.some((n) => n.id === 'dashboard'));
    assert.ok(!ws1.data.navigation.some((n) => n.id === 'branches'));

    // Switch to enterprise mode -> branches appears, historical customer preserved
    const patchEnt = await api('/api/me/workspace/settings', {
      method: 'PATCH',
      token,
      body: { operating_mode: 'enterprise' },
    });
    assert.equal(patchEnt.status, 200);
    assert.equal(patchEnt.data.organization.operating_mode, 'enterprise');
    assert.ok(patchEnt.data.navigation.some((n) => n.id === 'branches'));

    // Switch to solo mode -> branches hidden, historical customer still intact
    const patchSolo = await api('/api/me/workspace/settings', {
      method: 'PATCH',
      token,
      body: { operating_mode: 'solo' },
    });
    assert.equal(patchSolo.status, 200);
    assert.ok(!patchSolo.data.navigation.some((n) => n.id === 'branches'));

    const custCheck = await api(`/api/customers/${cust.data.id}`, { token });
    assert.equal(custCheck.status, 200);
    assert.equal(custCheck.data.customer.full_name, 'Mode Customer');
  });

  it('enforces append-only immutability on audit_logs', async () => {
    const pool = await getPool();
    const { rows } = await pool.query('SELECT id FROM audit_logs ORDER BY id ASC LIMIT 1');
    assert.ok(rows.length > 0, 'Expected at least one audit log entry from prior operations');
    const logId = rows[0].id;

    await assert.rejects(
      () => pool.query(`UPDATE audit_logs SET action = 'tampered' WHERE id = $1`, [logId]),
      /append-only|forbidden/i
    );

    await assert.rejects(
      () => pool.query(`DELETE FROM audit_logs WHERE id = $1`, [logId]),
      /append-only|forbidden/i
    );
  });
});
