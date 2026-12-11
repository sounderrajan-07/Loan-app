import React, { useState, useEffect } from 'react';
import { X, CheckCircle2, Copy, Check } from 'lucide-react';
import { apiFetch } from '../api/client';
import { formatINR } from '../i18n/translations';

export default function RecordPaymentModal({ preselectedLoanId, onClose, onRecorded }) {
  const [loans, setLoans] = useState([]);
  const [loanId, setLoanId] = useState(preselectedLoanId ? String(preselectedLoanId) : '');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('UPI');
  const [refNo, setRefNo] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    apiFetch('/loans').then((rows) => {
      const openLoans = rows.filter((l) => l.status !== 'closed');
      setLoans(openLoans);
      const initial = preselectedLoanId
        ? openLoans.find((l) => String(l.id) === String(preselectedLoanId))
        : openLoans[0];
      if (initial) {
        setLoanId(String(initial.id));
        setAmount(String(Math.round(Number(initial.emi_amount))));
      }
    });
  }, [preselectedLoanId]);

  function handleLoanChange(id) {
    setLoanId(id);
    const found = loans.find((l) => String(l.id) === String(id));
    if (found) setAmount(String(Math.round(Number(found.emi_amount))));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch('/payments', {
        method: 'POST',
        body: JSON.stringify({
          loan_id: Number(loanId),
          amount: Number(amount),
          payment_mode: mode,
          reference_no: refNo,
          payment_date: payDate,
          notes,
        }),
      });
      setReceipt(res);
      onRecorded();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>
            {receipt ? 'Bilingual Payment Receipt' : 'Record Payment'}
          </h2>
          <button className="btn btn-secondary btn-sm" onClick={onClose}><X size={16} /></button>
        </div>

        {!receipt ? (
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label">Select Active / Overdue Loan *</label>
              <select className="select" value={loanId} onChange={(e) => handleLoanChange(e.target.value)} required>
                {loans.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.loan_number} — {l.customer_name} (Out: {formatINR(l.total_outstanding)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid-12" style={{ gap: 12 }}>
              <div className="col-6 form-group">
                <label className="form-label">Amount Received (₹) *</label>
                <input type="number" className="input tabular" value={amount} onChange={(e) => setAmount(e.target.value)} required min={1} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label">Payment Mode</label>
                <select className="select" value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="NEFT">NEFT / IMPS</option>
                  <option value="Cheque">Cheque</option>
                </select>
              </div>
              <div className="col-6 form-group">
                <label className="form-label">Payment Date</label>
                <input type="date" className="input" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label">UTR / Reference No.</label>
                <input className="input" value={refNo} onChange={(e) => setRefNo(e.target.value)} placeholder="e.g., UPI/6301198223" />
              </div>
              <div className="col-12 form-group">
                <label className="form-label">Notes</label>
                <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional collection note" />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Recording...' : 'Save Payment & Generate Receipt'}
              </button>
            </div>
          </form>
        ) : (
          <div>
            <div style={{ padding: 14, borderRadius: 'var(--radius)', background: 'var(--success-tint)', color: 'var(--on-success-tint)', display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
              <CheckCircle2 size={20} />
              <div>
                <strong>Payment Recorded!</strong> Receipt <strong>{receipt.payment.receipt_number}</strong>
              </div>
            </div>

            <div className="split-row" style={{ marginBottom: 16, padding: 12, background: 'var(--surface-subtle)', borderRadius: 'var(--radius)' }}>
              <div className="split-item">
                <span className="split-label">Principal Credited</span>
                <span className="split-value tabular" style={{ color: 'var(--primary)' }}>{formatINR(receipt.payment.principal_component)}</span>
              </div>
              <div className="split-item">
                <span className="split-label">Interest Credited</span>
                <span className="split-value tabular" style={{ color: 'var(--warning)' }}>{formatINR(receipt.payment.interest_component)}</span>
              </div>
              <div className="split-item">
                <span className="split-label">Remaining Principal</span>
                <span className="split-value tabular">{formatINR(receipt.remaining_principal)}</span>
              </div>
            </div>

            <label className="form-label">Shareable Bilingual Receipt (English + தமிழ்)</label>
            <textarea className="textarea tamil-text" readOnly rows={4} value={receipt.bilingual_receipt} />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
              <button
                className="btn btn-secondary"
                onClick={() => {
                  navigator.clipboard.writeText(receipt.bilingual_receipt);
                  setCopied(true);
                }}
              >
                {copied ? <Check size={16} color="var(--success)" /> : <Copy size={16} />}
                {copied ? 'Copied Receipt!' : 'Copy Bilingual Receipt'}
              </button>
              <button className="btn btn-primary" onClick={onClose}>Done</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
