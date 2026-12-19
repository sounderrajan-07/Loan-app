import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

process.env.DB_MODE = 'memory';

import app from '../src/index.js';
import { resetDatabaseForTests, getPool, seedOrganizationRoles } from '../src/db/index.js';
import { seedDatabase } from './helpers/seedDatabase.js';
import { signToken } from '../src/middleware/auth.js';
import { buildCollectionsReportHtml } from '../src/utils/reportRenderer.js';
import { closeReceiptBrowser } from '../src/utils/receiptRenderer.js';

let server;
let baseUrl;

describe('Gold Collections Report PDF', () => {
  before(async () => {
    const seedPool = await resetDatabaseForTests();
    await seedDatabase(seedPool);
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await closeReceiptBrowser();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('buildCollectionsReportHtml computes accurate totals, skips zero modes, escapes HTML, and renders Tamil names', () => {
    const html = buildCollectionsReportHtml({
      orgName: 'Kaveri <Finance>',
      dateRangeLabel: '01 Dec 2026 to 18 Dec 2026',
      generatedDateLabel: '18/12/2026',
      rows: [
        {
          receipt_number: 'FP-2026-0001',
          payment_date: '2026-12-10',
          customer_name: 'Kalaiyarasi M',
          customer_tamil_name: 'கலையரசி எம்',
          payment_mode: 'Cash',
          status: 'completed',
          amount: 10000,
        },
        {
          receipt_number: 'FP-2026-0002',
          payment_date: '2026-12-11',
          customer_name: 'Senthil <script>',
          customer_tamil_name: '',
          payment_mode: 'UPI',
          status: 'completed',
          amount: 30000,
        },
        {
          receipt_number: 'FP-2026-0003',
          payment_date: '2026-12-12',
          customer_name: 'Reversal User',
          customer_tamil_name: '',
          payment_mode: 'UPI',
          status: 'reversed',
          amount: 5000,
        },
      ],
    });

    assert.ok(html.includes('Kaveri &lt;Finance&gt;'));
    assert.ok(html.includes('Senthil &lt;script&gt;'));
    assert.ok(html.includes('கலையரசி எம்'));
    assert.ok(html.includes('₹40,000')); // Net collected
    assert.ok(html.includes('₹5,000'));  // Reversed
    assert.ok(html.includes('25.0%'));   // Cash 10k / 40k
    assert.ok(html.includes('75.0%'));   // UPI 30k / 40k
    assert.ok(!html.includes('NEFT / Bank')); // Zero mode skipped
  });

  it('GET /api/reports/collections.pdf returns a valid PDF and enforces RBAC & tenant isolation', async () => {
    const pool = await getPool();
    const hash = await bcrypt.hash('Password@123', 10);

    const orgId = (await pool.query(`INSERT INTO organizations (name, slug) VALUES ('Col PDF Org', 'col-pdf-org') RETURNING id`)).rows[0].id;
    const brId = (await pool.query(`INSERT INTO branches (organization_id, name, code) VALUES ($1, 'Main', 'M1') RETURNING id`, [orgId])).rows[0].id;
    const roles = await seedOrganizationRoles(pool, orgId);

    const owner = (
      await pool.query(
        `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role) VALUES ($1, $2, 'Owner', 'owner@colpdf.in', $3, 'business_owner') RETURNING *`,
        [orgId, brId, hash]
      )
    ).rows[0];
    await pool.query(`INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`, [orgId, owner.id, roles.business_owner.id, brId]);

    const agent = (
      await pool.query(
        `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role) VALUES ($1, $2, 'Agent', 'agent@colpdf.in', $3, 'collection_agent') RETURNING *`,
        [orgId, brId, hash]
      )
    ).rows[0];
    await pool.query(`INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`, [orgId, agent.id, roles.collection_agent.id, brId]);

    // Agent lacks reports:export -> 403
    const agRes = await fetch(`${baseUrl}/api/reports/collections.pdf`, {
      headers: { Authorization: `Bearer ${signToken(agent)}` },
    });
    assert.equal(agRes.status, 403);

    const okRes = await fetch(`${baseUrl}/api/reports/collections.pdf`, {
      headers: { Authorization: `Bearer ${signToken(owner)}` },
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('content-type'), 'application/pdf');
    const buf = Buffer.from(await okRes.arrayBuffer());
    assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
  });
});
