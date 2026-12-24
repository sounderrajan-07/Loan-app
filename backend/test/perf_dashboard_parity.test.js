import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import { resetDatabaseForTests } from '../src/db/index.js';
import { seedDatabase } from './helpers/seedDatabase.js';
import { signToken } from '../src/middleware/auth.js';
import app from '../src/index.js';

function getIstDateKey(offsetDays = 0) {
  const istToday = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const [y, m, d] = istToday.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().slice(0, 10);
}

test('4.3 Dashboard Summary Parity: last_7_days_collections and pending counts match frontend across all roles & exclude reversed', async () => {
  process.env.DB_MODE = 'memory';
  const pool = await resetDatabaseForTests();
  await seedDatabase(pool);

  const orgRes = await pool.query(`SELECT id FROM organizations WHERE slug = 'financepro-demo' LIMIT 1`);
  const orgId = orgRes.rows[0].id;
  const branchRes = await pool.query(`SELECT id FROM branches WHERE organization_id = $1 LIMIT 1`, [orgId]);
  const branchId = branchRes.rows[0].id;
  const rolesRes = await pool.query(`SELECT id, slug FROM roles WHERE organization_id = $1`, [orgId]);
  const roleMap = new Map(rolesRes.rows.map((r) => [r.slug, r.id]));
  const pwHash = await bcrypt.hash('Pass@123', 4);

  const owner = (await pool.query(`SELECT * FROM users WHERE email = 'admin@financepro.in' LIMIT 1`)).rows[0];
  const tokens = { business_owner: signToken(owner) };

  for (const slug of ['branch_manager', 'loan_officer', 'collection_agent', 'auditor']) {
    const uRes = await pool.query(
      `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE) RETURNING *`,
      [orgId, branchId, `Dash ${slug}`, `dash-${slug}@perf.test`, pwHash, slug]
    );
    const u = uRes.rows[0];
    await pool.query(
      `INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
      [orgId, u.id, roleMap.get(slug), branchId]
    );
    tokens[slug] = signToken(u);
  }

  // Insert one completed payment today (IST) and one reversed payment today (IST)
  const loanRow = (await pool.query(`SELECT id, customer_id FROM loans WHERE organization_id = $1 LIMIT 1`, [orgId])).rows[0];
  const todayIst = getIstDateKey(0);
  const twoDaysAgoIst = getIstDateKey(-2);

  await pool.query(
    `INSERT INTO payments (organization_id, loan_id, customer_id, branch_id, recorded_by, receipt_number, amount, allocation_principal, payment_mode, payment_date, status)
     VALUES ($1, $2, $3, $4, $5, 'RCP-PERF-1', 1500, 1500, 'UPI', $6, 'completed')`,
    [orgId, loanRow.id, loanRow.customer_id, branchId, owner.id, todayIst]
  );
  await pool.query(
    `INSERT INTO payments (organization_id, loan_id, customer_id, branch_id, recorded_by, receipt_number, amount, allocation_principal, payment_mode, payment_date, status)
     VALUES ($1, $2, $3, $4, $5, 'RCP-PERF-2', 9999, 9999, 'Cash', $6, 'reversed')`,
    [orgId, loanRow.id, loanRow.customer_id, branchId, owner.id, todayIst]
  );
  await pool.query(
    `INSERT INTO payments (organization_id, loan_id, customer_id, branch_id, recorded_by, receipt_number, amount, allocation_principal, payment_mode, payment_date, status)
     VALUES ($1, $2, $3, $4, $5, 'RCP-PERF-3', 500, 500, 'UPI', $6, 'completed')`,
    [orgId, loanRow.id, loanRow.customer_id, branchId, owner.id, twoDaysAgoIst]
  );

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    for (const [role, token] of Object.entries(tokens)) {
      const headers = { Authorization: `Bearer ${token}` };
      const [sumRes, loansRes, custRes, payRes] = await Promise.all([
        fetch(`${baseUrl}/api/dashboard/summary`, { headers }).then((r) => r.json()),
        fetch(`${baseUrl}/api/loans`, { headers }).then((r) => r.json()),
        fetch(`${baseUrl}/api/customers`, { headers }).then((r) => r.json()),
        fetch(`${baseUrl}/api/payments`, { headers }).then((r) => r.json()),
      ]);

      // 1. Existing fields preserved
      assert.ok(sumRes.kpis && typeof sumRes.kpis.total_loans === 'number');
      assert.ok(Array.isArray(sumRes.upcoming_dues));
      assert.ok(Array.isArray(sumRes.recent_payments));
      assert.ok(Array.isArray(sumRes.pending_promises));

      // 2. Pending counts match frontend derivation on /loans and /customers
      const expectedPendingApps = (Array.isArray(loansRes) ? loansRes : []).filter((l) =>
        ['enquiry', 'application', 'document_collection', 'verification', 'review'].includes(
          l.pipeline_stage || l.status
        )
      ).length;
      const expectedPendingKyc = (Array.isArray(custRes) ? custRes : []).filter(
        (c) => (c.kyc_status || 'pending') === 'pending'
      ).length;
      assert.equal(sumRes.kpis.pending_applications_count, expectedPendingApps, `pending_applications_count mismatch for ${role}`);
      assert.equal(sumRes.kpis.pending_kyc_count, expectedPendingKyc, `pending_kyc_count mismatch for ${role}`);

      // 3. last_7_days_collections matches frontend calculation (excluding reversed)
      assert.equal(sumRes.last_7_days_collections.length, 7);
      const totals = new Map();
      (Array.isArray(payRes) ? payRes : [])
        .filter((p) => p.status !== 'reversed')
        .forEach((p) => {
          const key = String(p.payment_date || '').slice(0, 10);
          totals.set(key, (totals.get(key) || 0) + Number(p.amount || 0));
        });
      for (const entry of sumRes.last_7_days_collections) {
        assert.equal(entry.amount, totals.get(entry.date) || 0, `7-day amount mismatch on ${entry.date} for ${role}`);
      }
      if (role === 'business_owner') {
        const todayEntry = sumRes.last_7_days_collections.find((d) => d.date === todayIst);
        assert.ok(todayEntry && todayEntry.amount < 9999, 'reversed payment (9999) must be excluded');
      }
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
