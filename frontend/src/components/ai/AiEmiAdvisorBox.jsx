import React, { useState } from 'react';
import { Sparkles, Loader2 } from 'lucide-react';
import { aiApi } from '../../services/aiApi';
import { formatINR, cleanAiText } from './aiFormat';

export default function AiEmiAdvisorBox({ lang = 'en', onApplyOption = null }) {
  const isTa = String(lang || '').toLowerCase().startsWith('ta');
  const [goalText, setGoalText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  async function handleAsk(e) {
    e.preventDefault();
    const trimmed = goalText.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError('');
    try {
      const data = await aiApi.emiAdvisor({ goalText: trimmed, lang: isTa ? 'ta' : 'en' });
      setResult(data);
    } catch (err) {
      setError(err.message || (isTa ? 'AI இப்போது கிடைக்கவில்லை.' : 'AI advisor is temporarily unavailable.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fp-ai-card" style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <Sparkles size={16} style={{ color: 'var(--ai-accent)' }} />
        <strong style={{ fontSize: 14 }}>
          {isTa ? 'AI EMI இலக்கு ஆலோசகர்' : 'AI EMI Goal Advisor'}
        </strong>
      </div>
      <form onSubmit={handleAsk} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input
          type="text"
          className="fp-ai-input"
          value={goalText}
          onChange={(e) => setGoalText(e.target.value)}
          maxLength={600}
          aria-label={isTa ? 'உங்கள் கடன் இலக்கு' : 'Describe your loan goal and monthly budget'}
          placeholder={
            isTa
              ? 'எ.கா: ₹3 லட்சம் கடன் வேண்டும், மாதம் ₹15,000 செலுத்த முடியும்'
              : 'e.g. I need ₹3,00,000 at 18% and can pay ₹15,000/month'
          }
        />
        <button
          type="submit"
          className="fp-ai-badge-btn"
          disabled={loading || !goalText.trim()}
          style={{ padding: '8px 14px', backgroundColor: 'var(--ai-accent)', color: '#ffffff' }}
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
          <span>{isTa ? 'பரிந்துரை பெறு' : 'Find Best Tenure'}</span>
        </button>
      </form>

      {error && (
        <div style={{ marginTop: 8, fontSize: 12, color: 'var(--danger, #b91c1c)' }}>{error}</div>
      )}

      {result && (
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--ai-text)', whiteSpace: 'pre-line' }}>
            {cleanAiText(result.explanation)}
          </div>
          {Array.isArray(result.options) && result.options.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
              {result.options.map((opt) => (
                <div
                  key={opt.tenureMonths}
                  style={{
                    border: '1px solid var(--ai-border)',
                    borderRadius: 10,
                    padding: 10,
                    backgroundColor: 'var(--ai-surface)',
                    fontSize: 12,
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>
                    {opt.tenureMonths} {isTa ? 'மாதங்கள்' : 'months'}
                  </div>
                  <div>EMI: <strong>{formatINR(opt.emiAmount)}</strong></div>
                  <div style={{ color: 'var(--ai-muted)' }}>
                    {isTa ? 'வட்டி' : 'Interest'}: {formatINR(opt.totalInterest)}
                  </div>
                  {onApplyOption && (
                    <button
                      type="button"
                      className="fp-ai-badge-btn"
                      style={{ marginTop: 6 }}
                      onClick={() => onApplyOption(result.extracted, opt)}
                    >
                      {isTa ? 'கணக்கிடு' : 'Apply'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
