import React, { useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { Button } from './ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Money } from './ui/primitives';
import { Calendar, IndianRupee, Lock, Phone } from './icons';
import { formatINR, formatLoanType, trFormat, trText } from '../i18n/translations';

/* Loan detail header: borrower-led title row, one muted meta line, optional
   locked-terms note, and a single-surface stats strip. Rendered inside the
   detail pane's own scroll container; the header stays sticky (see
   .loan-detail-sticky in designSystem.css) while tab content scrolls. */

function formatDisbursedDate(value, lang) {
  if (!value) return null;
  const raw = String(value);
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const date = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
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

function StatCell({ label, amount, sub, total = false, status, lang }) {
  return (
    <div className={`loan-stat${total ? ' loan-stat--total' : ''} is-${status || 'active'}`}>
      <div className="loan-stat-label">{label}</div>
      <Money amount={amount} className="loan-stat-value" />
      {sub ? <div className="loan-stat-sub">{sub}</div> : null}
    </div>
  );
}

export default function LoanDetailHeader({
  loan,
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

  const disbursedText = formatDisbursedDate(loan.disbursement_date, lang);

  /* Row 2 spreads edge-to-edge via space-between, which is clean on one
     line and on wrapped 2-item lines. But a wrapped non-last line with
     3+ items (e.g. Tamil at ~1440px: loan no + type + phone stretched
     over the full width, disbursed date orphaned below) reads broken,
     so fall back to natural flow exactly for that case. */
  const metaRef = useRef(null);
  const [metaNatural, setMetaNatural] = useState(false);
  useEffect(() => {
    const el = metaRef.current;
    if (!el) return undefined;
    const measure = () => {
      const items = [...el.children].map((c) => c.getBoundingClientRect().top);
      const lines = [];
      for (const top of items) {
        const line = lines.find((l) => Math.abs(l[0] - top) < 3);
        if (line) line.push(top);
        else lines.push([top]);
      }
      setMetaNatural(lines.length > 1 && lines.slice(0, -1).some((l) => l.length >= 3));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [loan.loan_number, loan.loan_type, loan.customer_phone, disbursedText, lang]);

  const metaItems = [
    <span key="no" className="loan-detail-meta-num tabular">{loan.loan_number}</span>,
    loan.loan_type ? <span key="type">{formatLoanType(loan.loan_type, lang)}</span> : null,
    loan.customer_phone ? (
      <span key="ph" className="loan-detail-meta-item">
        <Phone size={12} aria-hidden="true" />
        <span className="tabular">{loan.customer_phone}</span>
      </span>
    ) : null,
    disbursedText ? (
      <span key="dt" className="loan-detail-meta-item">
        <Calendar size={12} aria-hidden="true" />
        {trFormat(lang, 'ui.loan_disbursed_on_x', { date: disbursedText })}
      </span>
    ) : null,
  ].filter(Boolean);

  const showActions = showRecordPayment || showRemind || editActionLabel;

  return (
    <header className="loan-detail-sticky">
      {/* Row 1: borrower name + status ... actions */}
      <div className="loan-detail-row1">
        <div className="loan-detail-heading">
          <div className="loan-detail-title-row">
            <h2 className={`loan-detail-title${taCls}`}>{loan.customer_name}</h2>
            <span className={`loan-detail-status is-${loan.status}`}>
              <span className="loan-detail-status-dot" aria-hidden="true" />
              {statusLabel}
            </span>
          </div>
          {loan.customer_tamil_name ? (
            <div className="loan-detail-title-local tamil-text">{loan.customer_tamil_name}</div>
          ) : null}
        </div>

        {showActions ? (
          <div className="loan-detail-actions">
            {showRecordPayment ? (
              <Button
                type="button"
                className="btn btn-primary loan-detail-primary"
                onClick={onRecordPayment}
              >
                <IndianRupee size={15} aria-hidden="true" />
                {trText(lang, 'actions.recordPayment')}
              </Button>
            ) : null}
            {showRemind ? (
              <Button type="button" className="btn btn-secondary" onClick={onRemind}>
                {trText(lang, 'ui.remind')}
              </Button>
            ) : null}
            {editActionLabel ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon loan-detail-overflow-btn"
                    aria-label={trText(lang, 'ui.loan_more_actions')}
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

      {/* Row 2: one muted meta line, spread edge-to-edge (first item flush
          left, last flush right, equal gaps between). No dot separators:
          in the wide distributed gaps they would float mid-gap and break
          the even rhythm; spacing alone groups the fields. */}
      <div
        ref={metaRef}
        className={`loan-detail-meta${metaNatural ? ' is-natural' : ''}${taCls}`}
        aria-label={loan.loan_number}
      >
        {metaItems}
      </div>

      {/* Row 3: locked terms — plain muted text, not a button */}
      {termsLocked ? (
        <span
          className="loan-detail-locked"
          tabIndex={0}
          title={trText(lang, 'ui.loan_terms_locked_hint')}
          aria-label={`${trText(lang, 'ui.approved_terms_are_locked_2')}. ${trText(lang, 'ui.loan_terms_locked_hint')}`}
        >
          <Lock size={12} aria-hidden="true" />
          {trText(lang, 'ui.approved_terms_are_locked_2')}
        </span>
      ) : null}

      {/* Stats strip: one surface, three cells */}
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
          lang={lang}
        />
      </dl>
    </header>
  );
}
