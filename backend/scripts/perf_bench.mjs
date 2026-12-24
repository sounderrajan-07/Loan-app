import http from 'node:http';
import { initDatabase, resetDatabaseForTests } from '../src/db/index.js';
import { seedDatabase } from '../test/helpers/seedDatabase.js';
import { signToken } from '../src/middleware/auth.js';
import app from '../src/index.js';

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

async function main() {
  process.env.DB_MODE = 'memory';
  process.env.PERF_LOG = '1';
  process.env.NODE_ENV = 'test';

  const cold0 = performance.now();
  const pool = await resetDatabaseForTests();
  const coldMs = Number((performance.now() - cold0).toFixed(2));

  // Second boot timing on already-initialized instance/pool
  const warm0 = performance.now();
  await initDatabase();
  const warmMs = Number((performance.now() - warm0).toFixed(2));

  await seedDatabase(pool);

  const ownerRes = await pool.query(`SELECT * FROM users WHERE email = 'admin@financepro.in' LIMIT 1`);
  const owner = ownerRes.rows[0];
  const ownerToken = signToken(owner);

  const superRes = await pool.query(`SELECT * FROM users WHERE role IN ('super_admin', 'platform_super_admin') LIMIT 1`);
  const superUser = superRes.rows[0];
  const superToken = superUser ? signToken({ ...superUser, role: 'super_admin' }) : null;

  let supportOrgId = owner.organization_id;
  if (superUser) {
    await pool.query(
      `INSERT INTO support_access_sessions (organization_id, super_admin_id, reason, scope, expires_at)
       VALUES ($1, $2, 'Perf benchmark', 'read_only', NOW() + INTERVAL '30 minutes')`,
      [supportOrgId, superUser.id]
    );
  }

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const endpoints = [
    { name: 'GET /api/me/workspace (owner)', path: '/api/me/workspace', headers: { Authorization: `Bearer ${ownerToken}` } },
    { name: 'GET /api/dashboard/summary (owner)', path: '/api/dashboard/summary', headers: { Authorization: `Bearer ${ownerToken}` } },
    { name: 'GET /api/loans (owner)', path: '/api/loans', headers: { Authorization: `Bearer ${ownerToken}` } },
    { name: 'GET /api/customers (owner)', path: '/api/customers', headers: { Authorization: `Bearer ${ownerToken}` } },
    { name: 'GET /api/payments (owner)', path: '/api/payments', headers: { Authorization: `Bearer ${ownerToken}` } },
  ];
  if (superToken) {
    endpoints.push({
      name: 'GET /api/dashboard/summary (super_admin + X-Org)',
      path: '/api/dashboard/summary',
      headers: { Authorization: `Bearer ${superToken}`, 'X-Organization-Id': String(supportOrgId) },
    });
  }

  const results = [];
  for (const ep of endpoints) {
    const times = [];
    // Capture query count from PERF_LOG line via a lightweight counter hook or Server-Timing
    for (let i = 0; i < 30; i += 1) {
      const t0 = performance.now();
      const res = await fetch(`${baseUrl}${ep.path}`, { headers: ep.headers });
      await res.arrayBuffer();
      if (!res.ok) throw new Error(`${ep.name} failed: ${res.status}`);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    results.push({
      name: ep.name,
      p50: percentile(times, 50),
      p95: percentile(times, 95),
    });
  }

  await new Promise((resolve) => server.close(resolve));
  console.log('\n=== PERF SUMMARY ===');
  console.log(JSON.stringify({ coldMs, warmMs, results }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
