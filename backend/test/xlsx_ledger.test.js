import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import ExcelJS from 'exceljs';

process.env.DB_MODE = 'memory';

import app from '../src/index.js';
import { resetDatabaseForTests, getPool, seedOrganizationRoles } from '../src/db/index.js';
import { seedDatabase } from './helpers/seedDatabase.js';
import { signToken } from '../src/middleware/auth.js';
import { sanitizeExcelText, buildLoanLedgerWorkbook } from '../src/utils/xlsxLedger.js';

let server;
let baseUrl;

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
  const hash = await bcrypt.hash('Password@123', 10);

  const mkUser = async (email, roleSlug) => {
    const u = (
      await pool.query(
        `INSERT INTO users (organization_id, branch_id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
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
    agent: await mkUser(`agent@${slug}.in`, 'collection_agent'),
  };
}

describe('Excel (.xlsx) Loan Ledger Export', () => {
  before(async () => {
    const seedPool = await resetDatabaseForTests();
    await seedDatabase(seedPool);
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('sanitizeExcelText neutralises leading =, +, -, @, tab, CR with a leading apostrophe', () => {
    assert.equal(sanitizeExcelText('=SUM(A1:A5)'), "'=SUM(A1:A5)");
    assert.equal(sanitizeExcelText('+1+1'), "'+1+1");
    assert.equal(sanitizeExcelText('-2+3'), "'-2+3");
    assert.equal(sanitizeExcelText('@cmd'), "'@cmd");
    assert.equal(sanitizeExcelText('Kalaiyarasi M'), 'Kalaiyarasi M');
  });

  it('GET /api/reports/export-xlsx matches screen totals, uses real numeric/Date cells, protects formulas, and enforces tenant isolation', async () => {
    const pool = await getPool();
    const orgA = await createOrgWithUsers('Xlsx Org A');
    const orgB = await createOrgWithUsers('Xlsx Org B');

    const c1 = (
      await pool.query(
        `INSERT INTO customers (organization_id, branch_id, created_by, customer_code, full_name, tamil_name, phone)
         VALUES ($1, $2, $3, 'CX-1', '=HYPERLINK("http://evil")', 'கலையரசி எம்', '9876543210') RETURNING id`,
        [orgA.orgId, orgA.branchId, orgA.owner.user.id]
      )
    ).rows[0].id;

    const c2 = (
      await pool.query(
        `INSERT INTO customers (organization_id, branch_id, created_by, customer_code, full_name, tamil_name, phone)
         VALUES ($1, $2, $3, 'CX-2', 'Senthil Nathan', 'செந்தில் நாதன்', '9876500001') RETURNING id`,
        [orgA.orgId, orgA.branchId, orgA.owner.user.id]
      )
    ).rows[0].id;

    const l1 = (
      await pool.query(
        `INSERT INTO loans (organization_id, branch_id, created_by, loan_number, customer_id, principal_amount, interest_rate, tenure_months, emi_amount, total_interest, principal_paid, interest_paid, disbursement_date, next_due_date, status)
         VALUES ($1, $2, $3, 'XLS-LN-1', $4, 10000, 12, 2, 5600, 1200, 4000, 600, '2026-10-01', '2026-11-01', 'overdue') RETURNING id`,
        [orgA.orgId, orgA.branchId, orgA.owner.user.id, c1]
      )
    ).rows[0].id;

    const l2 = (
      await pool.query(
        `INSERT INTO loans (organization_id, branch_id, created_by, loan_number, customer_id, principal_amount, interest_rate, tenure_months, emi_amount, total_interest, principal_paid, interest_paid, disbursement_date, next_due_date, status)
         VALUES ($1, $2, $3, 'XLS-LN-2', $4, 5000, 10, 1, 5250, 250, 5000, 250, '2026-10-01', NULL, 'closed') RETURNING id`,
        [orgA.orgId, orgA.branchId, orgA.owner.user.id, c2]
      )
    ).rows[0].id;

    await pool.query(
      `INSERT INTO payments (organization_id, branch_id, receipt_number, loan_id, customer_id, amount, principal_component, interest_component, allocation_penalty, allocation_interest, allocation_principal, status, payment_mode, payment_date, recorded_by)
       VALUES
       ($1, $2, 'FP-2026-0001', $3, $4, 4600, 4000, 600, 0, 600, 4000, 'completed', 'UPI', '2026-10-15', $5),
       ($1, $2, 'FP-2026-0002', $6, $7, 5250, 5000, 250, 0, 250, 5000, 'completed', 'Cash', '2026-10-20', $5)`,
      [orgA.orgId, orgA.branchId, l1, c1, orgA.owner.user.id, l2, c2]
    );

    // Fetch screen totals from /api/reports/portfolio
    const screenRes = await fetch(`${baseUrl}/api/reports/portfolio`, {
      headers: { Authorization: `Bearer ${orgA.owner.token}` },
    });
    assert.equal(screenRes.status, 200);
    const screenData = await screenRes.json();

    // Unauthorized role (agent lacks reports:export) -> 403
    const agRes = await fetch(`${baseUrl}/api/reports/export-xlsx`, {
      headers: { Authorization: `Bearer ${orgA.agent.token}` },
    });
    assert.equal(agRes.status, 403);

    // Download Excel for orgA
    const xlsxRes = await fetch(`${baseUrl}/api/reports/export-xlsx`, {
      headers: { Authorization: `Bearer ${orgA.owner.token}` },
    });
    assert.equal(xlsxRes.status, 200);
    const cd = xlsxRes.headers.get('content-disposition') || '';
    assert.match(cd, /financepro-loan-ledger-\d{4}-\d{2}-\d{2}\.xlsx/);

    const buf = Buffer.from(await xlsxRes.arrayBuffer());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);

    const summary = wb.getWorksheet('Summary');
    const ledger = wb.getWorksheet('Ledger');
    assert.ok(summary);
    assert.ok(ledger);

    // Verify no formula error strings anywhere in either sheet
    for (const ws of [summary, ledger]) {
      ws.eachRow((row) => {
        row.eachCell((cell) => {
          const val = cell.value?.result ?? cell.value;
          if (typeof val === 'string') {
            assert.ok(!/^#(REF|NAME|VALUE|DIV\/0|N\/A|NUM)!/.test(val), `Unexpected formula error: ${val}`);
          }
        });
      });
    }

    // Verify Summary As-of date is a real Date cell
    assert.ok(summary.getCell('B2').value instanceof Date);

    // Verify Summary cached formula results match screen totals
    assert.equal(summary.getCell('B5').value.result, 2); // Total loans
    assert.equal(summary.getCell('B6').value.result, screenData.summary.total_disbursed); // 15000
    assert.equal(summary.getCell('B7').value.result, screenData.summary.total_outstanding_principal); // 6000
    assert.equal(summary.getCell('B8').value.result, screenData.summary.total_outstanding_interest); // 600
    assert.equal(summary.getCell('B10').value, screenData.summary.total_collected); // 9850
    assert.equal(summary.getCell('B11').value.result, screenData.summary.overdue_loans_count); // 1

    // Verify Ledger data row 4: formula injection neutralised, Tamil preserved, phone as text, money as number, date as Date
    assert.equal(ledger.getCell('B4').value, '\'=HYPERLINK("http://evil")');
    assert.equal(ledger.getCell('C4').value, 'கலையரசி எம்');
    assert.equal(typeof ledger.getCell('D4').value, 'string');
    assert.equal(ledger.getCell('D4').numFmt, '@');
    assert.equal(typeof ledger.getCell('F4').value, 'number');
    assert.equal(ledger.getCell('F4').value, 10000);
    assert.ok(ledger.getCell('O4').value instanceof Date);

    // Verify SUBTOTAL row
    assert.equal(ledger.getCell('F6').value.formula, 'SUBTOTAL(9,F4:F5)');
    assert.equal(ledger.getCell('F6').value.result, 15000);

    // Tenant isolation: orgB export has 0 loans
    const orgBRes = await fetch(`${baseUrl}/api/reports/export-xlsx`, {
      headers: { Authorization: `Bearer ${orgB.owner.token}` },
    });
    assert.equal(orgBRes.status, 200);
    const wbB = new ExcelJS.Workbook();
    await wbB.xlsx.load(Buffer.from(await orgBRes.arrayBuffer()));
    assert.equal(wbB.getWorksheet('Summary').getCell('B5').value, 0);
  });

  it('buildLoanLedgerWorkbook caps rows and displays clear warning banner when exceeding rowCap', async () => {
    const sampleRows = Array.from({ length: 5 }).map((_, i) => ({
      loan_number: `LN-${i + 1}`,
      full_name: `Borrower ${i + 1}`,
      tamil_name: '',
      phone: '9876543210',
      loan_type: 'Business',
      principal_amount: 1000,
      principal_paid: 0,
      total_interest: 100,
      interest_paid: 0,
      interest_rate: 12,
      status: 'active',
      next_due_date: '2026-12-25',
    }));

    const { workbook } = await buildLoanLedgerWorkbook({
      organizationName: 'Cap Test Org',
      rows: sampleRows,
      rowCap: 2,
    });
    const ledger = workbook.getWorksheet('Ledger');
    assert.match(String(ledger.getCell('A2').value), /Export capped at 2 rows/);
    assert.equal(workbook.getWorksheet('Summary').getCell('B5').value.result, 2);
  });
});

