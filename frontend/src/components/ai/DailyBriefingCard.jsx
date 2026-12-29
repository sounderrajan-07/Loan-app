import React, { useState, useCallback } from 'react';
import { Sparkles, RefreshCw, Loader2, Route, ChevronDown } from 'lucide-react';
import { aiApi } from '../../services/aiApi';
import { formatINR, cleanAiText } from './aiFormat';

export default function DailyBriefingCard({ lang = 'en', previewText = '', icon: IconComponent = Sparkles, iconClassName = '' }) {
  const isTa = String(lang || '').toLowerCase().startsWith('ta');
  const [expanded, setExpanded] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [routeOpen, setRouteOpen] = useState(false);
  const [routeData, setRouteData] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);

  const loadBriefing = useCallback(
    async (refresh = false) => {
      setLoading(true);
      setError('');
      try {
        const res = await aiApi.dailyBriefing({ lang: isTa ? 'ta' : 'en', refresh });
        setData(res);
      } catch (err) {
        setError(err.message || (isTa ? 'சுருக்கம் கிடைக்கவில்லை.' : 'Briefing temporarily unavailable.'));
      } finally {
        setLoading(false);
      }
    },
    [isTa]
  );

  function handleToggle() {
    const next = !expanded;
    setExpanded(next);
    if (next && !data && !loading) {
      loadBriefing(false);
    }
  }

  async function toggleRoutePlan() {
    if (routeOpen) {
      setRouteOpen(false);
      return;
    }
    setRouteOpen(true);
    if (routeData) return;
    setRouteLoading(true);
    try {
      const res = await aiApi.routePlan({ lang: isTa ? 'ta' : 'en' });
      setRouteData(res);
    } catch {
      setRouteData({ error: isTa ? 'வழித்தடத் திட்டம் கிடைக்கவில்லை.' : 'Route plan temporarily unavailable.' });
    } finally {
      setRouteLoading(false);
    }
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
          <IconComponent size={15} className={iconClassName || 'fp-ai-accordion-icon'} aria-hidden="true" />
          <span className="fp-ai-accordion-title">{isTa ? 'தினசரி சுருக்கம்' : 'Daily Briefing'}</span>
          {previewText && <span className="fp-ai-accordion-preview tabular">{previewText}</span>}
        </span>
        <ChevronDown
          size={16}
          className={`fp-ai-accordion-chevron ${expanded ? 'is-rotated' : ''}`}
          aria-hidden="true"
        />
      </button>

      {expanded && (
        <div className="fp-ai-accordion-body">
          <div className="fp-ai-actions-row" style={{ marginBottom: 10, justifyContent: 'flex-start' }}>
            <button type="button" className="fp-ai-badge-btn" onClick={toggleRoutePlan}>
              <Route size={13} />
              <span>{isTa ? 'வழித்தடத் திட்டம்' : 'Route Plan'}</span>
            </button>
            <button
              type="button"
              className="fp-ai-badge-btn"
              onClick={() => loadBriefing(true)}
              disabled={loading}
              aria-label={isTa ? 'புதுப்பி' : 'Refresh briefing'}
            >
              {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              <span>{isTa ? 'புதுப்பி' : 'Refresh'}</span>
            </button>
          </div>

          {loading && !data ? (
            <div style={{ fontSize: 13, color: 'var(--ai-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Loader2 size={14} className="animate-spin" />
              <span>{isTa ? 'இன்றைய வசூல் விவரங்களை தயாரிக்கிறது...' : 'Preparing today\'s collection summary...'}</span>
            </div>
          ) : error ? (
            <div style={{ fontSize: 12.5, color: 'var(--ai-muted)' }}>{error}</div>
          ) : data?.bullets?.length ? (
            <ul
              style={{
                margin: 0,
                paddingLeft: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                fontSize: 13,
                lineHeight: 1.5,
              }}
            >
              {data.bullets.map((b, i) => (
                <li key={i} style={{ whiteSpace: 'pre-line' }}>{cleanAiText(b)}</li>
              ))}
            </ul>
          ) : null}

          {routeOpen && (
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--ai-border)' }}>
              {routeLoading ? (
                <div style={{ fontSize: 12, color: 'var(--ai-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Loader2 size={13} className="animate-spin" />
                  <span>{isTa ? 'பகுதி வாரியான முன்னுரிமை கணக்கிடுகிறது...' : 'Ranking area visit priorities...'}</span>
                </div>
              ) : routeData?.error ? (
                <div style={{ fontSize: 12, color: 'var(--ai-muted)' }}>{routeData.error}</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 12.5, lineHeight: 1.55, whiteSpace: 'pre-line' }}>
                    {cleanAiText(routeData?.summary)}
                  </div>
                  {(routeData?.prioritizedQueue || []).slice(0, 4).map((group) => (
                    <div
                      key={group.area}
                      style={{
                        border: '1px solid var(--ai-border)',
                        borderRadius: 10,
                        padding: '8px 10px',
                        backgroundColor: 'var(--ai-surface)',
                        fontSize: 12,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                        <span>{group.area} ({group.stopCount})</span>
                        <span>{formatINR(group.totalAtRisk)}</span>
                      </div>
                      <div style={{ color: 'var(--ai-muted)', fontSize: 11, marginTop: 2 }}>
                        Max {group.maxDaysPastDue} DPD · Top: {group.stops?.[0]?.customerName || '—'}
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
