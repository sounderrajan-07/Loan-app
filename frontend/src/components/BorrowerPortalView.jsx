import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Search,
  MapPin,
  ShieldCheck,
  Link2,
  X,
  LogOut,
  Building2,
  Clock,
  FileSpreadsheet,
  Send,
  Inbox,
} from 'lucide-react';
import { toast } from 'sonner';
import { fetchWithTimeout, isAbortError } from '../api/client';
import { ThemeToggle } from '../context/ThemeContext';
import { FpDialog } from './ui/fp-dialog';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { EmptyState, Skeleton } from './ui/primitives';
import { formatINR, trText, trFormat, isTamil } from '../i18n/translations';
import FinanceProLogo from './FinanceProLogo';

const LOAN_TYPE_OPTIONS = [
  'Personal Loan',
  'Business Loan',
  'Gold Loan',
  'Vehicle Loan',
  'Home Loan',
  'Emergency Loan',
];

const RADIUS_OPTIONS = [
  { value: '5', label: '5 km' },
  { value: '10', label: '10 km' },
  { value: '25', label: '25 km' },
  { value: '50', label: '50 km' },
  { value: 'all', key: 'ui.borrower_radius_all' },
];

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(String(value).length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function statusBadgeClass(status) {
  if (status === 'active' || status === 'approved') return 'badge badge-dot badge-active';
  if (status === 'overdue' || status === 'rejected') return 'badge badge-dot badge-overdue';
  if (status === 'pending' || status === 'partially_paid') return 'badge badge-dot badge-pending';
  return 'badge badge-dot';
}

export default function BorrowerPortalView({ token, borrower: initialBorrower, lang, setLang, onSignOut }) {
  const [tab, setTab] = useState('loans'); // 'loans' | 'find' | 'requests'
  const [borrower, setBorrower] = useState(initialBorrower || null);

  // Summary & Loans
  const [summary, setSummary] = useState({ lender_count: 0, linked_lender_count: 0, total_loans_count: 0, active_loans_count: 0, pending_requests_count: 0 });
  const [loans, setLoans] = useState([]);
  const [loadingLoans, setLoadingLoans] = useState(true);
  const [loansError, setLoansError] = useState('');

  // Claim code modal
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [claimCode, setClaimCode] = useState('');
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState('');

  // Find lenders
  const [searchText, setSearchText] = useState('');
  const [gpsCoords, setGpsCoords] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsNotice, setGpsNotice] = useState('');
  const [radiusKm, setRadiusKm] = useState('25');
  const [lenders, setLenders] = useState([]);
  const [loadingLenders, setLoadingLenders] = useState(false);
  const [lendersError, setLendersError] = useState('');

  // Request loan modal
  const [requestTarget, setRequestTarget] = useState(null);
  const [reqAmount, setReqAmount] = useState('');
  const [reqTenure, setReqTenure] = useState('12');
  const [reqLoanType, setReqLoanType] = useState('Personal Loan');
  const [reqPurpose, setReqPurpose] = useState('');
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqError, setReqError] = useState('');

  // My requests
  const [requests, setRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [requestsError, setRequestsError] = useState('');
  const [cancellingId, setCancellingId] = useState(null);

  const searchAbortRef = useRef(null);

  useEffect(() => {
    document.documentElement.lang = isTamil(lang) ? 'ta' : 'en';
  }, [lang]);

  const borrowerFetch = useCallback(
    async (path, options = {}) => {
      const authToken = token || localStorage.getItem('fp_borrower_token');
      const res = await fetchWithTimeout(`/api${path}`, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          ...(options.headers || {}),
        },
      });
      if (res.status === 401 || res.status === 403) {
        let errMsg = 'Session expired';
        try {
          const d = await res.json();
          errMsg = d?.error || errMsg;
        } catch {
          // ignore parse error
        }
        if (res.status === 401) {
          onSignOut?.();
        }
        const err = new Error(errMsg);
        err.status = res.status;
        throw err;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data?.error || 'Request failed');
        err.status = res.status;
        throw err;
      }
      return data;
    },
    [token, onSignOut]
  );

  // Load borrower profile if missing
  useEffect(() => {
    if (borrower) return;
    const ac = new AbortController();
    borrowerFetch('/borrower-auth/me', { signal: ac.signal })
      .then((d) => setBorrower(d.borrower))
      .catch(() => {});
    return () => ac.abort();
  }, [borrower, borrowerFetch]);

  const loadSummaryAndLoans = useCallback(
    async (signal) => {
      setLoadingLoans(true);
      setLoansError('');
      try {
        const [sumData, loanData] = await Promise.all([
          borrowerFetch('/borrower-portal/summary', { signal }),
          borrowerFetch('/borrower-portal/loans', { signal }),
        ]);
        setSummary(sumData);
        setLoans(Array.isArray(loanData?.loans) ? loanData.loans : []);
      } catch (err) {
        if (!isAbortError(err)) setLoansError(err.message);
      } finally {
        setLoadingLoans(false);
      }
    },
    [borrowerFetch]
  );

  const loadRequests = useCallback(
    async (signal) => {
      setLoadingRequests(true);
      setRequestsError('');
      try {
        const data = await borrowerFetch('/borrower-portal/loan-requests', { signal });
        setRequests(Array.isArray(data?.requests) ? data.requests : []);
      } catch (err) {
        if (!isAbortError(err)) setRequestsError(err.message);
      } finally {
        setLoadingRequests(false);
      }
    },
    [borrowerFetch]
  );

  useEffect(() => {
    const ac = new AbortController();
    loadSummaryAndLoans(ac.signal);
    return () => ac.abort();
  }, [loadSummaryAndLoans]);

  useEffect(() => {
    if (tab !== 'requests') return undefined;
    const ac = new AbortController();
    loadRequests(ac.signal);
    return () => ac.abort();
  }, [tab, loadRequests]);

  const searchLenders = useCallback(
    async (qVal, coords, radius) => {
      if (searchAbortRef.current) searchAbortRef.current.abort();
      const ac = new AbortController();
      searchAbortRef.current = ac;
      setLoadingLenders(true);
      setLendersError('');
      try {
        const params = new URLSearchParams();
        if (qVal.trim()) params.set('q', qVal.trim());
        if (coords) {
          params.set('lat', String(coords.lat));
          params.set('lng', String(coords.lng));
          if (radius && radius !== 'all') params.set('radius_km', radius);
        }
        const qs = params.toString();
        const data = await borrowerFetch(`/lender-directory/search${qs ? `?${qs}` : ''}`, { signal: ac.signal });
        setLenders(Array.isArray(data?.lenders) ? data.lenders : []);
      } catch (err) {
        if (!isAbortError(err)) setLendersError(err.message);
      } finally {
        if (searchAbortRef.current === ac) setLoadingLenders(false);
      }
    },
    [borrowerFetch]
  );

  useEffect(() => {
    if (tab !== 'find') return undefined;
    const timer = setTimeout(() => {
      searchLenders(searchText, gpsCoords, radiusKm);
    }, 250);
    return () => clearTimeout(timer);
  }, [tab, searchText, gpsCoords, radiusKm, searchLenders]);

  const groupedLoans = useMemo(() => {
    const map = new Map();
    for (const loan of loans) {
      const key = `${loan.organization_id}:${loan.lender_name}`;
      if (!map.has(key)) {
        map.set(key, {
          organization_id: loan.organization_id,
          lender_name: loan.lender_name,
          loans: [],
        });
      }
      map.get(key).loans.push(loan);
    }
    return Array.from(map.values());
  }, [loans]);

  function handleUseLocation() {
    if (!navigator.geolocation) {
      setGpsNotice(trText(lang, 'ui.borrower_gps_unsupported'));
      return;
    }
    setGpsLoading(true);
    setGpsNotice('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        });
        setGpsLoading(false);
      },
      () => {
        setGpsLoading(false);
        setGpsNotice(trText(lang, 'ui.borrower_gps_error'));
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  }

  async function handleLinkClaimCode(e) {
    e.preventDefault();
    setLinkError('');
    const code = claimCode.trim().toUpperCase();
    if (!code) {
      setLinkError(trText(lang, 'ui.borrower_claim_code_label'));
      return;
    }
    setLinking(true);
    try {
      const data = await borrowerFetch('/borrower-portal/link-claim-code', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      toast.success(trFormat(lang, 'ui.borrower_linked_success', { lender: data.lender_name || 'lender' }));
      setClaimCode('');
      setLinkModalOpen(false);
      await loadSummaryAndLoans();
    } catch (err) {
      setLinkError(err.message);
    } finally {
      setLinking(false);
    }
  }

  function openRequestModal(lender) {
    setRequestTarget(lender);
    setReqAmount(lender.min_amount ? String(lender.min_amount) : '25000');
    setReqTenure('12');
    setReqLoanType(Array.isArray(lender.loan_types) && lender.loan_types[0] ? lender.loan_types[0] : 'Personal Loan');
    setReqPurpose('');
    setReqError('');
  }

  async function handleSubmitRequest(e) {
    e.preventDefault();
    if (!requestTarget) return;
    setReqError('');
    setReqSubmitting(true);
    try {
      await borrowerFetch('/borrower-portal/loan-requests', {
        method: 'POST',
        body: JSON.stringify({
          organization_id: requestTarget.organization_id,
          requested_amount: Number(reqAmount),
          tenure_months: Number(reqTenure),
          loan_type: reqLoanType,
          purpose: reqPurpose.trim() || undefined,
        }),
      });
      toast.success(trFormat(lang, 'ui.borrower_request_submitted', { lender: requestTarget.display_name }));
      setRequestTarget(null);
      await loadSummaryAndLoans();
      if (tab === 'requests') await loadRequests();
    } catch (err) {
      setReqError(err.message);
    } finally {
      setReqSubmitting(false);
    }
  }

  async function handleCancelRequest(reqId) {
    setCancellingId(reqId);
    try {
      await borrowerFetch(`/borrower-portal/loan-requests/${reqId}/cancel`, { method: 'PATCH' });
      toast.success(trText(lang, 'ui.borrower_request_cancelled'));
      await Promise.all([loadRequests(), loadSummaryAndLoans()]);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-body)', color: 'var(--text-primary)' }}>
      {/* Clean single-title sticky header */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 30,
          height: 56,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          paddingInline: 16,
          background: 'var(--bg-card)',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div className="row row-gap-2" style={{ minWidth: 0 }}>
          <FinanceProLogo variant="icon" size={28} />
          <span className="font-semibold tamil-text" style={{ fontSize: 16, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {borrower?.full_name || trText(lang, 'ui.borrower_self_login_title')}
          </span>
        </div>

        <div className="row row-gap-2" style={{ flexShrink: 0 }}>
          <div className="fp-pill-rail fp-pill-rail--sm lang-toggle" role="group" aria-label="Language">
            <button type="button" className={`fp-pill-rail-item lang-btn ${!isTamil(lang) ? 'active' : ''}`} onClick={() => setLang('en')}>EN</button>
            <button type="button" className={`fp-pill-rail-item lang-btn ${isTamil(lang) ? 'active' : ''}`} onClick={() => setLang('ta')}>த</button>
          </div>
          <ThemeToggle lang={lang} className="theme-toggle-round" />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onSignOut}
            aria-label={trText(lang, 'ui.sign_out')}
            style={{ borderRadius: 9999, paddingInline: 10 }}
          >
            <LogOut size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 960, margin: '0 auto', padding: '14px 16px 40px' }}>
        {/* 3 Filled Pill Tabs */}
        <div className="row row-between row-wrap row-gap-2" style={{ marginBottom: 14 }}>
          <div className="fp-pill-rail" role="tablist" aria-label={trText(lang, 'ui.borrower_self_login_title')}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'loans'}
              className={`fp-pill-rail-item tamil-text ${tab === 'loans' ? 'active' : ''}`}
              onClick={() => setTab('loans')}
            >
              {trText(lang, 'ui.borrower_my_loans')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'find'}
              className={`fp-pill-rail-item tamil-text ${tab === 'find' ? 'active' : ''}`}
              onClick={() => setTab('find')}
            >
              {trText(lang, 'ui.borrower_find_lenders')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'requests'}
              className={`fp-pill-rail-item tamil-text ${tab === 'requests' ? 'active' : ''}`}
              onClick={() => setTab('requests')}
            >
              {trText(lang, 'ui.borrower_my_requests')}
              {summary.pending_requests_count > 0 ? ` (${summary.pending_requests_count})` : ''}
            </button>
          </div>

          {tab === 'loans' && (
            <Button
              type="button"
              className="btn btn-primary btn-sm tamil-text"
              onClick={() => {
                setLinkError('');
                setClaimCode('');
                setLinkModalOpen(true);
              }}
              style={{ borderRadius: 9999 }}
            >
              <Link2 size={15} aria-hidden="true" />
              {trText(lang, 'ui.borrower_link_existing_loan')}
            </Button>
          )}
        </div>

        {/* TAB 1: MY LOANS */}
        {tab === 'loans' && (
          <div className="stack stack-gap-4">
            <div className="grid-12" style={{ gap: 10 }}>
              <div className="col-4 stat-tile">
                <span className="stat-tile-label tamil-text">{trText(lang, 'ui.borrower_lenders_count')}</span>
                <span className="stat-tile-value tabular">{loadingLoans ? '—' : summary.lender_count}</span>
              </div>
              <div className="col-4 stat-tile">
                <span className="stat-tile-label tamil-text">{trText(lang, 'ui.borrower_total_loans_count')}</span>
                <span className="stat-tile-value tabular">{loadingLoans ? '—' : summary.total_loans_count}</span>
              </div>
              <div className="col-4 stat-tile">
                <span className="stat-tile-label tamil-text">{trText(lang, 'ui.borrower_pending_requests_count')}</span>
                <span className="stat-tile-value tabular">{loadingLoans ? '—' : summary.pending_requests_count}</span>
              </div>
            </div>

            {loansError && (
              <div className="alert alert-danger" role="alert">{loansError}</div>
            )}

            {loadingLoans ? (
              <div className="stack stack-gap-3">
                <Skeleton height={110} radius={16} />
                <Skeleton height={110} radius={16} />
              </div>
            ) : groupedLoans.length === 0 ? (
              <Card className="shadow-none card">
                <EmptyState
                  icon={FileSpreadsheet}
                  title={trText(lang, 'ui.borrower_no_loans_title')}
                  description={trText(lang, 'ui.borrower_no_loans_desc')}
                />
              </Card>
            ) : (
              groupedLoans.map((group) => (
                <section key={`${group.organization_id}-${group.lender_name}`} className="stack stack-gap-2">
                  <div className="row row-between row-wrap row-gap-2" style={{ paddingInline: 2 }}>
                    <div className="row row-gap-2">
                      <Building2 size={16} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                      <strong className="tamil-text">{group.lender_name}</strong>
                    </div>
                    <span className="fp-header-badge tabular">
                      {trFormat(lang, 'ui.borrower_loans_count_badge', { count: group.loans.length })}
                    </span>
                  </div>
                  <div className="stack stack-gap-2">
                    {group.loans.map((loan) => (
                      <Card key={`${group.organization_id}-${loan.id}`} className="shadow-none card">
                        <div className="row row-between row-wrap row-gap-2" style={{ marginBottom: 10 }}>
                          <div>
                            <div className="font-semibold tabular">{loan.loan_number}</div>
                            <div className="text-xs muted tamil-text">{loan.loan_type}</div>
                          </div>
                          <Badge className={statusBadgeClass(loan.status)}>{loan.status}</Badge>
                        </div>
                        <div className="grid-12" style={{ gap: 10 }}>
                          <div className="col-3">
                            <div className="text-xs muted">{trText(lang, 'ui.principal')}</div>
                            <div className="font-semibold tabular">{formatINR(loan.principal_amount)}</div>
                          </div>
                          <div className="col-3">
                            <div className="text-xs muted">{trText(lang, 'ui.borrower_outstanding')}</div>
                            <div className="font-semibold tabular">{formatINR(loan.total_outstanding)}</div>
                          </div>
                          <div className="col-3">
                            <div className="text-xs muted">EMI</div>
                            <div className="font-semibold tabular">{formatINR(loan.emi_amount)}</div>
                          </div>
                          <div className="col-3">
                            <div className="text-xs muted">{trText(lang, 'ui.borrower_next_due')}</div>
                            <div className="font-semibold tabular">{formatDate(loan.next_due_date)}</div>
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                </section>
              ))
            )}
          </div>
        )}

        {/* TAB 2: FIND LENDERS */}
        {tab === 'find' && (
          <div className="stack stack-gap-3">
            <div className="row row-wrap row-gap-2" style={{ alignItems: 'center' }}>
              <div
                style={{
                  flex: '1 1 240px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  height: 44,
                  padding: '0 14px',
                  borderRadius: 9999,
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                }}
              >
                <Search size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-hidden="true" />
                <input
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder={trText(lang, 'ui.borrower_search_placeholder')}
                  aria-label={trText(lang, 'ui.borrower_find_lenders')}
                  style={{
                    flex: '1 1 auto',
                    minWidth: 0,
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    color: 'var(--text-primary)',
                    fontSize: 16,
                  }}
                />
                {searchText && (
                  <button
                    type="button"
                    onClick={() => setSearchText('')}
                    aria-label="Clear search"
                    style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', display: 'inline-flex', padding: 4 }}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                )}
              </div>

              <Button
                type="button"
                className="btn btn-secondary btn-sm tamil-text"
                onClick={handleUseLocation}
                disabled={gpsLoading}
                style={{ borderRadius: 9999, minHeight: 44 }}
              >
                <MapPin size={16} aria-hidden="true" />
                {gpsLoading ? trText(lang, 'ui.borrower_locating') : trText(lang, 'ui.borrower_use_location')}
              </Button>
            </div>

            {gpsNotice && (
              <div className="alert alert-info text-sm tamil-text" role="status">{gpsNotice}</div>
            )}

            {gpsCoords && (
              <div className="fp-pill-rail" role="group" aria-label="Search radius" style={{ overflowX: 'auto' }}>
                {RADIUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`fp-pill-rail-item ${radiusKm === opt.value ? 'active' : ''}`}
                    onClick={() => setRadiusKm(opt.value)}
                  >
                    {opt.label || trText(lang, opt.key)}
                  </button>
                ))}
              </div>
            )}

            {lendersError && (
              <div className="alert alert-danger" role="alert">{lendersError}</div>
            )}

            {loadingLenders ? (
              <div className="stack stack-gap-3">
                <Skeleton height={130} radius={16} />
                <Skeleton height={130} radius={16} />
              </div>
            ) : lenders.length === 0 ? (
              <Card className="shadow-none card">
                <EmptyState
                  icon={Building2}
                  title={trText(lang, 'ui.borrower_no_lenders_title')}
                  description={trText(lang, 'ui.borrower_no_lenders_desc')}
                />
              </Card>
            ) : (
              <div className="stack stack-gap-3">
                {lenders.map((lender) => (
                  <Card key={lender.organization_id} className="shadow-none card">
                    <div className="row row-between row-wrap row-gap-2" style={{ alignItems: 'flex-start' }}>
                      <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                        <div className="row row-gap-2 row-wrap">
                          <strong className="text-lg tamil-text">{lender.display_name}</strong>
                          {lender.is_verified && (
                            <Badge className="badge badge-active">
                              <ShieldCheck size={12} aria-hidden="true" /> {trText(lang, 'ui.borrower_verified')}
                            </Badge>
                          )}
                        </div>
                        <div className="text-sm muted row row-gap-2 row-wrap" style={{ marginTop: 4 }}>
                          <span className="row row-gap-1">
                            <MapPin size={13} aria-hidden="true" />
                            {[lender.area, lender.city, lender.pincode].filter(Boolean).join(', ')}
                          </span>
                          {lender.distance_km !== null && lender.distance_km !== undefined && (
                            <span className="tabular font-semibold" style={{ color: 'var(--primary)' }}>
                              {trFormat(lang, 'ui.borrower_distance_away', { km: lender.distance_km })}
                            </span>
                          )}
                        </div>
                      </div>
                      <Button
                        type="button"
                        className="btn btn-primary btn-sm tamil-text"
                        onClick={() => openRequestModal(lender)}
                        style={{ borderRadius: 9999 }}
                      >
                        <Send size={14} aria-hidden="true" />
                        {trText(lang, 'ui.borrower_request_loan')}
                      </Button>
                    </div>

                    {Array.isArray(lender.loan_types) && lender.loan_types.length > 0 && (
                      <div className="row row-wrap row-gap-2" style={{ marginTop: 10 }}>
                        {lender.loan_types.map((lt) => (
                          <span key={lt} className="pill-meta">{lt}</span>
                        ))}
                      </div>
                    )}

                    <div className="row row-wrap row-gap-3 text-sm muted" style={{ marginTop: 10 }}>
                      {(lender.min_amount != null || lender.max_amount != null) && (
                        <span className="tabular">
                          {lender.min_amount != null ? formatINR(lender.min_amount) : '—'} – {lender.max_amount != null ? formatINR(lender.max_amount) : '—'}
                        </span>
                      )}
                      {lender.indicative_rate_note && <span>{lender.indicative_rate_note}</span>}
                      {lender.working_hours && (
                        <span className="row row-gap-1">
                          <Clock size={13} aria-hidden="true" /> {lender.working_hours}
                        </span>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: MY REQUESTS */}
        {tab === 'requests' && (
          <div className="stack stack-gap-3">
            {requestsError && <div className="alert alert-danger" role="alert">{requestsError}</div>}
            {loadingRequests ? (
              <div className="stack stack-gap-3">
                <Skeleton height={110} radius={16} />
                <Skeleton height={110} radius={16} />
              </div>
            ) : requests.length === 0 ? (
              <Card className="shadow-none card">
                <EmptyState
                  icon={Inbox}
                  title={trText(lang, 'ui.borrower_no_requests_title')}
                  description={trText(lang, 'ui.borrower_no_requests_desc')}
                />
              </Card>
            ) : (
              requests.map((r) => (
                <Card key={r.id} className="shadow-none card">
                  <div className="row row-between row-wrap row-gap-2">
                    <div>
                      <strong className="tamil-text">{r.lender_name}</strong>
                      <div className="text-xs muted tamil-text">
                        {r.loan_type} · {r.tenure_months}m · {formatDate(r.created_at)}
                      </div>
                    </div>
                    <Badge className={statusBadgeClass(r.status)}>{r.status}</Badge>
                  </div>
                  <div className="row row-between row-wrap row-gap-2" style={{ marginTop: 10 }}>
                    <div className="font-semibold text-lg tabular">{formatINR(r.requested_amount)}</div>
                    {r.status === 'pending' && (
                      <Button
                        type="button"
                        className="btn btn-secondary btn-sm tamil-text"
                        disabled={cancellingId === r.id}
                        onClick={() => handleCancelRequest(r.id)}
                        style={{ borderRadius: 9999 }}
                      >
                        {trText(lang, 'ui.borrower_cancel_request')}
                      </Button>
                    )}
                  </div>
                  {r.purpose && <div className="text-sm muted" style={{ marginTop: 6 }}>{r.purpose}</div>}
                  {r.lender_note && (
                    <div className="alert alert-info text-sm" style={{ marginTop: 10 }}>
                      <strong>{trText(lang, 'ui.borrower_lender_note')}:</strong> {r.lender_note}
                    </div>
                  )}
                </Card>
              ))
            )}
          </div>
        )}
      </main>

      {/* Link Claim Code Modal */}
      {linkModalOpen && (
        <FpDialog open={linkModalOpen} onOpenChange={(open) => { if (!open) setLinkModalOpen(false); }} className="modal modal-sm">
          <div className="modal-header">
            <h2 className="modal-title tamil-text">{trText(lang, 'ui.borrower_link_modal_title')}</h2>
            <button type="button" className="btn-icon" onClick={() => setLinkModalOpen(false)} aria-label="Close">
              <X size={18} />
            </button>
          </div>
          <p className="text-sm muted tamil-text" style={{ marginBottom: 14 }}>{trText(lang, 'ui.borrower_link_modal_sub')}</p>
          {linkError && <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>{linkError}</div>}
          <form onSubmit={handleLinkClaimCode}>
            <div className="form-group">
              <label className="form-label tamil-text" htmlFor="claim-code-input">{trText(lang, 'ui.borrower_claim_code_label')}</label>
              <input
                id="claim-code-input"
                type="text"
                className="input tabular"
                maxLength={10}
                value={claimCode}
                onChange={(e) => setClaimCode(e.target.value.toUpperCase())}
                placeholder={trText(lang, 'ui.borrower_claim_code_placeholder')}
                style={{ fontSize: 16, letterSpacing: '0.12em', textTransform: 'uppercase' }}
                required
              />
            </div>
            <div className="row row-end row-gap-2">
              <Button type="button" className="btn btn-secondary" onClick={() => setLinkModalOpen(false)} style={{ borderRadius: 9999 }}>
                {trText(lang, 'ui.cancel')}
              </Button>
              <Button type="submit" className="btn btn-primary" disabled={linking} style={{ borderRadius: 9999 }}>
                {linking ? trText(lang, 'ui.borrower_linking') : trText(lang, 'ui.borrower_link_btn')}
              </Button>
            </div>
          </form>
        </FpDialog>
      )}

      {/* Request Loan Modal */}
      {requestTarget && (
        <FpDialog open={Boolean(requestTarget)} onOpenChange={(open) => { if (!open) setRequestTarget(null); }} className="modal modal-md">
          <div className="modal-header">
            <h2 className="modal-title tamil-text">{trText(lang, 'ui.borrower_request_modal_title')}</h2>
            <button type="button" className="btn-icon" onClick={() => setRequestTarget(null)} aria-label="Close">
              <X size={18} />
            </button>
          </div>
          <p className="text-sm muted tamil-text" style={{ marginBottom: 14 }}>{requestTarget.display_name}</p>
          {reqError && <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>{reqError}</div>}
          <form onSubmit={handleSubmitRequest}>
            <div className="grid-12" style={{ gap: 12 }}>
              <div className="col-6 form-group">
                <label className="form-label tamil-text" htmlFor="req-amount">{trText(lang, 'ui.borrower_requested_amount')}</label>
                <input
                  id="req-amount"
                  type="number"
                  min={1}
                  className="input tabular"
                  value={reqAmount}
                  onChange={(e) => setReqAmount(e.target.value)}
                  style={{ fontSize: 16 }}
                  required
                />
              </div>
              <div className="col-6 form-group">
                <label className="form-label tamil-text" htmlFor="req-tenure">{trText(lang, 'ui.borrower_tenure_months')}</label>
                <input
                  id="req-tenure"
                  type="number"
                  min={1}
                  max={120}
                  className="input tabular"
                  value={reqTenure}
                  onChange={(e) => setReqTenure(e.target.value)}
                  style={{ fontSize: 16 }}
                  required
                />
              </div>
              <div className="col-12 form-group">
                <label className="form-label tamil-text" htmlFor="req-type">{trText(lang, 'ui.borrower_loan_type')}</label>
                <select
                  id="req-type"
                  className="select"
                  value={reqLoanType}
                  onChange={(e) => setReqLoanType(e.target.value)}
                  style={{ fontSize: 16 }}
                >
                  {Array.from(new Set([...(requestTarget.loan_types || []), ...LOAN_TYPE_OPTIONS])).map((lt) => (
                    <option key={lt} value={lt}>{lt}</option>
                  ))}
                </select>
              </div>
              <div className="col-12 form-group">
                <label className="form-label tamil-text" htmlFor="req-purpose">{trText(lang, 'ui.borrower_purpose')}</label>
                <textarea
                  id="req-purpose"
                  className="input"
                  rows={2}
                  value={reqPurpose}
                  onChange={(e) => setReqPurpose(e.target.value)}
                  placeholder={trText(lang, 'ui.borrower_purpose_placeholder')}
                  style={{ fontSize: 16, minHeight: 72 }}
                />
              </div>
            </div>
            <div className="row row-end row-gap-2" style={{ marginTop: 12 }}>
              <Button type="button" className="btn btn-secondary" onClick={() => setRequestTarget(null)} style={{ borderRadius: 9999 }}>
                {trText(lang, 'ui.cancel')}
              </Button>
              <Button type="submit" className="btn btn-primary" disabled={reqSubmitting} style={{ borderRadius: 9999 }}>
                {reqSubmitting ? trText(lang, 'ui.borrower_submitting_request') : trText(lang, 'ui.borrower_submit_request')}
              </Button>
            </div>
          </form>
        </FpDialog>
      )}
    </div>
  );
}
