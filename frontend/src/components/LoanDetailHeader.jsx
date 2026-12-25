import React, { useEffect, useRef, useState } from 'react';
import { Calendar, Check, Copy, Lock, MoreHorizontal, Phone } from 'lucide-react';
import { Button } from './ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Money } from './ui/primitives';
import { formatINR, formatLoanType, trFormat, trText } from '../i18n/translations';
import { getLoanDueLine, parseLocalDate } from './loanDetailDue';

/* Loan detail header: borrower-led title row, one muted meta list, the
   time-critical due line, and a single-surface stats strip. Layout follows
   the detail pane width via container queries (the pane carries the
   @container class), not the viewport. Only the identity block is sticky
   inside the pane's scroll
   container (see .loan-detail-sticky in designSystem.css); the stats strip
   renders below it so the sticky height stays well under 200px at every
   width, including when the stats stack vertically. */

export function formatLoanDate(value, lang) {
  const date = parseLocalDate(value);
  if (!date) return null;
  return new Intl.DateTimeFormat(lang === 'ta' ? 'ta-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function rateLabel(rate) {
  const n = Number(rate);
  return Number.isNaN(n) ? String(rate) : String(n);
}

function StatCell({ label, amount, sub, total = false, status, statusLabel, lang }) {
  return (
    <div className={`loan-stat${total ? ' loan-stat--total' : ''} is-${status || 'active'}`}>
      <dt className="loan-stat-label">{label}</dt>
      <dd className="loan-stat-value">
        <Money amount={amount} status={total ? status : undefined} />
        {total && statusLabel ? <span className="sr-only"> ({statusLabel})</span> : null}
      </dd>
      {sub ? <dd className="loan-stat-sub">{sub}</dd> : null}
    </div>
  );
}

export default function LoanDetailHeader({
  loan,
  schedule,
  lang,
  statusLabel,
  termsLocked,
  showRecordPayment,
  showRemind,
  editActionLabel,
  onRecordPayment,
  onRemind,
  onEdit,
}) {
  const isTa = lang === 'ta';
  const taCls = isTa ? ' tamil-text' : '';
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(null);

  useEffect(() => () => {
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
  }, []);

  const handleCopyLoanNumber = async () => {
    try {
      await navigator.clipboard.writeText(String(loan.loan_number || ''));
    } catch {
      return;
    }
    setCopied(true);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1500);
  };

  const repaid = Number(loan.principal_paid);
  const repaidAmt = Number.isNaN(repaid)
    ? Number(loan.principal_amount) - Number(loan.principal_outstanding)
    : repaid;
  const principalSub =
    repaidAmt > 0
      ? trFormat(lang, 'ui.loan_of_disbursed_x', { amount: formatINR(loan.principal_amount) })
      : trText(lang, 'ui.loan_nothing_repaid_yet');

  const rateText =
    loan.interest_rate != null && loan.interest_rate !== ''
      ? loan.rate_period === 'monthly'
        ? trFormat(lang, 'ui.loan_rate_per_month_x', { rate: rateLabel(loan.interest_rate) })
        : trFormat(lang, 'ui.loan_rate_per_year_x', { rate: rateLabel(loan.interest_rate) })
      : null;

  const emiSub =
    loan.emi_amount != null && Number(loan.emi_amount) > 0
      ? trFormat(lang, 'ui.loan_emi_per_month_x', { amount: formatINR(loan.emi_amount) })
      : null;

  const disbursedText = formatLoanDate(loan.disbursement_date, lang);
  const phoneHref = loan.customer_phone
    ? `tel:${String(loan.customer_phone).replace(/[\s()-]/g, '')}`
    : null;

  /* Time-critical Row C computed client-side from the schedule already
     fetched; closed loans (or no unpaid row) render no Row C. */
  const dueLine = getLoanDueLine(schedule, loan.status);
  const dueIsOverdue = dueLine?.kind === 'overdue';
  const dueIsNext = dueLine?.kind === 'next';
  const overdueText = dueIsOverdue
    ? dueLine.days === 1
      ? trText(lang, 'ui.loan_overdue_by_day')
      : trFormat(lang, 'ui.loan_overdue_by_days_x', { days: dueLine.days })
    : null;
  const nextEmiValueText = dueIsNext
    ? trFormat(lang, 'ui.loan_next_emi_value_x_on_date', {
        amount: dueLine.amount != null ? formatINR(dueLine.amount) : '—',
        date: formatLoanDate(dueLine.date, lang) || '',
      })
    : null;

  /* The status badge sits inside the heading, bound to the last word of the
     borrower's name, so it can never be orphaned on a line of its own. */
  const nameWords = String(loan.customer_name || '').trim().split(/\s+/).filter(Boolean);
  const statusBadge = (
    <span className={`loan-detail-status is-${loan.status}`}>
      <span className="loan-detail-status-dot" aria-hidden="true" />
      {statusLabel}
    </span>
  );
  const titleContent =
    nameWords.length > 1 ? (
      <>
        {nameWords.slice(0, -1).join(' ')}{' '}
        <span className="loan-detail-title-last">
          {nameWords[nameWords.length - 1]}{statusBadge}
        </span>
      </>
    ) : (
      <>
        {loan.customer_name}
        {statusBadge}
      </>
    );

  const copyLabel = trText(lang, 'ui.loan_copy_loan_number');
  const showActions = showRecordPayment || showRemind || editActionLabel;

  return (
    <>
      <header className="loan-detail-sticky">
        <div className="loan-detail-grid">
          {/* Identity: name + inline status, then the Tamil name in muted text */}
          <div className="loan-detail-heading">
            <h2 className={`loan-detail-title${taCls}`}>
              {titleContent}
            </h2>
            {loan.customer_tamil_name ? (
              <div className="loan-detail-title-local tamil-text">{loan.customer_tamil_name}</div>
            ) : null}
          </div>

          {/* Meta area: exactly three rows (A, B, C), spacing only, no separators */}
          <div className={`loan-detail-meta-area${taCls}`}>
            {/* Row A: loan number + copy button, then loan type (no other icons) */}
            <ul className="loan-detail-meta-row loan-detail-meta-row-a">
              <li className="loan-detail-meta-item loan-detail-meta-num">
                <span className="tabular">{loan.loan_number}</span>
                <button
                  type="button"
                  className="loan-detail-copy-btn"
                  onClick={handleCopyLoanNumber}
                  aria-label={copyLabel}
                  title={copyLabel}
                >
                  {copied ? (
                    <Check size={14} strokeWidth={1.75} fill="none" aria-hidden="true" />
                  ) : (
                    <Copy size={14} strokeWidth={1.75} fill="none" aria-hidden="true" />
                  )}
                </button>
                <span className="sr-only" role="status" aria-live="polite">
                  {copied ? trText(lang, 'ui.loan_copied') : ''}
                </span>
              </li>
              {loan.loan_type ? (
                <li className="loan-detail-meta-item">{formatLoanType(loan.loan_type, lang)}</li>
              ) : null}
            </ul>

            {/* Row B: phone (tel:), disbursed date, terms locked — every item has a 14px muted icon */}
            {(phoneHref || disbursedText || termsLocked) ? (
              <ul className="loan-detail-meta-row loan-detail-meta-row-b">
                {phoneHref ? (
                  <li className="loan-detail-meta-item">
                    <Phone size={14} strokeWidth={1.75} fill="none" className="loan-detail-meta-icon" aria-hidden="true" />
                    <a className="loan-detail-phone tabular" href={phoneHref}>
                      {loan.customer_phone}
                    </a>
                  </li>
                ) : null}
                {disbursedText ? (
                  <li className="loan-detail-meta-item">
                    <Calendar size={14} strokeWidth={1.75} fill="none" className="loan-detail-meta-icon" aria-hidden="true" />
                    <span>{trFormat(lang, 'ui.loan_disbursed_on_x', { date: disbursedText })}</span>
                  </li>
                ) : null}
                {termsLocked ? (
                  <li className="loan-detail-meta-item">
                    <span
                      className="loan-detail-locked"
                      tabIndex={0}
                      title={trText(lang, 'ui.loan_terms_locked_hint')}
                      aria-label={`${trText(lang, 'ui.loan_terms_locked_short')}. ${trText(lang, 'ui.loan_terms_locked_hint')}`}
                    >
                      <Lock size={14} strokeWidth={1.75} fill="none" className="loan-detail-meta-icon" aria-hidden="true" />
                      <span>{trText(lang, 'ui.loan_terms_locked_short')}</span>
                    </span>
                  </li>
                ) : null}
              </ul>
            ) : null}

            {/* Row C: time-critical due line (absent on closed loans) */}
            {dueIsOverdue ? (
              <p className="loan-detail-dueline is-overdue">{overdueText}</p>
            ) : dueIsNext ? (
              <p className="loan-detail-dueline">
                <span className="loan-detail-dueline-label">{trText(lang, 'ui.loan_next_emi_label')}</span>
                <span className="loan-detail-dueline-value tabular">{nextEmiValueText}</span>
              </p>
            ) : null}
          </div>

          {/* Actions render only when permitted — absent from the DOM (and
              leaving no gap) for read-only roles. */}
          {showActions ? (
            <div className="loan-detail-actions">
              {showRecordPayment ? (
                <Button
                  type="button"
                  variant="default"
                  className="loan-detail-primary"
                  onClick={onRecordPayment}
                >
                  {trText(lang, 'ui.loan_record_payment')}
                </Button>
              ) : null}
              {showRemind ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="loan-detail-secondary"
                  onClick={onRemind}
                >
                  {trText(lang, 'ui.remind')}
                </Button>
              ) : null}
              {editActionLabel ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    {/* Plain button trigger: Radix keyboard handling (Enter/
                        Space to open, Esc to refocus) does not survive the
                        motion.button rendered by shadcn Button here. */}
                    <button
                      type="button"
                      className="loan-detail-overflow-btn"
                      aria-label={trText(lang, 'ui.loan_more_actions')}
                      title={trText(lang, 'ui.loan_more_actions')}
                    >
                      <MoreHorizontal size={20} aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="dropdown-menu" align="end" sideOffset={6}>
                    <DropdownMenuItem onSelect={onEdit}>{editActionLabel}</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      {/* Stats strip: one surface, three cells with dl/dt/dd semantics */}
      <dl className="loan-stats">
        <StatCell
          label={trText(lang, 'ui.principal_outstanding')}
          amount={loan.principal_outstanding}
          sub={principalSub}
          status={loan.status}
          lang={lang}
        />
        <StatCell
          label={trText(lang, 'ui.interest_outstanding')}
          amount={loan.interest_outstanding}
          sub={rateText}
          status={loan.status}
          lang={lang}
        />
        <StatCell
          label={trText(lang, 'ui.total_outstanding')}
          amount={loan.total_outstanding}
          sub={emiSub}
          total
          status={loan.status}
          statusLabel={statusLabel}
          lang={lang}
        />
      </dl>
    </>
  );
}
