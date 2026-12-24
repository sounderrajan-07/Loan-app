import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatShortDayMonth,
  getLoanCardStatusInfo,
  getLoanRepaidPercent,
} from '../src/components/loanListCard.js';
import { translations } from '../src/i18n/translations.js';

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
