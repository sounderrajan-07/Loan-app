import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';

process.env.DB_MODE = 'memory';

import app from '../src/index.js';
import { resetDatabaseForTests, getPool, seedOrganizationRoles, seedDefaultLoanProducts } from '../src/db/index.js';
import { signToken } from '../src/middleware/auth.js';
import { PRIVATE_UPLOADS_DIR, resolveProofPath } from '../src/lib/privateUploads.js';

let server;
let baseUrl;

// Minimal valid 1x1 PNG & JPEG magic-byte buffers
const TINY_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
]);
const TINY_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);

async function api(path, { method = 'GET', token, body, formData, headers: extraHeaders = {} } = {}) {
  const headers = { ...extraHeaders };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: payload,
  });

  const contentType = res.headers.get('content-type') || '';
  let data;
  if (contentType.includes('application/json')) data = await res.json();
  else if (contentType.startsWith('image/')) data = Buffer.from(await res.arrayBuffer());
  else data = await res.text();
  return { status: res.status, data, headers: res.headers };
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
    auditor: await mkUser('auditor'),
  };
}

describe('Borrower Portal, Opt-in Lender Directory, Private Proof Uploads, and Isolated Loan Requests', () => {
  const filesBefore = new Set(fs.existsSync(PRIVATE_UPLOADS_DIR) ? fs.readdirSync(PRIVATE_UPLOADS_DIR) : []);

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
    if (fs.existsSync(PRIVATE_UPLOADS_DIR)) {
      for (const f of fs.readdirSync(PRIVATE_UPLOADS_DIR)) {
        if (!filesBefore.has(f)) {
          fs.unlinkSync(resolveProofPath(f));
        }
      }
    }
  });

  it('manages lender directory opt-in profile and searches listed lenders with Haversine distance', async () => {
    const orgA = await createOrgWithUsers('Chennai Gold Finance');
    const orgB = await createOrgWithUsers('Madurai Unlisted Finance');
    const orgC = await createOrgWithUsers('Adyar Business Loans');

    const denied = await api('/api/lender-directory/me', {
      method: 'PUT',
      token: orgA.manager.token,
      body: { is_listed: true, display_name: 'X', city: 'Chennai', pincode: '600001' },
    });
    assert.equal(denied.status, 403);

    const initial = await api('/api/lender-directory/me', { token: orgA.owner.token });
    assert.equal(initial.status, 200);
    assert.equal(initial.data.is_listed, true);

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
      },
    });
    assert.equal(upA.status, 200);
    assert.equal(upA.data.is_verified, false);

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
      body: { full_name: 'Surya', email: 'surya@example.com', phone: '9876511111', password: 'Password@123', city: 'Chennai', area: 'Adyar' },
    });
    const bToken = reg.data.token;

    const searchRes = await api(
      '/api/lender-directory/search?city=Chennai&loan_type=Business%20Loan&lat=13.001&lng=80.256&radius_km=10',
      { token: bToken }
    );
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.lenders.length, 2);
    assert.equal(searchRes.data.lenders[0].organization_id, orgC.orgId);
    assert.equal(searchRes.data.lenders[1].organization_id, orgA.orgId);
    assert.ok(searchRes.data.lenders[0].distance_km < searchRes.data.lenders[1].distance_km);
  });

  it('handles loan requests, handover proof upload/replacement, 2-way confirmation, overview, and strict isolation', async () => {
    const orgA = await createOrgWithUsers('Kaveri Capital');
    const orgB = await createOrgWithUsers('Vaigai Capital');

    await api('/api/lender-directory/me', {
      method: 'PUT',
      token: orgA.owner.token,
      body: { is_listed: true, display_name: 'Kaveri Capital', city: 'Chennai', pincode: '600020', loan_types: ['Business Loan'] },
    });

    const reg = await api('/api/borrower-auth/register', {
      method: 'POST',
      body: { full_name: 'Meena R', email: 'meena@example.com', phone: '9876522222', password: 'Password@123', city: 'Chennai', area: 'Velachery' },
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
        monthly_income: 45000,
        employment_type: 'Self-Employed',
      },
    });
    assert.equal(req1.status, 201);
    assert.equal(req1.data.request.has_proof, false);
    assert.equal(req1.data.request.proof_file_name, undefined);

    // Duplicate pending request returns 409
    const dupReq = await api('/api/borrower-portal/loan-requests', {
      method: 'POST',
      token: bToken,
      body: { organization_id: orgA.orgId, requested_amount: 80000, tenure_months: 12, loan_type: 'Business Loan' },
    });
    assert.equal(dupReq.status, 409);

    // Auditor (read-only role) gets 403 on staff loan requests
    const audRes = await api('/api/staff/loan-requests', { token: orgA.auditor.token });
    assert.equal(audRes.status, 403);

    // Org B cannot see Org A's request and gets 404 trying to approve/reject it
    const orgBList = await api('/api/staff/loan-requests', { token: orgB.manager.token });
    assert.equal(orgBList.status, 200);
    assert.equal(orgBList.data.requests.length, 0);

    const rejectForm = new FormData();
    rejectForm.append('disbursed_amount', '75000');
    rejectForm.append('disbursement_mode', 'cash');
    const crossApprove = await api(`/api/staff/loan-requests/${req1.data.request.id}/approve`, {
      method: 'POST',
      token: orgB.manager.token,
      formData: rejectForm,
    });
    assert.equal(crossApprove.status, 404);

    // Spoofed text file masquerading as PNG is rejected with 400 (magic-byte check)
    const spoofForm = new FormData();
    spoofForm.append('disbursed_amount', '75000');
    spoofForm.append('disbursement_mode', 'upi');
    spoofForm.append('utr_ref', 'UTR123456789');
    spoofForm.append('proof', new Blob([Buffer.from('not-actually-a-png')], { type: 'image/png' }), 'fake.png');
    const spoofRes = await api(`/api/staff/loan-requests/${req1.data.request.id}/approve`, {
      method: 'POST',
      token: orgA.manager.token,
      formData: spoofForm,
    });
    assert.equal(spoofRes.status, 400);

    // Valid approve with UPI + UTR + PNG proof
    const approveForm = new FormData();
    approveForm.append('disbursed_amount', '75000');
    approveForm.append('disbursement_mode', 'upi');
    approveForm.append('utr_ref', 'UTR9988776655');
    approveForm.append('handover_note', 'Sent via GPay');
    approveForm.append('lender_note', 'Approved & disbursed');
    approveForm.append('proof', new Blob([TINY_PNG], { type: 'image/png' }), 'receipt.png');

    const approveRes = await api(`/api/staff/loan-requests/${req1.data.request.id}/approve`, {
      method: 'POST',
      token: orgA.manager.token,
      formData: approveForm,
    });
    assert.equal(approveRes.status, 200);
    assert.ok(approveRes.data.converted_customer_id > 0);
    assert.equal(approveRes.data.request.status, 'approved');
    assert.equal(approveRes.data.request.handover_status, 'pending_confirmation');
    assert.equal(approveRes.data.request.has_proof, true);
    assert.equal(approveRes.data.request.proof_file_name, undefined);

    // Both staff (Org A) and borrower can stream proof; Org B gets 404
    const staffProof = await api(`/api/staff/loan-requests/${req1.data.request.id}/proof`, { token: orgA.manager.token });
    assert.equal(staffProof.status, 200);
    assert.equal(staffProof.headers.get('cache-control'), 'private, no-store');
    assert.equal(staffProof.headers.get('x-content-type-options'), 'nosniff');

    const crossProof = await api(`/api/staff/loan-requests/${req1.data.request.id}/proof`, { token: orgB.manager.token });
    assert.equal(crossProof.status, 404);

    const borrowerProof = await api(`/api/borrower-portal/loan-requests/${req1.data.request.id}/proof`, { token: bToken });
    assert.equal(borrowerProof.status, 200);

    // Staff can edit handover proof (typo fix + replace PNG with JPEG) before confirmation
    const editForm = new FormData();
    editForm.append('utr_ref', 'UTR9988776656');
    editForm.append('proof', new Blob([TINY_JPEG], { type: 'image/jpeg' }), 'receipt2.jpg');
    const editRes = await api(`/api/staff/loan-requests/${req1.data.request.id}/handover-proof`, {
      method: 'PATCH',
      token: orgA.manager.token,
      formData: editForm,
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.data.request.utr_ref, 'UTR9988776656');
    assert.equal(editRes.data.request.proof_mime_type, 'image/jpeg');

    // Borrower confirms receipt -> handover_status becomes 'confirmed'
    const confirmRes = await api(`/api/borrower-portal/loan-requests/${req1.data.request.id}/confirm-received`, {
      method: 'POST',
      token: bToken,
    });
    assert.equal(confirmRes.status, 200);
    assert.equal(confirmRes.data.request.handover_status, 'confirmed');
    assert.ok(confirmRes.data.request.customer_confirmed_at);

    // Re-confirming returns 409; editing handover proof after confirmation returns 409
    const reConfirm = await api(`/api/borrower-portal/loan-requests/${req1.data.request.id}/confirm-received`, {
      method: 'POST',
      token: bToken,
    });
    assert.equal(reConfirm.status, 409);

    const lockedEdit = new FormData();
    lockedEdit.append('handover_note', 'Too late');
    const lockedRes = await api(`/api/staff/loan-requests/${req1.data.request.id}/handover-proof`, {
      method: 'PATCH',
      token: orgA.manager.token,
      formData: lockedEdit,
    });
    assert.equal(lockedRes.status, 409);

    // Add loans for Org A and Org B, test link-loan and /overview
    const pool = await getPool();
    const loanARes = await pool.query(
      `INSERT INTO loans
       (organization_id, customer_id, loan_number, loan_type, principal_amount, interest_rate, tenure_months, emi_amount, total_interest, disbursement_date, status)
       VALUES ($1, $2, 'LN-KA-001', 'Business Loan', 75000, 18, 12, 6876, 7512, '2026-12-01', 'active')
       RETURNING id`,
      [orgA.orgId, approveRes.data.converted_customer_id]
    );

    const linkRes = await api(`/api/staff/loan-requests/${req1.data.request.id}/link-loan`, {
      method: 'PATCH',
      token: orgA.manager.token,
      body: { loan_id: loanARes.rows[0].id },
    });
    assert.equal(linkRes.status, 200);
    assert.equal(linkRes.data.request.converted_loan_id, loanARes.rows[0].id);

    const custBRes = await pool.query(
      `INSERT INTO customers (organization_id, branch_id, created_by, customer_code, full_name, phone)
       VALUES ($1, $2, $3, 'FP-CUST-B99', 'Meena R', '9876522222') RETURNING id`,
      [orgB.orgId, orgB.branchId, orgB.owner.user.id]
    );
    await pool.query(
      `INSERT INTO customer_org_links (customer_account_id, organization_id, customer_id)
       VALUES ($1, $2, $3)`,
      [reg.data.borrower.id, orgB.orgId, custBRes.rows[0].id]
    );
    const loanBRes = await pool.query(
      `INSERT INTO loans
       (organization_id, customer_id, loan_number, loan_type, principal_amount, interest_rate, tenure_months, emi_amount, total_interest, disbursement_date, status)
       VALUES ($1, $2, 'LN-VA-001', 'Gold Loan', 40000, 14, 6, 6935, 1610, '2026-12-05', 'overdue')
       RETURNING id`,
      [orgB.orgId, custBRes.rows[0].id]
    );

    // Cross-org loan link fails with 404
    const crossLink = await api(`/api/staff/loan-requests/${req1.data.request.id}/link-loan`, {
      method: 'PATCH',
      token: orgA.manager.token,
      body: { loan_id: loanBRes.rows[0].id },
    });
    assert.equal(crossLink.status, 404);

    const overview = await api('/api/borrower-portal/overview', { token: bToken });
    assert.equal(overview.status, 200);
    assert.equal(overview.data.lender_count, 2);
    assert.equal(overview.data.total_loans_count, 2);
    assert.equal(overview.data.active_loans_count, 2);
    assert.equal(overview.data.pending_requests_count, 0);
    assert.equal(overview.data.loans.length, 2);
    assert.ok(overview.data.loans.some((l) => l.organization_id === orgA.orgId && l.lender_name === 'Kaveri Capital'));
    assert.ok(overview.data.loans.some((l) => l.organization_id === orgB.orgId && l.lender_name === 'Vaigai Capital'));

    // Reject & cancel checks on new pending requests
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

    const req3 = await api('/api/borrower-portal/loan-requests', {
      method: 'POST',
      token: bToken,
      body: { organization_id: orgA.orgId, requested_amount: 20000, tenure_months: 6, loan_type: 'Emergency Loan' },
    });
    assert.equal(req3.status, 201);
    const rejectRes = await api(`/api/staff/loan-requests/${req3.data.request.id}/reject`, {
      method: 'PATCH',
      token: orgA.manager.token,
      body: { lender_note: 'Insufficient docs' },
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.data.request.status, 'rejected');
  });
});
