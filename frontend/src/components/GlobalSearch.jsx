import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch, isAbortError } from '../api/client';
import { ArrowUp, ChevronLeft, FileText, ReceiptIndianRupee, Search, Users } from 'lucide-react';
import { isTamil, trText } from '../i18n/translations';
import { useMediaQuery } from '../lib/useMediaQuery';
import { aiApi } from '../services/aiApi';
import { useVoiceRecorder, VoiceMicButton } from './VoiceInput';
import SearchResultsList from './SearchResultsList';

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
  canPayments = false,
  resetKey = '',
  onSelectCustomer,
  onSelectLoan,
  onSeeAllCustomers,
  onSeeAllLoans,
  mobileTriggerRefProp = null,
}) {
  const isSmallMobile = useMediaQuery('(max-width: 767px)');
  const ta = isTamil(lang);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileFilter, setMobileFilter] = useState('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [results, setResults] = useState({
    customers: [],
    customersMore: false,
    loans: [],
    loansMore: false,
    receipts: [],
  });
  const [activeIndex, setActiveIndex] = useState(-1);
  const [aiMode, setAiMode] = useState(false);
  const [aiMeta, setAiMeta] = useState(null);
  const [aiStatusFilter, setAiStatusFilter] = useState('all');

  const listboxId = useId();
  const rootRef = useRef(null);
  const desktopInputRef = useRef(null);
  const mobileInputRef = useRef(null);
  const mobileTriggerRef = useRef(null);
  const abortRef = useRef(null);
  const seqRef = useRef(0);
  const voiceRef = useRef(null);
  const aiModeRef = useRef(false);
  aiModeRef.current = aiMode;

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
    setResults({ customers: [], customersMore: false, loans: [], loansMore: false, receipts: [] });
    setActiveIndex(-1);
    setAiMeta(null);
    setAiStatusFilter('all');
  }, []);

  const runAiSearch = useCallback(async (textOverride = null) => {
    const q = String(textOverride ?? query).trim();
    if (!q) return;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    const seq = ++seqRef.current;
    setOpen(true);
    setLoading(true);
    setError(false);
    setAiMeta(null);
    setAiStatusFilter('all');
    setActiveIndex(-1);
    try {
      const res = await aiApi.nlSearch({ query: q, lang: isTamil(lang) ? 'ta' : 'en' });
      if (seq !== seqRef.current) return;
      setAiMeta({
        appliedFilters: res.appliedFilters || null,
        summaryLabel: res.summaryLabel || '',
      });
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
        receipts: [],
      });
    } catch {
      if (seq !== seqRef.current) return;
      setError(true);
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [query, lang]);

  // Clear query and results on logout or organization switch
  useEffect(() => {
    clearSearch();
    setMobileOpen(false);
    setMobileFilter('all');
    setAiMode(false);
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
      setResults({ customers: [], customersMore: false, loans: [], loansMore: false, receipts: [] });
      setActiveIndex(-1);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    setLoading(true);
    setError(false);
    setAiMeta(null);
    setAiStatusFilter('all');

    try {
      const enc = encodeURIComponent(q);
      const activeMobileFilter = mobileOpen ? mobileFilter : 'all';
      if (activeMobileFilter === 'receipts' && canPayments) {
        const payRes = await apiFetch('/payments?limit=50', { signal: controller.signal });
        if (controller.signal.aborted || seq !== seqRef.current) return;
        const qLower = q.toLowerCase();
        const payArr = (Array.isArray(payRes) ? payRes : []).filter((p) =>
          `${p.receipt_number || ''} ${p.loan_number || ''} ${p.customer_name || ''} ${p.phone || ''}`
            .toLowerCase()
            .includes(qLower)
        );
        setResults({
          customers: [],
          customersMore: false,
          loans: [],
          loansMore: false,
          receipts: payArr.slice(0, 10),
        });
        setActiveIndex(-1);
        setLoading(false);
        return;
      }
      const fetchCustomers = canCustomers && (activeMobileFilter === 'all' || activeMobileFilter === 'customers');
      const fetchLoans = canLoans && (activeMobileFilter === 'all' || activeMobileFilter === 'loans');
      const [custRes, loanRes] = await Promise.all([
        fetchCustomers ? apiFetch(`/customers?search=${enc}&limit=6`, { signal: controller.signal }) : Promise.resolve([]),
        fetchLoans ? apiFetch(`/loans?search=${enc}&limit=6`, { signal: controller.signal }) : Promise.resolve([]),
      ]);
      if (controller.signal.aborted || seq !== seqRef.current) return;
      const custArr = Array.isArray(custRes) ? custRes : [];
      const loanArr = Array.isArray(loanRes) ? loanRes : [];
      setResults({
        customers: custArr.slice(0, 5),
        customersMore: custArr.length > 5,
        loans: loanArr.slice(0, 5),
        loansMore: loanArr.length > 5,
        receipts: [],
      });
      setActiveIndex(-1);
      setLoading(false);
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted || seq !== seqRef.current) return;
      setLoading(false);
      setError(true);
      setResults({ customers: [], customersMore: false, loans: [], loansMore: false, receipts: [] });
    }
  }, [canCustomers, canLoans, canPayments, mobileOpen, mobileFilter]);

  useEffect(() => {
    // Do not run debounced keyword search while AI NL mode is active;
    // AI queries execute explicitly on Enter, Submit button, or quick prompt tap.
    if (aiMode) return undefined;
    const q = query.trim();
    if (q.length < 2) {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      setLoading(false);
      setError(false);
      setResults({ customers: [], customersMore: false, loans: [], loansMore: false, receipts: [] });
      setActiveIndex(-1);
      return undefined;
    }
    setLoading(true);
    setError(false);
    const timer = setTimeout(() => {
      runSearch(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query, aiMode, runSearch]);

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

  // Autofocus mobile input when overlay opens
  useEffect(() => {
    if (mobileOpen) {
      const id = requestAnimationFrame(() => mobileInputRef.current?.focus());
      return () => cancelAnimationFrame(id);
    }
    return undefined;
  }, [mobileOpen]);

  // Scroll highlighted desktop option into view on keyboard arrow navigation
  useEffect(() => {
    if (activeIndex < 0 || mobileOpen) return;
    const el = document.getElementById(`${listboxId}-opt-${activeIndex}`);
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, listboxId, mobileOpen]);

  const closeMobile = useCallback(() => {
    voiceRef.current?.cancel?.();
    setMobileOpen(false);
    setMobileFilter('all');
    setAiMode(false);
    clearSearch();
    requestAnimationFrame(() => mobileTriggerRef.current?.focus());
  }, [clearSearch]);

  const voice = useVoiceRecorder({
    lang,
    mode: 'auto',
    onTranscript: (text) => {
      if (text) {
        setQuery(text);
        if (!mobileOpen) setOpen(true);
      }
    },
  });
  voiceRef.current = voice;

  // Determine whether the returned AI loan list mixes closed & non-closed statuses
  const { showAiStatusToggle, visibleLoans } = useMemo(() => {
    const rawLoans = results.loans || [];
    if (!aiMode || rawLoans.length === 0) {
      return { showAiStatusToggle: false, visibleLoans: rawLoans };
    }
    let hasClosed = false;
    let hasNonClosed = false;
    for (const l of rawLoans) {
      const s = String(l.status || '').trim().toLowerCase();
      if (s === 'closed') hasClosed = true;
      else hasNonClosed = true;
    }
    const mixed = hasClosed && hasNonClosed;
    if (mixed && aiStatusFilter === 'active_only') {
      return {
        showAiStatusToggle: true,
        visibleLoans: rawLoans.filter((l) => String(l.status || '').trim().toLowerCase() !== 'closed'),
      };
    }
    return { showAiStatusToggle: mixed, visibleLoans: rawLoans };
  }, [aiMode, results.loans, aiStatusFilter]);

  const flatItems = useMemo(() => {
    const items = [];
    results.customers.forEach((c) => {
      items.push({
        key: `cust-${c.id}`,
        type: 'customer',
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
    visibleLoans.forEach((l) => {
      items.push({
        key: `loan-${l.id}`,
        type: 'loan',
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
    (results.receipts || []).forEach((p) => {
      items.push({
        key: `rcp-${p.id}`,
        type: 'receipt',
        onSelect: () => {
          if (p.loan_id) onSelectLoan?.({ id: p.loan_id, loan_number: p.loan_number });
          setOpen(false);
          setMobileOpen(false);
        },
      });
    });
    return items;
  }, [results, visibleLoans, query, onSelectCustomer, onSelectLoan, onSeeAllCustomers, onSeeAllLoans]);

  const handleInputKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (mobileOpen) {
        closeMobile();
      } else if (open) {
        setOpen(false);
        setActiveIndex(-1);
      } else {
        clearSearch();
      }
      return;
    }
    if (e.key === 'Tab') {
      setOpen(false);
      return;
    }
    if (!open && !mobileOpen) {
      if (aiMode && e.key === 'Enter' && query.trim()) {
        e.preventDefault();
        runAiSearch();
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      if (flatItems.length === 0) return;
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      if (flatItems.length === 0) return;
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? flatItems.length - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      if (activeIndex >= 0 && flatItems[activeIndex]) {
        e.preventDefault();
        flatItems[activeIndex].onSelect();
      } else if (aiMode && query.trim()) {
        e.preventDefault();
        runAiSearch();
      }
    }
  };

  const trimmed = query.trim();
  const hasAiPayload = aiMode && (loading || error || Boolean(aiMeta) || (results.loans?.length || 0) > 0);
  const showPanel = !mobileOpen && open && (trimmed.length >= 2 || hasAiPayload);
  const showMobileResults = trimmed.length >= 2 || hasAiPayload;
  const totalCount = results.customers.length + visibleLoans.length + (results.receipts?.length || 0);

  const mobileQuickFilters = useMemo(() => {
    const items = [];
    if (canCustomers) {
      items.push({
        id: 'customers',
        label: ta ? 'வாடிக்கையாளர்கள்' : 'Customers',
        placeholder: ta ? 'வாடிக்கையாளர்களைத் தேடு…' : 'Search customers…',
        icon: Users,
      });
    }
    if (canLoans) {
      items.push({
        id: 'loans',
        label: ta ? 'கடன்கள்' : 'Loans',
        placeholder: ta ? 'கடன்களைத் தேடு…' : 'Search loans…',
        icon: FileText,
      });
    }
    if (canPayments) {
      items.push({
        id: 'receipts',
        label: ta ? 'ரசீதுகள்' : 'Receipts',
        placeholder: ta ? 'ரசீது எண் அல்லது வாடிக்கையாளரைத் தேடு…' : 'Search receipts…',
        icon: ReceiptIndianRupee,
      });
    }
    return items;
  }, [ta, canCustomers, canLoans, canPayments]);

  const mobileAiSuggestions = useMemo(() => (
    canLoans
      ? [
          {
            id: 'overdue',
            label: ta ? 'தாமதக் கடன்கள்' : 'Overdue loans',
            query: ta ? 'தாமதக் கடன்கள்' : 'overdue loans',
          },
          {
            id: 'lowest',
            label: ta ? 'குறைந்த கடன் தொகை' : 'Lowest loan',
            query: ta ? 'குறைந்த கடன் தொகை' : 'who gets lowest loan',
          },
          {
            id: 'due-soon',
            label: ta ? 'இன்றைய வசூல்' : "Today's collections",
            query: ta ? 'இன்று செலுத்த வேண்டிய கடன்கள்' : 'loans due today',
          },
        ]
      : []
  ), [canLoans, ta]);

  const activeMobileFilterObj = mobileQuickFilters.find((f) => f.id === mobileFilter) || null;
  const errorText = ta
    ? 'தேடல் தோல்வியடைந்தது. மீண்டும் முயற்சிக்கவும்.'
    : 'Search failed. Please try again.';
  const liveText = loading
    ? ''
    : error
      ? errorText
      : trimmed.length >= 2
        ? (ta ? `${totalCount} முடிவுகள் கிடைத்தன` : `${totalCount} results found`)
        : '';

  const handleToggleAiMode = (inputRef) => {
    const next = !aiMode;
    setAiMode(next);
    setAiMeta(null);
    setAiStatusFilter('all');
    setActiveIndex(-1);
    if (next && query.trim().length >= 3) {
      runAiSearch();
    } else if (!next && query.trim().length >= 2) {
      runSearch(query);
    } else {
      inputRef.current?.focus();
    }
  };

  const handleMobileSubmit = () => {
    if (!query.trim()) return;
    if (aiMode) runAiSearch();
    else runSearch(query);
  };

  const handleSelectCustomer = (c) => {
    onSelectCustomer?.(c);
    setOpen(false);
    setMobileOpen(false);
  };

  const handleSelectLoan = (l) => {
    onSelectLoan?.(l);
    setOpen(false);
    setMobileOpen(false);
  };

  const handleSeeAllCustomers = (q) => {
    onSeeAllCustomers?.(q);
    setOpen(false);
    setMobileOpen(false);
  };

  const handleSeeAllLoans = (q) => {
    onSeeAllLoans?.(q);
    setOpen(false);
    setMobileOpen(false);
  };

  return (
    <>
      {/* Desktop (>= 900px) Topbar Search Pill */}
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
              if (!aiMode) setOpen(true);
            }}
            onFocus={() => {
              if (query.trim().length >= 2 || hasAiPayload) setOpen(true);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder={
              aiMode
                ? (ta ? 'எ.கா: 15+ நாட்கள் நிலுவை கடன்கள்...' : 'Ask AI: active loans overdue 15+ days...')
                : trText(lang, 'ui.search_placeholder')
            }
            aria-label={trText(lang, 'ui.search')}
            aria-expanded={showPanel}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
          />
          <div className="flex items-center gap-1 shrink-0">
            <VoiceMicButton
              voiceState={voice.voiceState}
              listening={voice.listening}
              elapsedText={voice.elapsedText}
              showClear={Boolean(query.trim()) || voice.voiceState !== 'idle'}
              onClear={() => {
                voice.clear();
                clearSearch();
                desktopInputRef.current?.focus();
              }}
              lang={lang}
              size="sm"
              onClick={() => voice.toggle(query)}
            />
            {aiMode && query.trim() ? (
              <button
                type="button"
                className="h-8 w-8 rounded-full border-0 bg-[#2563EB] text-white hover:bg-blue-700 inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                onClick={() => runAiSearch()}
                title={ta ? 'AI தேடல் அனுப்பு' : 'Submit AI search'}
                aria-label={ta ? 'AI தேடல் அனுப்பு' : 'Submit AI search'}
              >
                <ArrowUp size={15} strokeWidth={2.2} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className={`h-8 w-8 rounded-full border-0 inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
                  aiMode
                    ? 'bg-blue-50 ring-1 ring-blue-300 dark:bg-blue-500/20 dark:ring-blue-400/50'
                    : 'bg-transparent hover:bg-slate-100 dark:hover:bg-[#323438]'
                }`}
                onClick={() => handleToggleAiMode(desktopInputRef)}
                title={aiMode ? (ta ? 'AI தேடலை நிறுத்து' : 'Disable AI Search') : (ta ? 'AI தேடல்' : 'Ask Your Data (AI Search)')}
                aria-label={ta ? 'AI தேடலை மாற்று' : 'Toggle AI Natural-Language Search'}
                aria-pressed={aiMode}
              >
                <img
                  src="/images/financepro-ai-icon.png"
                  alt=""
                  aria-hidden="true"
                  className="h-5 w-5 rounded-full object-cover shrink-0 pointer-events-none"
                />
              </button>
            )}
          </div>
        </div>
        <div className="sr-only" aria-live="polite">{liveText}</div>

        {showPanel && (
          <div
            id={listboxId}
            className="topbar-search-results"
            role="listbox"
            aria-label={trText(lang, 'ui.search')}
          >
            <SearchResultsList
              variant="desktop"
              listboxId={listboxId}
              lang={lang}
              query={query}
              loading={loading}
              error={error}
              aiMode={aiMode}
              aiMeta={aiMeta}
              aiStatusFilter={aiStatusFilter}
              showAiStatusToggle={showAiStatusToggle}
              onChangeAiStatusFilter={(next) => {
                setAiStatusFilter(next);
                setActiveIndex(-1);
              }}
              results={results}
              visibleLoans={visibleLoans}
              activeIndex={activeIndex}
              onHoverIndex={setActiveIndex}
              onRetry={() => (aiMode ? runAiSearch() : runSearch(query))}
              onSelectCustomer={handleSelectCustomer}
              onSelectLoan={handleSelectLoan}
              onSeeAllCustomers={handleSeeAllCustomers}
              onSeeAllLoans={handleSeeAllLoans}
            />
          </div>
        )}
      </div>

      {/* Mobile (<900px) search trigger */}
      <button
        ref={(el) => {
          mobileTriggerRef.current = el;
          if (mobileTriggerRefProp) mobileTriggerRefProp.current = el;
        }}
        type="button"
        className="icon-btn topbar-control topbar-search-mobile-btn"
        onClick={() => setMobileOpen(true)}
        aria-label={trText(lang, 'ui.search')}
      >
        <Search size={18} />
      </button>

      {/* Mobile full-screen search overlay (portaled to <body>) */}
      {mobileOpen && createPortal(
        <div
          className="fp-mobile-search-overlay bg-slate-50 dark:bg-[#17181b]"
          role="dialog"
          aria-modal="true"
          aria-label={trText(lang, 'ui.search')}
        >
          {/* Solid Opaque Header + Seamless Rounded Flex Pill */}
          <div className="fp-mobile-search-header bg-white dark:bg-[#222326] border-b border-slate-200 dark:border-[#3c3d41] px-3 py-2.5 flex items-center gap-2">
            <button
              type="button"
              className="fp-mobile-search-back h-9 w-9 shrink-0 rounded-full inline-flex items-center justify-center border-0 bg-transparent text-slate-700 hover:bg-slate-100 active:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-[#292a2d] dark:active:bg-[#323438] cursor-pointer"
              onClick={closeMobile}
              aria-label={trText(lang, 'ui.back')}
            >
              <ChevronLeft size={22} strokeWidth={2} aria-hidden="true" />
            </button>

            <div className="fp-mobile-search-input-wrap">
              <Search size={16} className="topbar-search-icon text-slate-400 dark:text-slate-500" aria-hidden="true" />
              <input
                ref={mobileInputRef}
                type="search"
                role="combobox"
                inputMode="search"
                className="topbar-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder={
                  voice.listening
                    ? (ta ? 'கேட்கிறேன்… பேசுங்கள்' : 'Listening… speak now')
                    : aiMode
                      ? (ta ? 'AI: குறைந்த கடன் தொகை...' : 'Ask AI: lowest loan...')
                      : activeMobileFilterObj
                        ? activeMobileFilterObj.placeholder
                        : trText(lang, isSmallMobile ? 'ui.search_placeholder_mobile' : 'ui.search_placeholder')
                }
                aria-label={trText(lang, 'ui.search')}
                aria-expanded={showMobileResults}
                aria-controls={`${listboxId}-mobile`}
                aria-autocomplete="list"
                aria-activedescendant={activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
              />
              <div className="flex items-center gap-1 shrink-0">
                <VoiceMicButton
                  voiceState={voice.voiceState}
                  listening={voice.listening}
                  elapsedText={voice.elapsedText}
                  showClear={Boolean(query.trim()) || voice.voiceState !== 'idle'}
                  onClear={() => {
                    voice.clear();
                    clearSearch();
                    mobileInputRef.current?.focus();
                  }}
                  lang={lang}
                  size="sm"
                  onClick={() => voice.toggle(query)}
                />
                {query.trim() ? (
                  <button
                    type="button"
                    onClick={handleMobileSubmit}
                    aria-label={aiMode ? (ta ? 'AI தேடல் அனுப்பு' : 'Submit AI search') : trText(lang, 'ui.search')}
                    className="h-8 w-8 rounded-full border-0 bg-[#2563EB] text-white hover:bg-blue-700 inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  >
                    <ArrowUp size={15} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`h-8 w-8 rounded-full border-0 inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                      aiMode
                        ? 'bg-blue-50 ring-1 ring-blue-300 dark:bg-blue-500/20 dark:ring-blue-400/50'
                        : 'bg-transparent hover:bg-slate-200/70 dark:hover:bg-[#323438]'
                    }`}
                    onClick={() => handleToggleAiMode(mobileInputRef)}
                    title={aiMode ? (ta ? 'AI தேடலை நிறுத்து' : 'Disable AI Search') : (ta ? 'AI தேடல்' : 'Ask Your Data (AI Search)')}
                    aria-label={ta ? 'AI தேடலை மாற்று' : 'Toggle AI Natural-Language Search'}
                    aria-pressed={aiMode}
                  >
                    <img
                      src="/images/financepro-ai-icon.png"
                      alt=""
                      aria-hidden="true"
                      className="h-5 w-5 rounded-full object-cover shrink-0 pointer-events-none"
                    />
                  </button>
                )}
              </div>
            </div>
          </div>

          {voice.notice && (
            <div
              className="px-4 py-2 text-xs text-amber-800 bg-amber-50 border-b border-amber-200/70 dark:bg-amber-950/40 dark:border-amber-800/60 dark:text-amber-300 tamil-text"
              aria-live="polite"
            >
              {voice.notice}
            </div>
          )}

          {/* Filter Chips Row — visible when browsing/idle or filtering */}
          {mobileQuickFilters.length > 0 && !aiMode && (
            <div
              className="flex items-center gap-2 overflow-x-auto no-scrollbar px-3.5 py-3 bg-white dark:bg-[#222326] border-b border-slate-200 dark:border-[#2e3034] shrink-0"
              role="group"
              aria-label={ta ? 'விரைவு வடிகட்டிகள்' : 'Quick filters'}
            >
              {mobileQuickFilters.map((chip) => {
                const Icon = chip.icon;
                const active = mobileFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setMobileFilter((prev) => (prev === chip.id ? 'all' : chip.id));
                      requestAnimationFrame(() => mobileInputRef.current?.focus());
                    }}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                      active
                        ? 'bg-[#2563EB] border-[#2563EB] text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 shadow-xs dark:bg-[#292a2d] dark:border-[#3c3d41] dark:text-slate-200 dark:hover:bg-[#323438]'
                    }`}
                  >
                    <Icon size={14} strokeWidth={1.9} aria-hidden="true" />
                    <span className={ta ? 'tamil-text' : ''}>{chip.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Solid Opaque Overlay Body */}
          <div
            className="fp-mobile-search-body bg-slate-50 dark:bg-[#17181b]"
            id={`${listboxId}-mobile`}
            role="listbox"
            aria-label={trText(lang, 'ui.search')}
          >
            {!showMobileResults ? (
              mobileAiSuggestions.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center gap-1.5 px-1">
                    <img
                      src="/images/financepro-ai-icon.png"
                      alt=""
                      aria-hidden="true"
                      className="h-4 w-4 rounded-full object-cover shrink-0"
                    />
                    <span className={`text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 ${ta ? 'tamil-text' : ''}`}>
                      {ta ? 'விரைவு AI கேள்விகள்' : 'Try asking AI'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {mobileAiSuggestions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setAiMode(true);
                          setQuery(s.query);
                          runAiSearch(s.query);
                        }}
                        className={`rounded-full px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 active:scale-[0.98] dark:bg-[#222326] dark:border-[#3c3d41] dark:text-slate-200 dark:hover:bg-[#292a2d] cursor-pointer transition-[background-color,border-color,color,transform] ${ta ? 'tamil-text' : ''}`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )
            ) : (
              <SearchResultsList
                variant="mobile"
                listboxId={`${listboxId}-mobile`}
                lang={lang}
                query={query}
                loading={loading}
                error={error}
                aiMode={aiMode}
                aiMeta={aiMeta}
                aiStatusFilter={aiStatusFilter}
                showAiStatusToggle={showAiStatusToggle}
                onChangeAiStatusFilter={(next) => {
                  setAiStatusFilter(next);
                  setActiveIndex(-1);
                }}
                results={results}
                visibleLoans={visibleLoans}
                activeIndex={activeIndex}
                onHoverIndex={setActiveIndex}
                onRetry={() => (aiMode ? runAiSearch() : runSearch(query))}
                onSelectCustomer={handleSelectCustomer}
                onSelectLoan={handleSelectLoan}
                onSeeAllCustomers={handleSeeAllCustomers}
                onSeeAllLoans={handleSeeAllLoans}
              />
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
