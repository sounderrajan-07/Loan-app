import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

process.env.DB_MODE = 'memory';
process.env.NODE_ENV = 'test';

import app from '../src/index.js';
import { resetDatabaseForTests, getPool, seedOrganizationRoles } from '../src/db/index.js';
import { seedDatabase } from './helpers/seedDatabase.js';
import { signToken } from '../src/middleware/auth.js';
import { allocatePayment } from '../src/utils/loanMath.js';

async function api(baseUrl, path, { method = 'GET', token, body, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('QA Regressions — Pool Release, Sequential Allocation, Historical Overdue & Super-Admin Guard', () => {
  let server;
  let baseUrl;
  let orgId;
  let ownerToken;
  let agentToken;
  let superAdminToken;
  let customerId;

  before(async () => {
    const pool = await resetDatabaseForTests();
    await seedDatabase(pool);
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const orgRes = await pool.query(`SELECT id FROM organizations LIMIT 1`);
    orgId = orgRes.rows[0].id;
    const brRes = await pool.query(`SELECT id FROM branches WHERE organization_id = $1 LIMIT 1`, [orgId]);
    const branchId = brRes.rows[0].id;
    const roles = await seedOrganizationRoles(pool, orgId);
    const pwHash = await bcrypt.hash('Test@1234', 10);

    const ownerRes = await pool.query(
      `SELECT id, organization_id, branch_id, email, name, role, branch_name FROM users WHERE organization_id = $1 LIMIT 1`,
      [orgId]
    );
    ownerToken = signToken(ownerRes.rows[0]);

    const agRes = await pool.query(
      `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
       VALUES ($1, $2, 'QA Agent', 'qa.agent@test.in', $3, 'collection_agent', 'Main')
       RETURNING id, organization_id, branch_id, email, name, role, branch_name`,
      [orgId, branchId, pwHash]
    );
    await pool.query(
      `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
      [orgId, agRes.rows[0].id, roles.collection_agent.id, branchId]
    );
    agentToken = signToken(agRes.rows[0]);

    const saRes = await pool.query(
      `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
       VALUES ($1, $2, 'QA Super Admin', 'qa.super@test.in', $3, 'super_admin', 'Platform')
       RETURNING id, organization_id, branch_id, email, name, role, branch_name`,
      [orgId, branchId, pwHash]
    );
    superAdminToken = signToken(saRes.rows[0]);

    const custRes = await pool.query(
      `SELECT id FROM customers WHERE organization_id = $1 LIMIT 1`,
      [orgId]
    );
    customerId = custRes.rows[0].id;
  });

  after(() => {
    server?.close();
  });

  it('7.2 allocatePayment settles installments sequentially (EMI #1 closes #1 cleanly)', () => {
    const loan = {
      status: 'active',
      principal_amount: 10000,
      principal_paid: 0,
      total_interest: 1200,
      interest_paid: 0,
      penalty_paid: 0,
    };
    const schedule = [
      { id: 1, installment_no: 1, due_date: '2026-01-10', status: 'pending', principal_due: 5000, interest_due: 600, principal_paid: 0, interest_paid: 0 },
      { id: 2, installment_no: 2, due_date: '2026-02-10', status: 'pending', principal_due: 5000, interest_due: 600, principal_paid: 0, interest_paid: 0 },
    ];
    const alloc = allocatePayment({
      loan,
      schedule,
      amount: 5600,
      latePenaltyRate: 2,
      gracePeriodDays: 0,
      paymentDate: '2026-01-10',
    });

    assert.equal(alloc.penalty, 0);
    assert.equal(alloc.interest, 600);
    assert.equal(alloc.principal, 5000);
    assert.equal(alloc.installment_updates.length, 1);
    assert.equal(alloc.installment_updates[0].installment_no, 1);
    assert.equal(alloc.installment_updates[0].status, 'paid');
  });

  it('6.7 PATCH /api/loans/:id/stage handles 404/400/403 cleanly without double client.release()', async () => {
    const pool = await getPool();
    // 404 loan not found
    const r404 = await api(baseUrl, '/api/loans/999999/stage', {
      method: 'PATCH',
      token: ownerToken,
      body: { stage: 'approved' },
    });
    assert.equal(r404.status, 404);

    // Create an enquiry loan for 400 / 403 checks
    const loanRes = await pool.query(
      `INSERT INTO loans (organization_id, customer_id, loan_number, loan_type, principal_amount, interest_rate, interest_type, tenure_months, total_interest, emi_amount, disbursement_date, status, pipeline_stage, created_by)
       VALUES ($1, $2, 'QA-STAGE-001', 'Personal', 50000, 12, 'flat', 12, 6000, 4666.67, '2026-05-01', 'pending', 'verification', 1)
       RETURNING id`,
      [orgId, customerId]
    );
    const loanId = loanRes.rows[0].id;

    // 400 invalid transition
    const r400 = await api(baseUrl, `/api/loans/${loanId}/stage`, {
      method: 'PATCH',
      token: ownerToken,
      body: { stage: 'closed' },
    });
    assert.equal(r400.status, 400);

    // 403 missing loans:approve permission (agent)
    const r403 = await api(baseUrl, `/api/loans/${loanId}/stage`, {
      method: 'PATCH',
      token: agentToken,
      body: { stage: 'approved' },
    });
    assert.equal(r403.status, 403);
  });

  it('9.3 GET /api/reports/overdue excludes future-disbursed loans for historical as_of_date', async () => {
    const pool = await getPool();
    const futLoan = await pool.query(
      `INSERT INTO loans (organization_id, customer_id, loan_number, loan_type, principal_amount, interest_rate, interest_type, tenure_months, total_interest, emi_amount, disbursement_date, status, pipeline_stage, created_by)
       VALUES ($1, $2, 'QA-FUT-001', 'Personal', 20000, 12, 'flat', 2, 400, 10200, '2026-06-01', 'overdue', 'active', 1)
       RETURNING id`,
      [orgId, customerId]
    );
    await pool.query(
      `INSERT INTO repayment_schedule (organization_id, loan_id, installment_no, due_date, principal_due, interest_due, total_due, status)
       VALUES ($1, $2, 1, '2026-07-01', 10000, 200, 10200, 'overdue')`,
      [orgId, futLoan.rows[0].id]
    );

    const res = await api(baseUrl, '/api/reports/overdue?as_of_date=2025-01-01', { token: ownerToken });
    assert.equal(res.status, 200);
    const leaked = (res.data.rows || []).some((r) => r.loan_number === 'QA-FUT-001');
    assert.equal(leaked, false);
  });

  it('3.4 super_admin POST /api/customers without X-Organization-Id is rejected while platform routes work', async () => {
    const blocked = await api(baseUrl, '/api/customers', {
      method: 'POST',
      token: superAdminToken,
      body: { full_name: 'No Org Customer', phone: '9876543210' },
    });
    assert.equal(blocked.status, 400);
    assert.equal(blocked.data.code, 'ORG_CONTEXT_REQUIRED');

    const platformOk = await api(baseUrl, '/api/me/workspace', { token: superAdminToken });
    assert.equal(platformOk.status, 200);
    // Platform mutating route (/api/organizations) is allowed past the tenant guard (returns 400 missing fields, not ORG_CONTEXT_REQUIRED)
    const platformMutate = await api(baseUrl, '/api/organizations', {
      method: 'POST',
      token: superAdminToken,
      body: {},
    });
    assert.notEqual(platformMutate.data.code, 'ORG_CONTEXT_REQUIRED');
  });

  it('5.2b POST /api/customers/:id/verifications blocks auditor & collection_agent (403) and allows owner/manager (201)', async () => {
    const pool = await getPool();
    const brRes = await pool.query(`SELECT id FROM branches WHERE organization_id = $1 LIMIT 1`, [orgId]);
    const branchId = brRes.rows[0].id;
    const roles = await seedOrganizationRoles(pool, orgId);
    const pwHash = await bcrypt.hash('Test@1234', 10);

    const audRes = await pool.query(
      `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
       VALUES ($1, $2, 'QA Auditor', 'qa.auditor@test.in', $3, 'auditor', 'Main')
       RETURNING id, organization_id, branch_id, email, name, role, branch_name`,
      [orgId, branchId, pwHash]
    );
    await pool.query(
      `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
      [orgId, audRes.rows[0].id, roles.auditor.id, branchId]
    );
    const auditorToken = signToken(audRes.rows[0]);

    const mgrRes = await pool.query(
      `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
       VALUES ($1, $2, 'QA Manager', 'qa.manager@test.in', $3, 'branch_manager', 'Main')
       RETURNING id, organization_id, branch_id, email, name, role, branch_name`,
      [orgId, branchId, pwHash]
    );
    await pool.query(
      `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
      [orgId, mgrRes.rows[0].id, roles.branch_manager.id, branchId]
    );
    const managerToken = signToken(mgrRes.rows[0]);

    const audPost = await api(baseUrl, `/api/customers/${customerId}/verifications`, {
      method: 'POST',
      token: auditorToken,
      body: { check_type: 'kyc_id', status: 'verified' },
    });
    assert.equal(audPost.status, 403);

    const agPost = await api(baseUrl, `/api/customers/${customerId}/verifications`, {
      method: 'POST',
      token: agentToken,
      body: { check_type: 'kyc_id', status: 'verified' },
    });
    assert.equal(agPost.status, 403);

    const ownerPost = await api(baseUrl, `/api/customers/${customerId}/verifications`, {
      method: 'POST',
      token: ownerToken,
      body: { check_type: 'kyc_id', status: 'verified' },
    });
    assert.equal(ownerPost.status, 201);

    const mgrPost = await api(baseUrl, `/api/customers/${customerId}/verifications`, {
      method: 'POST',
      token: managerToken,
      body: { check_type: 'kyc_id', status: 'verified' },
    });
    assert.equal(mgrPost.status, 201);
  });
});
