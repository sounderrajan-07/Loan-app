import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch, isAbortError } from '../api/client';
import { ArrowLeft, Search, Sparkles, X } from 'lucide-react';
import { isTamil, trText } from '../i18n/translations';
import { useMediaQuery } from '../lib/useMediaQuery';
import { aiApi } from '../services/aiApi';

function formatInr(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '';
  return `₹${num.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function HighlightMatch({ text, query }) {
  const str = String(text || '');
  const q = String(query || '').trim();
  if (!q || !str) return str;
  const idx = str.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return str;
  return (
    <>
      {str.slice(0, idx)}
      <mark className="fp-search-mark">{str.slice(idx, idx + q.length)}</mark>
      {str.slice(idx + q.length)}
    </>
  );
}

function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

export default function GlobalSearch({
  lang = 'en',
  canLoans = true,
  canCustomers = true,
  resetKey = '',
  onSelectCustomer,
  onSelectLoan,
  onSeeAllCustomers,
  onSeeAllLoans,
  mobileTriggerRefProp = null,
}) {
  const isSmallMobile = useMediaQuery('(max-width: 767px)');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [results, setResults] = useState({ customers: [], customersMore: false, loans: [], loansMore: false });
  const [activeIndex, setActiveIndex] = useState(-1);
  const [aiMode, setAiMode] = useState(false);
  const [aiLabel, setAiLabel] = useState('');

  async function runAiSearch() {
    const q = query.trim();
    if (!q) return;
    setOpen(true);
    setLoading(true);
    setError(false);
    setAiLabel('');
    try {
      const res = await aiApi.nlSearch({ query: q, lang: isTamil(lang) ? 'ta' : 'en' });
      setAiLabel(res.summaryLabel || '');
      setResults({
        customers: [],
        customersMore: false,
        loans: (res.results || []).map((l) => ({
          id: l.id,
          loan_number: l.loanNumber,
          customer_name: l.customerName,
          principal_amount: l.principalAmount,
          status: l.status,
        })),
        loansMore: false,
      });
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  const listboxId = useId();
  const rootRef = useRef(null);
  const desktopInputRef = useRef(null);
  const mobileInputRef = useRef(null);
  const mobileTriggerRef = useRef(null);
  const abortRef = useRef(null);
  const seqRef = useRef(0);

  const clearSearch = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    seqRef.current += 1;
    setQuery('');
    setOpen(false);
    setLoading(false);
    setError(false);
    setResults({ customers: [], customersMore: false, loans: [], loansMore: false });
    setActiveIndex(-1);
  }, []);

  // Clear query and results on logout or organization switch
  useEffect(() => {
    clearSearch();
    setMobileOpen(false);
  }, [resetKey, clearSearch]);

  const runSearch = useCallback(async (rawQuery) => {
    const q = rawQuery.trim();
    if (q.length < 2) {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      setLoading(false);
      setError(false);
      setResults({ customers: [], customersMore: false, loans: [], loansMore: false });
      setActiveIndex(-1);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    setLoading(true);
    setError(false);

    try {
      const enc = encodeURIComponent(q);
      const [custRes, loanRes] = await Promise.all([
        canCustomers ? apiFetch(`/customers?search=${enc}&limit=6`, { signal: controller.signal }) : Promise.resolve([]),
        canLoans ? apiFetch(`/loans?search=${enc}&limit=6`, { signal: controller.signal }) : Promise.resolve([]),
      ]);
      if (controller.signal.aborted || seq !== seqRef.current) return;
      const custArr = Array.isArray(custRes) ? custRes : [];
      const loanArr = Array.isArray(loanRes) ? loanRes : [];
      setResults({
        customers: custArr.slice(0, 5),
        customersMore: custArr.length > 5,
        loans: loanArr.slice(0, 5),
        loansMore: loanArr.length > 5,
      });
      setActiveIndex(-1);
      setLoading(false);
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted || seq !== seqRef.current) return;
      setLoading(false);
      setError(true);
      setResults({ customers: [], customersMore: false, loans: [], loansMore: false });
    }
  }, [canCustomers, canLoans]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      setLoading(false);
      setError(false);
      setResults({ customers: [], customersMore: false, loans: [], loansMore: false });
      setActiveIndex(-1);
      return undefined;
    }
    setLoading(true);
    setError(false);
    const timer = setTimeout(() => {
      runSearch(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query, runSearch]);

  useEffect(() => () => {
    if (abortRef.current) abortRef.current.abort();
  }, []);

  // Global keyboard shortcuts: Ctrl/Cmd+K and "/"
  useEffect(() => {
    const onKeyDown = (e) => {
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'k') {
        e.preventDefault();
        if (window.innerWidth < 900) {
          setMobileOpen(true);
        } else {
          desktopInputRef.current?.focus();
          setOpen(true);
        }
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditableTarget(e.target)) {
        e.preventDefault();
        if (window.innerWidth < 900) {
          setMobileOpen(true);
        } else {
          desktopInputRef.current?.focus();
          setOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close desktop dropdown on outside click
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  // Autofocus mobile input when overlay opens; return focus on close
  useEffect(() => {
    if (mobileOpen) {
      const id = requestAnimationFrame(() => mobileInputRef.current?.focus());
      return () => cancelAnimationFrame(id);
    }
    return undefined;
  }, [mobileOpen]);

  const closeMobile = useCallback(() => {
    setMobileOpen(false);
    clearSearch();
    requestAnimationFrame(() => mobileTriggerRef.current?.focus());
  }, [clearSearch]);

  const flatItems = useMemo(() => {
    const items = [];
    results.customers.forEach((c) => {
      items.push({
        key: `cust-${c.id}`,
        type: 'customer',
        data: c,
        onSelect: () => {
          onSelectCustomer?.(c);
          setOpen(false);
          setMobileOpen(false);
        },
      });
    });
    if (results.customersMore) {
      items.push({
        key: 'cust-more',
        type: 'see-all',
        onSelect: () => {
          onSeeAllCustomers?.(query.trim());
          setOpen(false);
          setMobileOpen(false);
        },
      });
    }
    results.loans.forEach((l) => {
      items.push({
        key: `loan-${l.id}`,
        type: 'loan',
        data: l,
        onSelect: () => {
          onSelectLoan?.(l);
          setOpen(false);
          setMobileOpen(false);
        },
      });
    });
    if (results.loansMore) {
      items.push({
        key: 'loan-more',
        type: 'see-all',
        onSelect: () => {
          onSeeAllLoans?.(query.trim());
          setOpen(false);
          setMobileOpen(false);
        },
      });
    }
    return items;
  }, [results, query, onSelectCustomer, onSelectLoan, onSeeAllCustomers, onSeeAllLoans]);

  const handleInputKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (mobileOpen) {
        closeMobile();
      } else {
        clearSearch();
      }
      return;
    }
    if (e.key === 'Tab') {
      setOpen(false);
      return;
    }
    if (!open && !mobileOpen) return;
    if (e.key === 'ArrowDown') {
      if (flatItems.length === 0) return;
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      if (flatItems.length === 0) return;
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? flatItems.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && flatItems[activeIndex]) {
      e.preventDefault();
      flatItems[activeIndex].onSelect();
    }
  };

  const trimmed = query.trim();
  const showPanel = (open || mobileOpen) && trimmed.length >= 2;
  const totalCount = results.customers.length + results.loans.length;
  const seeAllText = isTamil(lang) ? 'அனைத்தையும் காண்க' : 'See all results';
  const noResultsText = isTamil(lang)
    ? `"${trimmed}" க்கு முடிவுகள் இல்லை`
    : `No results for "${trimmed}"`;
  const errorText = isTamil(lang)
    ? 'தேடல் தோல்வியடைந்தது. மீண்டும் முயற்சிக்கவும்.'
    : 'Search failed. Please try again.';
  const liveText = loading
    ? ''
    : error
      ? errorText
      : trimmed.length >= 2
        ? (isTamil(lang) ? `${totalCount} முடிவுகள் கிடைத்தன` : `${totalCount} results found`)
        : '';

  let optionCursor = -1;
  const renderPanelContent = () => {
    if (loading) {
      return (
        <div className="fp-search-loading" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="fp-search-skeleton-row">
              <div className="skeleton fp-search-skeleton-title" />
              <div className="skeleton fp-search-skeleton-sub" />
            </div>
          ))}
        </div>
      );
    }
    if (error) {
      return (
        <div className="fp-search-state">
          <span className="tamil-text">{errorText}</span>
          <button
            type="button"
            className="btn btn-xs btn-secondary"
            onClick={() => runSearch(query)}
          >
            {trText(lang, 'ui.retry')}
          </button>
        </div>
      );
    }
    if (totalCount === 0) {
      return (
        <div className="fp-search-state tamil-text">
          {noResultsText}
        </div>
      );
    }

    return (
      <>
        {results.customers.length > 0 && (
          <div className="fp-search-group">
            <div className="fp-search-group-label tamil-text">{trText(lang, 'ui.customers')}</div>
            {results.customers.map((c) => {
              optionCursor += 1;
              const idx = optionCursor;
              const active = idx === activeIndex;
              return (
                <button
                  key={`cust-${c.id}`}
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`fp-search-option${active ? ' is-active' : ''}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onSelectCustomer?.(c);
                    setOpen(false);
                    setMobileOpen(false);
                  }}
                >
                  <div className="fp-search-option-main">
                    <span className="fp-search-option-title tamil-text">
                      <HighlightMatch text={c.full_name} query={trimmed} />
                    </span>
                    <span className="fp-search-option-sub tabular">
                      {[c.phone, c.city].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  {c.kyc_status && <span className="pill-meta fp-search-status">{c.kyc_status}</span>}
                </button>
              );
            })}
            {results.customersMore && (() => {
              optionCursor += 1;
              const idx = optionCursor;
              const active = idx === activeIndex;
              return (
                <button
                  key="cust-more"
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`fp-search-see-all tamil-text${active ? ' is-active' : ''}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onSeeAllCustomers?.(trimmed);
                    setOpen(false);
                    setMobileOpen(false);
                  }}
                >
                  {seeAllText}
                </button>
              );
            })()}
          </div>
        )}

        {results.loans.length > 0 && (
          <div className="fp-search-group">
            <div className="fp-search-group-label tamil-text">{trText(lang, 'ui.loans')}</div>
            {results.loans.map((l) => {
              optionCursor += 1;
              const idx = optionCursor;
              const active = idx === activeIndex;
              const amt = formatInr(l.principal_amount);
              return (
                <button
                  key={`loan-${l.id}`}
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`fp-search-option${active ? ' is-active' : ''}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onSelectLoan?.(l);
                    setOpen(false);
                    setMobileOpen(false);
                  }}
                >
                  <div className="fp-search-option-main">
                    <span className="fp-search-option-title tabular">
                      <HighlightMatch text={l.loan_number} query={trimmed} />
                    </span>
                    <span className="fp-search-option-sub tamil-text tabular">
                      {[l.customer_name, amt].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  {l.status && <span className="pill-meta fp-search-status">{l.status}</span>}
                </button>
              );
            })}
            {results.loansMore && (() => {
              optionCursor += 1;
              const idx = optionCursor;
              const active = idx === activeIndex;
              return (
                <button
                  key="loan-more"
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`fp-search-see-all tamil-text${active ? ' is-active' : ''}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onSeeAllLoans?.(trimmed);
                    setOpen(false);
                    setMobileOpen(false);
                  }}
                >
                  {seeAllText}
                </button>
              );
            })()}
          </div>
        )}
      </>
    );
  };

  return (
    <>
      <div className="topbar-search-desktop" ref={rootRef}>
        <div className="topbar-search-field">
          <Search size={16} className="topbar-search-icon" aria-hidden="true" />
          <input
            ref={desktopInputRef}
            type="search"
            role="combobox"
            inputMode="search"
            className="topbar-search-input"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => {
              if (query.trim().length >= 2) setOpen(true);
            }}
            onKeyDown={(e) => {
              if (aiMode && e.key === 'Enter') {
                e.preventDefault();
                runAiSearch();
                return;
              }
              handleInputKeyDown(e);
            }}
            placeholder={
              aiMode
                ? (isTamil(lang) ? 'எ.கா: 15+ நாட்கள் நிலுவை கடன்கள்...' : 'Ask AI: active loans overdue 15+ days...')
                : trText(lang, 'ui.search_placeholder')
            }
            aria-label={trText(lang, 'ui.search')}
            aria-expanded={showPanel}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
          />
          <button
            type="button"
            className="topbar-search-clear"
            onClick={() => {
              const next = !aiMode;
              setAiMode(next);
              if (next && query.trim().length >= 3) runAiSearch();
              else desktopInputRef.current?.focus();
            }}
            title={aiMode ? 'Disable AI Search' : 'Ask Your Data (AI Search)'}
            aria-label="Toggle AI Natural-Language Search"
            style={aiMode ? { color: 'var(--ai-accent)' } : undefined}
          >
            <Sparkles size={14} />
          </button>
          {query && (
            <button
              type="button"
              className="topbar-search-clear"
              onClick={() => {
                clearSearch();
                desktopInputRef.current?.focus();
              }}
              aria-label={trText(lang, 'ui.close')}
            >
              <X size={14} />
            </button>
          )}
        </div>
        <div className="sr-only" aria-live="polite">{liveText}</div>

        {showPanel && !mobileOpen && (
          <div id={listboxId} className="topbar-search-results" role="listbox" aria-label={trText(lang, 'ui.search')}>
            {aiMode && aiLabel && (
              <div style={{ padding: '6px 12px', fontSize: 11, color: 'var(--ai-accent)', borderBottom: '1px solid var(--ai-border)', fontWeight: 600 }}>
                AI Filter: {aiLabel}
              </div>
            )}
            {renderPanelContent()}
          </div>
        )}
      </div>

      {/* Mobile (<900px) search trigger */}
      <button
        ref={(el) => { mobileTriggerRef.current = el; if (mobileTriggerRefProp) mobileTriggerRefProp.current = el; }}
        type="button"
        className="icon-btn topbar-control topbar-search-mobile-btn"
        onClick={() => setMobileOpen(true)}
        aria-label={trText(lang, 'ui.search')}
      >
        <Search size={18} />
      </button>

      {/* Mobile full-screen search overlay. Portaled to <body>: the desktop
          search lives inside .topbar, whose backdrop-filter would otherwise
          trap `position: fixed` inside the header box. */}
      {mobileOpen && createPortal(
        <div className="fp-mobile-search-overlay" role="dialog" aria-modal="true" aria-label={trText(lang, 'ui.search')}>
          <div className="fp-mobile-search-header">
            <button
              type="button"
              className="icon-btn"
              onClick={closeMobile}
              aria-label={trText(lang, 'ui.back')}
            >
              <ArrowLeft size={20} />
            </button>
            <div className="fp-mobile-search-input-wrap">
              <Search size={16} className="topbar-search-icon" aria-hidden="true" />
              <input
                ref={mobileInputRef}
                type="search"
                role="combobox"
                inputMode="search"
                className="topbar-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder={trText(lang, isSmallMobile ? 'ui.search_placeholder_mobile' : 'ui.search_placeholder')}
                aria-label={trText(lang, 'ui.search')}
                aria-expanded={showPanel}
                aria-controls={`${listboxId}-mobile`}
                aria-autocomplete="list"
                aria-activedescendant={activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
              />
            </div>
          </div>
          <div className="fp-mobile-search-body" id={`${listboxId}-mobile`} role="listbox" aria-label={trText(lang, 'ui.search')}>
            {trimmed.length < 2 ? (
              <div className="fp-search-state tamil-text">{trText(lang, 'ui.search_placeholder')}</div>
            ) : (
              renderPanelContent()
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
