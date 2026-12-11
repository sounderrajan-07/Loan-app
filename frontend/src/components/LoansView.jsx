import React, { useState, useEffect } from 'react';
import { Search, Plus, Eye, IndianRupee, MessageSquare, X } from 'lucide-react';
import { apiFetch } from '../api/client';
import { formatINR, translations } from '../i18n/translations';

export default function LoansView({
  lang,
  onOpenCreateLoan,
  onOpenRecordPayment,
  onOpenQuickReminder,
  refreshKey,
}) {
  const t = translations[lang];
  const [loans, setLoans] = useState([]);
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedLoanDetail, setSelectedLoanDetail] = useState(null);

  useEffect(() => {
    loadLoans();
  }, [status, refreshKey]);

  async function loadLoans(customSearch = search) {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (status !== 'all') qs.set('status', status);
      if (customSearch) qs.set('search', customSearch);
      const data = await apiFetch(`/loans?${qs.toString()}`);
      setLoans(data);
    } finally {
      setLoading(false);
    }
  }

  async function openDetail(id) {
    const data = await apiFetch(`/loans/${id}`);
    setSelectedLoanDetail(data);
  }

  return (
    <div className="grid-12">
      <div className="col-12" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>{t.nav.loans}</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
            {lang === 'ta'
              ? 'அனைத்து கடன் கணக்குகள், வட்டி விகிதங்கள் மற்றும் தவணை அட்டவணை.'
              : 'Manage active, overdue, and closed loans with separated Principal & Interest tracking.'}
          </p>
        </div>
        <button className="btn btn-primary" onClick={onOpenCreateLoan}>
          <Plus size={16} />
          {t.actions.createLoan}
        </button>
      </div>

      {/* Filters */}
      <div className="col-12 card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {['all', 'active', 'overdue', 'closed'].map((st) => (
            <button
              key={st}
              className={`btn btn-sm ${status === st ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setStatus(st)}
            >
              {st === 'all' ? (lang === 'ta' ? 'அனைத்தும்' : 'All Loans') : t.status[st] || st}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadLoans(search);
          }}
          style={{ display: 'flex', gap: 8, minWidth: 280 }}
        >
          <div style={{ position: 'relative', flex: 1 }}>
            <Search size={16} style={{ position: 'absolute', left: 12, top: 14, color: 'var(--on-surface-muted)' }} />
            <input
              className="input"
              style={{ paddingLeft: 36 }}
              placeholder={lang === 'ta' ? 'கடன் எண் / பெயர் தேடுக...' : 'Search loan #, borrower, phone...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button className="btn btn-secondary" type="submit">Search</button>
        </form>
      </div>

      {/* Table */}
      <div className="col-12 card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Loan #</th>
                <th>{lang === 'ta' ? 'வாடிக்கையாளர்' : 'Borrower'}</th>
                <th>{lang === 'ta' ? 'வட்டி விகிதம்' : 'Rate & Type'}</th>
                <th>{lang === 'ta' ? 'அசல் நிலுவை' : 'Principal Out.'}</th>
                <th>{lang === 'ta' ? 'வட்டி நிலுவை' : 'Interest Out.'}</th>
                <th>{lang === 'ta' ? 'மொத்த நிலுவை' : 'Total Out.'}</th>
                <th>{lang === 'ta' ? 'நிலை' : 'Status'}</th>
                <th>{lang === 'ta' ? 'செயல்கள்' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: 28 }}>Loading loans...</td></tr>
              ) : loans.length === 0 ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: 28 }} className="muted">No loans match the filter.</td></tr>
              ) : (
                loans.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{l.loan_number}</div>
                      <div className="muted" style={{ fontSize: 11 }}>{l.loan_type}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{l.customer_name}</div>
                      {l.customer_tamil_name && (
                        <div className="muted tamil-text" style={{ fontSize: 12 }}>{l.customer_tamil_name}</div>
                      )}
                    </td>
                    <td>
                      <div className="tabular" style={{ fontWeight: 500 }}>
                        {l.interest_rate}% {l.rate_period === 'monthly' ? '/ month' : 'p.a.'}
                      </div>
                      <div className="muted" style={{ fontSize: 11, textTransform: 'capitalize' }}>
                        {l.interest_type} • {l.tenure_months}m
                      </div>
                    </td>
                    <td className="tabular" style={{ fontWeight: 600, color: 'var(--primary)' }}>
                      {formatINR(l.principal_outstanding)}
                    </td>
                    <td className="tabular" style={{ fontWeight: 600, color: 'var(--warning)' }}>
                      {formatINR(l.interest_outstanding)}
                    </td>
                    <td className="tabular" style={{ fontWeight: 700 }}>
                      {formatINR(l.total_outstanding)}
                    </td>
                    <td>
                      <span className={`badge badge-dot badge-${l.status}`}>
                        {t.status[l.status] || l.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => openDetail(l.id)} title="View Schedule">
                          <Eye size={14} />
                        </button>
                        {l.status !== 'closed' && (
                          <>
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => onOpenRecordPayment(l.id)}
                              title="Record Payment"
                            >
                              <IndianRupee size={14} />
                            </button>
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => onOpenQuickReminder(l.id, l.status === 'overdue' ? 'firm' : 'polite')}
                              title="Send Reminder"
                            >
                              <MessageSquare size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Loan Detail Modal */}
      {selectedLoanDetail && (
        <div className="modal-backdrop" onClick={() => setSelectedLoanDetail(null)}>
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 20 }}>
                  {selectedLoanDetail.loan.loan_number} — {selectedLoanDetail.loan.customer_name}
                </h2>
                <div className="muted" style={{ fontSize: 13 }}>
                  {selectedLoanDetail.loan.loan_type} • Disbursed {String(selectedLoanDetail.loan.disbursement_date).slice(0, 10)}
                </div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => setSelectedLoanDetail(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="grid-12" style={{ marginBottom: 20 }}>
              <div className="col-4 card" style={{ padding: 14 }}>
                <div className="split-label">Principal Outstanding</div>
                <div className="tabular" style={{ fontSize: 20, fontWeight: 700, color: 'var(--primary)' }}>
                  {formatINR(selectedLoanDetail.loan.principal_outstanding)}
                </div>
                <div className="muted" style={{ fontSize: 11 }}>
                  of {formatINR(selectedLoanDetail.loan.principal_amount)} disbursed
                </div>
              </div>
              <div className="col-4 card" style={{ padding: 14 }}>
                <div className="split-label">Interest Outstanding</div>
                <div className="tabular" style={{ fontSize: 20, fontWeight: 700, color: 'var(--warning)' }}>
                  {formatINR(selectedLoanDetail.loan.interest_outstanding)}
                </div>
                <div className="muted" style={{ fontSize: 11 }}>
                  {selectedLoanDetail.loan.interest_rate}% {selectedLoanDetail.loan.rate_period === 'monthly' ? '/ month' : 'p.a.'}
                </div>
              </div>
              <div className="col-4 card" style={{ padding: 14 }}>
                <div className="split-label">Total Outstanding</div>
                <div className="tabular" style={{ fontSize: 20, fontWeight: 700 }}>
                  {formatINR(selectedLoanDetail.loan.total_outstanding)}
                </div>
                <div className="muted" style={{ fontSize: 11 }}>
                  EMI: {formatINR(selectedLoanDetail.loan.emi_amount)} / mo
                </div>
              </div>
            </div>

            <h3 style={{ fontSize: 15, margin: '0 0 10px' }}>Repayment Schedule</h3>
            <div className="table-wrap" style={{ maxHeight: 300, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Due Date</th>
                    <th>Principal</th>
                    <th>Interest</th>
                    <th>Total EMI</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedLoanDetail.schedule.map((row) => (
                    <tr key={row.id}>
                      <td className="tabular">{row.installment_no}</td>
                      <td className="tabular">{String(row.due_date).slice(0, 10)}</td>
                      <td className="tabular">{formatINR(row.principal_due)}</td>
                      <td className="tabular">{formatINR(row.interest_due)}</td>
                      <td className="tabular" style={{ fontWeight: 600 }}>{formatINR(row.total_due)}</td>
                      <td>
                        <span className={`badge badge-dot badge-${row.status}`}>
                          {t.status[row.status] || row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
