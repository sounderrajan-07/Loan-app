import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initDatabase,
  resetDatabaseForTests,
  resetInitMemoForTests,
  computeSeedVersion,
} from '../src/db/index.js';
import { runWithPerfContext, getPerfMetrics } from '../src/utils/perf.js';

test('4.1 DB Cold Start: fresh DB migrates, already-migrated boot runs zero DDL, concurrent boots share promise, seed version & AUTO_MIGRATE=false', async () => {
  process.env.DB_MODE = 'memory';
  delete process.env.AUTO_MIGRATE;
  delete process.env.SEED_VERSION_SALT;

  // 1. Fresh DB migrates fully
  const pool = await resetDatabaseForTests();
  const migRows = await pool.query(`SELECT filename FROM schema_migrations`);
  assert.ok(migRows.rows.some((r) => r.filename.endsWith('.sql')), 'expected .sql migrations recorded');
  assert.ok(
    migRows.rows.some((r) => r.filename === computeSeedVersion('')),
    'expected seed version marker recorded'
  );

  // 2. Simulate new cold-start instance against the already-migrated DB: zero DDL, 1 check query
  resetInitMemoForTests();
  await runWithPerfContext(async () => {
    await initDatabase();
    const metrics = getPerfMetrics();
    assert.equal(metrics.queries, 1, `expected exactly 1 check query, got ${metrics.queries}`);
    const hasDdl = metrics.sqls.some((s) => /\b(CREATE|ALTER|INSERT)\b/i.test(s.sql));
    assert.equal(hasDdl, false, 'already-migrated boot must execute zero DDL/seed writes');
  });

  // 3. Two concurrent boots share memoised promise and do not double-migrate
  resetInitMemoForTests();
  await runWithPerfContext(async () => {
    const [p1, p2] = await Promise.all([initDatabase(), initDatabase()]);
    assert.equal(p1, p2);
    const metrics = getPerfMetrics();
    assert.equal(metrics.queries, 1, 'concurrent initDatabase() calls must share one check');
  });

  // 4. Changing SEED_VERSION_SALT triggers re-seed and records new version
  process.env.SEED_VERSION_SALT = 'v2-test';
  resetInitMemoForTests();
  await runWithPerfContext(async () => {
    await initDatabase();
    const metrics = getPerfMetrics();
    assert.ok(
      metrics.sqls.some((s) => /INSERT INTO permissions/i.test(s.sql)),
      'expected permission seed to re-run when seed version changes'
    );
    assert.equal(
      metrics.sqls.some((s) => /CREATE TABLE/i.test(s.sql)),
      false,
      'expected schema DDL to stay skipped when migrations are current'
    );
  });

  // 5. AUTO_MIGRATE=false fails fast when seed/migration is behind
  process.env.AUTO_MIGRATE = 'false';
  process.env.SEED_VERSION_SALT = 'unapplied-version';
  resetInitMemoForTests();
  await assert.rejects(
    () => initDatabase(),
    /Database not migrated/i
  );

  // Restore env
  delete process.env.AUTO_MIGRATE;
  delete process.env.SEED_VERSION_SALT;
});
