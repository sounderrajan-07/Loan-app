/* Pure helpers for LoanListCard so status line, repaid percentage, and
   short locale dates can be unit-tested with node:test without jsdom. */
import { parseLocalDate } from './loanDetailDue.js';

export function formatShortDayMonth(value, lang = 'en') {
  const date = parseLocalDate(value);
  if (!date) return null;
  return new Intl.DateTimeFormat(lang === 'ta' ? 'ta-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

/* Derive repaid percentage from principal_paid / principal_amount (0..100).
   Returns null when principal_amount is missing or <= 0 so the caller hides
   the progress line instead of showing a fabricated 0%. */
export function getLoanRepaidPercent(loan) {
  const principal = Number(loan?.principal_amount);
  if (!Number.isFinite(principal) || principal <= 0) return null;
  const paidRaw = loan?.principal_paid;
  const paid = paidRaw != null && paidRaw !== '' && Number.isFinite(Number(paidRaw))
    ? Number(paidRaw)
    : Math.max(0, principal - Number(loan?.principal_outstanding ?? principal));
  if (!Number.isFinite(paid)) return null;
  return Math.max(0, Math.min(100, Math.round((paid / principal) * 100)));
}

/* Derive card status line metadata from fields already returned by GET /api/loans:
   - overdue: { kind: 'overdue', days } (days > 0 from next_due_date, else null)
   - active:  { kind: 'active', dateText } (day + short month from next_due_date)
   - closed:  { kind: 'closed', dateText } (day + short month from closed_at) */
export function getLoanCardStatusInfo(loan, lang = 'en', today = new Date()) {
  const status = String(loan?.status || 'active').toLowerCase();
  if (status === 'closed') {
    return {
      kind: 'closed',
      dateText: formatShortDayMonth(loan?.closed_at, lang),
    };
  }
  if (status === 'overdue') {
    const due = parseLocalDate(loan?.next_due_date);
    const todayLocal = parseLocalDate(
      `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    );
    const days = due && todayLocal ? Math.round((todayLocal - due) / 86400000) : 0;
    return {
      kind: 'overdue',
      days: days > 0 ? days : null,
    };
  }
  return {
    kind: 'active',
    dateText: formatShortDayMonth(loan?.next_due_date, lang),
  };
}
