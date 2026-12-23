import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import { resetDatabaseForTests, seedOrganizationRoles } from '../src/db/index.js';
import { seedDatabase } from './helpers/seedDatabase.js';
import { loadAuthContext } from '../src/middleware/authz.js';
import { legacyLoadAuthContext } from './helpers/legacyAuthContext.js';
import { signToken, signCustomerToken, authenticateToken } from '../src/middleware/auth.js';
import { runWithPerfContext, getPerfMetrics } from '../src/utils/perf.js';

function invokeMiddleware(mw, req) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        resolve({ nextCalled: false, status: this.statusCode, body: payload });
        return this;
      },
    };
    mw(req, res, () => resolve({ nextCalled: true, status: 200, req }));
  });
}

test('4.2 Auth Parity: single-query loadAuthContext matches legacyLoadAuthContext across all roles and states', async () => {
  process.env.DB_MODE = 'memory';
  const pool = await resetDatabaseForTests();
  await seedDatabase(pool);

  const orgRes = await pool.query(`SELECT id FROM organizations WHERE slug = 'financepro-demo' LIMIT 1`);
  const orgId = orgRes.rows[0].id;
  const branchRes = await pool.query(`SELECT id FROM branches WHERE organization_id = $1 LIMIT 1`, [orgId]);
  const branchId = branchRes.rows[0].id;

  const org2Res = await pool.query(
    `INSERT INTO organizations (name, slug, operating_mode) VALUES ('Second Org', 'second-org-perf', 'small') RETURNING id`
  );
  const org2Id = org2Res.rows[0].id;
  await pool.query(
    `INSERT INTO branches (organization_id, name, code) VALUES ($1, 'Second Branch', 'SEC-01')`,
    [org2Id]
  );

  const rolesRes = await pool.query(`SELECT id, slug FROM roles WHERE organization_id = $1`, [orgId]);
  const roleMap = new Map(rolesRes.rows.map((r) => [r.slug, r.id]));
  const pwHash = await bcrypt.hash('Pass@123', 4);

  const createdUsers = {};
  for (const slug of ['business_owner', 'branch_manager', 'loan_officer', 'collection_agent', 'auditor']) {
    const uRes = await pool.query(
      `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE) RETURNING *`,
      [orgId, branchId, `Test ${slug}`, `${slug}@perf.test`, pwHash, slug]
    );
    const u = uRes.rows[0];
    await pool.query(
      `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
      [orgId, u.id, roleMap.get(slug), branchId]
    );
    createdUsers[slug] = u;
  }

  // Inactive user
  const inactiveRes = await pool.query(
    `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, is_active)
     VALUES ($1, $2, 'Inactive User', 'inactive@perf.test', $3, 'loan_officer', FALSE) RETURNING *`,
    [orgId, branchId, pwHash]
  );
  createdUsers.inactive = inactiveRes.rows[0];

  // Super admin
  const saRes = await pool.query(
    `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, is_active)
     VALUES ($1, $2, 'Super Admin', 'sa@perf.test', $3, 'super_admin', TRUE) RETURNING *`,
    [orgId, branchId, pwHash]
  );
  createdUsers.super_admin = saRes.rows[0];

  // 1. Deep-equal parity & query count <= 1 for all roles + inactive + missing user
  for (const [label, userObj] of Object.entries(createdUsers)) {
    const expected = await legacyLoadAuthContext(userObj.id);
    let actual;
    let qCount = 0;
    await runWithPerfContext(async () => {
      actual = await loadAuthContext(userObj.id);
      qCount = getPerfMetrics().queries;
    });
    assert.equal(qCount, 1, `loadAuthContext(${label}) must execute 1 query, got ${qCount}`);
    assert.deepEqual(actual, expected, `parity mismatch for ${label}`);
  }
  const missingActual = await loadAuthContext(999999);
  const missingExpected = await legacyLoadAuthContext(999999);
  assert.equal(missingActual, missingExpected);

  // 2. Customer token rejected at authenticateToken
  const custToken = signCustomerToken({ id: 1, organization_id: orgId, phone: '9840123456' });
  const custOut = await invokeMiddleware(authenticateToken, {
    headers: { authorization: `Bearer ${custToken}` },
    method: 'GET',
    originalUrl: '/api/loans',
  });
  assert.equal(custOut.status, 403);

  // 3. Super admin support-access states (<= 2 queries)
  const saToken = signToken({ ...createdUsers.super_admin, role: 'super_admin' });

  // Invalid org header -> 400
  const invalidHdr = await invokeMiddleware(authenticateToken, {
    headers: { authorization: `Bearer ${saToken}`, 'x-organization-id': 'abc' },
    method: 'GET',
    originalUrl: '/api/loans',
  });
  assert.equal(invalidHdr.status, 400);

  // Missing org header on tenant write -> 400
  const missingOrgWrite = await invokeMiddleware(authenticateToken, {
    headers: { authorization: `Bearer ${saToken}` },
    method: 'POST',
    originalUrl: '/api/loans',
  });
  assert.equal(missingOrgWrite.status, 400);

  // Non-existent org -> 404
  const missingOrg = await invokeMiddleware(authenticateToken, {
    headers: { authorization: `Bearer ${saToken}`, 'x-organization-id': '999999' },
    method: 'GET',
    originalUrl: '/api/loans',
  });
  assert.equal(missingOrg.status, 404);

  // No support session -> 403 SUPPORT_ACCESS_REQUIRED
  const noSession = await invokeMiddleware(authenticateToken, {
    headers: { authorization: `Bearer ${saToken}`, 'x-organization-id': String(org2Id) },
    method: 'GET',
    originalUrl: '/api/loans',
  });
  assert.equal(noSession.status, 403);
  assert.equal(noSession.body.code, 'SUPPORT_ACCESS_REQUIRED');

  // Expired support session -> 403 SUPPORT_ACCESS_REQUIRED
  await pool.query(
    `INSERT INTO support_access_sessions (organization_id, super_admin_id, reason, scope, expires_at)
     VALUES ($1, $2, 'Expired', 'full_support', NOW() - INTERVAL '10 minutes')`,
    [org2Id, createdUsers.super_admin.id]
  );
  const expiredOut = await invokeMiddleware(authenticateToken, {
    headers: { authorization: `Bearer ${saToken}`, 'x-organization-id': String(org2Id) },
    method: 'GET',
    originalUrl: '/api/loans',
  });
  assert.equal(expiredOut.status, 403);

  // Active read_only session: GET passes in <= 2 queries, POST blocked 403
  await pool.query(
    `INSERT INTO support_access_sessions (organization_id, super_admin_id, reason, scope, expires_at)
     VALUES ($1, $2, 'Read check', 'read_only', NOW() + INTERVAL '30 minutes')`,
    [org2Id, createdUsers.super_admin.id]
  );
  await runWithPerfContext(async () => {
    const req = {
      headers: { authorization: `Bearer ${saToken}`, 'x-organization-id': String(org2Id) },
      method: 'GET',
      originalUrl: '/api/loans',
    };
    const res = await invokeMiddleware(authenticateToken, req);
    assert.equal(res.nextCalled, true);
    assert.equal(req.auth.organizationId, org2Id);
    assert.equal(req.auth.supportSession.scope, 'read_only');
    assert.ok(getPerfMetrics().queries <= 2, `expected <= 2 queries for super_admin with org, got ${getPerfMetrics().queries}`);
  });
  const roWrite = await invokeMiddleware(authenticateToken, {
    headers: { authorization: `Bearer ${saToken}`, 'x-organization-id': String(org2Id) },
    method: 'POST',
    originalUrl: '/api/loans',
  });
  assert.equal(roWrite.status, 403);
  assert.equal(roWrite.body.code, 'SUPPORT_ACCESS_READ_ONLY');

  // Active full_support session allows POST in <= 2 queries
  await pool.query(`UPDATE support_access_sessions SET revoked_at = NOW() WHERE organization_id = $1`, [org2Id]);
  await pool.query(
    `INSERT INTO support_access_sessions (organization_id, super_admin_id, reason, scope, expires_at)
     VALUES ($1, $2, 'Full check', 'full_support', NOW() + INTERVAL '30 minutes')`,
    [org2Id, createdUsers.super_admin.id]
  );
  await runWithPerfContext(async () => {
    const req = {
      headers: { authorization: `Bearer ${saToken}`, 'x-organization-id': String(org2Id) },
      method: 'POST',
      originalUrl: '/api/loans',
    };
    const res = await invokeMiddleware(authenticateToken, req);
    assert.equal(res.nextCalled, true);
    assert.equal(req.auth.supportSession.scope, 'full_support');
    assert.ok(getPerfMetrics().queries <= 2);
  });
});
