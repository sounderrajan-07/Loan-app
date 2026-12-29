import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileDown,
  Image as ImageIcon,
  List as ListIcon,
  Map as MapIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { FpDialog } from './ui/fp-dialog';
import {
  LogOut,
  ShieldCheck,
  ShieldAlert,
  Lock,
  CalendarClock,
  FileSpreadsheet,
  FileText,
  Receipt,
  AlertTriangle,
  User,
  Menu,
  LayoutDashboard,
  PanelLeft,
  ArrowRight,
  Search,
  MapPin,
  X,
  ArrowLeft,
  Building2,
  Clock,
  Send,
  Inbox,
  CheckCircle2,
  Calculator,
  TrendingUp,
} from './icons';
import { ThemeToggle } from '../context/ThemeContext';
import { fetchWithTimeout, buildApiUrl, isAbortError } from '../api/client';
import { translations, formatINR, formatLoanType, formatPaymentMode, trText, trFormat, isTamil } from '../i18n/translations';
import { navigate } from '../lib/router';
import { calculatePublicEmi } from '../lib/emi';
import { downloadHandoverReceiptPdf } from '../lib/handoverReceiptPdf';
import FinanceProLogo from './FinanceProLogo';
import LenderMapView from './LenderMapView';
import CustomerLoanDetailView from './CustomerLoanDetailView';
import { Avatar, Money, EmptyState, Skeleton, SegmentedControl } from './ui/primitives';
import { DonutChart } from './ui/charts';
import { useModalA11y } from './ModalA11y';
import { AiHeaderButton } from './ai/FinanceProChatbot';
import AiEmiAdvisorBox from './ai/AiEmiAdvisorBox';

function toTitleCase(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  return raw
    .split(/\s+/)
    .map((word) => (word ? `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}` : ''))
    .join(' ');
}

const VALID_PORTAL_TABS = new Set(['overview', 'loans', 'lenders', 'requests', 'calculator', 'profile']);

function getTabFromUrl() {
  if (typeof window === 'undefined') return 'overview';
  const raw = new URLSearchParams(window.location.search).get('tab');
  return raw && VALID_PORTAL_TABS.has(raw) ? raw : 'overview';
}

function getLoanIdFromUrl() {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('loanId');
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function formatDueDate(value) {
  if (!value) return '—';
  const raw = String(value).slice(0, 10);
  const date = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function daysUntil(value) {
  if (!value) return null;
  const due = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((due.getTime() - today) / 86400000);
}

const LOAN_TYPE_OPTIONS = [
  'Personal Loan',
  'Business Loan',
  'Gold Loan',
  'Vehicle Loan',
  'Home Loan',
  'Emergency Loan',
];

const EMPLOYMENT_OPTIONS = [
  { value: 'Salaried', key: 'ui.borrower_emp_salaried' },
  { value: 'Self-Employed', key: 'ui.borrower_emp_self_employed' },
  { value: 'Business', key: 'ui.borrower_emp_business' },
  { value: 'Daily Wage', key: 'ui.borrower_emp_daily_wage' },
  { value: 'Other', key: 'ui.borrower_emp_other' },
];

const RADIUS_OPTIONS = [
  { value: '5', label: '5 km' },
  { value: '10', label: '10 km' },
  { value: '25', label: '25 km' },
  { value: '50', label: '50 km' },
  { value: 'all', key: 'ui.borrower_radius_all' },
];

function formatEmploymentType(value, lang) {
  const match = EMPLOYMENT_OPTIONS.find((opt) => opt.value === value);
  return match ? trText(lang, match.key) : value;
}

function formatRequestStatus(status, lang) {
  if (status === 'pending') return trText(lang, 'ui.loan_requests_pending');
  if (status === 'approved') return trText(lang, 'ui.loan_requests_approved');
  if (status === 'rejected') return trText(lang, 'ui.loan_requests_rejected');
  if (status === 'cancelled') return trText(lang, 'ui.loan_requests_cancelled');
  return status;
}

const EMPTY_CALC_RESULT = { principal: 0, emi_amount: 0, total_interest: 0, total_payable: 0, schedule: [] };

function PortalEmiCalculator({ lang }) {
  const [principal, setPrincipal] = useState(300000);
  const [rate, setRate] = useState(18);
  const [ratePeriod, setRatePeriod] = useState('annual');
  const [interestType, setInterestType] = useState('reducing');
  const [tenure, setTenure] = useState(12);

  const principalNum = principal === '' || principal === null || principal === undefined ? NaN : Number(principal);
  const rateNum = rate === '' || rate === null || rate === undefined ? NaN : Number(rate);
  const tenureNum = tenure === '' || tenure === null || tenure === undefined ? NaN : Number(tenure);
  const isInvalidInput =
    !Number.isFinite(principalNum) || principalNum <= 0 ||
    !Number.isFinite(tenureNum) || tenureNum <= 0 ||
    !Number.isFinite(rateNum) || rateNum < 0;

  const displayResult = useMemo(() => {
    if (isInvalidInput) return EMPTY_CALC_RESULT;
    try {
      const calculated = calculatePublicEmi({
        principal: principalNum,
        interestRate: rateNum,
        ratePeriod,
        interestMethod: interestType,
        tenureMonths: tenureNum,
      });
      return { ...calculated, principal: principalNum };
    } catch {
      return EMPTY_CALC_RESULT;
    }
  }, [isInvalidInput, principalNum, rateNum, ratePeriod, interestType, tenureNum]);

  const donut = useMemo(() => {
    const totalPayable = Number(displayResult.total_payable || 0);
    if (!(totalPayable > 0)) {
      return [
        { label: trText(lang, 'ui.principal'), value: 0, color: 'var(--primary)' },
        { label: trText(lang, 'ui.interest'), value: 0, color: 'var(--warning)' },
      ];
    }
    const interest = Number(displayResult.total_interest || 0);
    const principalVal = Number(displayResult.principal ?? Math.max(0, totalPayable - interest));
    return [
      { label: trText(lang, 'ui.principal'), value: principalVal, color: 'var(--primary)' },
      { label: trText(lang, 'ui.interest'), value: interest, color: 'var(--warning)' },
    ];
  }, [displayResult, lang]);

  return (
    <div className="grid-12">
      <div className="col-12 page-head" style={{ marginBottom: 0 }}>
        <h1 className="tamil-text">{trText(lang, 'nav.calculator')}</h1>
      </div>
      <div className="col-12">
        <AiEmiAdvisorBox
          lang={lang}
          onApplyOption={(extracted, opt) => {
            if (extracted?.principal) setPrincipal(extracted.principal);
            if (extracted?.annualRate !== undefined) {
              setRate(extracted.annualRate);
              setRatePeriod('annual');
            }
            if (extracted?.interestMethod) setInterestType(extracted.interestMethod);
            if (opt?.tenureMonths) setTenure(opt.tenureMonths);
          }}
        />
      </div>
      <div className="col-5 card">
        <div className="card-header">
          <h3 className="card-title tamil-text">
            <Calculator size={18} style={{ color: 'var(--primary)' }} />
            {trText(lang, 'ui.loan_parameters')}
          </h3>
        </div>

        <div className="form-group">
          <label className="form-label tamil-text" htmlFor="portal-calc-principal">{trText(lang, 'ui.principal_amount')}</label>
          <input id="portal-calc-principal" type="number" className="input tabular" value={principal} onChange={(e) => setPrincipal(e.target.value)} min={1000} step={5000} />
        </div>

        <div className="grid-12 gap-3">
          <div className="col-6 form-group">
            <label className="form-label tamil-text" htmlFor="portal-calc-rate">{trText(lang, 'ui.interest_rate')}</label>
            <input id="portal-calc-rate" type="number" step="0.1" className="input tabular" value={rate} onChange={(e) => setRate(e.target.value)} />
          </div>
          <div className="col-12 form-group">
            <span className="form-label tamil-text" id="portal-calc-rate-period-label">{trText(lang, 'ui.rate_period')}</span>
            <SegmentedControl
              options={[
                { value: 'annual', label: trText(lang, 'ui.rate_period_annual') },
                { value: 'monthly', label: trText(lang, 'ui.rate_period_monthly') },
              ]}
              value={ratePeriod}
              onChange={setRatePeriod}
            />
          </div>
          <div className="col-12 form-group">
            <span className="form-label tamil-text" id="portal-calc-interest-type-label">{trText(lang, 'ui.calculation_method')}</span>
            <SegmentedControl
              options={[
                { value: 'reducing', label: trText(lang, 'ui.reducing_balance') },
                { value: 'flat', label: trText(lang, 'ui.flat_rate') },
              ]}
              value={interestType}
              onChange={setInterestType}
            />
          </div>
          <div className="col-6 form-group">
            <label className="form-label tamil-text" htmlFor="portal-calc-tenure">{trText(lang, 'ui.tenure_months')}</label>
            <input id="portal-calc-tenure" type="number" className="input tabular" value={tenure} onChange={(e) => setTenure(e.target.value)} min={1} max={120} />
          </div>
        </div>

        <div className="callout mt-4">
          <div className="split-label tamil-text">{trText(lang, 'ui.monthly_emi')}</div>
          <div className="tabular text-4xl font-bold text-primary-accent" style={{ margin: '4px 0 12px' }}>
            {formatINR(displayResult.emi_amount)}
          </div>
          <div className="split-row">
            <div className="split-item">
              <span className="split-label tamil-text">{trText(lang, 'ui.principal')}</span>
              <span className="split-value tabular">{formatINR(displayResult.principal)}</span>
            </div>
            <div className="split-item">
              <span className="split-label tamil-text">{trText(lang, 'ui.total_interest')}</span>
              <span className="split-value tabular text-warning">{formatINR(displayResult.total_interest)}</span>
            </div>
            <div className="split-item">
              <span className="split-label tamil-text">{trText(lang, 'ui.total_payable')}</span>
              <span className="split-value tabular">{formatINR(displayResult.total_payable)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="col-7 stack stack-gap-4">
        <div className="card">
          <div className="card-header no-border mb-2">
            <h3 className="card-title tamil-text">
              <TrendingUp size={18} style={{ color: 'var(--primary)' }} />
              {trText(lang, 'ui.principal_vs_interest_split')}
            </h3>
          </div>
          <DonutChart
            data={donut}
            centerValue={formatINR(displayResult.total_payable)}
            centerLabel={trText(lang, 'ui.total')}
            lang={lang}
            ariaLabel={trText(lang, 'ui.calculator_chart_split')}
          />
        </div>

        <div className="card card-flush">
          <div className="card-header" style={{ margin: 0, padding: 'var(--space-5) var(--space-5) var(--space-3)' }}>
            <h3 className="card-title tamil-text">
              <Clock size={18} style={{ color: 'var(--primary)' }} />
              {trText(lang, 'ui.month_by_month_amortization_schedule')}
            </h3>
          </div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={trText(lang, 'ui.table_scroll_region')} style={{ maxHeight: 360, overflowY: 'auto' }}>
            <table className="table calc-sched-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th className="num-right tamil-text">{trText(lang, 'ui.principal')}</th>
                  <th className="num-right tamil-text">{trText(lang, 'ui.interest')}</th>
                  <th className="num-right calc-col-total tamil-text">{trText(lang, 'ui.total_emi')}</th>
                  <th className="num-right tamil-text">{trText(lang, 'ui.calc_col_balance')}</th>
                </tr>
              </thead>
              <tbody>
                {(displayResult?.schedule || []).map((row) => (
                  <tr key={row.installment_no}>
                    <td className="tabular">{row.installment_no}</td>
                    <td className="num-right tabular text-primary-accent font-semibold">{formatINR(row.principal_due)}</td>
                    <td className="num-right tabular text-warning font-semibold">{formatINR(row.interest_due)}</td>
                    <td className="num-right tabular cell-strong calc-col-total">{formatINR(row.total_due)}</td>
                    <td className="num-right tabular">{formatINR(row.remaining_principal)}</td>
                  </tr>
                ))}
                {(!displayResult || !displayResult.schedule || displayResult.schedule.length === 0) && (
                  <tr>
                    <td colSpan={5} className="muted text-center p-6 tamil-text">
                      {isInvalidInput
                        ? trText(lang, 'ui.enter_loan_amount_to_see_schedule')
                        : trText(lang, 'ui.enter_values_to_see_the_schedule')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function GlobalBorrowerPortalView({ borrowerSession, onUpdateBorrowerSession, lang, setLang, onSignOut }) {
  const t = translations[lang] || translations.en;
  const [tab, setTab] = useState(getTabFromUrl); // 'overview' | 'loans' | 'lenders' | 'requests' | 'calculator' | 'profile'
  const [selectedLoanId, setSelectedLoanId] = useState(() => (getTabFromUrl() === 'loans' ? getLoanIdFromUrl() : null));
  const tabRef = useRef(tab);
  tabRef.current = tab;

  const handleTabChange = useCallback((nextTab) => {
    const safeTab = VALID_PORTAL_TABS.has(nextTab) ? nextTab : 'overview';
    if (tabRef.current !== safeTab || (safeTab === 'loans' && getLoanIdFromUrl() !== null)) {
      window.history.pushState({ portalTab: safeTab, portalLoanId: null }, '', `${window.location.pathname}?tab=${safeTab}`);
      tabRef.current = safeTab;
      setTab(safeTab);
    }
    setSelectedLoanId(null);
    setSidebarOpen(false);
  }, []);

  const openLoanDetail = useCallback((loanId) => {
    const safeId = Number(loanId);
    if (!Number.isInteger(safeId) || safeId <= 0) return;
    window.history.pushState(
      { portalTab: 'loans', portalLoanId: safeId },
      '',
      `${window.location.pathname}?tab=loans&loanId=${safeId}`
    );
    tabRef.current = 'loans';
    setTab('loans');
    setSelectedLoanId(safeId);
    setSidebarOpen(false);
    if (workspaceRef.current && typeof workspaceRef.current.scrollTo === 'function') {
      workspaceRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const closeLoanDetail = useCallback(() => {
    window.history.pushState({ portalTab: 'loans', portalLoanId: null }, '', `${window.location.pathname}?tab=loans`);
    tabRef.current = 'loans';
    setTab('loans');
    setSelectedLoanId(null);
  }, []);

  useEffect(() => {
    const initialTab = getTabFromUrl();
    const initialLoanId = initialTab === 'loans' ? getLoanIdFromUrl() : null;
    tabRef.current = initialTab;
    setTab(initialTab);
    setSelectedLoanId(initialLoanId);
    const initialUrl = initialLoanId
      ? `${window.location.pathname}?tab=loans&loanId=${initialLoanId}`
      : `${window.location.pathname}?tab=${initialTab}`;
    window.history.replaceState({ portalTab: initialTab, portalLoanId: initialLoanId }, '', initialUrl);

    const handlePopState = (event) => {
      const stateTab = event.state?.portalTab;
      const nextTab = stateTab && VALID_PORTAL_TABS.has(stateTab) ? stateTab : getTabFromUrl();
      const rawLoanId = event.state && 'portalLoanId' in event.state
        ? event.state.portalLoanId
        : getLoanIdFromUrl();
      const nextLoanId = nextTab === 'loans' && Number.isInteger(Number(rawLoanId)) && Number(rawLoanId) > 0
        ? Number(rawLoanId)
        : null;
      tabRef.current = nextTab;
      setTab(nextTab);
      setSelectedLoanId(nextLoanId);
      setSidebarOpen(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);
  const [requestStatusFilter, setRequestStatusFilter] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'
  const [portalSearch, setPortalSearch] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(max-width: 899px)').matches : false));
  const [isSmallMobile, setIsSmallMobile] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem('fp_borrower_sidebar_collapsed');
      if (saved === '1') return true;
      if (saved === '0') return false;
      return typeof window !== 'undefined' && window.innerWidth >= 900 && window.innerWidth < 1280;
    } catch {
      return false;
    }
  });
  const workspaceRef = useRef(null);
  const findSearchInputRef = useRef(null);
  useModalA11y(lang);

  const [borrower, setBorrower] = useState(borrowerSession?.borrower || null);
  const [mustChangePassword, setMustChangePassword] = useState(() =>
    Boolean(borrowerSession?.mustChangePassword ?? borrowerSession?.borrower?.must_change_password)
  );
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [savingPw, setSavingPw] = useState(false);
  const [overview, setOverview] = useState({
    lender_count: 0,
    total_loans_count: 0,
    active_loans_count: 0,
    pending_requests_count: 0,
    loans: [],
  });
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState('');

  // Find Lenders
  const [searchText, setSearchText] = useState('');
  const [gpsCoords, setGpsCoords] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsNotice, setGpsNotice] = useState('');
  const [radiusKm, setRadiusKm] = useState('25');
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'map'
  const [lenders, setLenders] = useState([]);
  const [loadingLenders, setLoadingLenders] = useState(false);
  const [lendersError, setLendersError] = useState('');

  // Request Loan modal
  const [requestTarget, setRequestTarget] = useState(null);
  const [reqAmount, setReqAmount] = useState('');
  const [reqTenure, setReqTenure] = useState('12');
  const [reqLoanType, setReqLoanType] = useState('Personal Loan');
  const [reqPurpose, setReqPurpose] = useState('');
  const [reqIncome, setReqIncome] = useState('');
  const [reqEmployment, setReqEmployment] = useState('Salaried');
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqError, setReqError] = useState('');

  // My Requests
  const [requests, setRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [requestsError, setRequestsError] = useState('');
  const [cancellingId, setCancellingId] = useState(null);

  // Confirm Money Received dialog & Proof Photo preview
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmStripOpen, setConfirmStripOpen] = useState(false);
  const [proofPreviewUrl, setProofPreviewUrl] = useState('');
  const [proofBusyId, setProofBusyId] = useState(null);

  const searchAbortRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mqTablet = window.matchMedia('(max-width: 899px)');
    const mqSmall = window.matchMedia('(max-width: 767px)');
    const onTabletChange = (e) => setIsMobile(e.matches);
    const onSmallChange = (e) => setIsSmallMobile(e.matches);
    setIsMobile(mqTablet.matches);
    setIsSmallMobile(mqSmall.matches);
    if (mqTablet.addEventListener) mqTablet.addEventListener('change', onTabletChange);
    else mqTablet.addListener(onTabletChange);
    if (mqSmall.addEventListener) mqSmall.addEventListener('change', onSmallChange);
    else mqSmall.addListener(onSmallChange);
    return () => {
      if (mqTablet.removeEventListener) mqTablet.removeEventListener('change', onTabletChange);
      else mqTablet.removeListener(onTabletChange);
      if (mqSmall.removeEventListener) mqSmall.removeEventListener('change', onSmallChange);
      else mqSmall.removeListener(onSmallChange);
    };
  }, []);

  function toggleSidebarCollapsed() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('fp_borrower_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [sidebarOpen]);

  useEffect(() => {
    document.documentElement.lang = isTamil(lang) ? 'ta' : 'en';
  }, [lang]);

  useEffect(() => () => {
    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
  }, [proofPreviewUrl]);

  const borrowerFetch = useCallback(
    async (path, options = {}) => {
      const authToken = borrowerSession?.token || localStorage.getItem('fp_borrower_token');
      const res = await fetchWithTimeout(buildApiUrl(path), {
        ...options,
        headers: {
          ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          ...(options.headers || {}),
        },
      });
      if (res.status === 401 || res.status === 403) {
        const d = await res.json().catch(() => ({}));
        if (res.status === 401) onSignOut?.();
        const err = new Error(d?.error || trText(lang, 'ui.borrower_session_expired'));
        err.status = res.status;
        throw err;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data?.error || trText(lang, 'ui.borrower_request_failed'));
        err.status = res.status;
        throw err;
      }
      return data;
    },
    [borrowerSession?.token, onSignOut, lang]
  );

  useEffect(() => {
    const ac = new AbortController();
    borrowerFetch('/borrower-auth/me', { signal: ac.signal })
      .then((d) => {
        if (d?.borrower) setBorrower(d.borrower);
        const flagged = Boolean(d?.mustChangePassword ?? d?.borrower?.must_change_password);
        setMustChangePassword(flagged);
      })
      .catch(() => {});
    return () => ac.abort();
  }, [borrowerFetch]);

  async function handleChangePassword(e) {
    e.preventDefault();
    setPwError('');
    if (!newPassword || newPassword.length < 8) {
      setPwError(trText(lang, 'ui.new_password_must_be_at_least_8_characters'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError(trText(lang, 'ui.passwords_do_not_match'));
      return;
    }
    setSavingPw(true);
    try {
      const data = await borrowerFetch('/borrower-auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      setNewPassword('');
      setConfirmPassword('');
      setMustChangePassword(false);
      if (data?.borrower) setBorrower(data.borrower);
      if (data?.token) {
        try {
          localStorage.setItem('fp_borrower_token', data.token);
        } catch {
          // ignore
        }
      }
      onUpdateBorrowerSession?.({
        token: data?.token || borrowerSession?.token,
        borrower: data?.borrower || borrower,
        mustChangePassword: false,
      });
    } catch (err) {
      setPwError(err.message);
    } finally {
      setSavingPw(false);
    }
  }

  const loadOverview = useCallback(
    async (signal) => {
      setLoadingOverview(true);
      setOverviewError('');
      try {
        const data = await borrowerFetch('/borrower-portal/overview', { signal });
        setOverview({
          lender_count: Number(data?.lender_count || 0),
          total_loans_count: Number(data?.total_loans_count || 0),
          active_loans_count: Number(data?.active_loans_count || 0),
          pending_requests_count: Number(data?.pending_requests_count || 0),
          loans: Array.isArray(data?.loans) ? data.loans : [],
        });
      } catch (err) {
        if (!isAbortError(err)) setOverviewError(err.message);
      } finally {
        setLoadingOverview(false);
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
    if (mustChangePassword) return undefined;
    const ac = new AbortController();
    loadOverview(ac.signal);
    loadRequests(ac.signal);
    return () => ac.abort();
  }, [loadOverview, loadRequests, mustChangePassword]);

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
    if (tab !== 'lenders') return undefined;
    const timer = setTimeout(() => {
      searchLenders(searchText, gpsCoords, radiusKm);
    }, 250);
    return () => clearTimeout(timer);
  }, [tab, searchText, gpsCoords, radiusKm, searchLenders]);

  const filteredLoans = useMemo(() => {
    const q = portalSearch.trim().toLowerCase();
    if (!q || tab !== 'loans') return overview.loans;
    return overview.loans.filter((loan) =>
      [loan.lender_name, loan.loan_number, loan.loan_type, loan.status]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [overview.loans, portalSearch, tab]);

  const groupedLoans = useMemo(() => {
    const map = new Map();
    for (const loan of filteredLoans) {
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
  }, [filteredLoans]);

  const pendingConfirmationRequests = useMemo(
    () => requests.filter((r) => r.status === 'approved' && r.handover_status === 'pending_confirmation'),
    [requests]
  );

  const actionRequestsBadgeCount = useMemo(
    () => requests.filter((r) => r.status === 'pending' || (r.status === 'approved' && r.handover_status === 'pending_confirmation')).length,
    [requests]
  );

  const nextDueLoan = useMemo(() => {
    const withDue = (overview.loans || []).filter((l) => l.status === 'active' && l.next_due_date);
    if (withDue.length === 0) return null;
    return [...withDue].sort((a, b) => String(a.next_due_date).localeCompare(String(b.next_due_date)))[0];
  }, [overview.loans]);

  const filteredRequests = useMemo(() => {
    const q = tab === 'requests' ? portalSearch.trim().toLowerCase() : '';
    return requests.filter((r) => {
      if (requestStatusFilter !== 'all' && r.status !== requestStatusFilter) return false;
      if (!q) return true;
      return [r.lender_name, r.loan_type, r.status, r.purpose, String(r.id)]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [requests, requestStatusFilter, portalSearch, tab]);

  const greetingText = useMemo(() => {
    const hour = new Date().getHours();
    const firstRaw = (borrower?.full_name || '').trim().split(/\s+/)[0];
    const firstName = toTitleCase(firstRaw) || trText(lang, 'ui.customer_fallback');
    if (hour >= 0 && hour < 5) return trFormat(lang, 'ui.borrower_hello_greeting', { name: firstName });
    if (hour >= 5 && hour < 12) return trFormat(lang, 'ui.good_morning_greeting', { name: firstName });
    if (hour >= 12 && hour < 17) return trFormat(lang, 'ui.good_afternoon_greeting', { name: firstName });
    return trFormat(lang, 'ui.good_evening_greeting', { name: firstName });
  }, [borrower?.full_name, lang]);

  function handleUseLocation() {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setGpsNotice('Location requires HTTPS (or localhost). Please enter your city or pincode manually.');
      return;
    }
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
      (err) => {
        setGpsLoading(false);
        if (err?.code === 1) {
          setGpsNotice('Location permission denied. Enable it in browser site settings or search by city/pincode.');
        } else if (err?.code === 2) {
          setGpsNotice('Unable to detect GPS location. Try searching by city/pincode.');
        } else if (err?.code === 3) {
          setGpsNotice('Location request timed out. Try again or search by city/pincode.');
        } else {
          setGpsNotice(trText(lang, 'ui.borrower_gps_error'));
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  }

  function openRequestModal(lender) {
    setRequestTarget(lender);
    setReqAmount(lender.min_amount ? String(lender.min_amount) : '25000');
    setReqTenure('12');
    setReqLoanType(Array.isArray(lender.loan_types) && lender.loan_types[0] ? lender.loan_types[0] : 'Personal Loan');
    setReqPurpose('');
    setReqIncome('');
    setReqEmployment('Salaried');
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
          monthly_income: reqIncome.trim() !== '' ? Number(reqIncome) : undefined,
          employment_type: reqEmployment || undefined,
        }),
      });
      toast.success(trFormat(lang, 'ui.borrower_request_submitted', { lender: requestTarget.display_name }));
      setRequestTarget(null);
      await Promise.all([loadOverview(), loadRequests()]);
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
      await Promise.all([loadRequests(), loadOverview()]);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCancellingId(null);
    }
  }

  async function handleConfirmReceived() {
    if (!confirmTarget) return;
    setConfirmBusy(true);
    try {
      await borrowerFetch(`/borrower-portal/loan-requests/${confirmTarget.id}/confirm-received`, { method: 'POST' });
      toast.success(trText(lang, 'ui.borrower_confirmed_toast'));
      setConfirmTarget(null);
      await Promise.all([loadRequests(), loadOverview()]);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleViewProofPhoto(requestId) {
    setProofBusyId(requestId);
    try {
      const authToken = borrowerSession?.token || localStorage.getItem('fp_borrower_token');
      const res = await fetchWithTimeout(buildApiUrl(`/borrower-portal/loan-requests/${requestId}/proof`), {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || trText(lang, 'ui.borrower_proof_load_failed'));
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
      setProofPreviewUrl(objUrl);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setProofBusyId(null);
    }
  }

  function closeProofPreview() {
    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    setProofPreviewUrl('');
  }

  const isDesktopCollapsed = !isMobile && sidebarCollapsed;
  const baseNavItems = [
    {
      id: 'overview',
      label: trText(lang, 'ui.borrower_nav_overview'),
      shortLabel: trText(lang, 'ui.borrower_nav_overview_short'),
      icon: LayoutDashboard,
    },
    {
      id: 'loans',
      label: trText(lang, 'ui.borrower_my_loans'),
      shortLabel: trText(lang, 'ui.borrower_nav_loans_short'),
      icon: FileText,
    },
    {
      id: 'lenders',
      label: trText(lang, 'ui.borrower_find_lenders'),
      shortLabel: trText(lang, 'ui.borrower_nav_find_short'),
      icon: Search,
    },
    {
      id: 'requests',
      label: trText(lang, 'ui.borrower_my_requests'),
      shortLabel: trText(lang, 'ui.borrower_nav_requests_short'),
      icon: Send,
      badge: actionRequestsBadgeCount > 0 ? (actionRequestsBadgeCount > 9 ? '9+' : String(actionRequestsBadgeCount)) : null,
    },
    {
      id: 'calculator',
      label: trText(lang, 'nav.calculator'),
      shortLabel: trText(lang, 'ui.borrower_nav_calc_short'),
      icon: Calculator,
    },
  ];
  const profileNavItem = {
    id: 'profile',
    label: trText(lang, 'ui.borrower_nav_profile'),
    shortLabel: trText(lang, 'ui.borrower_nav_profile'),
    icon: User,
  };
  const sidebarNavItems = [...baseNavItems, profileNavItem];
  const bottomNavItems = baseNavItems;
  const activeNavLabel = sidebarNavItems.find((n) => n.id === tab)?.label || sidebarNavItems[0].label;

  function handleTopbarSearchChange(val) {
    setPortalSearch(val);
    if (tab === 'lenders') {
      setSearchText(val);
    } else if (tab === 'overview' || tab === 'profile' || tab === 'calculator') {
      setSearchText(val);
      if (val.trim()) handleTabChange('lenders');
    }
  }

  function handleTopbarSearchSubmit(e) {
    e.preventDefault();
    setSearchText(portalSearch);
    handleTabChange('lenders');
  }

  function jumpToFindLenders() {
    handleTabChange('lenders');
    setTimeout(() => findSearchInputRef.current?.focus(), 60);
  }

  function renderRequestBadge(r) {
    const cls = r.status === 'approved' ? 'badge-active' : r.status === 'rejected' ? 'badge-overdue' : 'badge-pending';
    return <span className={`badge badge-dot ${cls} tamil-text`}>{formatRequestStatus(r.status, lang)}</span>;
  }

  if (mustChangePassword) {
    return (
      <div style={{ minHeight: '100dvh', background: 'var(--bg-main)', padding: '24px 16px' }}>
        <div style={{ maxWidth: 420, margin: '48px auto' }}>
          <Card className="shadow-none card">
            <div className="row row-between" style={{ marginBottom: 14 }}>
              <div className="row row-gap-2">
                <FinanceProLogo variant="badge" size={30} />
                <strong className="text-md">{trText(lang, 'ui.customer_portal')}</strong>
              </div>
              <Button type="button" className="btn btn-xs btn-secondary" onClick={onSignOut}>
                <LogOut size={13} />
                {trText(lang, 'ui.sign_out')}
              </Button>
            </div>
            <div className="row row-gap-2" style={{ marginBottom: 10 }}>
              <Lock size={19} style={{ color: 'var(--primary)' }} />
              <h1 className="page-title tamil-text" style={{ fontSize: 19 }}>
                {trText(lang, 'ui.set_your_new_password')}
              </h1>
            </div>
            <p className="text-sm muted tamil-text mb-4">
              {trText(lang, 'ui.please_replace_your_one_time_temporary_password')}
            </p>
            {pwError && (
              <div className="alert alert-danger mb-3" role="alert">
                <AlertTriangle size={16} />
                <span>{pwError}</span>
              </div>
            )}
            <form onSubmit={handleChangePassword} className="stack stack-gap-3">
              <div className="form-group">
                <label className="form-label" htmlFor="cp-new-password">
                  {trText(lang, 'ui.new_password_min_8_characters')}
                </label>
                <input
                  id="cp-new-password"
                  type="password"
                  className="input"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="cp-confirm-password">
                  {trText(lang, 'ui.confirm_new_password')}
                </label>
                <input
                  id="cp-confirm-password"
                  type="password"
                  className="input"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
              <Button type="submit" className="btn btn-primary w-full" disabled={savingPw}>
                {savingPw ? trText(lang, 'ui.saving') : trText(lang, 'ui.save_password_continue')}
              </Button>
            </form>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className={`app-shell borrower-portal-shell${isDesktopCollapsed ? ' is-sidebar-collapsed' : ''}`}>
      {sidebarOpen && !isSmallMobile && (
        <button type="button" className="sidebar-backdrop" aria-label={trText(lang, 'ui.close')} onClick={() => setSidebarOpen(false)} />
      )}

      {/* Docked Top Header matching Admin Dashboard */}
      <header
        className={`topbar${isSmallMobile ? ' topbar--mobile' : ''}`}
        data-dashboard={tab === 'overview' ? 'true' : undefined}
        data-screen={tab}
      >
        {isSmallMobile ? (
          <>
            {tab === 'overview' ? (
              <>
                <span className="mobile-brand-full"><FinanceProLogo variant="full" size={30} /></span>
                <span className="mobile-brand-icon"><FinanceProLogo variant="icon" size={32} /></span>
              </>
            ) : (
              <span className="mobile-topbar-title tamil-text">{activeNavLabel}</span>
            )}
            <div className="mobile-topbar-actions">
              <AiHeaderButton lang={lang} />
              <ThemeToggle lang={lang} />
              <div className="fp-pill-rail fp-pill-rail--sm lang-toggle topbar-lang" data-lang={isTamil(lang) ? 'ta' : 'en'}>
                <span className="lang-toggle-indicator" aria-hidden="true" />
                <button
                  type="button"
                  className={`fp-pill-rail-item lang-btn ${lang === 'en' ? 'active' : ''}`}
                  onClick={() => setLang('en')}
                  aria-label={trText(lang, 'ui.switch_to_english')}
                  aria-pressed={lang === 'en'}
                >
                  EN
                </button>
                <button
                  type="button"
                  className={`fp-pill-rail-item lang-btn tamil-text ${isTamil(lang) ? 'active' : ''}`}
                  onClick={() => setLang('ta')}
                  aria-label={trText(lang, 'ui.switch_to_tamil')}
                  aria-pressed={isTamil(lang)}
                >
                  த
                </button>
              </div>
              <button
                type="button"
                className="mobile-profile-chip"
                onClick={() => handleTabChange('profile')}
                aria-label={trText(lang, 'ui.borrower_nav_profile')}
                title={toTitleCase(borrower?.full_name) || trText(lang, 'ui.borrower_nav_profile')}
              >
                <Avatar name={toTitleCase(borrower?.full_name)} />
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="topbar-left">
              <button
                type="button"
                className="mobile-menu-btn"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                aria-label={trText(lang, 'ui.toggle_navigation')}
                aria-expanded={sidebarOpen}
                aria-controls="portal-sidebar"
              >
                <Menu size={19} strokeWidth={1.8} />
              </button>
              <button
                type="button"
                className="topbar-brand-btn"
                onClick={() => handleTabChange('overview')}
                aria-label={trText(lang, 'ui.borrower_nav_overview')}
              >
                <FinanceProLogo variant="full" size={32} />
              </button>
              <form className="topbar-search-desktop" onSubmit={handleTopbarSearchSubmit} role="search">
                <div className="topbar-search-field">
                  <Search size={16} className="topbar-search-icon" aria-hidden="true" />
                  <input
                    type="search"
                    className="topbar-search-input"
                    value={tab === 'lenders' ? searchText : portalSearch}
                    onChange={(e) => handleTopbarSearchChange(e.target.value)}
                    placeholder={trText(lang, 'ui.borrower_topbar_search_ph')}
                    aria-label={trText(lang, 'ui.borrower_topbar_search_ph')}
                  />
                  {(tab === 'lenders' ? searchText : portalSearch) && (
                    <button
                      type="button"
                      className="topbar-search-clear"
                      aria-label={trText(lang, 'ui.close')}
                      onClick={() => {
                        setPortalSearch('');
                        if (tab === 'lenders') setSearchText('');
                      }}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </form>
            </div>

            <div className="topbar-right">
              <div className="topbar-utility-group">
                <AiHeaderButton lang={lang} />
                <ThemeToggle lang={lang} />
                <div className="fp-pill-rail fp-pill-rail--sm lang-toggle topbar-lang" data-lang={isTamil(lang) ? 'ta' : 'en'}>
                  <span className="lang-toggle-indicator" aria-hidden="true" />
                  <button
                    type="button"
                    className={`fp-pill-rail-item lang-btn ${lang === 'en' ? 'active' : ''}`}
                    onClick={() => setLang('en')}
                    aria-label={trText(lang, 'ui.switch_to_english')}
                    aria-pressed={lang === 'en'}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    className={`fp-pill-rail-item lang-btn tamil-text ${isTamil(lang) ? 'active' : ''}`}
                    onClick={() => setLang('ta')}
                    aria-label={trText(lang, 'ui.switch_to_tamil')}
                    aria-pressed={isTamil(lang)}
                  >
                    <span className="hide-mobile">தமிழ்</span>
                    <span className="show-mobile">த</span>
                  </button>
                </div>
              </div>

              <span className="topbar-divider hide-mobile" aria-hidden="true" />

              <button
                type="button"
                className="profile-chip topbar-profile"
                onClick={() => handleTabChange('profile')}
                aria-label={trText(lang, 'ui.borrower_nav_profile')}
                title={toTitleCase(borrower?.full_name) || trText(lang, 'ui.borrower_nav_profile')}
              >
                <Avatar name={toTitleCase(borrower?.full_name)} />
              </button>
            </div>
          </>
        )}
      </header>

      {/* Left Sidebar matching Admin Sidebar */}
      <aside
        id="portal-sidebar"
        className={`sidebar${sidebarOpen ? ' open' : ''}${isDesktopCollapsed ? ' collapsed' : ''}`}
        inert={isSmallMobile || (isMobile && !sidebarOpen) ? '' : undefined}
        aria-hidden={isSmallMobile || (isMobile && !sidebarOpen) ? 'true' : undefined}
      >
        <div className="sidebar-header-row">
          {!isDesktopCollapsed && (
            <span className="nav-group-label tamil-text" title={trText(lang, 'ui.customer_portal')}>
              {trText(lang, 'ui.customer_portal')}
            </span>
          )}
          {isMobile && !isSmallMobile ? (
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={() => setSidebarOpen(false)}
              aria-label={trText(lang, 'ui.back')}
            >
              <ArrowLeft size={18} />
            </button>
          ) : (
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={toggleSidebarCollapsed}
              aria-label={sidebarCollapsed ? trText(lang, 'ui.expand_sidebar') : trText(lang, 'ui.collapse_sidebar')}
              aria-expanded={!sidebarCollapsed}
              aria-controls="portal-sidebar"
            >
              <PanelLeft size={17} />
            </button>
          )}
        </div>

        <nav className="sidebar-nav" aria-label={trText(lang, 'ui.customer_portal')}>
          {sidebarNavItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${active ? 'active' : ''}`}
                onClick={() => {
                  handleTabChange(item.id);
                }}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
              >
                <span className="nav-item-left relative">
                  <span className="nav-item-icon"><Icon size={20} strokeWidth={1.7} /></span>
                  <span className="nav-item-label tamil-text">{item.label}</span>
                </span>
                {item.badge && <span className="nav-badge">{item.badge}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-footer-avatar">
            <Avatar name={toTitleCase(borrower?.full_name)} />
          </div>
          {!isDesktopCollapsed && (
            <>
              <div className="sidebar-user-info" title={`${toTitleCase(borrower?.full_name) || ''} · ${toTitleCase(borrower?.city) || borrower?.email || ''}`}>
                <div className="sidebar-user-name tamil-text">{toTitleCase(borrower?.full_name) || trText(lang, 'ui.customer_fallback')}</div>
                <div className="sidebar-user-meta tamil-text">{toTitleCase(borrower?.city) || borrower?.email || borrower?.phone || ''}</div>
              </div>
              <button
                type="button"
                className="icon-btn sidebar-signout-icon-btn"
                onClick={onSignOut}
                aria-label={trText(lang, 'ui.sign_out')}
                title={trText(lang, 'ui.sign_out')}
              >
                <LogOut size={18} />
              </button>
            </>
          )}
        </div>
      </aside>

      <div className={`main-area${tab === 'overview' ? ' dashboard-shell' : ''}`}>
        <main ref={workspaceRef} className={`workspace stack stack-gap-4${tab === 'overview' ? ' workspace-dashboard' : ''}`}>
          {/* TAB 1: OVERVIEW */}
          {tab === 'overview' && (
            <div className="grid-12 kpi-grid">
              <div className="col-12 page-header">
                <div style={{ minWidth: 0 }}>
                  <h1 className="tamil-text">{greetingText}</h1>
                  <p className="page-subtitle tamil-text">{trText(lang, 'ui.borrower_overview_sub')}</p>
                </div>
                <div className="page-actions desktop-only flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    className="btn btn-secondary dashboard-action-btn dashboard-action-outline"
                    style={{ borderRadius: 9999 }}
                    onClick={jumpToFindLenders}
                  >
                    <Search size={16} aria-hidden="true" />
                    {trText(lang, 'ui.borrower_find_lenders')}
                  </Button>
                  <Button
                    type="button"
                    className="btn btn-primary dashboard-action-btn dashboard-action-fill"
                    style={{ borderRadius: 9999 }}
                    onClick={() => handleTabChange('requests')}
                  >
                    <Send size={16} aria-hidden="true" />
                    {trText(lang, 'ui.borrower_my_requests')}
                  </Button>
                </div>
              </div>

              {overviewError && (
                <div className="col-12 alert alert-danger" role="alert">{overviewError}</div>
              )}

              {/* Row 2: 4 Admin-style KPI Cards (always immediately below greeting) */}
              <div className="col-3">
                <Card
                  className="shadow-none card kpi-card kpi-standard kpi-clickable"
                  role="button"
                  tabIndex={0}
                  onClick={() => handleTabChange('loans')}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleTabChange('loans'); } }}
                >
                  <div className="kpi-head">
                    <div>
                      <div className="kpi-label tamil-text">{trText(lang, 'ui.borrower_kpi_total_lenders')}</div>
                      <div className="kpi-value tabular" style={{ color: 'var(--primary)' }}>
                        {loadingOverview ? '—' : overview.lender_count}
                      </div>
                    </div>
                  </div>
                  <div className="kpi-bar-track">
                    <div
                      className="kpi-bar-fill"
                      style={{
                        width: `${overview.lender_count > 0 ? Math.min(100, Math.max(25, overview.lender_count * 25)) : 0}%`,
                        background: 'var(--primary)',
                      }}
                    />
                  </div>
                  <div className="kpi-foot tamil-text">{trText(lang, 'ui.borrower_kpi_lenders_sub')}</div>
                </Card>
              </div>

              <div className="col-3">
                <Card
                  className="shadow-none card kpi-card kpi-standard kpi-collected kpi-clickable"
                  role="button"
                  tabIndex={0}
                  onClick={() => handleTabChange('loans')}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleTabChange('loans'); } }}
                >
                  <div className="kpi-head">
                    <div>
                      <div className="kpi-label tamil-text">{trText(lang, 'ui.borrower_kpi_active_loans')}</div>
                      <div className="kpi-value tabular">
                        {loadingOverview ? '—' : overview.active_loans_count}
                      </div>
                    </div>
                  </div>
                  <div className="kpi-bar-track">
                    <div
                      className="kpi-bar-fill"
                      style={{
                        width: `${overview.total_loans_count > 0 ? Math.min(100, Math.round((overview.active_loans_count / overview.total_loans_count) * 100)) : 0}%`,
                        background: 'var(--money-received)',
                      }}
                    />
                  </div>
                  <div className="kpi-foot tamil-text">{trText(lang, 'ui.borrower_kpi_active_sub')}</div>
                </Card>
              </div>

              <div className="col-3">
                <Card
                  className="shadow-none card kpi-card kpi-standard kpi-clickable"
                  role="button"
                  tabIndex={0}
                  onClick={() => handleTabChange('requests')}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleTabChange('requests'); } }}
                >
                  <div className="kpi-head">
                    <div>
                      <div className="kpi-label tamil-text">{trText(lang, 'ui.borrower_kpi_pending_requests')}</div>
                      <div className="kpi-value tabular" style={{ color: 'var(--warning)' }}>
                        {loadingOverview ? '—' : overview.pending_requests_count}
                      </div>
                    </div>
                  </div>
                  <div className="kpi-bar-track">
                    <div
                      className="kpi-bar-fill"
                      style={{
                        width: `${overview.pending_requests_count > 0 ? Math.min(100, Math.max(25, overview.pending_requests_count * 25)) : 0}%`,
                        background: 'var(--warning)',
                      }}
                    />
                  </div>
                  <div className="kpi-foot tamil-text">{trText(lang, 'ui.borrower_kpi_pending_sub')}</div>
                </Card>
              </div>

              <div className="col-3">
                <Card
                  className="shadow-none card kpi-card kpi-standard kpi-expected kpi-clickable"
                  role="button"
                  tabIndex={0}
                  onClick={() => handleTabChange('loans')}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleTabChange('loans'); } }}
                >
                  <div className="kpi-head">
                    <div>
                      <div className="kpi-label tamil-text">{trText(lang, 'ui.borrower_kpi_total_loans')}</div>
                      <div className="kpi-value tabular">
                        {loadingOverview ? '—' : overview.total_loans_count}
                      </div>
                    </div>
                  </div>
                  <div className="kpi-bar-track">
                    <div
                      className="kpi-bar-fill"
                      style={{
                        width: `${overview.total_loans_count > 0 ? Math.min(100, Math.max(25, overview.total_loans_count * 20)) : 0}%`,
                        background: 'var(--primary)',
                      }}
                    />
                  </div>
                  <div className="kpi-foot tamil-text">{trText(lang, 'ui.borrower_kpi_total_sub')}</div>
                </Card>
              </div>

              {/* Row 3: Slim Single-Line Status Strip (only when actionable) */}
              {(pendingConfirmationRequests.length > 0 || overview.pending_requests_count > 0 || nextDueLoan) && (
                <div className={`col-12 fp-ai-strip ${pendingConfirmationRequests.length > 0 && nextDueLoan ? '' : 'fp-ai-strip--single'}`}>
                  {pendingConfirmationRequests.length > 0 && (
                    <div className={`fp-ai-accordion fp-ai-accordion--warning ${confirmStripOpen ? 'is-open' : ''}`}>
                      <button
                        type="button"
                        className="fp-ai-accordion-head"
                        onClick={() => setConfirmStripOpen((v) => !v)}
                        aria-expanded={confirmStripOpen}
                      >
                        <span className="fp-ai-accordion-left">
                          <AlertTriangle size={15} className="fp-ai-accordion-icon" aria-hidden="true" />
                          <span className="fp-ai-accordion-title tamil-text">
                            {trText(lang, 'ui.borrower_action_needed_title')}
                          </span>
                          <span className="fp-status-strip-pill fp-status-strip-pill--warning tabular">
                            {pendingConfirmationRequests.length}
                          </span>
                        </span>
                        <ChevronDown
                          size={16}
                          className={`fp-ai-accordion-chevron ${confirmStripOpen ? 'is-rotated' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                      {confirmStripOpen && (
                        <div className="fp-ai-accordion-body">
                          <div className="stack stack-gap-2">
                            {pendingConfirmationRequests.map((reqItem) => (
                              <div key={reqItem.id} className="list-item row row-between row-wrap row-gap-2" style={{ alignItems: 'center' }}>
                                <div className="text-sm tamil-text" style={{ minWidth: 0, flex: '1 1 200px' }}>
                                  {trFormat(lang, 'ui.borrower_action_needed_desc', {
                                    lender: reqItem.lender_name,
                                    amount: formatINR(reqItem.disbursed_amount),
                                    mode: String(reqItem.disbursement_mode || '').toUpperCase(),
                                  })}
                                </div>
                                <div className="row row-wrap row-gap-2">
                                  {reqItem.has_proof && (
                                    <Button
                                      type="button"
                                      className="btn btn-secondary btn-xs tamil-text"
                                      disabled={proofBusyId === reqItem.id}
                                      onClick={() => handleViewProofPhoto(reqItem.id)}
                                      style={{ borderRadius: 9999 }}
                                    >
                                      <ImageIcon size={13} aria-hidden="true" />
                                      {trText(lang, 'ui.borrower_view_proof_photo')}
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    className="btn btn-primary btn-xs tamil-text"
                                    onClick={() => setConfirmTarget(reqItem)}
                                    style={{ borderRadius: 9999 }}
                                  >
                                    <CheckCircle2 size={13} aria-hidden="true" />
                                    {trText(lang, 'ui.borrower_confirm_received_btn')}
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {nextDueLoan ? (
                    <div className="fp-ai-accordion">
                      <div className="fp-ai-accordion-head fp-ai-accordion-head--row">
                        <span className="fp-ai-accordion-left">
                          <CalendarClock size={15} className="fp-ai-accordion-icon" aria-hidden="true" />
                          <span className="fp-ai-accordion-title tamil-text">{trText(lang, 'ui.borrower_next_due')}</span>
                          <span className="fp-ai-accordion-preview tabular">
                            {formatINR(nextDueLoan.emi_amount)} · {formatDueDate(nextDueLoan.next_due_date)}
                          </span>
                        </span>
                        <button
                          type="button"
                          className="fp-status-strip-btn tamil-text"
                          onClick={() => handleTabChange('loans')}
                        >
                          {trText(lang, 'ui.view_all')} <ArrowRight size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ) : pendingConfirmationRequests.length === 0 && overview.pending_requests_count > 0 ? (
                    <div className="fp-ai-accordion">
                      <div className="fp-ai-accordion-head fp-ai-accordion-head--row">
                        <span className="fp-ai-accordion-left">
                          <Clock size={15} className="fp-ai-accordion-icon" aria-hidden="true" />
                          <span className="fp-ai-accordion-title tamil-text">{trText(lang, 'ui.borrower_kpi_pending_requests')}</span>
                          <span className="fp-status-strip-pill fp-status-strip-pill--warning tabular">
                            {overview.pending_requests_count}
                          </span>
                        </span>
                        <button
                          type="button"
                          className="fp-status-strip-btn tamil-text"
                          onClick={() => handleTabChange('requests')}
                        >
                          {trText(lang, 'ui.view_all')} <ArrowRight size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}

              {/* Row 4: 2-Column Grid: Recent Requests + My Loans Preview */}
              <Card className="shadow-none col-6 card">
                <div className="card-header">
                  <h3 className="card-title tamil-text">
                    <Send size={17} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                    {trText(lang, 'ui.borrower_recent_requests')}
                  </h3>
                  <Button type="button" className="btn btn-ghost btn-sm tamil-text" onClick={() => handleTabChange('requests')}>
                    {trText(lang, 'ui.view_all')} <ArrowRight size={14} aria-hidden="true" />
                  </Button>
                </div>
                {loadingRequests ? (
                  <div className="stack stack-gap-2">
                    <Skeleton height={52} radius={10} />
                    <Skeleton height={52} radius={10} />
                  </div>
                ) : requests.length === 0 ? (
                  <EmptyState
                    icon={Inbox}
                    title={trText(lang, 'ui.borrower_no_requests_title')}
                    hint={trText(lang, 'ui.borrower_no_requests_desc')}
                  />
                ) : (
                  <div className="stack stack-gap-2">
                    {requests.slice(0, 4).map((r) => (
                      <div key={r.id} className="list-item row row-between row-wrap row-gap-2" style={{ alignItems: 'center' }}>
                        <div style={{ minWidth: 0 }}>
                          <div className="cell-strong tamil-text">{r.lender_name}</div>
                          <div className="cell-sub tabular tamil-text">{formatLoanType(r.loan_type, lang)} · {r.tenure_months} {trText(lang, 'ui.borrower_months_short')}</div>
                        </div>
                        <div className="row row-gap-2" style={{ alignItems: 'center' }}>
                          <span className="font-semibold tabular">{formatINR(r.requested_amount)}</span>
                          {renderRequestBadge(r)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="shadow-none col-6 card">
                <div className="card-header">
                  <h3 className="card-title tamil-text">
                    <FileText size={17} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                    {trText(lang, 'ui.borrower_loans_preview')}
                  </h3>
                  <Button type="button" className="btn btn-ghost btn-sm tamil-text" onClick={() => handleTabChange('loans')}>
                    {trText(lang, 'ui.view_all')} <ArrowRight size={14} aria-hidden="true" />
                  </Button>
                </div>
                {loadingOverview ? (
                  <div className="stack stack-gap-2">
                    <Skeleton height={52} radius={10} />
                    <Skeleton height={52} radius={10} />
                  </div>
                ) : overview.loans.length === 0 ? (
                  <EmptyState
                    icon={FileSpreadsheet}
                    title={trText(lang, 'ui.borrower_no_loans_title')}
                    hint={trText(lang, 'ui.borrower_no_loans_desc')}
                  />
                ) : (
                  <div className="stack stack-gap-2">
                    {overview.loans.slice(0, 4).map((loan) => (
                      <div key={`${loan.organization_id}-${loan.id}`} className="list-item row row-between row-wrap row-gap-2" style={{ alignItems: 'center' }}>
                        <div style={{ minWidth: 0 }}>
                          <div className="cell-strong tamil-text">{loan.lender_name}</div>
                          <div className="cell-sub tabular">{loan.loan_number} · {formatDueDate(loan.next_due_date)}</div>
                        </div>
                        <div className="row row-gap-2" style={{ alignItems: 'center' }}>
                          <span className="font-semibold tabular">{formatINR(loan.total_outstanding)}</span>
                          <span className={`badge badge-dot badge-${loan.status} tamil-text`}>{t.status[loan.status] || loan.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* TAB 2: MY LOANS */}
          {tab === 'loans' && (
            selectedLoanId ? (
              <CustomerLoanDetailView
                loanId={selectedLoanId}
                borrowerFetch={borrowerFetch}
                lang={lang}
                onBack={closeLoanDetail}
              />
            ) : (
            <div className="stack stack-gap-4">
              {overviewError && <div className="alert alert-danger" role="alert">{overviewError}</div>}

              {loadingOverview ? (
                <div className="stack stack-gap-3">
                  <Skeleton height={110} radius={16} />
                  <Skeleton height={110} radius={16} />
                </div>
              ) : groupedLoans.length === 0 ? (
                <Card className="shadow-none card">
                  <EmptyState
                    icon={FileSpreadsheet}
                    title={trText(lang, 'ui.borrower_no_loans_title')}
                    hint={trText(lang, 'ui.borrower_no_loans_desc')}
                  />
                  <div className="row row-center" style={{ marginTop: 12 }}>
                    <Button type="button" className="btn btn-primary tamil-text" style={{ borderRadius: 9999 }} onClick={jumpToFindLenders}>
                      <Search size={15} aria-hidden="true" />
                      {trText(lang, 'ui.borrower_find_lenders')}
                    </Button>
                  </div>
                </Card>
              ) : (
                groupedLoans.map((group) => (
                  <section key={`${group.organization_id}-${group.lender_name}`} className="stack stack-gap-2">
                    <div className="row row-between row-wrap row-gap-2">
                      <div className="row row-gap-2">
                        <Building2 size={16} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                        <strong className="tamil-text">{group.lender_name}</strong>
                      </div>
                      <span className="fp-header-badge tabular">
                        {group.loans.length === 1
                          ? trText(lang, 'ui.borrower_loan_count_singular')
                          : trFormat(lang, 'ui.borrower_loans_count_badge', { count: group.loans.length })}
                      </span>
                    </div>
                    <div className="stack stack-gap-2">
                      {group.loans.map((loan) => (
                        <button
                          key={`${group.organization_id}-${loan.id}`}
                          type="button"
                          onClick={() => openLoanDetail(loan.id)}
                          className="group w-full text-left rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 transition-all duration-150 hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:border-slate-700/80 dark:bg-slate-900 dark:hover:border-blue-500/60 cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-3 mb-3">
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{loan.loan_number}</div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 tamil-text">{formatLoanType(loan.loan_type, lang)}</div>
                            </div>
                            <span className={`badge badge-dot badge-${loan.status} tamil-text shrink-0`}>{t.status[loan.status] || loan.status}</span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 tamil-text">{trText(lang, 'ui.principal')}</div>
                              <div className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{formatINR(loan.principal_amount)}</div>
                            </div>
                            <div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 tamil-text">{trText(lang, 'ui.borrower_outstanding')}</div>
                              <div className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{formatINR(loan.total_outstanding)}</div>
                            </div>
                            <div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 tamil-text">{trText(lang, 'ui.borrower_emi_label')}</div>
                              <div className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{formatINR(loan.emi_amount)}</div>
                            </div>
                            <div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 tamil-text">{trText(lang, 'ui.borrower_next_due')}</div>
                              <div className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{formatDueDate(loan.next_due_date)}</div>
                            </div>
                          </div>
                          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 tamil-text">
                            <span>{trText(lang, 'ui.borrower_view_details')}</span>
                            <ChevronRight size={15} className="transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                ))
              )}
            </div>
            )
          )}

          {/* TAB 3: FIND LENDERS */}
          {tab === 'lenders' && (
            <div className="stack stack-gap-4">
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
                    ref={findSearchInputRef}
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
                      aria-label={trText(lang, 'ui.close')}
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

                <div className="fp-pill-rail fp-pill-rail--sm" role="group" aria-label={trText(lang, 'ui.borrower_view_mode')}>
                  <button
                    type="button"
                    className={`fp-pill-rail-item tamil-text ${viewMode === 'list' ? 'active' : ''}`}
                    onClick={() => setViewMode('list')}
                  >
                    <ListIcon size={14} aria-hidden="true" /> {trText(lang, 'ui.borrower_list_view')}
                  </button>
                  <button
                    type="button"
                    className={`fp-pill-rail-item tamil-text ${viewMode === 'map' ? 'active' : ''}`}
                    onClick={() => setViewMode('map')}
                  >
                    <MapIcon size={14} aria-hidden="true" /> {trText(lang, 'ui.borrower_map_view')}
                  </button>
                </div>
              </div>

              {gpsNotice && <div className="alert alert-info text-sm tamil-text" role="status">{gpsNotice}</div>}

              {gpsCoords && (
                <div className="fp-pill-rail" role="group" aria-label={trText(lang, 'ui.borrower_search_radius')} style={{ overflowX: 'auto' }}>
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

              {lendersError && <div className="alert alert-danger" role="alert">{lendersError}</div>}

              {loadingLenders ? (
                <div className="stack stack-gap-3">
                  <Skeleton height={130} radius={16} />
                  <Skeleton height={130} radius={16} />
                </div>
              ) : viewMode === 'map' ? (
                <LenderMapView lenders={lenders} userLocation={gpsCoords} onSelectRequest={openRequestModal} lang={lang} />
              ) : lenders.length === 0 ? (
                <Card className="shadow-none card">
                  <EmptyState
                    icon={Building2}
                    title={trText(lang, 'ui.borrower_no_lenders_title')}
                    hint={trText(lang, 'ui.borrower_no_lenders_desc')}
                  />
                </Card>
              ) : (
                <div className="stack stack-gap-3">
                  {lenders.map((lender) => {
                    const rateRaw = String(lender.indicative_rate_note || '').trim();
                    const rateDisplay = rateRaw
                      ? (/^\d+(?:\.\d+)?$/.test(rateRaw)
                        ? (isTamil(lang) ? `ஆண்டுக்கு ${rateRaw}%` : `${rateRaw}% p.a.`)
                        : rateRaw)
                      : '';
                    return (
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
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <MapPin size={13} style={{ flexShrink: 0 }} aria-hidden="true" />
                              <span>{[toTitleCase(lender.area), toTitleCase(lender.city), lender.pincode].filter(Boolean).join(', ')}</span>
                            </span>
                            {lender.distance_km !== null && lender.distance_km !== undefined && (
                              <span className="tabular font-semibold" style={{ color: 'var(--primary)' }}>
                                {trFormat(lang, 'ui.borrower_distance_away', { km: lender.distance_km })}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {Array.isArray(lender.loan_types) && lender.loan_types.length > 0 && (
                        <div className="row row-wrap row-gap-2" style={{ marginTop: 10 }}>
                          {lender.loan_types.map((lt) => (
                            <span key={lt} className="pill-meta tamil-text">{formatLoanType(lt, lang)}</span>
                          ))}
                        </div>
                      )}

                      <div className="row row-wrap row-gap-3 text-sm muted" style={{ marginTop: 10 }}>
                        {(lender.min_amount != null || lender.max_amount != null) && (
                          <span className="tabular">
                            {lender.min_amount != null ? formatINR(lender.min_amount) : '—'} – {lender.max_amount != null ? formatINR(lender.max_amount) : '—'}
                          </span>
                        )}
                        {rateDisplay && <span className="tabular tamil-text">{rateDisplay}</span>}
                        {lender.working_hours && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <Clock size={13} style={{ flexShrink: 0 }} aria-hidden="true" /> {lender.working_hours}
                          </span>
                        )}
                      </div>

                      <div className={isSmallMobile ? '' : 'row row-end'} style={{ marginTop: 14 }}>
                        <Button
                          type="button"
                          className="btn btn-primary btn-sm tamil-text"
                          onClick={() => openRequestModal(lender)}
                          style={{ borderRadius: 9999, width: isSmallMobile ? '100%' : 'auto', justifyContent: 'center' }}
                        >
                          <Send size={14} aria-hidden="true" />
                          {trText(lang, 'ui.borrower_request_loan')}
                        </Button>
                      </div>
                    </Card>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: MY REQUESTS */}
          {tab === 'requests' && (
            <div className="stack stack-gap-4">
              <div className="fp-pill-rail" role="tablist" aria-label={trText(lang, 'ui.borrower_my_requests')}>
                {[
                  { id: 'all', label: trText(lang, 'ui.all') },
                  { id: 'pending', label: trText(lang, 'ui.loan_requests_pending') },
                  { id: 'approved', label: trText(lang, 'ui.loan_requests_approved') },
                  { id: 'rejected', label: trText(lang, 'ui.loan_requests_rejected') },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={requestStatusFilter === opt.id}
                    className={`fp-pill-rail-item tamil-text ${requestStatusFilter === opt.id ? 'active' : ''}`}
                    onClick={() => setRequestStatusFilter(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {requestsError && <div className="alert alert-danger" role="alert">{requestsError}</div>}

              {loadingRequests ? (
                <div className="stack stack-gap-3">
                  <Skeleton height={130} radius={16} />
                  <Skeleton height={130} radius={16} />
                </div>
              ) : filteredRequests.length === 0 ? (
                <Card className="shadow-none card">
                  <EmptyState
                    icon={Inbox}
                    title={requestStatusFilter === 'all' ? trText(lang, 'ui.borrower_no_requests_title') : trText(lang, 'ui.borrower_no_filtered_requests')}
                    hint={trText(lang, 'ui.borrower_no_requests_desc')}
                  />
                </Card>
              ) : (
                <div className="stack stack-gap-3">
                  {filteredRequests.map((r) => (
                    <Card key={r.id} className="shadow-none card">
                      <div className="row row-between row-wrap row-gap-2">
                        <div>
                          <strong className="tamil-text text-lg">{r.lender_name}</strong>
                          <div className="text-xs muted tamil-text">
                            #{r.id} · {formatLoanType(r.loan_type, lang)} · {r.tenure_months} {trText(lang, 'ui.borrower_months_short')} · {formatDateTime(r.created_at)}
                          </div>
                        </div>
                        {renderRequestBadge(r)}
                      </div>

                      <div className="grid-12" style={{ gap: 10, marginTop: 12 }}>
                        <div className="col-3">
                          <div className="text-xs muted">{trText(lang, 'ui.borrower_requested_amount')}</div>
                          <div className="font-semibold text-lg tabular">{formatINR(r.requested_amount)}</div>
                        </div>
                        {r.disbursed_amount != null && (
                          <div className="col-3">
                            <div className="text-xs muted">{trText(lang, 'ui.borrower_disbursed_amount')}</div>
                            <div className="font-semibold text-lg tabular">{formatINR(r.disbursed_amount)}</div>
                          </div>
                        )}
                        {r.monthly_income != null && (
                          <div className="col-3">
                            <div className="text-xs muted">{trText(lang, 'ui.loan_requests_monthly_income')}</div>
                            <div className="font-semibold tabular">{formatINR(r.monthly_income)}</div>
                          </div>
                        )}
                        {r.employment_type && (
                          <div className="col-3">
                            <div className="text-xs muted">{trText(lang, 'ui.borrower_employment_type')}</div>
                            <div className="font-semibold tamil-text">{formatEmploymentType(r.employment_type, lang)}</div>
                          </div>
                        )}
                      </div>

                      {r.purpose && (
                        <div className="text-sm muted" style={{ marginTop: 8 }}>{r.purpose}</div>
                      )}

                      {r.status === 'pending' && (
                        <div className="row row-end" style={{ marginTop: 10 }}>
                          <Button
                            type="button"
                            className="btn btn-secondary btn-sm tamil-text"
                            disabled={cancellingId === r.id}
                            onClick={() => handleCancelRequest(r.id)}
                            style={{ borderRadius: 9999 }}
                          >
                            {trText(lang, 'ui.borrower_cancel_request')}
                          </Button>
                        </div>
                      )}

                      {r.lender_note && (
                        <div className="alert alert-info text-sm" style={{ marginTop: 10 }}>
                          <strong>{trText(lang, 'ui.borrower_lender_note')}:</strong> {r.lender_note}
                        </div>
                      )}

                      {r.status === 'approved' && r.handover_status === 'not_disbursed' && (
                        <div className="text-sm muted tamil-text" style={{ marginTop: 10 }}>
                          {trText(lang, 'ui.borrower_waiting_handover')}
                        </div>
                      )}

                      {r.status === 'approved' && (r.handover_status === 'pending_confirmation' || r.handover_status === 'confirmed') && (
                        <div
                          style={{
                            marginTop: 12,
                            padding: 12,
                            borderRadius: 12,
                            background: 'var(--bg-elevated)',
                            border: '1px solid var(--border)',
                          }}
                        >
                          <div className="grid-12" style={{ gap: 10, marginBottom: 8 }}>
                            <div className="col-4">
                              <div className="text-xs muted">{trText(lang, 'ui.borrower_disbursed_amount')}</div>
                              <div className="font-semibold tabular">{formatINR(r.disbursed_amount)}</div>
                            </div>
                            <div className="col-4">
                              <div className="text-xs muted">{trText(lang, 'ui.borrower_disbursement_mode')}</div>
                              <div className="font-semibold" style={{ textTransform: 'uppercase' }}>{r.disbursement_mode || '—'}</div>
                            </div>
                            <div className="col-4">
                              <div className="text-xs muted">{trText(lang, 'ui.borrower_utr_ref')}</div>
                              <div className="font-semibold tabular">{r.utr_ref || '—'}</div>
                            </div>
                          </div>

                          {r.handover_note && <div className="text-sm muted" style={{ marginBottom: 8 }}>{r.handover_note}</div>}

                          {r.handover_status === 'confirmed' && (
                            <div className="row row-gap-2 row-wrap" style={{ marginBottom: 8 }}>
                              <Badge className="badge badge-active">
                                <Lock size={12} aria-hidden="true" /> {trText(lang, 'ui.borrower_confirmed_locked')}
                              </Badge>
                              <span className="text-xs muted tabular">{formatDateTime(r.customer_confirmed_at)}</span>
                            </div>
                          )}

                          <div className="row row-wrap row-gap-2">
                            {r.has_proof && (
                              <Button
                                type="button"
                                className="btn btn-secondary btn-sm tamil-text"
                                disabled={proofBusyId === r.id}
                                onClick={() => handleViewProofPhoto(r.id)}
                                style={{ borderRadius: 9999 }}
                              >
                                <ImageIcon size={14} aria-hidden="true" />
                                {trText(lang, 'ui.borrower_view_proof_photo')}
                              </Button>
                            )}
                            <Button
                              type="button"
                              className="btn btn-secondary btn-sm tamil-text"
                              onClick={() => downloadHandoverReceiptPdf({ request: r, customerName: borrower?.full_name })}
                              style={{ borderRadius: 9999 }}
                            >
                              <FileDown size={14} aria-hidden="true" />
                              {trText(lang, 'ui.borrower_receipt_pdf')}
                            </Button>
                            {r.handover_status === 'pending_confirmation' && (
                              <Button
                                type="button"
                                className="btn btn-primary btn-sm tamil-text"
                                onClick={() => setConfirmTarget(r)}
                                style={{ borderRadius: 9999 }}
                              >
                                <CheckCircle2 size={14} aria-hidden="true" />
                                {trText(lang, 'ui.borrower_confirm_received_btn')}
                              </Button>
                            )}
                          </div>
                        </div>
                      )}
                    </Card>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: EMI CALCULATOR */}
          {tab === 'calculator' && (
            <PortalEmiCalculator lang={lang} />
          )}

          {/* TAB 6: PROFILE */}
          {tab === 'profile' && (
            <div className="stack stack-gap-4" style={{ maxWidth: 680 }}>
              <div className="card">
                <div className="card-header row-wrap row-gap-3">
                  <div className="row row-gap-3" style={{ alignItems: 'center', minWidth: 0 }}>
                    <Avatar name={toTitleCase(borrower?.full_name)} size="lg" />
                    <div style={{ minWidth: 0 }}>
                      <h2 className="card-title tamil-text" style={{ margin: 0 }}>
                        {toTitleCase(borrower?.full_name) || trText(lang, 'ui.borrower_profile_title')}
                      </h2>
                      <p className="card-subtitle tamil-text" style={{ margin: 0 }}>
                        {trText(lang, 'ui.borrower_profile_sub')}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    className="btn btn-secondary btn-sm tamil-text"
                    onClick={onSignOut}
                    style={{ borderRadius: 9999 }}
                  >
                    <LogOut size={15} aria-hidden="true" />
                    {trText(lang, 'ui.sign_out')}
                  </Button>
                </div>

                <div className="grid-12" style={{ gap: 14 }}>
                  <div className="col-6">
                    <div className="text-xs muted tamil-text">{trText(lang, 'ui.borrower_full_name')}</div>
                    <div className="font-semibold tamil-text">{toTitleCase(borrower?.full_name) || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-xs muted tamil-text">{trText(lang, 'ui.email')}</div>
                    <div className="font-semibold">{borrower?.email || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-xs muted tamil-text">{trText(lang, 'ui.mobile_number')}</div>
                    <div className="font-semibold tabular">{borrower?.phone || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-xs muted tamil-text">{trText(lang, 'ui.city')}</div>
                    <div className="font-semibold tamil-text">{toTitleCase(borrower?.city) || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-xs muted tamil-text">{trText(lang, 'ui.borrower_area')}</div>
                    <div className="font-semibold tamil-text">{toTitleCase(borrower?.area) || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-xs muted tamil-text">{trText(lang, 'ui.borrower_pincode')}</div>
                    <div className="font-semibold tabular">{borrower?.pincode || '—'}</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile bottom nav (<= 767px only; hidden on >= 768px via CSS) */}
      <nav className="mobile-bottom-nav borrower-mobile-nav" aria-label={trText(lang, 'ui.customer_portal')}>
        {bottomNavItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-bottom-nav-item ${active ? 'active' : ''}`}
              onClick={() => handleTabChange(item.id)}
              aria-current={active ? 'page' : undefined}
            >
              <Icon size={20} strokeWidth={1.7} />
              <span className="tamil-text mobile-bottom-nav-label">{item.shortLabel}</span>
              {item.badge && <span className="mobile-bottom-nav-badge">{item.badge}</span>}
            </button>
          );
        })}
      </nav>

      {/* Request Loan Modal */}
      {requestTarget && (
        <FpDialog open={Boolean(requestTarget)} onOpenChange={(open) => { if (!open) setRequestTarget(null); }} className="modal modal-md">
          <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
            <button type="button" className="btn-icon" onClick={() => setRequestTarget(null)} aria-label={trText(lang, 'ui.back')}>
              <ArrowLeft size={18} />
            </button>
            <h2 className="modal-title tamil-text">{trText(lang, 'ui.borrower_request_modal_title')}</h2>
          </div>
          <p className="text-sm muted tamil-text" style={{ marginBottom: 14 }}>{requestTarget.display_name}</p>
          {reqError && <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>{reqError}</div>}
          <form onSubmit={handleSubmitRequest}>
            <div className="grid-12" style={{ gap: 12 }}>
              <div className="col-6 form-group">
                <label className="form-label tamil-text" htmlFor="req-amount">{trText(lang, 'ui.borrower_requested_amount')}</label>
                <input id="req-amount" type="number" min={1} className="input tabular" value={reqAmount} onChange={(e) => setReqAmount(e.target.value)} style={{ fontSize: 16 }} required />
              </div>
              <div className="col-6 form-group">
                <label className="form-label tamil-text" htmlFor="req-tenure">{trText(lang, 'ui.borrower_tenure_months')}</label>
                <input id="req-tenure" type="number" min={1} max={120} className="input tabular" value={reqTenure} onChange={(e) => setReqTenure(e.target.value)} style={{ fontSize: 16 }} required />
              </div>
              <div className="col-6 form-group">
                <label className="form-label tamil-text" htmlFor="req-type">{trText(lang, 'ui.borrower_loan_type')}</label>
                <select id="req-type" className="select" value={reqLoanType} onChange={(e) => setReqLoanType(e.target.value)} style={{ fontSize: 16 }}>
                  {Array.from(new Set([...(requestTarget.loan_types || []), ...LOAN_TYPE_OPTIONS])).map((lt) => (
                    <option key={lt} value={lt}>{formatLoanType(lt, lang)}</option>
                  ))}
                </select>
              </div>
              <div className="col-6 form-group">
                <label className="form-label tamil-text" htmlFor="req-emp">{trText(lang, 'ui.borrower_employment_type')}</label>
                <select id="req-emp" className="select" value={reqEmployment} onChange={(e) => setReqEmployment(e.target.value)} style={{ fontSize: 16 }}>
                  {EMPLOYMENT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{trText(lang, opt.key)}</option>
                  ))}
                </select>
              </div>
              <div className="col-12 form-group">
                <label className="form-label tamil-text" htmlFor="req-income">{trText(lang, 'ui.borrower_monthly_income')}</label>
                <input id="req-income" type="number" min={0} className="input tabular" value={reqIncome} onChange={(e) => setReqIncome(e.target.value)} style={{ fontSize: 16 }} />
              </div>
              <div className="col-12 form-group">
                <label className="form-label tamil-text" htmlFor="req-purpose">{trText(lang, 'ui.borrower_purpose')}</label>
                <textarea id="req-purpose" className="input" rows={2} value={reqPurpose} onChange={(e) => setReqPurpose(e.target.value)} placeholder={trText(lang, 'ui.borrower_purpose_placeholder')} style={{ fontSize: 16, minHeight: 72 }} />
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

      {/* Confirm Money Received Modal */}
      {confirmTarget && (
        <FpDialog open={Boolean(confirmTarget)} onOpenChange={(open) => { if (!open) setConfirmTarget(null); }} className="modal modal-sm">
          <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
            <button type="button" className="btn-icon" onClick={() => setConfirmTarget(null)} aria-label={trText(lang, 'ui.back')}>
              <ArrowLeft size={18} />
            </button>
            <h2 className="modal-title tamil-text">{trText(lang, 'ui.borrower_confirm_modal_title')}</h2>
          </div>
          <p className="text-sm tamil-text" style={{ marginBottom: 16 }}>
            {trFormat(lang, 'ui.borrower_confirm_modal_desc', {
              amount: formatINR(confirmTarget.disbursed_amount),
              mode: String(confirmTarget.disbursement_mode || '').toUpperCase(),
            })}
          </p>
          <div className="row row-end row-gap-2">
            <Button type="button" className="btn btn-secondary" onClick={() => setConfirmTarget(null)} style={{ borderRadius: 9999 }}>
              {trText(lang, 'ui.cancel')}
            </Button>
            <Button type="button" className="btn btn-primary" disabled={confirmBusy} onClick={handleConfirmReceived} style={{ borderRadius: 9999 }}>
              {confirmBusy ? trText(lang, 'ui.borrower_confirming_received') : trText(lang, 'ui.borrower_confirm_received_btn')}
            </Button>
          </div>
        </FpDialog>
      )}

      {/* Proof Photo Preview Modal */}
      {proofPreviewUrl && (
        <FpDialog open={Boolean(proofPreviewUrl)} onOpenChange={(open) => { if (!open) closeProofPreview(); }} className="modal modal-md">
          <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
            <button type="button" className="btn-icon" onClick={closeProofPreview} aria-label={trText(lang, 'ui.back')}>
              <ArrowLeft size={18} />
            </button>
            <h2 className="modal-title tamil-text">{trText(lang, 'ui.borrower_proof_preview_title')}</h2>
          </div>
          <div style={{ textAlign: 'center' }}>
            <img src={proofPreviewUrl} alt={trText(lang, 'ui.borrower_proof_preview_title')} style={{ maxWidth: '100%', maxHeight: '65vh', borderRadius: 12 }} />
          </div>
        </FpDialog>
      )}
    </div>
  );
}

export default function CustomerPortalView({
  borrowerSession,
  onUpdateBorrowerSession,
  lang,
  setLang,
  onSignOut,
}) {
  return (
    <GlobalBorrowerPortalView
      borrowerSession={borrowerSession}
      onUpdateBorrowerSession={onUpdateBorrowerSession}
      lang={lang}
      setLang={setLang}
      onSignOut={onSignOut}
    />
  );
}
