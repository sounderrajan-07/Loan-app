import React, { useState, useEffect, useCallback } from 'react';
import { Sparkles, ArrowLeft, Copy, Check, ExternalLink, Loader2 } from 'lucide-react';
import { aiApi } from '../../services/aiApi';
import { cleanAiText } from './aiFormat';

export default function ReminderDraftModal({ loanId, initialLang = 'en', onClose }) {
  const [lang, setLang] = useState(String(initialLang).startsWith('ta') ? 'ta' : 'en');
  const isTa = lang === 'ta';
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [toneTier, setToneTier] = useState(null);
  const [whatsappUrl, setWhatsappUrl] = useState(null);
  const [ledgerSummary, setLedgerSummary] = useState(null);
  const [copied, setCopied] = useState(false);

  const generate = useCallback(async (targetLang) => {
    if (!loanId) return;
    setLoading(true);
    setError('');
    try {
      const res = await aiApi.reminderDraft({ loanId, lang: targetLang, channel: 'whatsapp' });
      setDraft(cleanAiText(res.message || ''));
      setToneTier(res.toneTier || null);
      setWhatsappUrl(res.whatsappUrl || null);
      setLedgerSummary(res.ledgerSummary || null);
    } catch (err) {
      setError(err.message || (targetLang === 'ta' ? 'நினைவூட்டல் உருவாக்க முடியவில்லை.' : 'Failed to draft reminder.'));
    } finally {
      setLoading(false);
    }
  }, [loanId]);

  useEffect(() => {
    generate(lang);
  }, [lang, generate]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function handleCopy() {
    if (!draft) return;
    navigator.clipboard?.writeText(draft);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const finalWhatsappUrl = ledgerSummary?.phone && draft
    ? `https://wa.me/${String(ledgerSummary.phone).replace(/\D/g, '').length === 10 ? '91' : ''}${String(ledgerSummary.phone).replace(/\D/g, '')}?text=${encodeURIComponent(draft)}`
    : whatsappUrl;

  return (
    <div
      className="fp-ai-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Draft Reminder"
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div className="fp-ai-modal">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: 10 }}>
          <button type="button" className="fp-ai-badge-btn fp-ai-badge-btn--icon" onClick={onClose} aria-label={isTa ? 'பின்செல்' : 'Back'}>
            <ArrowLeft size={15} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={16} style={{ color: 'var(--ai-accent)' }} />
            <strong style={{ fontSize: 15 }}>
              {isTa ? 'AI நினைவூட்டல் வரைவு' : 'AI Reminder Draft'}
            </strong>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="fp-ai-badge-btn"
              style={lang === 'en' ? { backgroundColor: 'var(--ai-accent)', color: '#fff' } : undefined}
              onClick={() => setLang('en')}
            >
              EN
            </button>
            <button
              type="button"
              className="fp-ai-badge-btn"
              style={lang === 'ta' ? { backgroundColor: 'var(--ai-accent)', color: '#fff' } : undefined}
              onClick={() => setLang('ta')}
            >
              தமிழ்
            </button>
          </div>
          {toneTier?.label && (
            <span className="fp-ai-risk-pill fp-ai-risk-pill--watch">{toneTier.label}</span>
          )}
        </div>

        {loading ? (
          <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: 'var(--ai-muted)' }}>
            <Loader2 size={18} className="animate-spin" style={{ display: 'inline', marginRight: 8 }} />
            {isTa ? 'செய்தி தயாராகிறது...' : 'Drafting reminder...'}
          </div>
        ) : error ? (
          <div style={{ fontSize: 13, color: 'var(--danger, #b91c1c)' }}>{error}</div>
        ) : (
          <textarea
            className="fp-ai-input"
            rows={5}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            style={{ width: '100%', resize: 'vertical', lineHeight: 1.5 }}
          />
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="fp-ai-badge-btn" onClick={handleCopy} disabled={!draft || loading}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? (isTa ? 'நகலெடுக்கப்பட்டது' : 'Copied') : (isTa ? 'நகலெடு' : 'Copy')}</span>
          </button>
          {finalWhatsappUrl && (
            <a
              href={finalWhatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="fp-ai-badge-btn"
              style={{ backgroundColor: '#15803d', borderColor: '#15803d', color: '#ffffff', textDecoration: 'none' }}
            >
              <ExternalLink size={14} />
              <span>{isTa ? 'WhatsApp-இல் திற' : 'Open WhatsApp'}</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
