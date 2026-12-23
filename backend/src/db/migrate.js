import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

function stripPgOnlyBlocks(sql) {
  return sql.replace(/--\s*PG_ONLY_START[\s\S]*?--\s*PG_ONLY_END/g, '');
}

function splitSqlStatements(sql) {
  const stmts = [];
  let cur = '';
  let inDollar = false;
  for (let i = 0; i < sql.length; i += 1) {
    if (sql[i] === '$' && sql[i + 1] === '$') {
      inDollar = !inDollar;
      cur += '$$';
      i += 1;
      continue;
    }
    if (sql[i] === ';' && !inDollar) {
      const trimmed = cur.trim();
      if (trimmed && !trimmed.split('\n').every((l) => !l.trim() || l.trim().startsWith('--'))) {
        stmts.push(trimmed);
      }
      cur = '';
    } else {
      cur += sql[i];
    }
  }
  const tail = cur.trim();
  if (tail && !tail.split('\n').every((l) => !l.trim() || l.trim().startsWith('--'))) {
    stmts.push(tail);
  }
  return stmts;
}

export function getLatestMigrationFilename() {
  if (!fs.existsSync(MIGRATIONS_DIR)) return null;
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql') && !f.endsWith('.down.sql'))
    .sort();
  return files.length > 0 ? files[files.length - 1] : null;
}

const MIGRATION_ADVISORY_LOCK_ID = 88421001;

export async function withMigrationLock(pool, engine, fn) {
  if (engine !== 'postgres') {
    return fn();
  }
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_ADVISORY_LOCK_ID]);
    return await fn(client);
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_ADVISORY_LOCK_ID]).catch(() => {});
    client.release();
  }
}

export async function runMigrations(pool, engine = 'postgres') {
  const tableCheck = await pool.query(
    `SELECT table_name FROM information_schema.tables WHERE table_name = 'schema_migrations'`
  );
  if (tableCheck.rows.length === 0) {
    await pool.query(`
      CREATE TABLE schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
  }

  if (!fs.existsSync(MIGRATIONS_DIR)) return [];

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql') && !f.endsWith('.down.sql'))
    .sort();

  const { rows: appliedRows } = await pool.query('SELECT filename FROM schema_migrations');
  const appliedSet = new Set(appliedRows.map((r) => r.filename));
  const newlyApplied = [];

  for (const file of files) {
    if (appliedSet.has(file)) continue;

    let sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf-8');
    const noTransaction = /^--\s*NO_TRANSACTION\b/m.test(sql);
    if (engine !== 'postgres') {
      sql = stripPgOnlyBlocks(sql);
    }

    if (noTransaction && engine === 'postgres') {
      for (const stmt of splitSqlStatements(sql)) {
        await pool.query(stmt);
      }
      await pool.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
      newlyApplied.push(file);
      continue;
    }

    const executableStmts = splitSqlStatements(sql);
    if (executableStmts.length === 0) {
      await pool.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
      newlyApplied.push(file);
      continue;
    }

    await pool.query('BEGIN');
    try {
      await pool.query(sql);
      await pool.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
      await pool.query('COMMIT');
      newlyApplied.push(file);
    } catch (err) {
      await pool.query('ROLLBACK');
      throw err;
    }
  }

  return newlyApplied;
}

export async function rollbackMigration(pool, filename, engine = 'postgres') {
  const downFilename = filename.replace(/\.sql$/, '.down.sql');
  const downPath = path.join(MIGRATIONS_DIR, downFilename);
  if (!fs.existsSync(downPath)) {
    throw new Error(`Down migration not found: ${downFilename}`);
  }
  let sql = fs.readFileSync(downPath, 'utf-8');
  const noTransaction = /^--\s*NO_TRANSACTION\b/m.test(sql);
  if (engine !== 'postgres') {
    sql = stripPgOnlyBlocks(sql);
  }
  if (noTransaction && engine === 'postgres') {
    for (const stmt of splitSqlStatements(sql)) {
      await pool.query(stmt);
    }
    await pool.query('DELETE FROM schema_migrations WHERE filename = $1', [filename]);
    return;
  }
  await pool.query('BEGIN');
  try {
    await pool.query(sql);
    await pool.query('DELETE FROM schema_migrations WHERE filename = $1', [filename]);
    await pool.query('COMMIT');
  } catch (err) {
    await pool.query('ROLLBACK');
    throw err;
  }
}

// Allow running directly: node src/db/migrate.js
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  (async () => {
    const { initDatabase, getDbEngine } = await import('./index.js');
    try {
      process.env.AUTO_MIGRATE = 'true';
      await initDatabase();
      console.log(`[Migrate] Completed (${getDbEngine()}).`);
      process.exit(0);
    } catch (err) {
      console.error('[Migrate] Failed:', err);
      process.exit(1);
    }
  })();
}
