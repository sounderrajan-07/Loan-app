import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

process.env.DB_MODE = 'memory';

import app from '../src/index.js';
import { resetDatabaseForTests, getPool, seedOrganizationRoles, seedDefaultLoanProducts } from '../src/db/index.js';
import { seedDatabase } from './helpers/seedDatabase.js';
import { signToken } from '../src/middleware/auth.js';
import { calculateLoanSchedule } from '../src/utils/loanMath.js';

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

async function createOrgWithUsers(name) {
  const pool = await getPool();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Math.floor(1000 + Math.random() * 9000);
  const orgId = (
    await pool.query(`INSERT INTO organizations (name, slug, operating_mode) VALUES ($1, $2, 'medium') RETURNING id`, [name, slug])
  ).rows[0].id;
  const branchId = (
    await pool.query(`INSERT INTO branches (organization_id, name, code) VALUES ($1, 'Main Branch', 'MAIN-01') RETURNING id`, [orgId])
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
  };
}

describe('Phase 2 — Loan Products, Pipeline & Customer 360', () => {
  before(async () => {
    const seedPool = await resetDatabaseForTests();
    await seedDatabase(seedPool);
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('loanMath supports daily, weekly, fortnightly, monthly, flat/reducing, and rounding rules', () => {
    const daily = calculateLoanSchedule({
      principal: 10000,
      interestRate: 18,
      interestMethod: 'flat',
      repaymentFrequency: 'daily',
      tenure: 10,
      disbursementDate: '2026-01-01',
      roundingRule: 'nearest_rupee',
    });
    assert.equal(daily.schedule.length, 10);
    assert.equal(daily.schedule[0].dueDate, '2026-01-02');
    assert.equal(daily.schedule[9].dueDate, '2026-01-11');

    const weekly = calculateLoanSchedule({
      principal: 26000,
      interestRate: 26,
      interestMethod: 'flat',
      repaymentFrequency: 'weekly',
      tenure: 4,
      disbursementDate: '2026-01-01',
      roundingRule: 'ceil_rupee',
      processingFeeType: 'percent',
      processingFeeValue: 2,
    });
    assert.equal(weekly.schedule[0].dueDate, '2026-01-08');
    assert.equal(weekly.schedule[1].dueDate, '2026-01-15');
    assert.equal(weekly.processingFee, 520);
    assert.equal(weekly.installmentAmount, Math.ceil(weekly.installmentAmount));

    const fortnightly = calculateLoanSchedule({
      principal: 50000,
      interestRate: 18,
      interestMethod: 'reducing',
      repaymentFrequency: 'fortnightly',
      tenure: 6,
      disbursementDate: '2026-01-01',
      roundingRule: 'exact_paise',
    });
    assert.equal(fortnightly.schedule[0].dueDate, '2026-01-15');
    assert.equal(fortnightly.schedule[5].remainingPrincipal, 0);

    const monthly = calculateLoanSchedule({
      principal: 100000,
      interestRate: 18,
      interestMethod: 'reducing',
      repaymentFrequency: 'monthly',
      tenure: 12,
      disbursementDate: '2026-01-01',
      roundingRule: 'nearest_rupee',
    });
    assert.equal(monthly.schedule.length, 12);
    assert.equal(monthly.schedule[11].remainingPrincipal, 0);
  });

  it('enforces loan product CRUD and tenant isolation', async () => {
    const orgA = await createOrgWithUsers('Prod Org A');
    const orgB = await createOrgWithUsers('Prod Org B');

    const listA = await api('/api/loan-products', { token: orgA.owner.token });
    assert.equal(listA.status, 200);
    assert.ok(listA.data.length >= 5);

    const created = await api('/api/loan-products', {
      method: 'POST',
      token: orgA.owner.token,
      body: {
        name: 'Festival Micro Loan',
        code: 'FEST-30',
        product_type: 'custom',
        repayment_frequency: 'daily',
        interest_method: 'flat',
        default_interest_rate: 15,
        rounding_rule: 'nearest_rupee',
      },
    });
    assert.equal(created.status, 201);

    // Org B cannot see or patch Org A's product
    const listB = await api('/api/loan-products', { token: orgB.owner.token });
    assert.ok(!listB.data.some((p) => p.id === created.data.id));

    const patchB = await api(`/api/loan-products/${created.data.id}`, {
      method: 'PATCH',
      token: orgB.owner.token,
      body: { name: 'Hacked' },
    });
    assert.equal(patchB.status, 404);
  });

  it('enforces full loan pipeline, approval_limit, immutable term versions, and disbursement transaction', async () => {
    const org = await createOrgWithUsers('Pipeline Org');
    const prods = await api('/api/loan-products', { token: org.officer.token });
    const monthlyProd = prods.data.find((p) => p.code === 'MONTHLY-EMI');

    const cust = await api('/api/customers', {
      method: 'POST',
      token: org.officer.token,
      body: { full_name: 'Pipeline Borrower', phone: '9876500001' },
    });
    assert.equal(cust.status, 201);

    // Preview schedule using product rules
    const preview = await api('/api/loans/preview-schedule', {
      method: 'POST',
      token: org.officer.token,
      body: {
        product_id: monthlyProd.id,
        principal_amount: 250000,
        tenure: 12,
      },
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.processingFee, 2500);
    assert.equal(preview.data.schedule.length, 12);

    // Create loan in 'enquiry' stage
    const created = await api('/api/loans', {
      method: 'POST',
      token: org.officer.token,
      body: {
        customer_id: cust.data.id,
        product_id: monthlyProd.id,
        principal_amount: 250000,
        tenure_months: 12,
        pipeline_stage: 'enquiry',
      },
    });
    assert.equal(created.status, 201);
    const loanId = created.data.loan.id;
    assert.equal(created.data.loan.pipeline_stage, 'enquiry');

    // Advance enquiry -> application -> verification
    assert.equal((await api(`/api/loans/${loanId}/stage`, { method: 'PATCH', token: org.officer.token, body: { stage: 'application' } })).status, 200);
    assert.equal((await api(`/api/loans/${loanId}/stage`, { method: 'PATCH', token: org.officer.token, body: { stage: 'verification' } })).status, 200);

    // Loan officer (approvalLimit 100k) cannot approve 250k loan -> 403
    const lowApproval = await api(`/api/loans/${loanId}/stage`, {
      method: 'PATCH',
      token: org.officer.token,
      body: { stage: 'approved' },
    });
    assert.equal(lowApproval.status, 403);

    // Branch manager (approvalLimit 500k) approves -> 200 + term version snapshot created
    const mgrApproval = await api(`/api/loans/${loanId}/stage`, {
      method: 'PATCH',
      token: org.manager.token,
      body: { stage: 'approved', reason: 'Verified income & collateral' },
    });
    assert.equal(mgrApproval.status, 200);
    assert.equal(mgrApproval.data.loan.pipeline_stage, 'approved');

    // Silent edit to principal_amount after approval is blocked -> 409
    const silentEdit = await api(`/api/loans/${loanId}`, {
      method: 'PATCH',
      token: org.manager.token,
      body: { principal_amount: 300000 },
    });
    assert.equal(silentEdit.status, 409);

    // Disburse -> generates repayment_schedule rows & persists term version
    const disb = await api(`/api/loans/${loanId}/stage`, {
      method: 'PATCH',
      token: org.manager.token,
      body: { stage: 'disbursed' },
    });
    assert.equal(disb.status, 200);
    assert.equal(disb.data.schedule.length, 12);

    const detail = await api(`/api/loans/${loanId}`, { token: org.manager.token });
    assert.equal(detail.data.term_versions.length, 1);
    assert.equal(detail.data.schedule.length, 12);

    // Close loan
    const closed = await api(`/api/loans/${loanId}/stage`, {
      method: 'PATCH',
      token: org.manager.token,
      body: { stage: 'closed' },
    });
    assert.equal(closed.status, 200);
    assert.equal(closed.data.loan.status, 'closed');
  });

  it('supports Customer 360 aggregation, guarantors/collateral/verifications, and org-scoped duplicate detection', async () => {
    const orgA = await createOrgWithUsers('Cust360 Org A');
    const orgB = await createOrgWithUsers('Cust360 Org B');

    const cust = await api('/api/customers', {
      method: 'POST',
      token: orgA.manager.token,
      body: {
        full_name: 'Selvam R',
        phone: '9840999111',
        kyc_type: 'Aadhaar',
        kyc_number: '1234-5678-9012',
      },
    });
    assert.equal(cust.status, 201);
    const custId = cust.data.id;

    // Duplicate detection in Org A finds Selvam; Org B does NOT
    const dupA = await api('/api/customers/check-duplicate?phone=9840999111', { token: orgA.manager.token });
    assert.equal(dupA.data.duplicates.length, 1);

    const dupB = await api('/api/customers/check-duplicate?phone=9840999111', { token: orgB.manager.token });
    assert.equal(dupB.data.duplicates.length, 0);

    // Add guarantor relationship & verification check
    const rel = await api(`/api/customers/${custId}/relationships`, {
      method: 'POST',
      token: orgA.manager.token,
      body: { relationship_type: 'guarantor', full_name: 'Murugan Guarantor', phone: '9840111222' },
    });
    assert.equal(rel.status, 201);

    const verif = await api(`/api/customers/${custId}/verifications`, {
      method: 'POST',
      token: orgA.manager.token,
      body: { check_type: 'kyc_id', status: 'verified', notes: 'Aadhaar matched original' },
    });
    assert.equal(verif.status, 201);

    // Create loan & attach collateral
    const loan = await api('/api/loans', {
      method: 'POST',
      token: orgA.manager.token,
      body: { customer_id: custId, principal_amount: 100000, tenure_months: 6 },
    });
    assert.equal(loan.status, 201);

    const col = await api(`/api/loans/${loan.data.loan.id}/collateral`, {
      method: 'POST',
      token: orgA.manager.token,
      body: { asset_type: 'Gold Ornament', description: '22ct Chain 24g', estimated_value: 145000 },
    });
    assert.equal(col.status, 201);

    // Customer 360 aggregates everything
    const c360 = await api(`/api/customers/${custId}/360`, { token: orgA.manager.token });
    assert.equal(c360.status, 200);
    assert.equal(c360.data.relationships.length, 1);
    assert.equal(c360.data.verifications.length, 2);
    assert.equal(c360.data.customer.kyc_status, 'verified');
    assert.equal(c360.data.collateral.length, 1);
    assert.equal(c360.data.loans.length, 1);
    assert.equal(c360.data.outstanding_summary.principal_outstanding, 100000);
  });

  it('validates Indian phone/name, defaults KYC to pending, and computes trust_score dynamically', async () => {
    const org = await createOrgWithUsers('Validation Org');

    // Invalid short phone -> 400
    const badPhone = await api('/api/customers', {
      method: 'POST',
      token: org.manager.token,
      body: { full_name: 'Karthik Kumar', phone: '91' },
    });
    assert.equal(badPhone.status, 400);

    // Invalid short/numeric name -> 400
    const badName = await api('/api/customers', {
      method: 'POST',
      token: org.manager.token,
      body: { full_name: 'ab', phone: '9876543210' },
    });
    assert.equal(badName.status, 400);

    // Valid +91 phone normalizes to 10 digits, defaults KYC to pending, keeps blank tamil_name, null trust_score
    const created = await api('/api/customers', {
      method: 'POST',
      token: org.manager.token,
      body: { full_name: 'Karthik Kumar', phone: '+91 98765 43210', kyc_verified: true },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.phone, '9876543210');
    assert.equal(created.data.tamil_name, '');
    assert.equal(created.data.kyc_status, 'pending');
    assert.equal(created.data.kyc_verified, false);
    assert.equal(created.data.trust_score, null);
  });

  it('enforces safe hard-delete (zero activity only) and deactivation for users and customers', async () => {
    const org = await createOrgWithUsers('SafeDelete Org');

    // 1. Provision a brand-new user with zero operational history -> hard delete succeeds (200)
    const freshUserRes = await api('/api/users', {
      method: 'POST',
      token: org.owner.token,
      body: {
        name: 'Temp Agent',
        email: `temp.${Date.now()}@safedelete.in`,
        password: 'Password@123',
        role_slug: 'collection_agent',
        branch_id: org.branchId,
      },
    });
    assert.equal(freshUserRes.status, 201);
    const freshUserId = freshUserRes.data.user.id;

    // Missing reason -> 400
    const missingReasonDelUser = await api(`/api/users/${freshUserId}`, {
      method: 'DELETE',
      token: org.owner.token,
    });
    assert.equal(missingReasonDelUser.status, 400);

    // Zero-activity user has can_hard_delete === true in GET /api/users
    const usersListBefore = await api('/api/users', { token: org.owner.token });
    const freshRow = usersListBefore.data.users.find((u) => u.id === freshUserId);
    assert.equal(freshRow.can_hard_delete, true);
    assert.equal(freshRow.has_activity, false);

    const delFreshUser = await api(`/api/users/${freshUserId}`, {
      method: 'DELETE',
      token: org.owner.token,
      body: { reason: 'Duplicate test account' },
    });
    assert.equal(delFreshUser.status, 200);
    assert.equal(delFreshUser.data.deleted, true);

    // 2. Provision a second user, log them in (creates audit_logs activity) -> hard delete returns 409, deactivate blocks login (403)
    const activeEmail = `active.${Date.now()}@safedelete.in`;
    const activeUserRes = await api('/api/users', {
      method: 'POST',
      token: org.owner.token,
      body: {
        name: 'Active Agent',
        email: activeEmail,
        password: 'Password@123',
        role_slug: 'collection_agent',
        branch_id: org.branchId,
      },
    });
    assert.equal(activeUserRes.status, 201);
    const activeUserId = activeUserRes.data.user.id;

    const agentLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: activeEmail, password: 'Password@123' },
    });
    assert.equal(agentLogin.status, 200);

    const usersListActive = await api('/api/users', { token: org.owner.token });
    const activeRow = usersListActive.data.users.find((u) => u.id === activeUserId);
    assert.equal(activeRow.can_hard_delete, false);
    assert.equal(activeRow.has_activity, true);

    const delActiveUser = await api(`/api/users/${activeUserId}`, {
      method: 'DELETE',
      token: org.owner.token,
      body: { reason: 'Staff resigned' },
    });
    assert.equal(delActiveUser.status, 409);

    const missingReasonDeact = await api(`/api/users/${activeUserId}/status`, {
      method: 'PATCH',
      token: org.owner.token,
      body: { is_active: false, reason: 'ok' },
    });
    assert.equal(missingReasonDeact.status, 400);

    const deactivate = await api(`/api/users/${activeUserId}/status`, {
      method: 'PATCH',
      token: org.owner.token,
      body: { is_active: false, reason: 'Staff resigned from branch' },
    });
    assert.equal(deactivate.status, 200);
    assert.equal(deactivate.data.user.is_active, false);

    // Deactivated user cannot log in (403) and existing JWT is rejected (403)
    const blockedLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: activeEmail, password: 'Password@123' },
    });
    assert.equal(blockedLogin.status, 403);

    const blockedJwt = await api('/api/me/workspace', { token: agentLogin.data.token });
    assert.equal(blockedJwt.status, 403);

    // 3. Zero-loan customer can be deleted (200); customer with a loan returns 409
    const dummyCust = await api('/api/customers', {
      method: 'POST',
      token: org.owner.token,
      body: { full_name: 'Dummy Test', phone: '9876500001' },
    });
    assert.equal(dummyCust.status, 201);

    const custList1 = await api('/api/customers', { token: org.owner.token });
    const dummyRow = custList1.data.find((c) => c.id === dummyCust.data.id);
    assert.equal(dummyRow.can_hard_delete, true);

    const delDummyCust = await api(`/api/customers/${dummyCust.data.id}`, {
      method: 'DELETE',
      token: org.owner.token,
      body: { reason: 'Duplicate test customer' },
    });
    assert.equal(delDummyCust.status, 200);
    assert.equal(delDummyCust.data.deleted, true);

    const loanCust = await api('/api/customers', {
      method: 'POST',
      token: org.owner.token,
      body: { full_name: 'Loan Borrower', phone: '9876500002' },
    });
    assert.equal(loanCust.status, 201);

    const loanRes = await api('/api/loans', {
      method: 'POST',
      token: org.owner.token,
      body: { customer_id: loanCust.data.id, principal_amount: 50000, tenure_months: 6 },
    });
    assert.equal(loanRes.status, 201);

    const custList2 = await api('/api/customers', { token: org.owner.token });
    const loanCustRow = custList2.data.find((c) => c.id === loanCust.data.id);
    assert.equal(loanCustRow.can_hard_delete, false);
    assert.equal(loanCustRow.has_activity, true);

    const delLoanCust = await api(`/api/customers/${loanCust.data.id}`, {
      method: 'DELETE',
      token: org.owner.token,
      body: { reason: 'Trying delete with loan' },
    });
    assert.equal(delLoanCust.status, 409);
  });

  it('enforces strict role-based PATCH permissions, locked loan terms, and audit diffs', async () => {
    const org = await createOrgWithUsers('RoleEdit Org');

    // Provision an auditor and a collection agent in org
    const auditorEmail = `auditor.${Date.now()}@roleedit.in`;
    const agentEmail = `agent.${Date.now()}@roleedit.in`;
    const audRes = await api('/api/users', {
      method: 'POST',
      token: org.owner.token,
      body: { name: 'Org Auditor', email: auditorEmail, password: 'Password@123', role_slug: 'auditor', branch_id: org.branchId },
    });
    assert.equal(audRes.status, 201);
    const agRes = await api('/api/users', {
      method: 'POST',
      token: org.owner.token,
      body: { name: 'Field Agent', email: agentEmail, password: 'Password@123', role_slug: 'collection_agent', branch_id: org.branchId },
    });
    assert.equal(agRes.status, 201);
    const agentUserId = agRes.data.user.id;

    const auditorLogin = await api('/api/auth/login', { method: 'POST', body: { email: auditorEmail, password: 'Password@123' } });
    const agentLogin = await api('/api/auth/login', { method: 'POST', body: { email: agentEmail, password: 'Password@123' } });
    const auditorToken = auditorLogin.data.token;
    const agentToken = agentLogin.data.token;

    // Create a customer assigned to owner, then a customer assigned to agent
    const unassignedCust = await api('/api/customers', {
      method: 'POST',
      token: org.owner.token,
      body: { full_name: 'Owner Assigned', phone: '9876511111' },
    });
    assert.equal(unassignedCust.status, 201);

    const assignedCust = await api('/api/customers', {
      method: 'POST',
      token: org.owner.token,
      body: { full_name: 'Agent Assigned', phone: '9876522222' },
    });
    assert.equal(assignedCust.status, 201);
    // Assign to agent via owner PATCH
    const assignPatch = await api(`/api/customers/${assignedCust.data.id}`, {
      method: 'PATCH',
      token: org.owner.token,
      body: { assigned_agent_id: agentUserId },
    });
    assert.equal(assignPatch.status, 200);

    // Create pre-approval loan and a loan product
    const preLoan = await api('/api/loans', {
      method: 'POST',
      token: org.manager.token,
      body: { customer_id: assignedCust.data.id, principal_amount: 80000, tenure_months: 12, pipeline_stage: 'application' },
    });
    assert.equal(preLoan.status, 201);
    const loanId = preLoan.data.loan.id;

    const prodRes = await api('/api/loan-products', {
      method: 'POST',
      token: org.owner.token,
      body: { name: 'Role Test Product', code: `RTP-${Date.now()}` },
    });
    assert.equal(prodRes.status, 201);

    // 1. Auditor gets 403 on all PATCH endpoints
    assert.equal((await api(`/api/customers/${assignedCust.data.id}`, { method: 'PATCH', token: auditorToken, body: { notes: 'x' } })).status, 403);
    assert.equal((await api(`/api/loans/${loanId}`, { method: 'PATCH', token: auditorToken, body: { notes: 'x' } })).status, 403);
    assert.equal((await api(`/api/loan-products/${prodRes.data.id}`, { method: 'PATCH', token: auditorToken, body: { name: 'x' } })).status, 403);
    assert.equal((await api(`/api/users/${agentUserId}`, { method: 'PATCH', token: auditorToken, body: { full_name: 'x' } })).status, 403);
    assert.equal((await api(`/api/organizations/${org.orgId}`, { method: 'PATCH', token: auditorToken, body: { name: 'x' } })).status, 403);

    // 2. Collection agent: 404 on unassigned customer, 403 on core identity field, 200 on notes for assigned customer
    assert.equal((await api(`/api/customers/${unassignedCust.data.id}`, { method: 'PATCH', token: agentToken, body: { notes: 'visit' } })).status, 404);
    assert.equal((await api(`/api/customers/${assignedCust.data.id}`, { method: 'PATCH', token: agentToken, body: { full_name: 'Hacked Name' } })).status, 403);
    const agentNotes = await api(`/api/customers/${assignedCust.data.id}`, {
      method: 'PATCH',
      token: agentToken,
      body: { notes: 'Promised to pay Friday' },
    });
    assert.equal(agentNotes.status, 200);
    assert.equal(agentNotes.data.notes, 'Promised to pay Friday');

    // 3. Business owner can edit branch staff (200)
    const editStaff = await api(`/api/users/${agentUserId}`, {
      method: 'PATCH',
      token: org.owner.token,
      body: { full_name: 'Updated Field Agent' },
    });
    assert.equal(editStaff.status, 200);
    assert.equal(editStaff.data.user.name, 'Updated Field Agent');

    // 4. Pre-approval loan terms can be edited (200); post-approval financial terms return 409, notes return 200
    const editPre = await api(`/api/loans/${loanId}`, {
      method: 'PATCH',
      token: org.manager.token,
      body: { principal_amount: 90000, notes: 'Updated collateral' },
    });
    assert.equal(editPre.status, 200);
    assert.equal(Number(editPre.data.principal_amount), 90000);

    const verifStage = await api(`/api/loans/${loanId}/stage`, {
      method: 'PATCH',
      token: org.manager.token,
      body: { stage: 'verification', reason: 'Verified' },
    });
    assert.equal(verifStage.status, 200);

    const appStage = await api(`/api/loans/${loanId}/stage`, {
      method: 'PATCH',
      token: org.manager.token,
      body: { stage: 'approved', reason: 'Approved' },
    });
    assert.equal(appStage.status, 200);

    const editLockedTerms = await api(`/api/loans/${loanId}`, {
      method: 'PATCH',
      token: org.owner.token,
      body: { principal_amount: 120000 },
    });
    assert.equal(editLockedTerms.status, 409);

    const editLockedNotes = await api(`/api/loans/${loanId}`, {
      method: 'PATCH',
      token: org.manager.token,
      body: { notes: 'Assigned to CHN desk' },
    });
    assert.equal(editLockedNotes.status, 200);

    // 5. Immutable records return 405
    assert.equal((await api('/api/payments/1', { method: 'PATCH', token: org.owner.token, body: { amount: 1 } })).status, 405);
    assert.equal((await api('/api/audit-logs/1', { method: 'PATCH', token: org.owner.token, body: { reason: 'x' } })).status, 405);
    assert.equal((await api(`/api/loans/${loanId}/term-versions/1`, { method: 'PATCH', token: org.owner.token, body: { principal: 1 } })).status, 405);

    // 6. Verify audit_logs recorded structured { before, after } field diffs
    const logsRes = await api('/api/audit-logs', { token: org.owner.token });
    assert.equal(logsRes.status, 200);
    const loanUpdLog = logsRes.data.find((l) => l.action === 'loan.updated' && Number(l.resource_id) === Number(loanId));
    assert.ok(loanUpdLog);
    assert.ok(loanUpdLog.before_state);
    assert.ok(loanUpdLog.after_state);
    assert.ok(loanUpdLog.changes);
    const userUpdLog = logsRes.data.find((l) => l.action === 'user.updated' && Number(l.resource_id) === Number(agentUserId));
    assert.ok(userUpdLog);
    assert.equal(userUpdLog.changes.name.before, 'Field Agent');
    assert.equal(userUpdLog.changes.name.after, 'Updated Field Agent');
  });

  it('supports Super Admin atomic organization onboarding and Business Owner profile/approval-limit settings', async () => {
    const org = await createOrgWithUsers('SuperAdmin Source');
    const pool = await getPool();
    const hash = await bcrypt.hash('Password@123', 10);
    const superUser = (
      await pool.query(
        `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
         VALUES ($1, $2, 'Platform Super Admin', $3, $4, 'platform_super_admin', 'Main Branch') RETURNING *`,
        [org.orgId, org.branchId, `super.${Date.now()}@financepro.in`, hash]
      )
    ).rows[0];
    const rolesRes = await pool.query(`SELECT id FROM roles WHERE organization_id = $1 AND slug = 'business_owner' LIMIT 1`, [
      org.orgId,
    ]);
    await pool.query(`INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`, [
      org.orgId,
      superUser.id,
      rolesRes.rows[0].id,
      org.branchId,
    ]);
    const superToken = signToken(superUser);

    // Business owner cannot create a new organization -> 403
    const ownerCreateOrg = await api('/api/organizations', {
      method: 'POST',
      token: org.owner.token,
      body: {
        name: 'Blocked Org',
        owner_name: 'Owner',
        owner_email: `blocked.${Date.now()}@org.in`,
        owner_password: 'Password@123',
      },
    });
    assert.equal(ownerCreateOrg.status, 403);

    // Super admin creates a new organization + branch + business_owner atomically -> 201
    const newOwnerEmail = `owner.${Date.now()}@cauvery.in`;
    const createOrgRes = await api('/api/organizations', {
      method: 'POST',
      token: superToken,
      body: {
        name: 'Cauvery Capital',
        branch_name: 'Trichy Main',
        branch_code: 'TRY-01',
        currency: 'INR',
        operating_mode: 'small',
        owner_name: 'Cauvery Owner',
        owner_email: newOwnerEmail,
        owner_password: 'Password@123',
      },
    });
    assert.equal(createOrgRes.status, 201);
    const newOrgId = createOrgRes.data.organization.id;

    // Newly provisioned business owner can log in immediately
    const newOwnerLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: newOwnerEmail, password: 'Password@123' },
    });
    assert.equal(newOwnerLogin.status, 200);
    const newOwnerToken = newOwnerLogin.data.token;

    // Business owner cannot change operating_mode -> 403, but can update profile -> 200
    const blockedMode = await api(`/api/organizations/${newOrgId}`, {
      method: 'PATCH',
      token: newOwnerToken,
      body: { operating_mode: 'enterprise' },
    });
    assert.equal(blockedMode.status, 403);

    const profileUpd = await api(`/api/organizations/${newOrgId}`, {
      method: 'PATCH',
      token: newOwnerToken,
      body: { name: 'Cauvery Capital Pvt Ltd', settings: { loan_prefix: 'CAU-LN' } },
    });
    assert.equal(profileUpd.status, 200);
    assert.equal(profileUpd.data.organization.settings.loan_prefix, 'CAU-LN');

    // Super admin CAN inspect ANY organization by ID and upgrade operating_mode/modules/status -> 200
    const superMe = await api('/api/auth/me', { token: superToken });
    assert.equal(superMe.status, 200);
    assert.equal(superMe.data.user.role, 'super_admin');

    const superGetOrg2 = await api(`/api/organizations/${newOrgId}`, { token: superToken });
    assert.equal(superGetOrg2.status, 200);
    assert.equal(superGetOrg2.data.organization.id, newOrgId);
    assert.ok(superGetOrg2.data.owner);

    // Business owner from Org 1 gets 403 on Org 2
    const owner1GetOrg2 = await api(`/api/organizations/${newOrgId}`, { token: org.owner.token });
    assert.equal(owner1GetOrg2.status, 403);
    const owner1PatchOrg2 = await api(`/api/organizations/${newOrgId}`, {
      method: 'PATCH',
      token: org.owner.token,
      body: { name: 'Hijack' },
    });
    assert.equal(owner1PatchOrg2.status, 403);

    const superModeUpd = await api(`/api/organizations/${newOrgId}`, {
      method: 'PATCH',
      token: superToken,
      body: { operating_mode: 'enterprise', status: 'active', enabled_modules: ['dashboard', 'customers', 'loans', 'settings'] },
    });
    assert.equal(superModeUpd.status, 200);
    assert.equal(superModeUpd.data.organization.operating_mode, 'enterprise');
  });

  it('supports staff-provisioned Customer Portal login, forced password change, and strict staff endpoint isolation', async () => {
    const org = await createOrgWithUsers('Portal Org');

    // Provision an auditor and a collection agent in org
    const auditorEmail = `auditor.${Date.now()}@portal.in`;
    const agentEmail = `agent.${Date.now()}@portal.in`;
    await api('/api/users', {
      method: 'POST',
      token: org.owner.token,
      body: { name: 'Portal Auditor', email: auditorEmail, password: 'Password@123', role_slug: 'auditor', branch_id: org.branchId },
    });
    const agRes = await api('/api/users', {
      method: 'POST',
      token: org.owner.token,
      body: { name: 'Portal Agent', email: agentEmail, password: 'Password@123', role_slug: 'collection_agent', branch_id: org.branchId },
    });
    const auditorToken = (await api('/api/auth/login', { method: 'POST', body: { email: auditorEmail, password: 'Password@123' } })).data.token;
    const agentToken = (await api('/api/auth/login', { method: 'POST', body: { email: agentEmail, password: 'Password@123' } })).data.token;

    // Loan officer creates a customer & loan
    const custPhone = '9876598765';
    const custRes = await api('/api/customers', {
      method: 'POST',
      token: org.officer.token,
      body: { full_name: 'Portal Borrower', phone: custPhone },
    });
    assert.equal(custRes.status, 201);
    const custId = custRes.data.id;

    // Assign to agent so agent can see customer, yet agent & auditor MUST be blocked from provisioning portal login (403)
    await api(`/api/customers/${custId}`, {
      method: 'PATCH',
      token: org.owner.token,
      body: { assigned_agent_id: agRes.data.user.id },
    });

    const agentProv = await api(`/api/customers/${custId}/portal-access`, { method: 'POST', token: agentToken });
    assert.equal(agentProv.status, 403);

    const auditorProv = await api(`/api/customers/${custId}/portal-access`, { method: 'POST', token: auditorToken });
    assert.equal(auditorProv.status, 403);

    // Loan officer provisions customer portal access -> 201
    const prov = await api(`/api/customers/${custId}/portal-access`, { method: 'POST', token: org.officer.token });
    assert.equal(prov.status, 201);
    assert.equal(prov.data.loginPhone, custPhone);
    assert.ok(prov.data.temporaryPassword && prov.data.temporaryPassword.length >= 8);
    assert.equal(prov.data.mustChangePassword, true);

    // Customer logs in with temp password
    const custLogin = await api('/api/customer-auth/login', {
      method: 'POST',
      body: { phone: custPhone, password: prov.data.temporaryPassword },
    });
    assert.equal(custLogin.status, 200);
    assert.equal(custLogin.data.mustChangePassword, true);
    const tempToken = custLogin.data.token;

    // /api/portal/me blocked until password is changed (403)
    const blockedPortal = await api('/api/portal/me', { token: tempToken });
    assert.equal(blockedPortal.status, 403);

    // Customer JWT strictly blocked from ALL staff endpoints (403)
    assert.equal((await api('/api/customers', { token: tempToken })).status, 403);
    assert.equal((await api('/api/loans', { token: tempToken })).status, 403);
    assert.equal((await api('/api/users', { token: tempToken })).status, 403);
    assert.equal((await api('/api/audit-logs', { token: tempToken })).status, 403);

    // Customer changes password -> receives unlocked token
    const chgPw = await api('/api/customer-auth/change-password', {
      method: 'POST',
      token: tempToken,
      body: { newPassword: 'NewPortalPass@123' },
    });
    assert.equal(chgPw.status, 200);
    assert.equal(chgPw.data.mustChangePassword, false);
    const activeCustToken = chgPw.data.token;

    // Customer fetches /api/portal/me -> 200
    const portalMe = await api('/api/portal/me', { token: activeCustToken });
    assert.equal(portalMe.status, 200);
    assert.equal(portalMe.data.customer.id, custId);

    // Still blocked from staff endpoints even after password change (403)
    assert.equal((await api('/api/customers', { token: activeCustToken })).status, 403);

    // Staff disables portal access with reason -> login & /api/portal/me blocked (403)
    const disableRes = await api(`/api/customers/${custId}/portal-access/status`, {
      method: 'PATCH',
      token: org.owner.token,
      body: { is_active: false, reason: 'Customer requested suspension' },
    });
    assert.equal(disableRes.status, 200);

    const blockedLogin = await api('/api/customer-auth/login', {
      method: 'POST',
      body: { phone: custPhone, password: 'NewPortalPass@123' },
    });
    assert.equal(blockedLogin.status, 403);
    assert.equal((await api('/api/portal/me', { token: activeCustToken })).status, 403);
  });

  it('allows super_admin to manage any org via X-Organization-Id while ignoring it for non-super-admins', async () => {
    const org1 = await createOrgWithUsers('Ctx Switch Org 1');
    const org2 = await createOrgWithUsers('Ctx Switch Org 2');
    const pool = await getPool();
    const hash = await bcrypt.hash('Password@123', 10);

    const superUser = (
      await pool.query(
        `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
         VALUES ($1, $2, 'Platform Super Admin', $3, $4, 'platform_super_admin', 'Main Branch') RETURNING *`,
        [org1.orgId, org1.branchId, `super.ctx.${Date.now()}@financepro.in`, hash]
      )
    ).rows[0];
    const rolesRes = await pool.query(`SELECT id FROM roles WHERE organization_id = $1 AND slug = 'business_owner' LIMIT 1`, [
      org1.orgId,
    ]);
    await pool.query(`INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`, [
      org1.orgId,
      superUser.id,
      rolesRes.rows[0].id,
      org1.branchId,
    ]);
    const superToken = signToken({ ...superUser, role: 'super_admin' });
    const org2Headers = { 'X-Organization-Id': String(org2.orgId) };

    // 0a. Super admin sending X-Organization-Id WITHOUT an active support session gets 403
    const noSessionRes = await api('/api/customers', { token: superToken, headers: org2Headers });
    assert.equal(noSessionRes.status, 403);

    // 0b. Starting a read_only support session allows GET (200) but blocks POST/PATCH (403)
    const roSession = await api(`/api/organizations/${org2.orgId}/support-access`, {
      method: 'POST',
      token: superToken,
      body: { reason: 'Read-only audit check for loan limits', duration_minutes: 15, scope: 'read_only' },
    });
    assert.equal(roSession.status, 201);
    assert.equal(roSession.data.scope, 'read_only');

    const roGet = await api('/api/customers', { token: superToken, headers: org2Headers });
    assert.equal(roGet.status, 200);
    const roPost = await api('/api/customers', {
      method: 'POST',
      token: superToken,
      headers: org2Headers,
      body: { full_name: 'Blocked RO Borrower', phone: '9876540099' },
    });
    assert.equal(roPost.status, 403);

    // 0c. Start a full_support session -> allows mutations and logs SUPPORT_ACCESS_STARTED
    const fullSession = await api(`/api/organizations/${org2.orgId}/support-access`, {
      method: 'POST',
      token: superToken,
      body: { reason: 'Investigating loan approval limit issue', duration_minutes: 30, scope: 'full_support' },
    });
    assert.equal(fullSession.status, 201);
    assert.equal(fullSession.data.scope, 'full_support');

    // 1. Super admin acting inside org2 can create customer, create/approve loan, add staff, and update workspace settings
    const custRes = await api('/api/customers', {
      method: 'POST',
      token: superToken,
      headers: org2Headers,
      body: { full_name: 'OrgTwo Borrower', phone: '9876540001' },
    });
    assert.equal(custRes.status, 201);
    assert.equal(custRes.data.organization_id, org2.orgId);

    const loanRes = await api('/api/loans', {
      method: 'POST',
      token: superToken,
      headers: org2Headers,
      body: { customer_id: custRes.data.id, principal_amount: 120000, tenure_months: 12, pipeline_stage: 'verification' },
    });
    assert.equal(loanRes.status, 201);
    assert.equal(loanRes.data.loan.organization_id, org2.orgId);

    const approveRes = await api(`/api/loans/${loanRes.data.loan.id}/stage`, {
      method: 'PATCH',
      token: superToken,
      headers: org2Headers,
      body: { stage: 'approved', reason: 'Super Admin approved in tenant workspace' },
    });
    assert.equal(approveRes.status, 200);

    const staffRes = await api('/api/users', {
      method: 'POST',
      token: superToken,
      headers: org2Headers,
      body: {
        name: 'OrgTwo Agent',
        email: `agent.org2.${Date.now()}@ctx.in`,
        password: 'Password@123',
        role_slug: 'collection_agent',
        branch_id: org2.branchId,
      },
    });
    assert.equal(staffRes.status, 201);
    assert.equal(staffRes.data.user.organization_id, org2.orgId);

    const wsUpd = await api('/api/me/workspace/settings', {
      method: 'PATCH',
      token: superToken,
      headers: org2Headers,
      body: { operating_mode: 'enterprise' },
    });
    assert.equal(wsUpd.status, 200);
    assert.equal(wsUpd.data.organization.id, org2.orgId);

    // Audit log in org2 records SUPPORT_ACCESS_STARTED and actor_role: 'super_admin'
    const org2Logs = await api('/api/audit-logs', { token: superToken, headers: org2Headers });
    assert.equal(org2Logs.status, 200);
    const startLog = org2Logs.data.find((l) => l.action === 'SUPPORT_ACCESS_STARTED');
    assert.ok(startLog);
    const custLog = org2Logs.data.find((l) => l.action === 'customer.created' && Number(l.resource_id) === custRes.data.id);
    assert.ok(custLog);
    assert.equal(custLog.actor_role, 'super_admin');

    // 1b. Revoking the session immediately blocks further access (403) and logs SUPPORT_ACCESS_REVOKED
    const revokeRes = await api(`/api/organizations/${org2.orgId}/support-access/revoke`, {
      method: 'POST',
      token: org2.owner.token,
      body: { reason: 'Support investigation completed' },
    });
    assert.equal(revokeRes.status, 200);
    assert.equal(revokeRes.data.revoked, true);

    const afterRevoke = await api('/api/customers', { token: superToken, headers: org2Headers });
    assert.equal(afterRevoke.status, 403);

    // 1c. Expired session also blocks access (403)
    await pool.query(
      `INSERT INTO support_access_sessions (super_admin_id, organization_id, reason, scope, expires_at)
       VALUES ($1, $2, 'Expired test session', 'full_support', $3)`,
      [superUser.id, org2.orgId, new Date(Date.now() - 60000)]
    );
    const afterExpire = await api('/api/customers', { token: superToken, headers: org2Headers });
    assert.equal(afterExpire.status, 403);

    // 2. Business owner from org1 sending X-Organization-Id: org2 is strictly ignored and isolated to org1
    const owner1ReadOrg2Cust = await api(`/api/customers/${custRes.data.id}`, {
      token: org1.owner.token,
      headers: org2Headers,
    });
    assert.equal(owner1ReadOrg2Cust.status, 404);

    const owner1MutateOrg2Ws = await api('/api/me/workspace/settings', {
      method: 'PATCH',
      token: org1.owner.token,
      headers: org2Headers,
      body: { operating_mode: 'solo' },
    });
    assert.equal(owner1MutateOrg2Ws.status, 200);
    assert.equal(owner1MutateOrg2Ws.data.organization.id, org1.orgId);
  });
});
