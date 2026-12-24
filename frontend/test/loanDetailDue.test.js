import test from 'node:test';
import assert from 'node:assert/strict';
import { getLoanDueLine, parseLocalDate } from '../src/components/loanDetailDue.js';
import { translations } from '../src/i18n/translations.js';

const TODAY = new Date(2026, 11, 23); // 23 Dec 2026, local

test('getLoanDueLine: closed loan never shows a due line', () => {
  const schedule = [{ due_date: '2026-12-01', total_due: 5000, status: 'pending' }];
  assert.equal(getLoanDueLine(schedule, 'closed', TODAY), null);
});

test('getLoanDueLine: earliest unpaid past-due row reports overdue days', () => {
  const schedule = [
    { due_date: '2026-12-20', total_due: 5123, status: 'pending' },
    { due_date: '2026-12-10', total_due: 5123, status: 'overdue' },
    { due_date: '2026-11-10', total_due: 5123, status: 'paid' },
  ];
  const line = getLoanDueLine(schedule, 'overdue', TODAY);
  assert.equal(line.kind, 'overdue');
  assert.equal(line.days, 13);
  assert.equal(line.amount, 5123);
});

test('getLoanDueLine: one day overdue', () => {
  const line = getLoanDueLine(
    [{ due_date: '2026-12-22', total_due: 1000, status: 'pending' }],
    'active',
    TODAY
  );
  assert.equal(line.kind, 'overdue');
  assert.equal(line.days, 1);
});

test('getLoanDueLine: future row is the next EMI, amount from total_due', () => {
  const schedule = [
    { due_date: '2027-01-10', total_due: 6000, status: 'pending' },
    { due_date: '2026-12-10', total_due: 6000, status: 'paid' },
  ];
  const line = getLoanDueLine(schedule, 'active', TODAY);
  assert.equal(line.kind, 'next');
  assert.equal(line.amount, 6000);
  assert.equal(line.date.getTime(), parseLocalDate('2027-01-10').getTime());
});

test('getLoanDueLine: due today counts as next, not overdue', () => {
  const line = getLoanDueLine(
    [{ due_date: '2026-12-23', total_due: 2500, status: 'pending' }],
    'active',
    TODAY
  );
  assert.equal(line.kind, 'next');
});

test('getLoanDueLine: nothing unpaid or no schedule yields null', () => {
  assert.equal(getLoanDueLine([], 'active', TODAY), null);
  assert.equal(getLoanDueLine(undefined, 'active', TODAY), null);
  assert.equal(
    getLoanDueLine([{ due_date: '2026-12-01', total_due: 100, status: 'paid' }], 'active', TODAY),
    null
  );
});

test('loan header strings exist in English and Tamil', () => {
  const keys = [
    'loan_record_payment',
    'loan_copy_loan_number',
    'loan_copied',
    'loan_terms_locked_short',
    'loan_overdue_by_days_x',
    'loan_overdue_by_day',
    'loan_next_emi_x_on_date',
    'loan_next_emi_label',
    'loan_next_emi_value_x_on_date',
  ];
  for (const key of keys) {
    assert.ok(translations.en.ui[key], `en.ui.${key} missing`);
    assert.ok(translations.ta.ui[key], `ta.ui.${key} missing`);
    for (const sep of ['·', '|', '•']) {
      assert.ok(!translations.en.ui[key].includes(sep), `en.ui.${key} contains separator ${sep}`);
      assert.ok(!translations.ta.ui[key].includes(sep), `ta.ui.${key} contains separator ${sep}`);
    }
  }
  // Sentence case for the primary action in the header.
  assert.equal(translations.en.ui.loan_record_payment, 'Record payment');
  assert.equal(translations.en.ui.loan_next_emi_label, 'Next EMI');
  assert.match(translations.en.ui.loan_next_emi_value_x_on_date, /\{amount\}.*\{date\}|\{date\}.*\{amount\}/);
  assert.match(translations.ta.ui.loan_next_emi_value_x_on_date, /\{amount\}.*\{date\}|\{date\}.*\{amount\}/);
  assert.match(translations.en.ui.loan_next_emi_x_on_date, /\{amount\}.*\{date\}|\{date\}.*\{amount\}/);
  assert.match(translations.ta.ui.loan_overdue_by_days_x, /\{days\}/);
});
