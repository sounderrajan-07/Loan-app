import React, { useState, useEffect } from 'react';
import { IndianRupee, Receipt, Plus } from 'lucide-react';
import { apiFetch } from '../api/client';
import { formatINR, translations } from '../i18n/translations';

export default function PaymentsView({ lang, refreshKey, onOpenRecordPayment }) {
  const t = translations[lang];
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch('/payments')
      .then(setPayments)
      .finally(() => setLoading(false));
  }, [refreshKey]);

  return (
    <div className="grid-12">
      <div className="col-12" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>{t.nav.payments}</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
            {lang === 'ta'
              ? 'அசல் மற்றும் வட்டி பிரிவுடன் கூடிய அனைத்து வசூல் ரசீதுகள்.'
              : 'All recorded repayments with automatic Principal & Interest allocation.'}
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => onOpenRecordPayment()}>
          <Plus size={16} />
          {t.actions.recordPayment}
        </button>
      </div>

      <div className="col-12 card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Receipt #</th>
                <th>Loan #</th>
                <th>{lang === 'ta' ? 'வாடிக்கையாளர்' : 'Borrower'}</th>
                <th>Date</th>
                <th>Mode / Ref</th>
                <th>Principal Paid</th>
                <th>Interest Paid</th>
                <th>Total Paid</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: 28 }}>Loading payments...</td></tr>
              ) : payments.length === 0 ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: 28 }} className="muted">No payments recorded yet.</td></tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 600 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Receipt size={14} color="var(--primary)" /> {p.receipt_number}
                      </span>
                    </td>
                    <td style={{ fontWeight: 500 }}>{p.loan_number}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{p.customer_name}</div>
                      {p.customer_tamil_name && (
                        <div className="muted tamil-text" style={{ fontSize: 12 }}>{p.customer_tamil_name}</div>
                      )}
                    </td>
                    <td className="tabular">{String(p.payment_date).slice(0, 10)}</td>
                    <td>
                      <span className="badge badge-upcoming">{p.payment_mode}</span>
                      {p.reference_no && <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>{p.reference_no}</div>}
                    </td>
                    <td className="tabular" style={{ color: 'var(--primary)', fontWeight: 600 }}>{formatINR(p.principal_component)}</td>
                    <td className="tabular" style={{ color: 'var(--warning)', fontWeight: 600 }}>{formatINR(p.interest_component)}</td>
                    <td className="tabular" style={{ color: 'var(--success)', fontWeight: 700 }}>{formatINR(p.amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
