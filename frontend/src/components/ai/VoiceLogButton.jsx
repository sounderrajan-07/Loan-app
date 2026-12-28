import React, { useState, useRef } from 'react';
import { Mic, Square, Loader2 } from 'lucide-react';
import { aiApi } from '../../services/aiApi';

export default function VoiceLogButton({ lang = 'en', onParsed }) {
  const isTa = String(lang || '').toLowerCase().startsWith('ta');
  const [listening, setListening] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [status, setStatus] = useState('');
  const recRef = useRef(null);

  function startOrStop() {
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }

    const SpeechRecognition =
      typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SpeechRecognition) {
      setStatus(
        isTa
          ? 'இந்த உலாவியில் குரல் உள்ளீடு ஆதரிக்கப்படவில்லை.'
          : 'Voice input is not supported in this browser.'
      );
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = isTa ? 'ta-IN' : 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recRef.current = recognition;

    recognition.onresult = async (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      if (!transcript.trim()) return;
      setParsing(true);
      setStatus(`"${transcript}"`);
      try {
        const res = await aiApi.voiceParse({ transcript, lang: isTa ? 'ta' : 'en' });
        if (res?.draft && onParsed) {
          onParsed(res.draft, transcript);
          setStatus(
            isTa
              ? 'குரல் பதிவு நிரப்பப்பட்டது — சரிபார்க்கவும்.'
              : 'Voice entry pre-filled — please confirm before saving.'
          );
        }
      } catch (err) {
        setStatus(err.message || (isTa ? 'பகுக்க முடியவில்லை.' : 'Could not parse voice entry.'));
      } finally {
        setParsing(false);
      }
    };

    recognition.onerror = () => {
      setListening(false);
      setStatus(isTa ? 'ஒலி பதிவு தோல்வியடைந்தது.' : 'Voice capture failed.');
    };

    recognition.onend = () => {
      setListening(false);
    };

    setStatus(isTa ? 'பேசுங்கள்...' : 'Listening...');
    setListening(true);
    recognition.start();
  }

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6, flexShrink: 0 }}>
      <button
        type="button"
        className="fp-ai-badge-btn"
        onClick={startOrStop}
        disabled={parsing}
        style={listening ? { backgroundColor: '#b91c1c', borderColor: '#b91c1c', color: '#fff' } : undefined}
      >
        {parsing ? (
          <Loader2 size={14} className="animate-spin" />
        ) : listening ? (
          <Square size={13} />
        ) : (
          <Mic size={14} />
        )}
        <span>
          {listening
            ? (isTa ? 'நிறுத்து' : 'Stop')
            : (isTa ? 'குரல் பதிவு' : 'Voice Log')}
        </span>
      </button>
      {status && <span aria-live="polite" style={{ fontSize: 11, lineHeight: 1.4, color: 'var(--ai-muted)', maxWidth: 260, marginTop: 2 }}>{status}</span>}
    </div>
  );
}
