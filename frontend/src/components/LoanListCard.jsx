import React from 'react';
import { MessageSquare, Phone } from 'lucide-react';
import { Button } from './ui/button';
import { Money } from './ui/primitives';
import { formatINR, formatLoanType, trFormat, trText } from '../i18n/translations';
import { getLoanCardStatusInfo, getLoanRepaidPercent } from './loanListCard.js';

export default function LoanListCard({
  loan,
  lang = 'en',
  isSelected = false,
  statusLabel,
  canCollect = false,
  canMessage = false,
  onSelect,
  onCollect,
  onMessage,
}) {
  const status = String(loan?.status || 'active').toLowerCase();
  const isClosed = status === 'closed';
  const isOverdue = status === 'overdue';
  const statusClass = isOverdue ? 'is-overdue' : isClosed ? 'is-closed' : 'is-active';

  const statusInfo = getLoanCardStatusInfo(loan, lang);
  let statusLineText = statusLabel || status;
  if (statusInfo.kind === 'overdue') {
    if (statusInfo.days === 1) {
      statusLineText = trText(lang, 'ui.loan_card_overdue_day');
    } else if (statusInfo.days && statusInfo.days > 1) {
      statusLineText = trFormat(lang, 'ui.loan_card_overdue_days_x', { days: statusInfo.days });
    }
  } else if (statusInfo.kind === 'closed') {
    statusLineText = statusInfo.dateText
      ? trFormat(lang, 'ui.loan_card_closed_x', { date: statusInfo.dateText })
      : (statusLabel || status);
  } else if (statusInfo.dateText) {
    statusLineText = trFormat(lang, 'ui.loan_card_next_emi_x', { date: statusInfo.dateText });
  }

  const rateVal = loan?.interest_rate;
  const rateText = rateVal != null && rateVal !== ''
    ? loan.rate_period === 'monthly'
      ? trFormat(lang, 'ui.loan_rate_per_month_x', { rate: String(Number.isNaN(Number(rateVal)) ? rateVal : Number(rateVal)) })
      : trFormat(lang, 'ui.loan_rate_per_year_x', { rate: String(Number.isNaN(Number(rateVal)) ? rateVal : Number(rateVal)) })
    : null;

  const emiText = loan?.emi_amount != null && Number(loan.emi_amount) > 0
    ? trFormat(lang, 'ui.loan_card_emi_x', { amount: formatINR(loan.emi_amount) })
    : null;

  const repaidPct = getLoanRepaidPercent(loan);
  const hasPhone = String(loan?.customer_phone || '').replace(/\D/g, '').length >= 6;
  const msgLabel = hasPhone
    ? trFormat(lang, 'ui.loan_card_message_x', { name: loan.customer_name || '' })
    : trText(lang, 'ui.loan_card_no_phone');
  const showCollect = !isClosed && canCollect;
  const showMessage = !isClosed && canMessage;
  const showActions = showCollect || showMessage;

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect?.(loan.id);
    }
  };

  return (
    <article
      className={`loan-card loan-list-card ${statusClass}${isSelected ? ' selected' : ''}`}
      data-status={status}
    >
      {/* Stretched focusable selection target: keeps action buttons as separate sibling tab stops */}
      <div
        role="button"
        tabIndex={0}
        aria-pressed={isSelected}
        aria-label={`${loan.customer_name || ''} ${loan.loan_number || ''} ${statusLineText}`}
        className="loan-list-card-hit"
        onClick={() => onSelect?.(loan.id)}
        onKeyDown={handleKeyDown}
      />

      <div className="loan-list-card-body">
        {/* Row 1: Borrower name (+ Tamil below) | Status line */}
        <div className="loan-list-card-row1">
          <div className="loan-list-card-identity">
            <span className="loan-list-card-name tamil-text">{loan.customer_name}</span>
            {loan.customer_tamil_name ? (
              <span className="loan-list-card-name-local tamil-text">{loan.customer_tamil_name}</span>
            ) : null}
          </div>
          <span className={`loan-list-card-status ${statusClass}`}>{statusLineText}</span>
        </div>

        {/* Row 2: Loan number + Phone (16px gap, no separators) */}
        <div className="loan-list-card-row2">
          <span className="loan-list-card-item loan-list-card-num tabular">{loan.loan_number}</span>
          {loan.customer_phone ? (
            <span className="loan-list-card-item loan-list-card-phone tabular">
              <Phone size={13} strokeWidth={1.75} fill="none" aria-hidden="true" />
              <span>{loan.customer_phone}</span>
            </span>
          ) : null}
        </div>

        {/* Row 3: Loan type, interest rate, EMI (plain muted 13px text, no chips/borders) */}
        <div className="loan-list-card-row3">
          {loan.loan_type ? (
            <span className="loan-list-card-item">{formatLoanType(loan.loan_type, lang)}</span>
          ) : null}
          {rateText ? <span className="loan-list-card-item tabular">{rateText}</span> : null}
          {emiText ? <span className="loan-list-card-item tabular">{emiText}</span> : null}
        </div>

        {/* Row 4: Total outstanding | Actions (absent when closed or read-only) */}
        <div className="loan-list-card-row4">
          <div className="loan-list-card-outstanding">
            <span className="loan-list-card-outstanding-label">{trText(lang, 'ui.total_outstanding')}</span>
            <Money
              amount={loan.total_outstanding}
              status={status}
              className={`loan-list-card-amount ${statusClass}`}
            />
          </div>
          {showActions ? (
            <div className="loan-list-card-actions">
              {showCollect ? (
                <Button
                  type="button"
                  variant={isOverdue ? 'default' : 'outline'}
                  className={`loan-list-card-collect${isOverdue ? ' is-filled' : ' is-outlined'}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCollect?.(loan.id);
                  }}
                >
                  {trText(lang, 'ui.collect')}
                </Button>
              ) : null}
              {showMessage ? (
                <button
                  type="button"
                  className="loan-list-card-msg"
                  disabled={!hasPhone}
                  aria-label={msgLabel}
                  title={msgLabel}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!hasPhone) return;
                    onMessage?.(loan.id);
                  }}
                >
                  <MessageSquare size={17} strokeWidth={1.75} fill="none" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* Footer: 3px repaid progress bar along the bottom edge */}
      {repaidPct !== null ? (
        <>
          <span className="sr-only">
            {trFormat(lang, 'ui.loan_card_percent_repaid_x', { percent: repaidPct })}
          </span>
          <div className="loan-list-card-progress" aria-hidden="true">
            <div className="loan-list-card-progress-fill" style={{ width: `${repaidPct}%` }} />
          </div>
        </>
      ) : null}
    </article>
  );
}
