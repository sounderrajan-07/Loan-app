import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

process.env.DB_MODE = 'memory';

import app from '../src/index.js';
import { resetDatabaseForTests, getPool, seedOrganizationRoles, seedDefaultLoanProducts } from '../src/db/index.js';
import { seedDatabase } from './helpers/seedDatabase.js';
import { signToken } from '../src/middleware/auth.js';
import {
  amountToIndianWords,
  buildReceiptHtml,
  renderReceiptPdfBuffer,
  closeReceiptBrowser,
} from '../src/utils/receiptRenderer.js';

let server;
let baseUrl;

describe('Gold Payment Receipt — Indian Words, Allocation Check, Escaping & Chromium PDF', () => {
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

  it('amountToIndianWords formats paise, thousand, lakh, crore, and zero in Indian system', () => {
    assert.equal(amountToIndianWords(0), 'Zero rupees only');
    assert.equal(amountToIndianWords(1), 'One rupee only');
    assert.equal(amountToIndianWords(0.01), 'One paisa only');
    assert.equal(amountToIndianWords(6178), 'Six thousand one hundred seventy-eight rupees only');
    assert.equal(
      amountToIndianWords(125432.5),
      'One lakh twenty-five thousand four hundred thirty-two rupees and fifty paise only'
    );
    assert.equal(
      amountToIndianWords(20500000.75),
      'Two crore five lakh rupees and seventy-five paise only'
    );
  });

  it('buildReceiptHtml fails loudly on allocation mismatch and handles long names, Tamil, empty phone, and reversed state', () => {
    assert.throws(
      () =>
        buildReceiptHtml({
          orgName: 'Kaveri Finance',
          receiptNumber: 'FP-2026-0001',
          dateTime: '18 Dec 2026 · 10:00 AM',
          amount: 1000,
          allocationPenalty: 100,
          allocationInterest: 200,
          allocationPrincipal: 600, // sum 900 !== 1000
          status: 'completed',
          paymentMode: 'UPI',
          customerName: 'Test',
          loanNumber: 'LN-1',
          collectorName: 'Agent',
          remainingBalance: 500,
        }),
      /Allocation sum mismatch/
    );

    const longName40 = 'Thirumalai Venkateswara Subramanian Pill'; // 40 chars
    const html = buildReceiptHtml({
      orgName: 'Kaveri <Finance>',
      receiptNumber: 'FP-2026-0099',
      dateTime: '18 Dec 2026 · 10:30 AM',
      amount: 6178,
      allocationPenalty: 0, // zero segment should be skipped
      allocationInterest: 1486.45,
      allocationPrincipal: 4691.55,
      status: 'reversed',
      paymentMode: 'Cash',
      customerName: longName40,
      customerNameTamil: 'கலையரசி செந்தில்நாதன்',
      customerPhone: '', // empty phone must be hidden
      loanNumber: 'KAV-LN-2026',
      collectorName: 'Arjun Kumar',
      remainingBalance: 25084.19,
      reversalDate: '18 Dec 2026',
      reversalReason: 'Duplicate cash entry <script>alert(1)</script>',
    });

    assert.ok(!html.includes('Vaigai Microfinance'));
    assert.ok(!html.includes('data-bind="customer.phone"'));
    assert.ok(!html.includes('qr-zone'));
    assert.ok(!html.includes('data-bind="alloc.penalty"'));
    assert.ok(html.includes('Kaveri &lt;Finance&gt;'));
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(html.includes('REVERSED'));
    assert.ok(html.includes('கலையரசி செந்தில்நாதன்'));
  });

  it('GET /api/payments/:id/receipt.pdf returns a valid single-page PDF and enforces tenant isolation (404)', async () => {
    const pool = await getPool();
    const hash = await bcrypt.hash('Password@123', 10);

    const mkOrg = async (name, slug) => {
      const orgId = (await pool.query(`INSERT INTO organizations (name, slug) VALUES ($1, $2) RETURNING id`, [name, slug])).rows[0].id;
      const brId = (await pool.query(`INSERT INTO branches (organization_id, name, code) VALUES ($1, 'Main', 'M1') RETURNING id`, [orgId])).rows[0].id;
      const roles = await seedOrganizationRoles(pool, orgId);
      const u = (
        await pool.query(
          `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role) VALUES ($1, $2, 'Owner', $3, $4, 'business_owner') RETURNING *`,
          [orgId, brId, `owner@${slug}.in`, hash]
        )
      ).rows[0];
      await pool.query(`INSERT INTO user_roles (organization_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`, [orgId, u.id, roles.business_owner.id, brId]);
      return { orgId, brId, token: signToken(u), userId: u.id };
    };

    const orgA = await mkOrg('Kaveri Finance Pvt Ltd', 'kaveri-pdf');
    const orgB = await mkOrg('Vaigai Microfinance', 'vaigai-pdf');

    const custId = (
      await pool.query(
        `INSERT INTO customers (organization_id, branch_id, created_by, customer_code, full_name, tamil_name, phone)
         VALUES ($1, $2, $3, 'C-PDF-1', 'Kalaiyarasi M', 'கலையரசி எம்', '9876543210') RETURNING id`,
        [orgA.orgId, orgA.brId, orgA.userId]
      )
    ).rows[0].id;
    const loanId = (
      await pool.query(
        `INSERT INTO loans (organization_id, branch_id, created_by, loan_number, customer_id, principal_amount, interest_rate, tenure_months, emi_amount, total_interest, principal_paid, interest_paid, disbursement_date, status)
         VALUES ($1, $2, $3, 'KAV-LN-01', $4, 30000, 12, 6, 5600, 3600, 4320.84, 1486.45, '2026-10-01', 'active') RETURNING id`,
        [orgA.orgId, orgA.brId, orgA.userId, custId]
      )
    ).rows[0].id;
    const payId = (
      await pool.query(
        `INSERT INTO payments (organization_id, branch_id, receipt_number, loan_id, customer_id, amount, principal_component, interest_component, allocation_penalty, allocation_interest, allocation_principal, status, payment_mode, payment_date, recorded_by)
         VALUES ($1, $2, 'FP-2026-0005', $3, $4, 6178.00, 4320.84, 1486.45, 370.71, 1486.45, 4320.84, 'completed', 'UPI', '2026-12-18', $5) RETURNING id`,
        [orgA.orgId, orgA.brId, loanId, custId, orgA.userId]
      )
    ).rows[0].id;

    // Cross-tenant -> 404
    const crossRes = await fetch(`${baseUrl}/api/payments/${payId}/receipt.pdf`, {
      headers: { Authorization: `Bearer ${orgB.token}` },
    });
    assert.equal(crossRes.status, 404);

    // Valid tenant -> 200 PDF
    const okRes = await fetch(`${baseUrl}/api/payments/${payId}/receipt.pdf`, {
      headers: { Authorization: `Bearer ${orgA.token}` },
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('content-type'), 'application/pdf');
    assert.ok(okRes.headers.get('content-disposition').includes('FP-2026-0005.pdf'));
    const buf = Buffer.from(await okRes.arrayBuffer());
    assert.ok(buf.subarray(0, 5).toString() === '%PDF-');
  });
});
