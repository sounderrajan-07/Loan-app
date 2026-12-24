import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import {
  formatShortDayMonth,
  getLoanCardStatusInfo,
  getLoanRepaidPercent,
} from '../src/components/loanListCard.js';
import { translations } from '../src/i18n/translations.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(__dirname, '..');

const TODAY = new Date(2026, 11, 24); // 24 Dec 2026 local

test('getLoanRepaidPercent: handles 0, 18, 100, clamp, and missing principal', () => {
  assert.equal(getLoanRepaidPercent({ principal_amount: 100000, principal_paid: 0 }), 0);
  assert.equal(getLoanRepaidPercent({ principal_amount: 100000, principal_paid: 18000 }), 18);
  assert.equal(getLoanRepaidPercent({ principal_amount: 100000, principal_paid: 100000 }), 100);
  assert.equal(getLoanRepaidPercent({ principal_amount: 100000, principal_paid: 120000 }), 100);
  assert.equal(getLoanRepaidPercent({ principal_amount: 0, principal_paid: 0 }), null);
  assert.equal(getLoanRepaidPercent({}), null);
  // Fallback via principal_amount - principal_outstanding
  assert.equal(getLoanRepaidPercent({ principal_amount: 100000, principal_outstanding: 75000 }), 25);
});

test('getLoanCardStatusInfo: overdue computes days from next_due_date', () => {
  const info = getLoanCardStatusInfo({ status: 'overdue', next_due_date: '2026-10-21' }, 'en', TODAY);
  assert.equal(info.kind, 'overdue');
  assert.equal(info.days, 64);
  const noDate = getLoanCardStatusInfo({ status: 'overdue' }, 'en', TODAY);
  assert.equal(noDate.kind, 'overdue');
  assert.equal(noDate.days, null);
});

test('getLoanCardStatusInfo: active formats next_due_date as day + short month', () => {
  const info = getLoanCardStatusInfo({ status: 'active', next_due_date: '2027-01-25' }, 'en', TODAY);
  assert.equal(info.kind, 'active');
  assert.equal(info.dateText, formatShortDayMonth('2027-01-25', 'en'));
  assert.match(info.dateText, /25.*Jan/);
});

test('getLoanCardStatusInfo: closed formats closed_at date', () => {
  const info = getLoanCardStatusInfo({ status: 'closed', closed_at: '2026-10-12' }, 'en', TODAY);
  assert.equal(info.kind, 'closed');
  assert.match(info.dateText, /12.*Oct/);
  const noClosedAt = getLoanCardStatusInfo({ status: 'closed' }, 'en', TODAY);
  assert.equal(noClosedAt.dateText, null);
});

test('loan card EN and Tamil keys exist and contain no separator characters', () => {
  const keys = [
    'loan_card_overdue_days_x',
    'loan_card_overdue_day',
    'loan_card_next_emi_x',
    'loan_card_closed_x',
    'loan_card_message_x',
    'loan_card_percent_repaid_x',
    'loan_card_emi_x',
  ];
  for (const key of keys) {
    assert.ok(translations.en.ui[key], `en.ui.${key} missing`);
    assert.ok(translations.ta.ui[key], `ta.ui.${key} missing`);
    for (const sep of ['·', '|', '•']) {
      assert.ok(!translations.en.ui[key].includes(sep), `en.ui.${key} contains ${sep}`);
      assert.ok(!translations.ta.ui[key].includes(sep), `ta.ui.${key} contains ${sep}`);
    }
  }
});

test('LoanListCard renders no rail element for overdue, active, and closed statuses', async () => {
  const result = await build({
    entryPoints: [path.join(FRONTEND_ROOT, 'src/components/LoanListCard.jsx')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    packages: 'external',
  });
  const code = result.outputFiles[0].text;
  const mod = { exports: {} };
  const req = createRequire(import.meta.url);
  const fn = new Function('require', 'module', 'exports', code);
  fn(req, mod, mod.exports);
  const LoanListCard = mod.exports.default;

  const base = {
    id: 1,
    loan_number: 'LN-2026-000101',
    customer_name: 'Selvi Muthukumar',
    customer_tamil_name: 'செல்வி முத்துக்குமார்',
    customer_phone: '9962366778',
    loan_type: 'business',
    interest_rate: 1.6,
    rate_period: 'monthly',
    emi_amount: 17400,
    principal_amount: 100000,
    principal_paid: 18000,
    total_outstanding: 85200,
  };

  for (const status of ['overdue', 'active', 'closed']) {
    const html = renderToStaticMarkup(
      React.createElement(LoanListCard, {
        loan: {
          ...base,
          status,
          next_due_date: status === 'overdue' ? '2026-10-21' : status === 'active' ? '2027-01-21' : null,
          closed_at: status === 'closed' ? '2026-10-12' : null,
        },
        lang: 'en',
        isSelected: status === 'overdue',
        statusLabel: status,
        canCollect: true,
        canMessage: true,
      })
    );
    assert.ok(!html.includes('loan-list-card-rail'), `${status} card must not render a rail element`);
    assert.ok(html.includes(`data-status="${status}"`), `${status} card missing data-status`);
    assert.ok(html.includes('loan-list-card-progress'), `${status} card missing progress bar`);
  }

  const css = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/styles/designSystem.css'), 'utf8');
  assert.ok(!css.includes('.loan-list-card-rail'), 'designSystem.css must not contain .loan-list-card-rail');
});
