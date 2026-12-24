import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatBadgeCount, getBottomNavSlots, groupMoreItems } from '../src/lib/mobileNav.js';
import { translations } from '../src/i18n/translations.js';

const item = (id) => ({ id, label: id });

test('badge variants: hidden at 0, exact to 9, 9+ above', () => {
  assert.equal(formatBadgeCount(0), null);
  assert.equal(formatBadgeCount(-2), null);
  assert.equal(formatBadgeCount(NaN), null);
  assert.equal(formatBadgeCount(null), null);
  assert.equal(formatBadgeCount(3), '3');
  assert.equal(formatBadgeCount(9), '9');
  assert.equal(formatBadgeCount(10), '9+');
  assert.equal(formatBadgeCount(25), '9+');
});

test('slot selection: first four + More only when more than five visible', () => {
  const five = ['a', 'b', 'c', 'd', 'e'].map(item);
  const six = [...five, item('f')];
  assert.deepEqual(getBottomNavSlots(five), { slots: five, moreItems: [], showMore: false });
  assert.deepEqual(getBottomNavSlots(six).slots.map((i) => i.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(getBottomNavSlots(six).moreItems.map((i) => i.id), ['e', 'f']);
  assert.equal(getBottomNavSlots(six).showMore, true);
  assert.deepEqual(getBottomNavSlots([]), { slots: [], moreItems: [], showMore: false });
  assert.deepEqual(getBottomNavSlots(null), { slots: [], moreItems: [], showMore: false });
});

test('role-like filtering happens before slot selection (auditor shape)', () => {
  // Auditor allowlist in App.jsx: dashboard, customers, loans, payments,
  // cashbook, reports, audit — seven visible items.
  const visible = ['dashboard', 'customers', 'loans', 'payments', 'cashbook', 'reports', 'audit'].map(item);
  const { slots, moreItems, showMore } = getBottomNavSlots(visible);
  assert.deepEqual(slots.map((i) => i.id), ['dashboard', 'customers', 'loans', 'payments']);
  assert.deepEqual(moreItems.map((i) => i.id), ['cashbook', 'reports', 'audit']);
  assert.equal(showMore, true);
});

test('More grouping keeps sidebar section order and drops empty groups', () => {
  const groups = [
    { label: 'OPERATIONS', items: ['dashboard', 'customers', 'loans', 'payments', 'cashbook'].map(item) },
    { label: 'GOVERNANCE', items: ['reports', 'branches', 'settings'].map(item) },
  ];
  const more = ['cashbook', 'reports', 'settings'].map(item);
  const result = groupMoreItems(groups, more);
  assert.deepEqual(result.map((g) => g.label), ['OPERATIONS', 'GOVERNANCE']);
  assert.deepEqual(result[0].items.map((i) => i.id), ['cashbook']);
  assert.deepEqual(result[1].items.map((i) => i.id), ['reports', 'settings']);
  assert.deepEqual(groupMoreItems(groups, []), []);
});

test('mobile welcome + badge-count i18n keys exist in EN and Tamil', () => {
  for (const key of ['mobile_welcome', 'mobile_notifications_count']) {
    assert.ok(translations.en.ui[key], `en ${key}`);
    assert.ok(translations.ta.ui[key], `ta ${key}`);
  }
  assert.match(translations.en.ui.mobile_welcome, /\{name\}/);
});

test('no hamburger/menu button in the mobile top bar markup', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const mobileBarStart = app.indexOf('topbar--mobile');
  assert.ok(mobileBarStart > 0, 'mobile top bar exists');
  const mobileBar = app.slice(mobileBarStart, app.indexOf('</header>', mobileBarStart));
  assert.doesNotMatch(mobileBar, /<Menu[\s]/);
  assert.match(mobileBar, /mobile-topbar-title/);
});
