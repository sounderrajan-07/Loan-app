import { AsyncLocalStorage } from 'node:async_hooks';

const perfStorage = new AsyncLocalStorage();

export function isPerfEnabled() {
  return process.env.PERF_LOG === '1';
}

export function isQueryCountingEnabled() {
  return isPerfEnabled() || Boolean(process.env.NODE_TEST_CONTEXT) || process.env.PERF_COUNT_QUERIES === '1';
}

export function runWithPerfContext(fn) {
  if (!isQueryCountingEnabled()) return fn();
  return perfStorage.run({ queries: 0, sqls: [] }, fn);
}

export function getPerfMetrics() {
  return perfStorage.getStore() || null;
}

export function recordQuery(sqlText, durationMs = 0) {
  const store = perfStorage.getStore();
  if (!store) return;
  store.queries += 1;
  if (store.sqls.length < 100) {
    store.sqls.push({
      sql: typeof sqlText === 'string' ? sqlText.replace(/\s+/g, ' ').trim().slice(0, 120) : '',
      ms: Number(durationMs.toFixed(2)),
    });
  }
}

export function wrapPoolForPerf(pool) {
  if (!pool || pool.__fpPerfWrapped) return pool;
  const origQuery = pool.query.bind(pool);
  pool.query = async (text, params) => {
    if (!isQueryCountingEnabled()) {
      return origQuery(text, params);
    }
    const start = performance.now();
    try {
      return await origQuery(text, params);
    } finally {
      const sql = typeof text === 'string' ? text : text?.text || '';
      recordQuery(sql, performance.now() - start);
    }
  };
  pool.__fpPerfWrapped = true;
  return pool;
}
