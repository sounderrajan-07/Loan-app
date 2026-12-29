import React, { useState, useEffect } from 'react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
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
  Inbox,
} from './icons';
import { apiFetch, fetchAllPages } from '../api/client';
import { formatINR, translations, trText, isTamil } from '../i18n/translations';
import { EmptyState } from './ui/primitives';
import { StatusBadge } from './ui/StatusBadge';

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

  const selectedLoanLabel = (() => {
    const loan = loans.find((l) => String(l.id) === String(selectedLoanId));
    return loan ? `${loan.loan_number} — ${loan.customer_name} (${t.status[loan.status] || loan.status})` : undefined;
  })();
  const msgLangLabels = {
    bilingual: trText(lang, 'ui.msg_lang_bilingual'),
    ta: trText(lang, 'ui.msg_lang_tamil'),
    en: trText(lang, 'ui.msg_lang_english'),
  };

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
      fetchAllPages('/loans'),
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

  const pendingCount = promises.filter((p) => p.status === 'pending').length;
  const ta = isTamil(lang);

  const formatOutcomeLabel = (raw) => {
    const k = String(raw || '').trim().toLowerCase();
    if (k === 'promised_to_pay' || k === 'promise to pay') return ta ? 'பணம் செலுத்த வாக்குறுதி' : 'Promised to Pay';
    if (k === 'sent' || k === 'sent_reminder') return ta ? 'நினைவூட்டல் அனுப்பப்பட்டது' : 'Sent Reminder';
    if (k === 'paid' || k === 'confirmed_paid') return ta ? 'செலுத்தப்பட்டது' : 'Paid';
    if (k === 'requested_extension') return ta ? 'கால நீட்டிப்பு' : 'Extension Requested';
    if (k === 'no_answer') return ta ? 'பதில் இல்லை' : 'No Answer';
    return String(raw || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const resolveOutcomeStatus = (raw) => {
    const k = String(raw || '').trim().toLowerCase();
    if (k === 'paid' || k === 'confirmed_paid') return 'paid';
    if (k === 'promised_to_pay' || k === 'promise to pay') return 'pending';
    if (k === 'no_answer' || k === 'failed') return 'failed';
    if (k === 'sent' || k === 'sent_reminder') return 'completed';
    return 'in_progress';
  };

  const formatChannelLabel = (raw) => {
    const k = String(raw || '').trim().toLowerCase();
    if (k === 'whatsapp') return 'WhatsApp';
    if (k === 'sms') return 'SMS';
    if (k === 'call') return ta ? 'அழைப்பு' : 'Call';
    if (k === 'email') return 'Email';
    return String(raw || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const getPromiseBadgeStatus = (rawStatus) => {
    const key = String(rawStatus || '').trim().toLowerCase();
    if (key === 'pending') return { status: 'pending', label: ta ? 'நிலுவையில்' : 'Pending' };
    if (key === 'fulfilled' || key === 'paid' || key === 'kept') {
      return { status: 'fulfilled', label: t.status[key] || (ta ? 'நிறைவேற்றப்பட்டது' : 'Fulfilled') };
    }
    if (key === 'broken' || key === 'overdue') {
      return { status: 'broken', label: t.status[key] || (ta ? 'முறிக்கப்பட்டது' : 'Broken') };
    }
    return {
      status: 'neutral',
      label: t.status[key] || (key ? key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : ''),
    };
  };

  return (
    <div className="grid-12">
      <div className="col-12 page-head" style={{ marginBottom: 0 }}>
        <h1 className="tamil-text">{t.nav.communications}</h1>
      </div>

      {/* Left: Smart Bilingual Reminder Studio */}
      <Card className="shadow-none col-7 card">
        <div className="card-header">
          <h3 className="card-title">
            <MessageSquare size={18} style={{ color: 'var(--primary)' }} />
            {trText(lang, 'ui.smart_bilingual_reminder_studio')}
          </h3>
          {breakdown && (
            <Badge className="badge badge-info tabular">
              {trText(lang, 'ui.due')}: {formatINR(breakdown.totalDue)} (P: {formatINR(breakdown.principalDue)} + I: {formatINR(breakdown.interestDue)})
            </Badge>
          )}
        </div>

        <form onSubmit={handleLogCommunication}>
          <div className="grid-12 gap-3">
            <div className="col-6 form-group">
              <label className="form-label" htmlFor="comm-loan">{trText(lang, 'ui.select_loan_borrower')}</label>
              <select
                id="comm-loan"
                className="select"
                title={selectedLoanLabel}
                value={selectedLoanId}
                onChange={(e) => setSelectedLoanId(e.target.value)}
              >
                {loans.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.loan_number} — {l.customer_name} ({t.status[l.status] || l.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="col-3 form-group">
              <label className="form-label" htmlFor="comm-tone">{trText(lang, 'ui.message_tone')}</label>
              <select id="comm-tone" className="select" value={tone} onChange={(e) => setTone(e.target.value)}>
                <option value="polite">{trText(lang, 'ui.polite_reminder')}</option>
                <option value="firm">{trText(lang, 'ui.firm_overdue')}</option>
                <option value="final">{trText(lang, 'ui.final_notice')}</option>
                <option value="receipt">{trText(lang, 'ui.payment_thanks')}</option>
              </select>
            </div>

            <div className="col-3 form-group">
              <label className="form-label" htmlFor="comm-msglang">{trText(lang, 'ui.language')}</label>
              <select id="comm-msglang" className="select" title={msgLangLabels[msgLang]} value={msgLang} onChange={(e) => setMsgLang(e.target.value)}>
                <option value="bilingual">{trText(lang, 'ui.msg_lang_bilingual')}</option>
                <option value="ta">{trText(lang, 'ui.msg_lang_tamil')}</option>
                <option value="en">{trText(lang, 'ui.msg_lang_english')}</option>
              </select>
            </div>

            <div className="col-12 form-group">
              <label className="form-label" htmlFor="comm-message">{trText(lang, 'ui.generated_message_editable_before_sending')}</label>
              <textarea
                id="comm-message"
                className="textarea tamil-text"
                rows={4}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
              />
            </div>

            <div className="col-4 form-group">
              <label className="form-label" htmlFor="comm-channel">{trText(lang, 'ui.channel')}</label>
              <select id="comm-channel" className="select" value={channel} onChange={(e) => setChannel(e.target.value)}>
                <option value="WhatsApp">{trText(lang, 'ui.channel_whatsapp')}</option>
                <option value="Phone Call">{trText(lang, 'ui.phone_call')}</option>
                <option value="SMS">{trText(lang, 'ui.channel_sms')}</option>
                <option value="In-Person">{trText(lang, 'ui.in_person_visit')}</option>
              </select>
            </div>

            <div className="col-8 form-group">
              <label className="form-label" htmlFor="comm-outcome">{trText(lang, 'ui.communication_outcome')}</label>
              <select id="comm-outcome" className="select" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                <option value="Sent">{trText(lang, 'ui.sent_reminder')}</option>
                <option value="Promise to Pay">{trText(lang, 'ui.promise_to_pay_schedule_follow_up')}</option>
                <option value="Requested Extension">{trText(lang, 'ui.requested_extension')}</option>
                <option value="No Answer">{trText(lang, 'ui.no_answer_switched_off')}</option>
                <option value="Paid">{trText(lang, 'ui.confirmed_paid')}</option>
              </select>
            </div>

            {outcome === 'Promise to Pay' && (
              <>
                <div className="col-6 form-group">
                  <label className="form-label" htmlFor="comm-amount">{trText(lang, 'ui.promised_amount')}</label>
                  <input
                    id="comm-amount"
                    type="number"
                    className="input tabular"
                    value={promisedAmount}
                    onChange={(e) => setPromisedAmount(e.target.value)}
                    required
                  />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label" htmlFor="comm-date">{trText(lang, 'ui.promised_date')}</label>
                  <input
                    id="comm-date"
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

          <div className="row row-gap-3 row-wrap mt-2">
            <a
              href={waUrl || '#'}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary"
              style={{ textDecoration: 'none' }}
            >
              <ExternalLink size={16} />
              {trText(lang, 'ui.send_via_whatsapp')}
            </a>
            <Button type="button" className="btn btn-secondary" onClick={handleCopy}>
              {copied ? <Check size={16} style={{ color: 'var(--success)' }} /> : <Copy size={16} />}
              {copied ? (trText(lang, 'ui.copied')) : (trText(lang, 'ui.copy_text'))}
            </Button>
            <Button type="submit" className="btn btn-primary" disabled={saving}>
              <Send size={16} />
              {saving ? (trText(lang, 'ui.logging')) : (trText(lang, 'ui.log_communication'))}
            </Button>
          </div>
        </form>
      </Card>

      {/* Right: Promise-to-Pay Tracker */}
      <Card className="shadow-none col-5 card">
        <div className="card-header">
          <h3 className="card-title">
            <CalendarClock size={18} style={{ color: 'var(--warning)' }} />
            {trText(lang, 'ui.promise_to_pay_tracker')}
          </h3>
          {pendingCount > 0 && (
            <span className={`text-xs font-medium text-amber-700 dark:text-amber-300 tabular-nums whitespace-nowrap ${ta ? 'tamil-text' : ''}`}>
              {pendingCount} {ta ? 'நிலுவையில்' : 'pending'}
            </span>
          )}
        </div>

        <div className="stack stack-gap-3" tabIndex={0} role="region" aria-label={trText(lang, 'ui.promise_to_pay_tracker')} style={{ maxHeight: 440, overflowY: 'auto' }}>
          {promises.length === 0 && (
            <EmptyState icon={Inbox} title={trText(lang, 'ui.no_promise_to_pay_commitments_recorded')} />
          )}
          {promises.map((p) => {
            const badgeMeta = getPromiseBadgeStatus(p.status);
            return (
              <div key={p.id} className={`list-item ${p.status === 'pending' ? 'warning' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <strong className="tamil-text min-w-0 break-words">
                    {isTamil(lang) && p.customer_tamil_name ? p.customer_tamil_name : p.customer_name}
                  </strong>
                  <StatusBadge status={badgeMeta.status} variant="tag" lang={lang} label={badgeMeta.label} />
                </div>
                <div className="tabular text-sm font-semibold mt-1">
                  {p.loan_number} • {formatINR(p.promised_amount)} • {trText(lang, 'ui.due_2')} {String(p.promised_date).slice(0, 10)}
                </div>
                {p.notes && <div className="muted text-sm mt-1">{p.notes}</div>}
                {p.status === 'pending' && (
                  <div className="row row-gap-2" style={{ marginTop: 10 }}>
                    <Button className="btn btn-sm btn-secondary" onClick={() => updatePromiseStatus(p.id, 'fulfilled')}>
                      <CheckCircle2 size={14} style={{ color: 'var(--success)' }} /> {trText(lang, 'ui.mark_fulfilled')}
                    </Button>
                    <Button className="btn btn-sm btn-secondary" onClick={() => updatePromiseStatus(p.id, 'broken')}>
                      <XCircle size={14} style={{ color: 'var(--danger)' }} /> {trText(lang, 'ui.broken')}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Bottom: Communication Timeline */}
      <Card className="shadow-none col-12 card card-flush">
        <div className="card-header" style={{ margin: 0, padding: 'var(--space-5) var(--space-5) var(--space-3)' }}>
          <h3 className="card-title">
            <PhoneCall size={18} style={{ color: 'var(--primary)' }} />
            {trText(lang, 'ui.communication_audit_timeline')}
          </h3>
        </div>
        <div className="table-wrap desktop-only" tabIndex={0} role="region" aria-label={trText(lang, 'ui.table_scroll_region')}>
          <table className="table">
            <thead>
              <tr>
                <th>{trText(lang, 'ui.date')}</th>
                <th>{trText(lang, 'ui.borrower')}</th>
                <th>{trText(lang, 'ui.loan_number_short')}</th>
                <th>{trText(lang, 'ui.channel')}</th>
                <th>{trText(lang, 'ui.outcome')}</th>
                <th>{trText(lang, 'ui.message_call_notes')}</th>
                <th>{trText(lang, 'ui.staff')}</th>
              </tr>
            </thead>
            <tbody>
              {comms.map((cm) => (
                <tr key={cm.id}>
                  <td className="tabular table-nowrap">{String(cm.created_at).slice(0, 10)}</td>
                  <td className="table-name-cell">
                    <div className="cell-strong" title={cm.customer_name}>{cm.customer_name}</div>
                    {cm.customer_tamil_name && <div className="cell-sub tamil-text" title={cm.customer_tamil_name}>{cm.customer_tamil_name}</div>}
                  </td>
                  <td className="font-medium table-nowrap">{cm.loan_number || '—'}</td>
                  <td className="table-nowrap"><Badge className="badge badge-soft">{formatChannelLabel(cm.channel)}</Badge></td>
                  <td className="table-nowrap"><StatusBadge status={resolveOutcomeStatus(cm.outcome)} lang={lang} label={formatOutcomeLabel(cm.outcome)} /></td>
                  <td className="tamil-text" style={{ maxWidth: 420 }}>{cm.message_text}</td>
                  <td className="muted table-nowrap">{cm.staff_name}</td>
                </tr>
              ))}
              {comms.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState icon={Inbox} title={trText(lang, 'ui.no_communications_logged')} />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile timeline cards */}
        <div className="card-list">
          {comms.length === 0 ? (
            <EmptyState icon={Inbox} title={trText(lang, 'ui.no_communications_logged')} />
          ) : (
            comms.map((cm) => (
              <div key={cm.id} className="audit-mobile-card">
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                  <span className="cell-strong">{cm.customer_name}</span>
                  <span className="cell-sub tabular">{String(cm.created_at).slice(0, 10)}</span>
                </div>
                {cm.customer_tamil_name && (
                  <div className="cell-sub tamil-text" style={{ marginBottom: 6 }}>{cm.customer_tamil_name}</div>
                )}
                <div className="row row-gap-2 row-wrap" style={{ marginBottom: 6 }}>
                  <span className="chip tabular">{cm.loan_number || '—'}</span>
                  <Badge className="badge badge-info">{cm.channel}</Badge>
                  <Badge className="badge badge-partially_paid">{cm.outcome}</Badge>
                </div>
                <div className="tamil-text text-sm" style={{ overflowWrap: 'anywhere' }}>{cm.message_text}</div>
                <div className="cell-sub" style={{ marginTop: 6 }}>{cm.staff_name}</div>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
