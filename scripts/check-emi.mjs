#!/usr/bin/env node
// Verifies frontend/src/lib/emi.js against the backend calculator
// (POST /api/loans/preview) for the three prompt-specified input sets.
// Requires a running backend and a TENANT user with loans:view (demo
// tenant owner works; super-admin is blocked by the tenant-write guard
// on POST routes): TL_DEMO_EMAIL / TL_DEMO_PASSWORD, TL_API_BASE optional.
import { calculatePublicEmi } from '../frontend/src/lib/emi.js';

const API = (process.env.TL_API_BASE || 'http://localhost:5000/api').replace(/\/$/, '');
const email = process.env.TL_DEMO_EMAIL || 'owner@kaveri.in';
const password = process.env.TL_DEMO_PASSWORD;
if (!password) {
  console.error('TL_DEMO_PASSWORD is required (demo super-admin password).');
  process.exit(2);
}

const loginRes = await fetch(`${API}/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
});
if (!loginRes.ok) {
  console.error(`login failed: HTTP ${loginRes.status}`);
  process.exit(2);
}
const { token } = await loginRes.json();

const CASES = [
  { name: 'reducing 18% p.a. x 12m', principal: 300000, interestRate: 18, ratePeriod: 'annual', interestMethod: 'reducing', tenureMonths: 12 },
  { name: 'flat 12% p.a. x 12m', principal: 300000, interestRate: 12, ratePeriod: 'annual', interestMethod: 'flat', tenureMonths: 12 },
  { name: '2% monthly x 24m', principal: 300000, interestRate: 2, ratePeriod: 'monthly', interestMethod: 'reducing', tenureMonths: 24 },
];

let failures = 0;
for (const testCase of CASES) {
  const local = calculatePublicEmi(testCase);
  const res = await fetch(`${API}/loans/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      principal_amount: testCase.principal,
      tenure_months: testCase.tenureMonths,
      interest_rate: testCase.interestRate,
      rate_period: testCase.ratePeriod,
      interest_method: testCase.interestMethod,
    }),
  });
  const backend = await res.json().catch(() => ({}));
  const checks = [
    ['emi', Number(local.emi_amount), Number(backend.emi_amount)],
    ['total_interest', Number(local.total_interest), Number(backend.total_interest)],
    ['total_payable', Number(local.total_payable), Number(backend.total_payable)],
    ['schedule_len', local.schedule.length, (backend.schedule || []).length],
  ];
  const bad = checks.filter(([, a, b]) => Math.abs(a - b) > 0.01);
  if (bad.length) failures += 1;
  console.log(
    `${testCase.name}: local emi=${local.emi_amount} interest=${local.total_interest} payable=${local.total_payable} | ` +
    `backend emi=${backend.emi_amount} interest=${backend.total_interest} payable=${backend.total_payable} | ${bad.length === 0 ? 'MATCH' : `DIFF ${JSON.stringify(bad)}`}`
  );
}
console.log(failures === 0 ? 'check-emi: PASS (3/3 sets match backend)' : `check-emi: FAIL (${failures}/3 sets differ)`);
process.exit(failures === 0 ? 0 : 1);
