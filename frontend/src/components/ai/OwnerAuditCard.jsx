import React, { useState, useCallback } from 'react';
import { ShieldAlert, RefreshCw, Loader2, ChevronDown } from 'lucide-react';
import { aiApi } from '../../services/aiApi';
import { cleanAiText } from './aiFormat';

export default function OwnerAuditCard({ lang = 'en', days = 7 }) {
  const isTa = String(lang || '').toLowerCase().startsWith('ta');
  const [expanded, setExpanded] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await aiApi.auditAnomalies({ days, lang: isTa ? 'ta' : 'en' });
      setData(res);
    } catch (err) {
      setError(err.message || (isTa ? 'தணிக்கை விவரம் கிடைக்கவில்லை.' : 'Audit scan unavailable.'));
    } finally {
      setLoading(false);
    }
  }, [days, isTa]);

  function handleToggle() {
    const next = !expanded;
    setExpanded(next);
    if (next && !data && !loading) {
      load();
    }
  }

  const alertCount = data?.alerts?.length ?? null;
  let statusLabel = isTa ? 'சரிபார்க்க' : 'Tap to scan';
  let dotTone = 'neutral';
  if (loading) {
    statusLabel = isTa ? 'சரிபார்க்கிறது…' : 'Scanning…';
    dotTone = 'amber';
  } else if (error) {
    statusLabel = isTa ? 'கிடைக்கவில்லை' : 'Unavailable';
    dotTone = 'neutral';
  } else if (alertCount === 0) {
    statusLabel = isTa ? '0 எச்சரிக்கைகள்' : '0 alerts';
    dotTone = 'green';
  } else if (alertCount > 0) {
    statusLabel = isTa ? `${alertCount} எச்சரிக்கைகள்` : `${alertCount} ${alertCount === 1 ? 'alert' : 'alerts'}`;
    dotTone = 'red';
  }

  return (
    <div className={`fp-ai-accordion ${expanded ? 'is-open' : ''}`}>
      <button
        type="button"
        className="fp-ai-accordion-head"
        onClick={handleToggle}
        aria-expanded={expanded}
      >
        <span className="fp-ai-accordion-left">
          <ShieldAlert size={15} className="fp-ai-accordion-icon" aria-hidden="true" />
          <span className="fp-ai-accordion-title">{isTa ? 'தணிக்கை பாதுகாப்பு' : 'Audit Guard'}</span>
          <span className="fp-ai-accordion-status">
            <span className={`fp-ai-status-pip fp-ai-status-pip--${dotTone}`} aria-hidden="true" />
            <span>{statusLabel}</span>
          </span>
        </span>
        <ChevronDown
          size={16}
          className={`fp-ai-accordion-chevron ${expanded ? 'is-rotated' : ''}`}
          aria-hidden="true"
        />
      </button>

      {expanded && (
        <div className="fp-ai-accordion-body">
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
            <button type="button" className="fp-ai-badge-btn" onClick={load} disabled={loading}>
              {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              <span>{isTa ? 'மறுஆய்வு' : 'Rescan'}</span>
            </button>
          </div>

          {loading && !data ? (
            <div style={{ fontSize: 13, color: 'var(--ai-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Loader2 size={14} className="animate-spin" />
              <span>{isTa ? 'கணக்குகளை சரிபார்க்கிறது...' : 'Scanning recent payments & audit entries...'}</span>
            </div>
          ) : error ? (
            <div style={{ fontSize: 12.5, color: 'var(--ai-muted)' }}>{error}</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 13, lineHeight: 1.55, whiteSpace: 'pre-line' }}>
                {cleanAiText(data?.summary)}
              </div>
              {(data?.alerts || []).length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {data.alerts.slice(0, 6).map((a, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--ai-border)',
                        backgroundColor: 'var(--ai-surface)',
                        fontSize: 12,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                        <span
                          className={`fp-ai-risk-pill ${
                            a.severity === 'high' ? 'fp-ai-risk-pill--high' : 'fp-ai-risk-pill--watch'
                          }`}
                        >
                          {a.severity?.toUpperCase()}
                        </span>
                        <span>{cleanAiText(a.title, { preserveNewlines: false })}</span>
                      </div>
                      <div style={{ color: 'var(--ai-muted)', marginTop: 2, whiteSpace: 'pre-line' }}>
                        {cleanAiText(a.detail)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
