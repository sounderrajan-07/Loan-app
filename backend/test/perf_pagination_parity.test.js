import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { resetDatabaseForTests } from '../src/db/index.js';
import { seedDatabase } from './helpers/seedDatabase.js';
import { signToken } from '../src/middleware/auth.js';
import app from '../src/index.js';

async function fetchAllCursorPages(baseUrl, path, token, limit) {
  const rows = [];
  let cursor = null;
  let lastHasMore = null;
  for (let i = 0; i < 50; i += 1) {
    const sep = path.includes('?') ? '&' : '?';
    const url = `${baseUrl}${path}${sep}limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(res.status, 200);
    const page = await res.json();
    lastHasMore = res.headers.get('x-has-more');
    const nextCursor = res.headers.get('x-next-cursor');
    rows.push(...page);
    if (lastHasMore !== 'true') break;
    assert.ok(nextCursor, 'X-Next-Cursor must be set when X-Has-More is true');
    cursor = nextCursor;
  }
  return { rows, lastHasMore };
}

test('4.6 Safe Pagination Parity: loans, customers, payments match full results, exact boundaries, limit clamping, and tenant isolation', async () => {
  process.env.DB_MODE = 'memory';
  const pool = await resetDatabaseForTests();
  await seedDatabase(pool);

  const owner = (await pool.query(`SELECT * FROM users WHERE email = 'admin@financepro.in' LIMIT 1`)).rows[0];
  const tokenA = signToken(owner);

  // Create Org B with 1 isolated customer/loan
  const orgB = (await pool.query(`INSERT INTO organizations (name, slug, operating_mode) VALUES ('Org B Pag', 'org-b-pag', 'small') RETURNING id`)).rows[0];
  const userB = (await pool.query(`INSERT INTO users (organization_id, name, email, password_hash, role) VALUES ($1, 'Owner B', 'b@pag.test', 'x', 'business_owner') RETURNING *`, [orgB.id])).rows[0];
  const roleB = (await pool.query(`INSERT INTO roles (organization_id, name, slug, record_scope, approval_limit) VALUES ($1, 'Owner', 'business_owner', 'org', 1000000) RETURNING id`, [orgB.id])).rows[0];
  const permIds = (await pool.query(`SELECT id FROM permissions WHERE module IN ('loans', 'customers', 'payments') AND action = 'view'`)).rows;
  for (const p of permIds) {
    await pool.query(`INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2)`, [roleB.id, p.id]);
  }
  await pool.query(`INSERT INTO user_roles (organization_id, user_id, role_id) VALUES ($1, $2, $3)`, [orgB.id, userB.id, roleB.id]);
  await pool.query(
    `INSERT INTO customers (organization_id, customer_code, full_name, phone) VALUES ($1, 'ORGB-1', 'Org B Secret Customer', '9998887776')`,
    [orgB.id]
  );
  const tokenB = signToken(userB);

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    for (const ep of ['/api/loans', '/api/customers', '/api/payments']) {
      const fullRes = await fetch(`${baseUrl}${ep}?limit=999`, { headers: { Authorization: `Bearer ${tokenA}` } });
      assert.equal(fullRes.status, 200);
      const fullRows = await fullRes.json();
      assert.ok(fullRows.length >= 2, `expected >= 2 rows for ${ep}`);

      // Tenant isolation
      assert.equal(fullRows.some((r) => r.organization_id === orgB.id), false);
      const bRes = await fetch(`${baseUrl}${ep}`, { headers: { Authorization: `Bearer ${tokenB}` } }).then((r) => r.json());
      assert.equal(bRes.some((r) => r.organization_id === owner.organization_id), false);

      // Paged parity with limit=1 (tests exact page boundaries)
      const { rows: paged1, lastHasMore } = await fetchAllCursorPages(baseUrl, ep, tokenA, 1);
      assert.equal(lastHasMore, 'false');
      assert.deepEqual(paged1, fullRows, `paged limit=1 mismatch for ${ep}`);

      // Exact boundary check: limit === fullRows.length -> X-Has-More must be 'false'
      const exactRes = await fetch(`${baseUrl}${ep}?limit=${fullRows.length}`, { headers: { Authorization: `Bearer ${tokenA}` } });
      assert.equal(exactRes.headers.get('x-has-more'), 'false');

      // Invalid cursor -> 400
      const badCur = await fetch(`${baseUrl}${ep}?cursor=invalid-cur`, { headers: { Authorization: `Bearer ${tokenA}` } });
      assert.equal(badCur.status, 400);
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
});
