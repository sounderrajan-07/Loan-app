import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

process.env.DB_MODE = 'memory';

import app from '../src/index.js';
import { resetDatabaseForTests, getPool, seedOrganizationRoles, seedDefaultLoanProducts } from '../src/db/index.js';
import { signToken } from '../src/middleware/auth.js';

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

async function createOrgWithUsers(orgName) {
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

  const mkUser = async (roleSlug) => {
    const email = `${roleSlug}.${slug}@test.in`;
    const uRes = await pool.query(
      `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, branch_name)
       VALUES ($1, $2, $3, $4, $5, $6, 'Main Branch') RETURNING *`,
      [orgId, branchId, `${orgName} ${roleSlug}`, email, hash, roleSlug]
    );
    const u = uRes.rows[0];
    await pool.query(
      `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
      [orgId, u.id, roles[roleSlug].id, branchId]
    );
    return {
      user: u,
      token: signToken({
        id: u.id,
        organization_id: orgId,
        branch_id: branchId,
        email: u.email,
        name: u.name,
        role: roleSlug,
        branch_name: u.branch_name,
      }),
    };
  };

  return {
    orgId,
    branchId,
    owner: await mkUser('business_owner'),
    manager: await mkUser('branch_manager'),
  };
}

describe('Borrower Portal, Opt-in Lender Directory, and Isolated Loan Requests', () => {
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

  it('manages lender directory opt-in profile and searches listed lenders with Haversine distance', async () => {
    const orgA = await createOrgWithUsers('Chennai Gold Finance');
    const orgB = await createOrgWithUsers('Madurai Unlisted Finance');
    const orgC = await createOrgWithUsers('Adyar Business Loans');

    // Non-owner manager cannot edit directory profile (403)
    const denied = await api('/api/lender-directory/me', {
      method: 'PUT',
      token: orgA.manager.token,
      body: { is_listed: true, display_name: 'X', city: 'Chennai', pincode: '600001' },
    });
    assert.equal(denied.status, 403);

    // Owner gets default unlisted state
    const initial = await api('/api/lender-directory/me', { token: orgA.owner.token });
    assert.equal(initial.status, 200);
    assert.equal(initial.data.is_listed, false);

    // Validation rejects min > max and bad lat/lng
    const badAmounts = await api('/api/lender-directory/me', {
      method: 'PUT',
      token: orgA.owner.token,
      body: { is_listed: true, display_name: 'A', city: 'Chennai', pincode: '600020', min_amount: 50000, max_amount: 10000 },
    });
    assert.equal(badAmounts.status, 400);

    // Owner lists orgA (even if body tries to spoof is_verified: true, server keeps false)
    const upA = await api('/api/lender-directory/me', {
      method: 'PUT',
      token: orgA.owner.token,
      body: {
        is_listed: true,
        is_verified: true,
        display_name: 'Chennai Gold Finance',
        area: 'T Nagar',
        city: 'Chennai',
        pincode: '600017',
        latitude: 13.0418,
        longitude: 80.2341,
        loan_types: ['Gold Loan', 'Business Loan'],
        min_amount: 10000,
        max_amount: 500000,
        indicative_rate_note: '14% - 18% p.a.',
        working_hours: '9:30 AM - 6:30 PM',
      },
    });
    assert.equal(upA.status, 200);
    assert.equal(upA.data.is_listed, true);
    assert.equal(upA.data.is_verified, false);

    // orgB remains unlisted; orgC is listed in Adyar (closer to 13.0012, 80.2565)
    await api('/api/lender-directory/me', {
      method: 'PUT',
      token: orgB.owner.token,
      body: { is_listed: false, display_name: 'Madurai Unlisted', city: 'Madurai', pincode: '625001' },
    });
    await api('/api/lender-directory/me', {
      method: 'PUT',
      token: orgC.owner.token,
      body: {
        is_listed: true,
        display_name: 'Adyar Business Loans',
        area: 'Adyar',
        city: 'Chennai',
        pincode: '600020',
        latitude: 13.0012,
        longitude: 80.2565,
        loan_types: ['Business Loan'],
        min_amount: 25000,
        max_amount: 1000000,
      },
    });

    const reg = await api('/api/borrower-auth/register', {
      method: 'POST',
      body: { full_name: 'Surya', phone: '9876511111', password: 'Password@123', city: 'Chennai', area: 'Adyar' },
    });
    const bToken = reg.data.token;

    // Search near Adyar (13.001, 80.256) with loan_type=Business Loan returns orgC first, then orgA, never unlisted orgB
    const searchRes = await api(
      '/api/lender-directory/search?city=Chennai&loan_type=Business%20Loan&lat=13.001&lng=80.256&radius_km=10',
      { token: bToken }
    );
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.lenders.length, 2);
    assert.equal(searchRes.data.lenders[0].organization_id, orgC.orgId);
    assert.equal(searchRes.data.lenders[1].organization_id, orgA.orgId);
    assert.ok(searchRes.data.lenders[0].distance_km < searchRes.data.lenders[1].distance_km);
    assert.equal(searchRes.data.lenders[0].settings, undefined);
  });

  it('handles loan requests, borrower summary/loans across linked lenders, and strict lender isolation', async () => {
    const orgA = await createOrgWithUsers('Kaveri Capital');
    const orgB = await createOrgWithUsers('Vaigai Capital');

    // List orgA only; keep orgB unlisted first
    await api('/api/lender-directory/me', {
      method: 'PUT',
      token: orgA.owner.token,
      body: { is_listed: true, display_name: 'Kaveri Capital', city: 'Chennai', pincode: '600020', loan_types: ['Business Loan'] },
    });

    const reg = await api('/api/borrower-auth/register', {
      method: 'POST',
      body: { full_name: 'Meena R', phone: '9876522222', password: 'Password@123', city: 'Chennai', area: 'Velachery' },
    });
    const bToken = reg.data.token;

    // Cannot request from unlisted orgB (404)
    const unlistedReq = await api('/api/borrower-portal/loan-requests', {
      method: 'POST',
      token: bToken,
      body: { organization_id: orgB.orgId, requested_amount: 50000, tenure_months: 12, loan_type: 'Business Loan' },
    });
    assert.equal(unlistedReq.status, 404);

    // Request from listed orgA succeeds (201)
    const req1 = await api('/api/borrower-portal/loan-requests', {
      method: 'POST',
      token: bToken,
      body: {
        organization_id: orgA.orgId,
        requested_amount: 75000,
        tenure_months: 12,
        loan_type: 'Business Loan',
        purpose: 'Shop inventory',
      },
    });
    assert.equal(req1.status, 201);
    assert.equal(req1.data.request.customer_city, 'Chennai');
    assert.equal(req1.data.request.customer_area, 'Velachery');

    // Duplicate pending request for same org + loan_type returns 409
    const dupReq = await api('/api/borrower-portal/loan-requests', {
      method: 'POST',
      token: bToken,
      body: { organization_id: orgA.orgId, requested_amount: 80000, tenure_months: 12, loan_type: 'Business Loan' },
    });
    assert.equal(dupReq.status, 409);

    // Summary reflects 1 pending request
    const sumBefore = await api('/api/borrower-portal/summary', { token: bToken });
    assert.equal(sumBefore.status, 200);
    assert.equal(sumBefore.data.pending_requests_count, 1);

    // Org B cannot see Org A's request and gets 404 trying to decide it
    const orgBList = await api('/api/staff/loan-requests', { token: orgB.manager.token });
    assert.equal(orgBList.status, 200);
    assert.equal(orgBList.data.requests.length, 0);

    const crossDecide = await api(`/api/staff/loan-requests/${req1.data.request.id}/decision`, {
      method: 'PATCH',
      token: orgB.manager.token,
      body: { decision: 'approved' },
    });
    assert.equal(crossDecide.status, 404);

    // Org A lists and approves the request -> creates org-scoped customer & link (no auto loan)
    const orgAList = await api('/api/staff/loan-requests?status=pending', { token: orgA.manager.token });
    assert.equal(orgAList.status, 200);
    assert.equal(orgAList.data.requests.length, 1);
    assert.equal(orgAList.data.requests[0].full_name, 'Meena R');
    assert.equal(orgAList.data.requests[0].phone, '9876522222');

    const approveRes = await api(`/api/staff/loan-requests/${req1.data.request.id}/decision`, {
      method: 'PATCH',
      token: orgA.manager.token,
      body: { decision: 'approved', lender_note: 'Visit branch with Aadhaar' },
    });
    assert.equal(approveRes.status, 200);
    assert.ok(approveRes.data.converted_customer_id > 0);
    assert.equal(approveRes.data.request.status, 'approved');

    // Add one loan under orgA and one loan under orgB (linked via claim/direct link) to test multi-lender borrower view
    const pool = await getPool();
    await pool.query(
      `INSERT INTO loans
       (organization_id, customer_id, loan_number, loan_type, principal_amount, interest_rate, tenure_months, emi_amount, total_interest, disbursement_date, status)
       VALUES ($1, $2, 'LN-KA-001', 'Business Loan', 75000, 18, 12, 6876, 7512, '2026-12-01', 'active')`,
      [orgA.orgId, approveRes.data.converted_customer_id]
    );

    const custBRes = await pool.query(
      `INSERT INTO customers (organization_id, branch_id, created_by, customer_code, full_name, phone)
       VALUES ($1, $2, $3, 'FP-CUST-B99', 'Meena R', '9876522222') RETURNING id`,
      [orgB.orgId, orgB.branchId, orgB.owner.user.id]
    );
    await pool.query(
      `INSERT INTO customer_org_links (customer_account_id, organization_id, customer_id, link_method)
       VALUES ($1, $2, $3, 'claim_code')`,
      [reg.data.borrower.id, orgB.orgId, custBRes.rows[0].id]
    );
    await pool.query(
      `INSERT INTO loans
       (organization_id, customer_id, loan_number, loan_type, principal_amount, interest_rate, tenure_months, emi_amount, total_interest, disbursement_date, status)
       VALUES ($1, $2, 'LN-VA-001', 'Gold Loan', 40000, 14, 6, 6935, 1610, '2026-12-05', 'overdue')`,
      [orgB.orgId, custBRes.rows[0].id]
    );

    const sumAfter = await api('/api/borrower-portal/summary', { token: bToken });
    assert.equal(sumAfter.status, 200);
    assert.equal(sumAfter.data.lender_count, 2);
    assert.equal(sumAfter.data.linked_lender_count, 2);
    assert.equal(sumAfter.data.total_loans_count, 2);
    assert.equal(sumAfter.data.active_loans_count, 2);
    assert.equal(sumAfter.data.pending_requests_count, 0);

    const loansAfter = await api('/api/borrower-portal/loans', { token: bToken });
    assert.equal(loansAfter.status, 200);
    assert.equal(loansAfter.data.loans.length, 2);
    assert.ok(loansAfter.data.loans.some((l) => l.organization_id === orgA.orgId && l.lender_name === 'Kaveri Capital'));
    assert.ok(loansAfter.data.loans.some((l) => l.organization_id === orgB.orgId && l.lender_name === 'Vaigai Capital'));

    // Borrower can cancel a new pending request, and cannot cancel an already-approved one
    const cancelApproved = await api(`/api/borrower-portal/loan-requests/${req1.data.request.id}/cancel`, {
      method: 'PATCH',
      token: bToken,
    });
    assert.equal(cancelApproved.status, 404);

    const req2 = await api('/api/borrower-portal/loan-requests', {
      method: 'POST',
      token: bToken,
      body: { organization_id: orgA.orgId, requested_amount: 30000, tenure_months: 6, loan_type: 'Emergency Loan' },
    });
    assert.equal(req2.status, 201);
    const cancelOk = await api(`/api/borrower-portal/loan-requests/${req2.data.request.id}/cancel`, {
      method: 'PATCH',
      token: bToken,
    });
    assert.equal(cancelOk.status, 200);
    assert.equal(cancelOk.data.request.status, 'cancelled');
  });
});
