import React, { useState, useEffect } from 'react';
import { Sparkles, ArrowLeft, Loader2 } from 'lucide-react';
import { aiApi } from '../../services/aiApi';
import { formatINR as inr, cleanAiText } from './aiFormat';

export default function ReceiptExplainDrawer({
  receiptId = null,
  loanId = null,
  lang = 'en',
  authToken = null,
  onClose,
}) {
  const isTa = String(lang || '').toLowerCase().startsWith('ta');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [explanation, setExplanation] = useState('');
  const [breakdown, setBreakdown] = useState(null);

  const [extraAmount, setExtraAmount] = useState('10000');
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState(null);
  const [simError, setSimError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    aiApi
      .explainReceipt({ receiptId, loanId, lang: isTa ? 'ta' : 'en' }, authToken)
      .then((res) => {
        if (!active) return;
        setExplanation(res.explanation || '');
        setBreakdown(res.breakdown || null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || (isTa ? 'விளக்கம் கிடைக்கவில்லை.' : 'Explanation unavailable.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [receiptId, loanId, isTa, authToken]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleSimulate(e) {
    e.preventDefault();
    const targetLoanId = loanId || breakdown?.loanId;
    const amt = Number(extraAmount);
    if (!targetLoanId || !Number.isFinite(amt) || amt <= 0) return;
    setSimLoading(true);
    setSimError('');
    try {
      const res = await aiApi.prepayCoach(
        { loanId: targetLoanId, extraAmount: amt, lang: isTa ? 'ta' : 'en' },
        authToken
      );
      setSimResult(res);
    } catch (err) {
      setSimError(err.message || (isTa ? 'கணக்கீடு தோல்வியடைந்தது.' : 'Simulation failed.'));
    } finally {
      setSimLoading(false);
    }
  }

  return (
    <div
      className="fp-ai-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="AI Explanation"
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
              {receiptId
                ? (isTa ? 'ரசீது விளக்கம்' : 'Plain-Language Receipt Explainer')
                : (isTa ? 'கடன் விளக்கம் & முன்பணம்' : 'Loan Explainer & Prepay Coach')}
            </strong>
          </div>
        </div>

        {loading ? (
          <div style={{ padding: 18, textAlign: 'center', fontSize: 13, color: 'var(--ai-muted)' }}>
            <Loader2 size={16} className="animate-spin" style={{ display: 'inline', marginRight: 6 }} />
            {isTa ? 'பகுப்பாய்கிறது...' : 'Explaining in plain language...'}
          </div>
        ) : error ? (
          <div style={{ fontSize: 13, color: 'var(--danger, #b91c1c)' }}>{error}</div>
        ) : (
          <>
            <div
              style={{
                padding: 12,
                borderRadius: 10,
                backgroundColor: 'var(--ai-surface)',
                border: '1px solid var(--ai-border)',
                fontSize: 13,
                lineHeight: 1.55,
                whiteSpace: 'pre-line',
              }}
            >
              {cleanAiText(explanation)}
            </div>

            {breakdown && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, fontSize: 12 }}>
                {breakdown.principalPart !== undefined && (
                  <div style={{ padding: 8, border: '1px solid var(--ai-border)', borderRadius: 8 }}>
                    <div style={{ color: 'var(--ai-muted)' }}>{isTa ? 'அசல்' : 'Principal'}</div>
                    <strong>{inr(breakdown.principalPart)}</strong>
                  </div>
                )}
                {breakdown.interestPart !== undefined && (
                  <div style={{ padding: 8, border: '1px solid var(--ai-border)', borderRadius: 8 }}>
                    <div style={{ color: 'var(--ai-muted)' }}>{isTa ? 'வட்டி' : 'Interest'}</div>
                    <strong>{inr(breakdown.interestPart)}</strong>
                  </div>
                )}
                {breakdown.penaltyPart > 0 && (
                  <div style={{ padding: 8, border: '1px solid var(--ai-border)', borderRadius: 8 }}>
                    <div style={{ color: 'var(--ai-muted)' }}>{isTa ? 'அபராதம்' : 'Penalty'}</div>
                    <strong>{inr(breakdown.penaltyPart)}</strong>
                  </div>
                )}
                {breakdown.remainingPrincipal !== undefined && (
                  <div style={{ padding: 8, border: '1px solid var(--ai-border)', borderRadius: 8 }}>
                    <div style={{ color: 'var(--ai-muted)' }}>{isTa ? 'மீதி அசல்' : 'Remaining Principal'}</div>
                    <strong>{inr(breakdown.remainingPrincipal)}</strong>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {loanId && (
          <div style={{ marginTop: 8, paddingTop: 12, borderTop: '1px solid var(--ai-border)' }}>
            <strong style={{ fontSize: 13, display: 'block', marginBottom: 8 }}>
              {isTa ? 'முன்கூட்டியே செலுத்தும் சிமுலேட்டர் (What-If)' : 'Prepayment & Closure Coach ("What-If")'}
            </strong>
            <form onSubmit={handleSimulate} style={{ display: 'flex', gap: 8 }}>
              <input
                type="number"
                min="100"
                step="100"
                className="fp-ai-input"
                value={extraAmount}
                onChange={(e) => setExtraAmount(e.target.value)}
                aria-label={isTa ? 'கூடுதல் தொகை (₹)' : 'Extra payment amount in rupees'}
                placeholder={isTa ? 'கூடுதல் தொகை (₹)' : 'Extra payment (₹)'}
              />
              <button
                type="submit"
                className="fp-ai-badge-btn"
                disabled={simLoading}
                style={{ backgroundColor: 'var(--ai-accent)', color: '#fff', padding: '8px 12px' }}
              >
                {simLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span>{isTa ? 'கணக்கிடு' : 'Simulate'}</span>
              </button>
            </form>
            {simError && <div style={{ fontSize: 12, color: 'var(--danger, #b91c1c)', marginTop: 6 }}>{simError}</div>}
            {simResult && (
              <div style={{ marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: 'var(--ai-surface)', fontSize: 12, lineHeight: 1.5 }}>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 6 }}>
                  <span><strong>{simResult.simulation?.monthsSaved}</strong> {isTa ? 'மாதங்கள் மிச்சம்' : 'months saved'}</span>
                  <span><strong>{inr(simResult.simulation?.interestSaved)}</strong> {isTa ? 'வட்டி மிச்சம்' : 'interest saved'}</span>
                </div>
                <div style={{ whiteSpace: 'pre-line' }}>{cleanAiText(simResult.explanation)}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
