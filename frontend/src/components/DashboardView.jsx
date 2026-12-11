import React from 'react';
import {
  IndianRupee,
  AlertTriangle,
  CheckCircle2,
  Users,
  MessageSquare,
  CalendarClock,
  ArrowUpRight,
} from 'lucide-react';
import { formatINR, translations } from '../i18n/translations';

export default function DashboardView({
  data,
  lang,
  onOpenQuickReminder,
  onNavigate,
  onOpenRecordPayment,
  onOpenCreateLoan,
}) {
  const t = translations[lang];
  if (!data) {
    return <div className="card">Loading portfolio summary...</div>;
  }

  const { kpis, upcoming_dues, recent_payments, pending_promises } = data;

  return (
    <div className="grid-12">
      {/* Top Action Banner */}
      <div className="col-12" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>
            {lang === 'ta' ? 'கடன் செயல்பாட்டு முகப்பு' : 'Portfolio Overview'}
          </h1>
          <p className="muted tamil-text" style={{ margin: '4px 0 0', fontSize: 13 }}>
            {lang === 'ta'
              ? 'அசல், வட்டி மற்றும் மொத்த நிலுவை விவரங்கள் துல்லியமாக காட்டப்பட்டுள்ளன.'
              : 'Real-time Principal, Interest & Total Outstanding across all active accounts.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={onOpenRecordPayment}>
            <IndianRupee size={16} />
            {t.actions.recordPayment}
          </button>
          <button className="btn btn-primary" onClick={onOpenCreateLoan}>
            + {t.actions.createLoan}
          </button>
        </div>
      </div>

      {/* KPI Row - Strictly distinguishing Principal, Interest, and Total Outstanding */}
      <div className="col-3 card">
        <div className="muted" style={{ fontSize: 12, fontWeight: 600 }}>{t.kpis.totalOutstanding}</div>
        <div className="tabular" style={{ fontSize: 28, fontWeight: 700, margin: '8px 0 10px', color: 'var(--navy)' }}>
          {formatINR(kpis.total_outstanding)}
        </div>
        <div className="split-row">
          <div className="split-item">
            <span className="split-label">{lang === 'ta' ? 'அசல்' : 'Principal'}</span>
            <span className="split-value tabular" style={{ fontSize: 13, color: 'var(--primary)' }}>
              {formatINR(kpis.principal_outstanding)}
            </span>
          </div>
          <div className="split-item">
            <span className="split-label">{lang === 'ta' ? 'வட்டி' : 'Interest'}</span>
            <span className="split-value tabular" style={{ fontSize: 13, color: 'var(--warning)' }}>
              {formatINR(kpis.interest_outstanding)}
            </span>
          </div>
        </div>
      </div>

      <div className="col-3 card">
        <div className="muted" style={{ fontSize: 12, fontWeight: 600 }}>{t.kpis.totalCollected}</div>
        <div className="tabular" style={{ fontSize: 28, fontWeight: 700, margin: '8px 0 10px', color: 'var(--success)' }}>
          {formatINR(kpis.total_collected)}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--on-success-tint)' }}>
          <CheckCircle2 size={14} />
          <span>{kpis.closed_loans} {lang === 'ta' ? 'கடன்கள் முழுமையாக முடிந்தன' : 'loans fully closed'}</span>
        </div>
      </div>

      <div className="col-3 card">
        <div className="muted" style={{ fontSize: 12, fontWeight: 600 }}>{t.kpis.overdueAmount}</div>
        <div className="tabular" style={{ fontSize: 28, fontWeight: 700, margin: '8px 0 10px', color: 'var(--danger)' }}>
          {formatINR(kpis.overdue_amount)}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--on-danger-tint)' }}>
          <AlertTriangle size={14} />
          <span>
            {kpis.overdue_loans} {lang === 'ta' ? 'கணக்குகள் நிலுவையில்' : 'overdue accounts'} ({kpis.overdue_installments} EMIs)
          </span>
        </div>
      </div>

      <div className="col-3 card">
        <div className="muted" style={{ fontSize: 12, fontWeight: 600 }}>{t.kpis.activeLoans} / {t.kpis.customers}</div>
        <div className="tabular" style={{ fontSize: 28, fontWeight: 700, margin: '8px 0 10px' }}>
          {kpis.active_loans + kpis.overdue_loans} <span className="muted" style={{ fontSize: 16, fontWeight: 500 }}>/ {kpis.total_customers}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--on-surface-muted)' }}>
          <Users size={14} />
          <span>{kpis.kyc_verified_count} {lang === 'ta' ? 'KYC சரிபார்க்கப்பட்டது' : 'KYC verified borrowers'}</span>
        </div>
      </div>

      {/* Upcoming & Overdue Installments with 1-Click Bilingual Reminder */}
      <div className="col-8 card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              {lang === 'ta' ? 'நிலுவை & வரவிருக்கும் தவணைகள்' : 'Actionable Dues & Overdue Queue'}
            </h3>
            <div className="muted" style={{ fontSize: 12 }}>
              {lang === 'ta' ? 'வாடிக்கையாளருக்கு உடனடி தமிழ்/ஆங்கில நினைவூட்டல் அனுப்பவும்' : 'Send instant English/Tamil WhatsApp reminders directly from the queue'}
            </div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('loans')}>
            {lang === 'ta' ? 'அனைத்து கடன்கள்' : 'View All Loans'} <ArrowUpRight size={14} />
          </button>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{lang === 'ta' ? 'கடன் / வாடிக்கையாளர்' : 'Loan / Borrower'}</th>
                <th>{lang === 'ta' ? 'தேதி' : 'Due Date'}</th>
                <th>{lang === 'ta' ? 'அசல் + வட்டி' : 'Principal + Interest'}</th>
                <th>{lang === 'ta' ? 'நிலை' : 'Status'}</th>
                <th>{lang === 'ta' ? 'தொடர்பு' : 'Action'}</th>
              </tr>
            </thead>
            <tbody>
              {upcoming_dues.map((d) => (
                <tr key={d.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{d.loan_number}</div>
                    <div className="muted tamil-text" style={{ fontSize: 12 }}>
                      {lang === 'ta' && d.tamil_name ? d.tamil_name : d.full_name}
                    </div>
                  </td>
                  <td className="tabular">{String(d.due_date).slice(0, 10)}</td>
                  <td>
                    <div className="tabular" style={{ fontWeight: 700 }}>{formatINR(d.total_due)}</div>
                    <div className="muted tabular" style={{ fontSize: 11 }}>
                      P: {formatINR(d.principal_due)} | I: {formatINR(d.interest_due)}
                    </div>
                  </td>
                  <td>
                    <span className={`badge badge-dot badge-${d.status}`}>
                      {t.status[d.status] || d.status}
                    </span>
                  </td>
                  <td>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => onOpenQuickReminder(d.loan_id, d.status === 'overdue' ? 'firm' : 'polite')}
                    >
                      <MessageSquare size={14} />
                      {t.actions.sendReminder}
                    </button>
                  </td>
                </tr>
              ))}
              {upcoming_dues.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 24 }}>
                    All installments are up to date!
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Right Column: Promise-to-Pay Follow-ups + Recent Payments */}
      <div className="col-4" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="card">
          <div className="card-header">
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CalendarClock size={18} color="var(--primary)" />
              {lang === 'ta' ? 'பணம் செலுத்தும் வாக்குறுதிகள்' : 'Promise-to-Pay Follow-ups'}
            </h3>
            <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('communications')}>
              Hub
            </button>
          </div>
          {pending_promises.length === 0 ? (
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>No pending payment promises.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {pending_promises.map((p) => (
                <div
                  key={p.id}
                  style={{
                    padding: 12,
                    borderRadius: 'var(--radius)',
                    background: 'var(--warning-tint)',
                    border: '1px solid rgba(157, 109, 40, 0.2)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, fontSize: 13 }}>
                    <span className="tamil-text">{lang === 'ta' && p.tamil_name ? p.tamil_name : p.full_name}</span>
                    <span className="tabular">{formatINR(p.promised_amount)}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--on-warning-tint)', marginTop: 4 }}>
                    {p.loan_number} • Due {String(p.promised_date).slice(0, 10)}
                  </div>
                  {p.notes && (
                    <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{p.notes}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">{lang === 'ta' ? 'சமீபத்திய வசூல்' : 'Recent Collections'}</h3>
            <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('payments')}>
              All
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {recent_payments.map((pay) => (
              <div
                key={pay.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingBottom: 10,
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{pay.full_name}</div>
                  <div className="muted" style={{ fontSize: 11 }}>
                    {pay.receipt_number} • {pay.payment_mode} • {String(pay.payment_date).slice(0, 10)}
                  </div>
                </div>
                <div className="tabular" style={{ fontWeight: 700, color: 'var(--success)' }}>
                  +{formatINR(pay.amount)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
