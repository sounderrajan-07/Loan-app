import React, { useState } from 'react';
import { Sparkles, Loader2, Copy, Check, RotateCcw, FileText, MessageSquare } from 'lucide-react';
import { aiApi } from '../../services/aiApi';
import { cleanAiText, formatINR } from './aiFormat';

const CATEGORY_LABELS = {
  payment_dispute: { en: 'Payment Dispute', ta: 'கட்டண முரண்பாடு' },
  receipt_issue: { en: 'Receipt Issue', ta: 'ரசீது சிக்கல்' },
  account_access: { en: 'Account Access', ta: 'கணக்கு அணுகல்' },
  kyc: { en: 'KYC Update', ta: 'KYC புதுப்பிப்பு' },
  other: { en: 'General Support', ta: 'பொது உதவி' },
};

const QUICK_PROMPTS = {
  en: [
    'My UPI payment is not showing on my loan',
    'How do I check my remaining EMI?',
  ],
  ta: [
    'எனது UPI கட்டணம் கடனில் தெரியவில்லை',
    'மீதமுள்ள EMI-ஐ எப்படி பார்க்கலாம்?',
  ],
};

function formatTicketText(draft, isTa) {
  if (!draft) return '';
  const cat = CATEGORY_LABELS[draft.issueCategory] || CATEGORY_LABELS.other;
  const lines = [
    isTa ? 'FinancePro உதவி கோரிக்கை வரைவு' : 'FinancePro Support Ticket Draft',
    `${isTa ? 'வகை' : 'Category'}: ${isTa ? cat.ta : cat.en}`,
  ];
  if (draft.loanId) lines.push(`${isTa ? 'கடன் எண்' : 'Loan ID'}: ${draft.loanId}`);
  if (draft.amount !== null && draft.amount !== undefined) {
    lines.push(`${isTa ? 'தொகை' : 'Amount'}: ${formatINR(draft.amount)}`);
  }
  if (draft.paymentDate) lines.push(`${isTa ? 'கட்டண தேதி' : 'Payment Date'}: ${draft.paymentDate}`);
  if (draft.utrNumber) lines.push(`UTR / Ref: ${draft.utrNumber}`);
  if (draft.summary) lines.push(`${isTa ? 'சுருக்கம்' : 'Summary'}: ${cleanAiText(draft.summary)}`);
  return lines.join('\n');
}

export default function SupportTriageCard({ lang = 'en', authToken = null }) {
  const isTa = String(lang || '').toLowerCase().startsWith('ta');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const [lastSubmitted, setLastSubmitted] = useState('');

  async function runTriage(textValue) {
    const trimmed = String(textValue ?? message).trim();
    if (!trimmed || loading) return;
    setLastSubmitted(trimmed);
    setLoading(true);
    setError('');
    setCopied(false);
    try {
      const data = await aiApi.supportTriage(
        { message: trimmed, lang: isTa ? 'ta' : 'en' },
        authToken
      );
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(
        err.message ||
          (isTa
            ? 'AI உதவி தற்போது பிஸியாக உள்ளது. மீண்டும் முயற்சிக்கவும்.'
            : 'AI support triage is temporarily busy. Please try again.')
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    runTriage(message);
  }

  function handleQuickPrompt(prompt) {
    setMessage(prompt);
    runTriage(prompt);
  }

  function handleCopyTicket() {
    const formatted = formatTicketText(result?.ticketDraft, isTa);
    if (!formatted || !navigator.clipboard?.writeText) return;
    navigator.clipboard.writeText(formatted).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }).catch(() => {});
  }

  const categoryMeta =
    CATEGORY_LABELS[result?.ticketDraft?.issueCategory] || CATEGORY_LABELS.other;
  const quickPrompts = isTa ? QUICK_PROMPTS.ta : QUICK_PROMPTS.en;

  return (
    <section
      className="fp-ai-card"
      style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 12 }}
      aria-labelledby="fp-support-triage-title"
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Sparkles size={16} style={{ color: 'var(--ai-accent)', flexShrink: 0 }} aria-hidden="true" />
        <h2
          id="fp-support-triage-title"
          className="tamil-text"
          style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--ai-text)' }}
        >
          {isTa ? 'AI உடனடி உதவி & புகார் வரைவு' : 'AI Support Triage & Ticket Draft'}
        </h2>
      </div>

      <p
        className="tamil-text"
        style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: 'var(--ai-muted)' }}
      >
        {isTa
          ? 'பொதுக் கேள்விகளுக்கு உடனடிப் பதில் பெறுங்கள், அல்லது கட்டணப் புகாரை விவரித்து கிளைக்கு அனுப்ப வேண்டிய வரைவை உருவாக்குங்கள்.'
          : 'Get an instant answer to common questions, or describe a payment or receipt issue to draft a structured ticket for your lender branch.'}
      </p>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {quickPrompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="fp-ai-chip tamil-text"
            onClick={() => handleQuickPrompt(prompt)}
            disabled={loading}
            style={{ minHeight: 36, whiteSpace: 'normal', textAlign: 'left' }}
          >
            {prompt}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label
          htmlFor="fp-support-triage-input"
          className="tamil-text"
          style={{ fontSize: 13, fontWeight: 600, color: 'var(--ai-text)' }}
        >
          {isTa ? 'உங்கள் கேள்வி அல்லது சிக்கலை விவரிக்கவும்' : 'Describe your question or issue'}
        </label>
        <textarea
          id="fp-support-triage-input"
          className="fp-ai-input tamil-text"
          rows={3}
          maxLength={1000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={
            isTa
              ? 'எ.கா: கடன் LN-104க்கு ₹5,000 UPI (UTR 412345678901) செலுத்தினேன், ரசீது கிடைக்கவில்லை'
              : 'e.g. Paid ₹5,000 via UPI (UTR 412345678901) for loan LN-104 on 2026-12-20, receipt missing'
          }
          style={{ width: '100%', resize: 'vertical', borderRadius: 12 }}
          aria-busy={loading}
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--ai-muted)' }}>
            {message.length}/1000
          </span>
          <button
            type="submit"
            className="fp-ai-badge-btn tamil-text"
            disabled={loading || !message.trim()}
            style={{
              minHeight: 40,
              padding: '8px 16px',
              backgroundColor: 'var(--ai-accent)',
              borderColor: 'var(--ai-accent)',
              color: '#ffffff',
            }}
          >
            {loading ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles size={14} aria-hidden="true" />
            )}
            <span>
              {loading
                ? isTa ? 'பகுப்பாய்கிறது...' : 'Analyzing...'
                : isTa ? 'உதவி பெறு' : 'Analyze Request'}
            </span>
          </button>
        </div>
      </form>

      {error ? (
        <div
          role="alert"
          className="fp-ai-msg fp-ai-msg--error tamil-text"
          style={{ maxWidth: '100%' }}
        >
          <span>{error}</span>
          {lastSubmitted ? (
            <button
              type="button"
              className="fp-ai-retry-btn"
              onClick={() => runTriage(lastSubmitted)}
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>{isTa ? 'மீண்டும் முயற்சி' : 'Retry'}</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {result ? (
        <div
          aria-live="polite"
          style={{
            padding: 14,
            borderRadius: 12,
            border: '1px solid var(--ai-border)',
            backgroundColor: 'var(--ai-surface)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {result.type === 'ticket' ? (
              <FileText size={15} style={{ color: 'var(--ai-accent)' }} aria-hidden="true" />
            ) : (
              <MessageSquare size={15} style={{ color: 'var(--ai-accent)' }} aria-hidden="true" />
            )}
            <span className="fp-ai-risk-pill fp-ai-risk-pill--low tamil-text">
              {result.type === 'ticket'
                ? isTa ? 'புகார் வரைவு தயார்' : 'Ticket Draft Ready'
                : isTa ? 'உடனடிப் பதில்' : 'Instant FAQ Answer'}
            </span>
          </div>

          <p
            className="tamil-text"
            style={{
              margin: 0,
              fontSize: 13.5,
              lineHeight: 1.55,
              color: 'var(--ai-text)',
              whiteSpace: 'pre-line',
            }}
          >
            {cleanAiText(result.reply)}
          </p>

          {result.type === 'ticket' && result.ticketDraft ? (
            <div
              style={{
                borderTop: '1px solid var(--ai-border)',
                paddingTop: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                  gap: 8,
                  fontSize: 12.5,
                }}
              >
                <div className="fp-ai-card" style={{ padding: '8px 10px' }}>
                  <div style={{ color: 'var(--ai-muted)', fontSize: 11 }}>
                    {isTa ? 'வகை' : 'Category'}
                  </div>
                  <strong className="tamil-text">{isTa ? categoryMeta.ta : categoryMeta.en}</strong>
                </div>
                {result.ticketDraft.loanId ? (
                  <div className="fp-ai-card" style={{ padding: '8px 10px' }}>
                    <div style={{ color: 'var(--ai-muted)', fontSize: 11 }}>
                      {isTa ? 'கடன் எண்' : 'Loan ID'}
                    </div>
                    <strong>{result.ticketDraft.loanId}</strong>
                  </div>
                ) : null}
                {result.ticketDraft.amount !== null && result.ticketDraft.amount !== undefined ? (
                  <div className="fp-ai-card" style={{ padding: '8px 10px' }}>
                    <div style={{ color: 'var(--ai-muted)', fontSize: 11 }}>
                      {isTa ? 'தொகை' : 'Amount'}
                    </div>
                    <strong>{formatINR(result.ticketDraft.amount)}</strong>
                  </div>
                ) : null}
                {result.ticketDraft.paymentDate ? (
                  <div className="fp-ai-card" style={{ padding: '8px 10px' }}>
                    <div style={{ color: 'var(--ai-muted)', fontSize: 11 }}>
                      {isTa ? 'தேதி' : 'Date'}
                    </div>
                    <strong>{result.ticketDraft.paymentDate}</strong>
                  </div>
                ) : null}
                {result.ticketDraft.utrNumber ? (
                  <div className="fp-ai-card" style={{ padding: '8px 10px' }}>
                    <div style={{ color: 'var(--ai-muted)', fontSize: 11 }}>UTR / Ref</div>
                    <strong style={{ wordBreak: 'break-all' }}>{result.ticketDraft.utrNumber}</strong>
                  </div>
                ) : null}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span className="tamil-text" style={{ fontSize: 11.5, color: 'var(--ai-muted)' }}>
                  {isTa
                    ? 'இது வரைவு மட்டுமே — நகலெடுத்து உங்கள் கடன் கிளைக்கு அனுப்பவும்.'
                    : 'Draft only — copy and share with your lender branch.'}
                </span>
                <button
                  type="button"
                  className="fp-ai-badge-btn tamil-text"
                  onClick={handleCopyTicket}
                  style={{ minHeight: 36 }}
                >
                  {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                  <span>
                    {copied
                      ? isTa ? 'நகலெடுக்கப்பட்டது' : 'Copied'
                      : isTa ? 'வரைவை நகலெடு' : 'Copy Ticket Draft'}
                  </span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
