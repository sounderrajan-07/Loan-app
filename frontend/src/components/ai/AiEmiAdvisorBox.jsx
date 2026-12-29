import React, { useState, useRef } from 'react';
import { Sparkles, Loader2, Square } from 'lucide-react';
import { aiApi } from '../../services/aiApi';
import { formatINR, cleanAiText } from './aiFormat';
import { useVoiceRecorder, VoiceMicButton } from '../VoiceInput';

export default function AiEmiAdvisorBox({ lang = 'en', onApplyOption = null }) {
  const isTa = String(lang || '').toLowerCase().startsWith('ta');
  const [goalText, setGoalText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const loadingRef = useRef(false);

  loadingRef.current = loading;

  async function submitGoal(textOverride = null) {
    const trimmed = String(textOverride ?? goalText).trim();
    if (!trimmed || loadingRef.current) return;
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

  const voice = useVoiceRecorder({
    lang,
    mode: 'auto',
    onTranscript: (text) => {
      if (text) setGoalText(text);
    },
  });

  async function handleAsk(e) {
    e.preventDefault();
    if (loadingRef.current || voice.finalizing) return;

    let target = goalText.trim();
    if (voice.listening) {
      const flushed = await voice.finalizeAndGetTranscript();
      target = (flushed || goalText).trim();
    } else if (voice.paused) {
      const consumed = voice.consumeTranscript();
      target = (consumed || goalText).trim();
    }

    if (!target) return;
    setGoalText(target);
    submitGoal(target);
  }

  function handleClearVoiceAndInput() {
    voice.clear();
    setGoalText('');
  }

  const hasText = Boolean(goalText.trim());
  const isRecording = voice.listening;
  const isFinalizing = voice.finalizing;
  const primaryDisabled = loading || isFinalizing || (!hasText && !isRecording);

  const primaryLabel = isFinalizing
    ? (isTa ? 'உரையை மாற்றுகிறேன்…' : 'Transcribing…')
    : isRecording
      ? (hasText
        ? (isTa ? 'நிறுத்தி பரிந்துரை' : 'Stop & Suggest')
        : (isTa ? 'நிறுத்தி உரையைப் பெறு' : 'Use Voice'))
      : (isTa ? 'திட்டம் பரிந்துரை' : 'Suggest Plan');

  const primaryAriaLabel = isFinalizing
    ? (isTa ? 'உரையை மாற்றுகிறேன்' : 'Transcribing voice input')
    : isRecording
      ? (hasText
        ? (isTa ? 'பதிவை நிறுத்தி திட்டத்தை பரிந்துரைக்கவும்' : 'Stop recording and suggest EMI plan')
        : (isTa ? 'பதிவை நிறுத்தி உரையை மாற்றவும்' : 'Stop and transcribe'))
      : (isTa ? 'திட்டம் பரிந்துரை' : 'Suggest Plan');

  const noticeClass = voice.noticeTone === 'error'
    ? 'text-xs text-red-700 dark:text-red-300 tamil-text'
    : 'text-xs text-amber-700 dark:text-amber-300 tamil-text';

  return (
    <div className="fp-ai-card" style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <Sparkles size={16} style={{ color: 'var(--ai-accent)' }} />
        <strong style={{ fontSize: 14 }}>
          {isTa ? 'ஸ்மார்ட் EMI திட்டமிடுபவர்' : 'Smart EMI Planner'}
        </strong>
      </div>
      <form onSubmit={handleAsk} className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="fp-ai-input-pill">
          <input
            type="text"
            className="fp-ai-input min-w-0 flex-1"
            value={goalText}
            onChange={(e) => setGoalText(e.target.value)}
            maxLength={600}
            aria-label={isTa ? 'உங்கள் கடன் இலக்கு' : 'Describe your loan goal and monthly budget'}
            placeholder={
              isFinalizing
                ? (isTa ? 'உரையை மாற்றுகிறேன்…' : 'Transcribing…')
                : voice.listening
                  ? (isTa ? 'கேட்கிறேன்… பேசுங்கள்' : 'Listening… speak now')
                  : voice.paused
                    ? (isTa ? 'இடைநிறுத்தப்பட்டது — தொடர மைக்கைத் தட்டவும்' : 'Paused — tap mic to resume or edit')
                    : isTa
                      ? 'தட்டச்சு அல்லது பேசுங்கள்: எ.கா. ₹3,00,000, 18%, மாதம் ₹15,000'
                      : 'Type or speak: e.g. ₹3,00,000 at 18%, ₹15,000/month'
            }
          />
          <VoiceMicButton
            voiceState={voice.voiceState}
            listening={voice.listening}
            finalizing={isFinalizing}
            audioLevels={voice.audioLevels}
            elapsedText={voice.elapsedText}
            showClear={hasText}
            onClear={handleClearVoiceAndInput}
            disabled={loading}
            lang={lang}
            onClick={() => voice.toggle(goalText)}
          />
        </div>
        <button
          type="submit"
          className="fp-ai-badge-btn fp-ai-badge-btn--full-mobile shrink-0"
          disabled={primaryDisabled}
          aria-label={primaryAriaLabel}
          title={primaryAriaLabel}
          style={{ padding: '8px 16px', backgroundColor: 'var(--ai-accent)', color: '#ffffff', height: 44 }}
        >
          {loading || isFinalizing ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : isRecording && !hasText ? (
            <Square size={12} className="fill-current" aria-hidden="true" />
          ) : (
            <Sparkles size={14} aria-hidden="true" />
          )}
          <span>{primaryLabel}</span>
        </button>
      </form>

      {voice.notice && (
        <div
          aria-live="polite"
          className={noticeClass}
          style={{ marginTop: 6 }}
        >
          {voice.notice}
        </div>
      )}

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
