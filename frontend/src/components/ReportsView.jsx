import React, { useState, useEffect } from 'react';
import { Download, BarChart3 } from 'lucide-react';
import { apiFetch } from '../api/client';
import { formatINR, translations } from '../i18n/translations';

export default function ReportsView({ lang }) {
  const t = translations[lang];
  const [report, setReport] = useState(null);

  useEffect(() => {
    apiFetch('/reports/portfolio').then(setReport);
  }, []);

  async function handleExportCsv() {
    const csv = await apiFetch('/reports/export-csv');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'financepro-loan-ledger.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!report) return <div className="card">Loading reports...</div>;

  return (
    <div className="grid-12">
      <div className="col-12" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>{t.nav.reports}</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
            Portfolio health, payment channel mix, and overdue aging export.
          </p>
        </div>
        <button className="btn btn-primary" onClick={handleExportCsv}>
          <Download size={16} />
          {t.actions.exportCsv}
        </button>
      </div>

      <div className="col-6 card">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BarChart3 size={18} color="var(--primary)" /> Portfolio by Loan Status
          </h3>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Loans</th>
                <th>Principal Out.</th>
                <th>Interest Out.</th>
              </tr>
            </thead>
            <tbody>
              {report.by_status.map((s) => (
                <tr key={s.status}>
                  <td><span className={`badge badge-${s.status}`}>{t.status[s.status] || s.status}</span></td>
                  <td className="tabular" style={{ fontWeight: 600 }}>{s.count}</td>
                  <td className="tabular">{formatINR(s.principal_outstanding)}</td>
                  <td className="tabular">{formatINR(s.interest_outstanding)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="col-6 card">
        <div className="card-header">
          <h3 className="card-title">Collections by Payment Mode</h3>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Mode</th>
                <th>Transactions</th>
                <th>Total Collected</th>
              </tr>
            </thead>
            <tbody>
              {report.by_payment_mode.map((m) => (
                <tr key={m.payment_mode}>
                  <td><span className="badge badge-upcoming">{m.payment_mode}</span></td>
                  <td className="tabular">{m.count}</td>
                  <td className="tabular" style={{ fontWeight: 700, color: 'var(--success)' }}>{formatINR(m.total_amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="col-12 card">
        <div className="card-header">
          <h3 className="card-title">Overdue Accounts Requiring Attention</h3>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Loan #</th>
                <th>Borrower</th>
                <th>Phone</th>
                <th>City</th>
                <th>Next Due Date</th>
                <th>Principal Out.</th>
                <th>Interest Out.</th>
              </tr>
            </thead>
            <tbody>
              {report.overdue_accounts.map((o) => (
                <tr key={o.loan_number}>
                  <td style={{ fontWeight: 600 }}>{o.loan_number}</td>
                  <td>
                    <div>{o.full_name}</div>
                    {o.tamil_name && <div className="muted tamil-text" style={{ fontSize: 12 }}>{o.tamil_name}</div>}
                  </td>
                  <td className="tabular">{o.phone}</td>
                  <td>{o.city}</td>
                  <td className="tabular" style={{ color: 'var(--danger)', fontWeight: 600 }}>{String(o.next_due_date).slice(0, 10)}</td>
                  <td className="tabular">{formatINR(o.principal_outstanding)}</td>
                  <td className="tabular">{formatINR(o.interest_outstanding)}</td>
                </tr>
              ))}
              {report.overdue_accounts.length === 0 && (
                <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 20 }}>No overdue accounts!</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
