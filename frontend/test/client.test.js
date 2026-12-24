import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchWithTimeout, isAbortError } from '../src/api/client.js';

test('fetchWithTimeout: retries GET once on network error, never retries POST', async () => {
  const origFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = async () => {
    calls += 1;
    throw new TypeError('network down');
  };

  try {
    await assert.rejects(() => fetchWithTimeout('/api/test', { timeoutMs: 500 }), TypeError);
    assert.equal(calls, 2, 'GET should retry once (2 total attempts)');

    calls = 0;
    await assert.rejects(
      () => fetchWithTimeout('/api/payments', { method: 'POST', timeoutMs: 500 }),
      TypeError
    );
    assert.equal(calls, 1, 'POST must never auto-retry');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('fetchWithTimeout: throws REQUEST_TIMEOUT when request exceeds timeoutMs', async () => {
  const origFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = (_url, { signal }) =>
    new Promise((_resolve, reject) => {
      calls += 1;
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });

  try {
    let caught;
    try {
      await fetchWithTimeout('/api/loans', { method: 'POST', timeoutMs: 25 });
    } catch (err) {
      caught = err;
    }
    assert.ok(caught, 'expected timeout error');
    assert.equal(caught.code, 'REQUEST_TIMEOUT');
    assert.equal(caught.isTimeout, true);
    assert.equal(isAbortError(caught), false, 'timeout must not be treated as silent caller abort');
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('fetchWithTimeout: respects caller AbortSignal without retrying', async () => {
  const origFetch = globalThis.fetch;
  let calls = 0;
  const controller = new AbortController();

  globalThis.fetch = (_url, { signal }) =>
    new Promise((_resolve, reject) => {
      calls += 1;
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });

  try {
    setTimeout(() => controller.abort(), 15);
    let caught;
    try {
      await fetchWithTimeout('/api/loans', { signal: controller.signal, timeoutMs: 5000 });
    } catch (err) {
      caught = err;
    }
    assert.ok(caught);
    assert.equal(isAbortError(caught), true);
    assert.equal(calls, 1, 'caller abort must not retry');
  } finally {
    globalThis.fetch = origFetch;
  }
});
