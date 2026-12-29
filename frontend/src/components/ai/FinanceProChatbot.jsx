import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ChevronLeft, Send, Trash2, RotateCcw } from 'lucide-react';
import { aiApi } from '../../services/aiApi';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { useVoiceRecorder, VoiceMicButton } from '../VoiceInput';

const AI_ICON_SRC = '/images/financepro-ai-icon.png';

const AI_TOGGLE_EVENT = 'fp-ai-toggle';
const AI_STATE_EVENT = 'fp-ai-state';

export function toggleAiChatbot() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AI_TOGGLE_EVENT));
  }
}

export function AiHeaderButton({ lang = 'en', className = '' }) {
  const isTa = String(lang || '').toLowerCase().startsWith('ta');
  const [active, setActive] = useState(false);

  useEffect(() => {
    const onState = (e) => setActive(Boolean(e?.detail?.open));
    window.addEventListener(AI_STATE_EVENT, onState);
    return () => window.removeEventListener(AI_STATE_EVENT, onState);
  }, []);

  return (
    <button
      type="button"
      className={`fp-ai-header-btn ${active ? 'is-active' : ''} ${className}`.trim()}
      onClick={toggleAiChatbot}
      aria-label={isTa ? 'FinancePro AI திற' : 'Open FinancePro AI'}
      title="FinancePro AI"
      aria-expanded={active}
    >
      <img
        src={AI_ICON_SRC}
        alt=""
        aria-hidden="true"
        className="fp-ai-icon-img"
      />
    </button>
  );
}

/**
 * Lightweight, XSS-safe Markdown renderer for chat messages.
 * Renders **bold**, *italic*, `inline code`, bullet/numbered lists, and paragraphs
 * using pure React nodes (no dangerouslySetInnerHTML, zero raw ** asterisks).
 */
function renderInline(text, keyPrefix) {
  const str = String(text || '');
  const nodes = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match;
  let partIdx = 0;

  while ((match = tokenRegex.exec(str)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(str.slice(lastIndex, match.index).replace(/\*+/g, '').replace(/`+/g, ''));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={`${keyPrefix}-b-${partIdx}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={`${keyPrefix}-c-${partIdx}`} className="fp-ai-inline-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={`${keyPrefix}-i-${partIdx}`}>{token.slice(1, -1)}</em>);
    } else {
      nodes.push(token);
    }
    partIdx += 1;
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < str.length) {
    nodes.push(str.slice(lastIndex).replace(/\*+/g, '').replace(/`+/g, ''));
  }
  return nodes;
}

function FormattedMessage({ text }) {
  const cleaned = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/gm, '')
    .replace(/:\s+[-•*]\s+(?=\*\*|[A-Za-z0-9₹])/g, ':\n- ')
    .replace(/\s+[-•*]\s+(?=\*\*)/g, '\n- ')
    .replace(/^\s*\|\s*/gm, '')
    .replace(/\s*\|\s*$/gm, '')
    .replace(/\s*\|\s*/g, ', ')
    .replace(/(₹[\d,]+\.\d)(?!\d)/g, '$10')
    .trim();
  if (!cleaned) return null;

  const lines = cleaned.split('\n');
  const blocks = [];
  let listType = null;
  let listItems = [];

  const flushList = (keySuffix) => {
    if (!listItems.length) return;
    if (listType === 'ol') {
      blocks.push(
        <ol key={`ol-${keySuffix}`} className="fp-ai-md-list fp-ai-md-list--ol">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ol-${keySuffix}-${idx}`)}</li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul key={`ul-${keySuffix}`} className="fp-ai-md-list">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ul-${keySuffix}-${idx}`)}</li>
          ))}
        </ul>
      );
    }
    listType = null;
    listItems = [];
  };

  lines.forEach((rawLine, i) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(i);
      return;
    }

    const bulletMatch = line.match(/^[-•*]\s+(.*)$/);
    const numMatch = line.match(/^\d+[.)]\s+(.*)$/);

    if (bulletMatch) {
      if (listType && listType !== 'ul') flushList(i);
      listType = 'ul';
      listItems.push(bulletMatch[1]);
    } else if (numMatch) {
      if (listType && listType !== 'ol') flushList(i);
      listType = 'ol';
      listItems.push(numMatch[1]);
    } else {
      flushList(i);
      const headingCleaned = line.replace(/^#{1,6}\s+/, '');
      blocks.push(
        <p key={`p-${i}`} className="fp-ai-md-p" style={{ whiteSpace: 'pre-line' }}>
          {renderInline(headingCleaned, `p-${i}`)}
        </p>
      );
    }
  });
  flushList('end');

  return <div className="fp-ai-md">{blocks}</div>;
}

export default function FinanceProChatbot({
  role = 'public',
  lang = 'en',
  pageContext = {},
  authToken = null,
  userName = '',
  hasPrimaryFab = false,
  hideMobileFab = false,
}) {
  const userInitials = (() => {
    const parts = String(userName || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length > 0) {
      return parts
        .slice(0, 2)
        .map((p) => p.charAt(0))
        .join('')
        .toUpperCase();
    }
    if (role === 'customer') return 'C';
    if (role === 'owner') return 'O';
    if (role === 'staff') return 'S';
    return 'U';
  })();
  const isTa = String(lang || '').toLowerCase().startsWith('ta');
  const isStaff = role === 'staff' || role === 'owner';
  const isMobile = useMediaQuery('(max-width: 767px)');
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [lastFailedText, setLastFailedText] = useState(null);
  const [viewportStyle, setViewportStyle] = useState(null);
  const bodyRef = useRef(null);
  const inputRef = useRef(null);

  const subtitle = isTa ? 'கடன் & EMI உதவி' : 'Loan & EMI Help';

  useEffect(() => {
    const onToggle = () => setOpen((v) => !v);
    window.addEventListener(AI_TOGGLE_EVENT, onToggle);
    return () => window.removeEventListener(AI_TOGGLE_EVENT, onToggle);
  }, []);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent(AI_STATE_EVENT, { detail: { open } }));
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (open && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [messages, open, sending]);

  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [open]);

  // Mobile (<768px): lock background scroll and track visualViewport so the
  // full-screen chat cleanly resizes when the soft keyboard opens.
  useEffect(() => {
    if (!open || !isMobile || typeof window === 'undefined') {
      setViewportStyle(null);
      return undefined;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const updateViewport = () => {
      const vv = window.visualViewport;
      if (!vv) {
        setViewportStyle(null);
        return;
      }
      setViewportStyle({
        height: `${Math.round(vv.height)}px`,
        top: `${Math.round(vv.offsetTop)}px`,
      });
      if (bodyRef.current) {
        bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
      }
    };

    updateViewport();
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', updateViewport);
      vv.addEventListener('scroll', updateViewport);
    }
    window.addEventListener('resize', updateViewport);

    return () => {
      document.body.style.overflow = prevOverflow;
      if (vv) {
        vv.removeEventListener('resize', updateViewport);
        vv.removeEventListener('scroll', updateViewport);
      }
      window.removeEventListener('resize', updateViewport);
    };
  }, [open, isMobile]);

  const voice = useVoiceRecorder({
    lang,
    mode: 'auto',
    onTranscript: (text) => {
      if (text) setInput(text);
    },
  });

  function handleClearVoiceAndInput() {
    voice.clear();
    setInput('');
  }

  function handleClear() {
    voice.cancel();
    setMessages([]);
    setLastFailedText(null);
  }

  async function sendMessage(textOverride = null, isRetry = false) {
    const text = String(textOverride ?? input).trim();
    if (!text || sending) return;
    if (!isRetry) setInput('');
    setLastFailedText(null);

    const historyForApi = messages
      .filter((m) => m.role === 'user' || (m.role === 'assistant' && !m.isError && m.content))
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => {
      const cleaned = isRetry ? prev.filter((m) => !m.isError) : prev;
      return isRetry ? cleaned : [...cleaned, { role: 'user', content: text }];
    });
    setSending(true);

    try {
      const res = await aiApi.chat(
        {
          message: text,
          lang: isTa ? 'ta' : 'en',
          pageContext: { ...pageContext, page: typeof window !== 'undefined' ? window.location.pathname : '/' },
          history: historyForApi,
        },
        authToken
      );
      const replyText = String(res?.reply || '').trim();
      if (!replyText) {
        throw new Error(
          isTa
            ? 'பதில் காலியாக வந்தது. மீண்டும் முயற்சிக்கவும்.'
            : 'Received an empty response. Please tap Retry.'
        );
      }
      setMessages((prev) => [...prev, { role: 'assistant', content: replyText }]);
    } catch (err) {
      setLastFailedText(text);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          isError: true,
          content:
            err.message ||
            (isTa
              ? 'FinancePro உதவியாளர் தற்போது பிஸியாக உள்ளது. மீண்டும் முயற்சிக்கவும்.'
              : 'FinancePro Assistant is temporarily busy. Please try again.'),
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  if (!open) {
    if (hideMobileFab && isMobile) {
      return null;
    }
    return (
      <button
        type="button"
        className={`fp-ai-mobile-fab ${hasPrimaryFab ? 'fp-ai-mobile-fab--stacked' : ''}`.trim()}
        onClick={() => setOpen(true)}
        aria-label={isTa ? 'FinancePro உதவியாளர்' : 'FinancePro Assistant'}
        title={isTa ? 'FinancePro உதவியாளர்' : 'FinancePro Assistant'}
      >
        <img
          src={AI_ICON_SRC}
          alt=""
          aria-hidden="true"
          className="fp-ai-icon-img"
        />
      </button>
    );
  }

  const drawer = (
    <section
      className="fp-ai-drawer"
      role="dialog"
      aria-modal={isMobile ? 'true' : undefined}
      aria-label="FinancePro Assistant"
      style={isMobile && viewportStyle ? viewportStyle : undefined}
    >
      <header className="fp-ai-drawer-head shrink-0">
        <div className="fp-ai-drawer-title">
          <button
            type="button"
            className="fp-ai-icon-action"
            onClick={() => setOpen(false)}
            title={isTa ? 'பின்செல்' : 'Back'}
            aria-label={isTa ? 'பின்செல்' : 'Back'}
          >
            {isMobile ? <ChevronLeft size={22} strokeWidth={2} aria-hidden="true" /> : <ArrowLeft size={17} />}
          </button>
          <img
            src={AI_ICON_SRC}
            alt=""
            aria-hidden="true"
            className="fp-ai-drawer-avatar"
          />
          <div>
            <div className="fp-ai-head-name">
              {isTa ? 'FinancePro உதவியாளர்' : 'FinancePro Assistant'}
            </div>
            <div className="fp-ai-drawer-subtitle">{subtitle}</div>
          </div>
        </div>
        <div className="fp-ai-head-actions">
          <button
            type="button"
            className="fp-ai-icon-action"
            onClick={handleClear}
            title={isTa ? 'அரட்டையை அழி' : 'Clear Chat'}
            aria-label={isTa ? 'அரட்டையை அழி' : 'Clear Chat'}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </header>

      <div className="fp-ai-drawer-body flex-1 overflow-y-auto min-h-0" ref={bodyRef}>
        {messages.length === 0 ? (
          <div className="fp-ai-msg-row">
            <div className="fp-ai-msg fp-ai-msg--assistant tamil-text">
              {isTa
                ? 'வணக்கம்! English, தமிழ் அல்லது Tanglish-இல் கேளுங்கள் — கடன்கள், EMI கணக்கீடு, ரசீதுகள் குறித்து உதவுகிறேன்.'
                : 'Hi! Ask me in English, Tamil, or Tanglish about loans, EMI estimates, receipts, or your workspace.'}
            </div>
          </div>
        ) : (
          messages.map((m, idx) => {
            if (m.role === 'assistant' && !String(m.content || '').trim()) {
              return null;
            }
            if (m.role === 'user') {
              return (
                <div key={idx} className="fp-ai-msg-row fp-ai-msg-row--user">
                  <div className="fp-ai-msg fp-ai-msg--user tamil-text">{m.content}</div>
                  <span className="fp-ai-user-avatar" aria-hidden="true">{userInitials}</span>
                </div>
              );
            }
            if (m.isError) {
              return (
                <div key={idx} className="fp-ai-msg-row">
                  <div className="fp-ai-msg fp-ai-msg--error tamil-text">
                    <span>{m.content}</span>
                    {lastFailedText && idx === messages.length - 1 && (
                      <button
                        type="button"
                        className="fp-ai-retry-btn"
                        onClick={() => sendMessage(lastFailedText, true)}
                      >
                        <RotateCcw size={12} />
                        <span>{isTa ? 'மீண்டும் முயற்சி' : 'Retry'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            }
            return (
              <div key={idx} className="fp-ai-msg-row">
                <div className="fp-ai-msg fp-ai-msg--assistant tamil-text">
                  <FormattedMessage text={m.content} />
                </div>
              </div>
            );
          })
        )}

        {sending && (
          <div className="fp-ai-msg-row" aria-live="polite" aria-label="Typing">
            <div className="fp-ai-typing">
              <span className="fp-ai-typing-dot" />
              <span className="fp-ai-typing-dot" />
              <span className="fp-ai-typing-dot" />
            </div>
          </div>
        )}
      </div>

      <footer className="fp-ai-drawer-foot shrink-0">
        {voice.notice && (
          <div className="px-1 text-xs text-amber-700 dark:text-amber-300 tamil-text" aria-live="polite">
            {voice.notice}
          </div>
        )}
        <form
          className="fp-ai-input-row"
          onSubmit={(e) => {
            e.preventDefault();
            const target = (voice.listening ? voice.consumeTranscript() || input : input).trim();
            if (!target) return;
            if (voice.paused) voice.consumeTranscript();
            setInput(target);
            sendMessage(target);
          }}
        >
          <div className="fp-ai-input-pill">
            <input
              ref={inputRef}
              type="text"
              className="fp-ai-input tamil-text min-w-0 flex-1"
              maxLength={1200}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                voice.listening
                  ? (isTa ? 'கேட்கிறேன்… பேசுங்கள்' : 'Listening… speak now')
                  : voice.paused
                    ? (isTa ? 'இடைநிறுத்தப்பட்டது — தொடர மைக்கைத் தட்டவும்' : 'Paused — tap mic to resume or edit')
                    : isTa
                      ? 'English, தமிழ், Tanglish-இல் கேளுங்கள்...'
                      : 'Ask in English, Tamil, or Tanglish...'
              }
              aria-label="Message FinancePro Assistant"
            />
            <VoiceMicButton
              voiceState={voice.voiceState}
              listening={voice.listening}
              elapsedText={voice.elapsedText}
              showClear={Boolean(input.trim())}
              onClear={handleClearVoiceAndInput}
              disabled={sending}
              lang={lang}
              onClick={() => voice.toggle(input)}
            />
          </div>
          <button
            type="submit"
            className="fp-ai-send-btn"
            disabled={sending || !input.trim()}
            aria-label={isTa ? 'அனுப்பு' : 'Send'}
          >
            <Send size={15} />
          </button>
        </form>
        <div className="fp-ai-disclaimer">
          {isTa
            ? 'அதிகாரப்பூர்வ தொகைகள் உங்கள் கடன் பதிவேட்டில் இருந்து வரும்.'
            : 'Official figures come from your loan ledger.'}
        </div>
      </footer>
    </section>
  );

  if (isMobile && typeof document !== 'undefined') {
    return createPortal(drawer, document.body);
  }
  return drawer;
}
