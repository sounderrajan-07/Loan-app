/* Pure helpers for the loan detail header's time-critical line.
   Kept free of JSX/DOM so the logic can be unit-tested with node:test.
   Schedule rows come from the existing detail API (no API change):
   { due_date, total_due, principal_due, interest_due, status }. */

const PAID_STATUSES = new Set(['paid', 'fulfilled', 'completed']);

/* Parse "YYYY-MM-DD..." (or any Date-parseable value) as a local date at
   midnight, so day differences never shift across timezones. */
export function parseLocalDate(value) {
  if (!value) return null;
  const raw = String(value);
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const date = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    : new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function rowAmount(row) {
  for (const key of ['total_due', 'total_emi', 'emi_amount']) {
    if (row[key] != null && row[key] !== '' && !Number.isNaN(Number(row[key]))) {
      return Number(row[key]);
    }
  }
  const principal = Number(row.principal_due);
  const interest = Number(row.interest_due);
  if (!Number.isNaN(principal) && !Number.isNaN(interest)) return principal + interest;
  return null;
}

function isUnpaid(row) {
  if (PAID_STATUSES.has(String(row.status || '').toLowerCase())) return false;
  const amount = rowAmount(row);
  // A zero-amount row carries nothing to collect even if its status lags.
  if (amount != null && amount <= 0 && row.total_due != null) return false;
  return true;
}

/* Earliest unpaid schedule row relative to `today` (local date):
   - { kind: 'overdue', days, date, amount } when that row is past due
   - { kind: 'next', date, amount } when it is due today or later
   - null for closed loans or when nothing unpaid remains. */
export function getLoanDueLine(schedule, loanStatus, today = new Date()) {
  if (String(loanStatus || '').toLowerCase() === 'closed') return null;
  if (!Array.isArray(schedule) || schedule.length === 0) return null;

  const todayDate = parseLocalDate(
    `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  );
  if (!todayDate) return null;

  const unpaid = schedule
    .filter(isUnpaid)
    .map((row) => ({ row, date: parseLocalDate(row.due_date) }))
    .filter((entry) => entry.date)
    .sort((a, b) => a.date - b.date);

  const earliest = unpaid[0];
  if (!earliest) return null;

  const amount = rowAmount(earliest.row);
  const diffDays = Math.round((todayDate - earliest.date) / 86400000);
  if (diffDays > 0) {
    return { kind: 'overdue', days: diffDays, date: earliest.date, amount };
  }
  return { kind: 'next', date: earliest.date, amount };
}
