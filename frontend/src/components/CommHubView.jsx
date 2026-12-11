import React, { useState, useEffect } from 'react';
import {
  MessageSquare,
  PhoneCall,
  Send,
  Copy,
  Check,
  CalendarClock,
  ExternalLink,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { formatINR, translations } from '../i18n/translations';

export default function CommHubView({ lang, preselectedLoanId, preselectedTone, refreshKey, onDataChanged }) {
  const t = translations[lang];
  const [loans, setLoans] = useState([]);
  const [comms, setComms] = useState([]);
  const [promises, setPromises] = useState([]);

  const [selectedLoanId, setSelectedLoanId] = useState(preselectedLoanId || '');
  const [tone, setTone] = useState(preselectedTone || 'polite');
  const [msgLang, setMsgLang] = useState('bilingual');
  const [channel, setChannel] = useState('WhatsApp');
  const [outcome, setOutcome] = useState('Sent');
  const [messageText, setMessageText] = useState('');
  const [waUrl, setWaUrl] = useState('');
  const [breakdown, setBreakdown] = useState(null);
  const [copied, setCopied] = useState(false);

  // Promise-to-Pay fields
  const [promisedAmount, setPromisedAmount] = useState('');
  const [promisedDate, setPromisedDate] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadAll();
  }, [refreshKey]);

  useEffect(() => {
    if (preselectedLoanId) setSelectedLoanId(String(preselectedLoanId));
    if (preselectedTone) setTone(preselectedTone);
  }, [preselectedLoanId, preselectedTone]);

  useEffect(() => {
    if (selectedLoanId) {
      generateMessage(selectedLoanId, tone, msgLang);
    }
  }, [selectedLoanId, tone, msgLang]);

  async function loadAll() {
    const [loansData, commData] = await Promise.all([
      apiFetch('/loans'),
      apiFetch('/communications'),
    ]);
    const activeOrOverdue = loansData.filter((l) => l.status !== 'closed');
    setLoans(loansData);
    setComms(commData.communications);
    setPromises(commData.promises);
    if (!selectedLoanId && activeOrOverdue.length > 0) {
      setSelectedLoanId(String(activeOrOverdue[0].id));
    }
  }

  async function generateMessage(loanId, selectedTone, selectedLang) {
    try {
      const res = await apiFetch('/communications/generate', {
        method: 'POST',
        body: JSON.stringify({
          loan_id: Number(loanId),
          tone: selectedTone,
          language: selectedLang,
        }),
      });
      setMessageText(res.message);
      setWaUrl(res.whatsapp_url);
      setBreakdown(res.breakdown);
      setPromisedAmount(String(Math.round(res.breakdown.totalDue || 0)));
    } catch {
      // ignore if loan not found
    }
  }

  async function handleLogCommunication(e) {
    e.preventDefault();
    const loan = loans.find((l) => String(l.id) === String(selectedLoanId));
    if (!loan || !messageText.trim()) return;

    setSaving(true);
    try {
      await apiFetch('/communications', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: loan.customer_id,
          loan_id: loan.id,
          channel,
          direction: channel === 'Phone Call' ? 'outbound' : 'outbound',
          language: msgLang,
          tone,
          message_text: messageText,
          outcome,
          promised_amount: outcome === 'Promise to Pay' ? Number(promisedAmount) : undefined,
          promised_date: outcome === 'Promise to Pay' ? promisedDate : undefined,
        }),
      });
      await loadAll();
      if (onDataChanged) onDataChanged();
    } finally {
      setSaving(false);
    }
  }

  async function updatePromiseStatus(id, status) {
    await apiFetch(`/communications/promises/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadAll();
    if (onDataChanged) onDataChanged();
  }

  function handleCopy() {
    navigator.clipboard.writeText(messageText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="grid-12">
      <div className="col-12">
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>
          {lang === 'ta' ? 'இருமொழி வாடிக்கையாளர் தொடர்பு மையம்' : 'Bilingual Communication Hub & Promise Tracker'}
        </h1>
        <p className="muted tamil-text" style={{ margin: '4px 0 0', fontSize: 13 }}>
          {lang === 'ta'
            ? 'தமிழ் & ஆங்கிலத்தில் உடனடி WhatsApp/SMS நினைவூட்டல்கள், அழைப்புப் பதிவு மற்றும் பணம் செலுத்தும் வாக்குறுதி கண்காணிப்பு.'
            : 'Generate instant English / Tamil WhatsApp & SMS reminders, log call outcomes, and track Promise-to-Pay commitments.'}
        </p>
      </div>

      {/* Left: Smart Bilingual Reminder Studio */}
      <div className="col-7 card">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <MessageSquare size={18} color="var(--primary)" />
            {lang === 'ta' ? 'ஸ்மார்ட் நினைவூட்டல் உருவாக்கி' : 'Smart Bilingual Reminder Studio'}
          </h3>
          {breakdown && (
            <span className="badge badge-upcoming tabular">
              Due: {formatINR(breakdown.totalDue)} (P: {formatINR(breakdown.principalDue)} + I: {formatINR(breakdown.interestDue)})
            </span>
          )}
        </div>

        <form onSubmit={handleLogCommunication}>
          <div className="grid-12" style={{ gap: 12 }}>
            <div className="col-6 form-group">
              <label className="form-label">Select Loan / Borrower</label>
              <select
                className="select"
                value={selectedLoanId}
                onChange={(e) => setSelectedLoanId(e.target.value)}
              >
                {loans.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.loan_number} — {l.customer_name} ({l.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="col-3 form-group">
              <label className="form-label">Message Tone</label>
              <select className="select" value={tone} onChange={(e) => setTone(e.target.value)}>
                <option value="polite">Polite Reminder</option>
                <option value="firm">Firm Overdue</option>
                <option value="final">Final Notice</option>
                <option value="receipt">Payment Thanks</option>
              </select>
            </div>

            <div className="col-3 form-group">
              <label className="form-label">Language</label>
              <select className="select" value={msgLang} onChange={(e) => setMsgLang(e.target.value)}>
                <option value="bilingual">Bilingual (EN + தமிழ்)</option>
                <option value="ta">Tamil Only (தமிழ்)</option>
                <option value="en">English Only</option>
              </select>
            </div>

            <div className="col-12 form-group">
              <label className="form-label">Generated Message (Editable before sending)</label>
              <textarea
                className="textarea tamil-text"
                rows={4}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
              />
            </div>

            <div className="col-4 form-group">
              <label className="form-label">Channel</label>
              <select className="select" value={channel} onChange={(e) => setChannel(e.target.value)}>
                <option value="WhatsApp">WhatsApp</option>
                <option value="Phone Call">Phone Call</option>
                <option value="SMS">SMS</option>
                <option value="In-Person">In-Person Visit</option>
              </select>
            </div>

            <div className="col-8 form-group">
              <label className="form-label">Communication Outcome</label>
              <select className="select" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                <option value="Sent">Sent Reminder</option>
                <option value="Promise to Pay">Promise to Pay (Schedule Follow-up)</option>
                <option value="Requested Extension">Requested Extension</option>
                <option value="No Answer">No Answer / Switched Off</option>
                <option value="Paid">Confirmed Paid</option>
              </select>
            </div>

            {outcome === 'Promise to Pay' && (
              <>
                <div className="col-6 form-group">
                  <label className="form-label">Promised Amount (₹)</label>
                  <input
                    type="number"
                    className="input"
                    value={promisedAmount}
                    onChange={(e) => setPromisedAmount(e.target.value)}
                    required
                  />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label">Promised Date</label>
                  <input
                    type="date"
                    className="input"
                    value={promisedDate}
                    onChange={(e) => setPromisedDate(e.target.value)}
                    required
                  />
                </div>
              </>
            )}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
            <a
              href={waUrl || '#'}
              target="_blank"
              rel="noreferrer"
              className="btn btn-success"
              style={{ textDecoration: 'none' }}
            >
              <ExternalLink size={16} />
              Send via WhatsApp
            </a>
            <button type="button" className="btn btn-secondary" onClick={handleCopy}>
              {copied ? <Check size={16} color="var(--success)" /> : <Copy size={16} />}
              {copied ? 'Copied!' : 'Copy Text'}
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Send size={16} />
              {saving ? 'Logging...' : 'Log Communication'}
            </button>
          </div>
        </form>
      </div>

      {/* Right: Promise-to-Pay Tracker */}
      <div className="col-5 card">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CalendarClock size={18} color="var(--warning)" />
            Promise-to-Pay Tracker
          </h3>
          <span className="badge badge-pending">{promises.filter((p) => p.status === 'pending').length} Pending</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 420, overflowY: 'auto' }}>
          {promises.map((p) => (
            <div
              key={p.id}
              style={{
                padding: 12,
                borderRadius: 'var(--radius)',
                border: '1px solid var(--border)',
                background: p.status === 'pending' ? 'var(--warning-tint)' : 'var(--surface-subtle)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong className="tamil-text">{lang === 'ta' && p.customer_tamil_name ? p.customer_tamil_name : p.customer_name}</strong>
                <span className={`badge badge-${p.status}`}>{t.status[p.status] || p.status}</span>
              </div>
              <div className="tabular" style={{ fontSize: 13, fontWeight: 600, marginTop: 4 }}>
                {p.loan_number} • {formatINR(p.promised_amount)} • Due {String(p.promised_date).slice(0, 10)}
              </div>
              {p.notes && <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{p.notes}</div>}
              {p.status === 'pending' && (
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <button
                    className="btn btn-sm btn-secondary"
                    onClick={() => updatePromiseStatus(p.id, 'fulfilled')}
                  >
                    <CheckCircle2 size={14} color="var(--success)" /> Mark Fulfilled
                  </button>
                  <button
                    className="btn btn-sm btn-secondary"
                    onClick={() => updatePromiseStatus(p.id, 'broken')}
                  >
                    <XCircle size={14} color="var(--danger)" /> Broken
                  </button>
                </div>
              )}
            </div>
          ))}
          {promises.length === 0 && <p className="muted">No promise-to-pay commitments recorded.</p>}
        </div>
      </div>

      {/* Bottom: Communication Timeline */}
      <div className="col-12 card">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <PhoneCall size={18} color="var(--primary)" />
            Communication Audit Timeline
          </h3>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Borrower</th>
                <th>Loan #</th>
                <th>Channel</th>
                <th>Outcome</th>
                <th>Message / Call Notes</th>
                <th>Staff</th>
              </tr>
            </thead>
            <tbody>
              {comms.map((cm) => (
                <tr key={cm.id}>
                  <td className="tabular" style={{ whiteSpace: 'nowrap' }}>{String(cm.created_at).slice(0, 10)}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{cm.customer_name}</div>
                    {cm.customer_tamil_name && <div className="muted tamil-text" style={{ fontSize: 12 }}>{cm.customer_tamil_name}</div>}
                  </td>
                  <td>{cm.loan_number || '—'}</td>
                  <td><span className="badge badge-upcoming">{cm.channel}</span></td>
                  <td><span className="badge badge-partially_paid">{cm.outcome}</span></td>
                  <td className="tamil-text" style={{ maxWidth: 420 }}>{cm.message_text}</td>
                  <td className="muted">{cm.staff_name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
