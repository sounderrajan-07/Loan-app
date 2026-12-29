import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileDown,
  Image as ImageIcon,
  KeyRound,
  Layers,
  List as ListIcon,
  Map as MapIcon,
  Pencil,
  Printer,
  User as UserIcon,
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
import { navigate, NOTIFICATION_ROUTES } from '../lib/router';
import { calculatePublicEmi } from '../lib/emi';
import { downloadHandoverReceiptPdf } from '../lib/handoverReceiptPdf';
import FinanceProLogo from './FinanceProLogo';
import LenderMapView from './LenderMapView';
import CustomerLoanDetailView from './CustomerLoanDetailView';
import { NotificationsContent, NotificationsDrawer, NotificationsMobilePage } from './NotificationsPanel';
import AccountMenuContent from './AccountMenuContent';
import { SegmentedFilter } from './ui/SegmentedFilter';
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

const VALID_PORTAL_TABS = new Set(['overview', 'loans', 'lenders', 'requests', 'calculator', 'profile', 'notifications']);
const BORROWER_BASE_PATH = '/customer/login';

function isNotificationPathname(pathname = '') {
  if (!pathname) return false;
  const clean = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  return NOTIFICATION_ROUTES.has(clean);
}

function getTabFromUrl() {
  if (typeof window === 'undefined') return 'overview';
  if (isNotificationPathname(window.location.pathname)) return 'notifications';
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

function GlobalBorrowerPortalView({ borrowerSession, onUpdateBorrowerSession, lang, setLang, onSignOut, onNotificationsPageChange }) {
  const t = translations[lang] || translations.en;
  const [isSmallMobile, setIsSmallMobile] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false));
  const [tab, setTab] = useState(() => {
    const initial = getTabFromUrl();
    if (initial === 'notifications' && typeof window !== 'undefined' && !window.matchMedia('(max-width: 767px)').matches) {
      return 'overview';
    }
    return initial;
  }); // 'overview' | 'loans' | 'lenders' | 'requests' | 'calculator' | 'profile' | 'notifications'
  const [selectedLoanId, setSelectedLoanId] = useState(() => (getTabFromUrl() === 'loans' ? getLoanIdFromUrl() : null));
  const [activeLoanCode, setActiveLoanCode] = useState('');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(() => (
    typeof window !== 'undefined'
    && isNotificationPathname(window.location.pathname)
    && !window.matchMedia('(max-width: 767px)').matches
  ));
  const [notifFilter, setNotifFilter] = useState('all');
  const notifTriggerRef = useRef(null);
  const lastTabBeforeNotifRef = useRef({ tab: 'overview', loanId: null });
  const accountMenuRef = useRef(null);
  const printLoanRef = useRef(null);
  const tabRef = useRef(tab);
  tabRef.current = tab;

  const isLoanDetailActive = tab === 'loans' && Boolean(selectedLoanId);
  const isMobileNotifPage = tab === 'notifications' && isSmallMobile;

  useEffect(() => {
    onNotificationsPageChange?.(isMobileNotifPage);
    return () => {
      onNotificationsPageChange?.(false);
    };
  }, [isMobileNotifPage, onNotificationsPageChange]);

  useEffect(() => {
    if (!accountMenuOpen) return undefined;
    const onPointerDown = (e) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target)) {
        setAccountMenuOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [accountMenuOpen]);

  const getPortalBasePath = () => (isNotificationPathname(window.location.pathname) ? BORROWER_BASE_PATH : window.location.pathname);

  const handleTabChange = useCallback((nextTab) => {
    const safeTab = VALID_PORTAL_TABS.has(nextTab) ? nextTab : 'overview';
    if (safeTab === 'notifications') {
      setAccountMenuOpen(false);
      setSidebarOpen(false);
      setNotifOpen(false);
      lastTabBeforeNotifRef.current = { tab: tabRef.current === 'notifications' ? 'overview' : tabRef.current, loanId: selectedLoanId };
      window.history.pushState({ portalTab: 'notifications', portalLoanId: null, portalFromNotif: true }, '', '/customer/notifications');
      tabRef.current = 'notifications';
      setTab('notifications');
      return;
    }
    const basePath = getPortalBasePath();
    if (tabRef.current !== safeTab || isNotificationPathname(window.location.pathname) || (safeTab === 'loans' && getLoanIdFromUrl() !== null)) {
      window.history.pushState({ portalTab: safeTab, portalLoanId: null }, '', `${basePath}?tab=${safeTab}`);
      tabRef.current = safeTab;
      setTab(safeTab);
    }
    setSelectedLoanId(null);
    setActiveLoanCode('');
    setAccountMenuOpen(false);
    setNotifOpen(false);
    setSidebarOpen(false);
  }, [selectedLoanId]);

  const openLoanDetail = useCallback((loanId, loanNumber = '') => {
    const safeId = Number(loanId);
    if (!Number.isInteger(safeId) || safeId <= 0) return;
    const basePath = getPortalBasePath();
    window.history.pushState(
      { portalTab: 'loans', portalLoanId: safeId },
      '',
      `${basePath}?tab=loans&loanId=${safeId}`
    );
    tabRef.current = 'loans';
    setTab('loans');
    setSelectedLoanId(safeId);
    setActiveLoanCode(loanNumber || '');
    setAccountMenuOpen(false);
    setNotifOpen(false);
    setSidebarOpen(false);
    if (workspaceRef.current && typeof workspaceRef.current.scrollTo === 'function') {
      workspaceRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const closeLoanDetail = useCallback(() => {
    const basePath = getPortalBasePath();
    window.history.pushState({ portalTab: 'loans', portalLoanId: null }, '', `${basePath}?tab=loans`);
    tabRef.current = 'loans';
    setTab('loans');
    setSelectedLoanId(null);
  }, []);

  const closeNotifDrawer = useCallback(() => {
    setNotifOpen(false);
    if (typeof window !== 'undefined' && isNotificationPathname(window.location.pathname)) {
      const targetTab = tabRef.current === 'notifications' ? 'overview' : tabRef.current;
      window.history.replaceState({ portalTab: targetTab, portalLoanId: selectedLoanId }, '', `${BORROWER_BASE_PATH}?tab=${targetTab}`);
    }
  }, [selectedLoanId]);

  const handleNotifMobileBack = useCallback(() => {
    if (typeof window !== 'undefined' && window.history.state?.portalFromNotif) {
      window.history.back();
      return;
    }
    const prev = lastTabBeforeNotifRef.current;
    if (prev?.tab === 'loans' && prev.loanId) {
      openLoanDetail(prev.loanId);
    } else {
      handleTabChange(prev?.tab || 'overview');
    }
  }, [openLoanDetail, handleTabChange]);

  // Viewport resize safety: never leave a stuck drawer backdrop on mobile or full-page notif on desktop
  useEffect(() => {
    if (isSmallMobile) {
      if (notifOpen) setNotifOpen(false);
    } else if (tab === 'notifications') {
      const prev = lastTabBeforeNotifRef.current || { tab: 'overview', loanId: null };
      const nextTab = prev.tab && prev.tab !== 'notifications' ? prev.tab : 'overview';
      const nextLoanId = nextTab === 'loans' ? prev.loanId : null;
      tabRef.current = nextTab;
      setTab(nextTab);
      setSelectedLoanId(nextLoanId);
      const nextUrl = nextLoanId ? `${BORROWER_BASE_PATH}?tab=loans&loanId=${nextLoanId}` : `${BORROWER_BASE_PATH}?tab=${nextTab}`;
      window.history.replaceState({ portalTab: nextTab, portalLoanId: nextLoanId }, '', nextUrl);
      setNotifOpen(true);
    }
  }, [isSmallMobile, tab, notifOpen]);

  useEffect(() => {
    if (isNotificationPathname(window.location.pathname)) {
      if (window.matchMedia('(max-width: 767px)').matches) {
        tabRef.current = 'notifications';
        setTab('notifications');
        setSelectedLoanId(null);
        window.history.replaceState({ portalTab: 'notifications', portalLoanId: null, portalFromNotif: false }, '', window.location.pathname);
      } else {
        tabRef.current = 'overview';
        setTab('overview');
        setSelectedLoanId(null);
        setNotifOpen(true);
      }
    } else {
      const initialTab = getTabFromUrl();
      const initialLoanId = initialTab === 'loans' ? getLoanIdFromUrl() : null;
      tabRef.current = initialTab;
      setTab(initialTab);
      setSelectedLoanId(initialLoanId);
      const initialUrl = initialLoanId
        ? `${window.location.pathname}?tab=loans&loanId=${initialLoanId}`
        : `${window.location.pathname}?tab=${initialTab}`;
      window.history.replaceState({ portalTab: initialTab, portalLoanId: initialLoanId }, '', initialUrl);
    }

    const handlePopState = (event) => {
      if (isNotificationPathname(window.location.pathname)) {
        if (window.matchMedia('(max-width: 767px)').matches) {
          tabRef.current = 'notifications';
          setTab('notifications');
          setSelectedLoanId(null);
          setNotifOpen(false);
        } else {
          setNotifOpen(true);
        }
        setSidebarOpen(false);
        return;
      }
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
      setNotifOpen(false);
      setSidebarOpen(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);
  const [requestStatusFilter, setRequestStatusFilter] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'
  const [portalSearch, setPortalSearch] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(max-width: 899px)').matches : false));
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

  const selectedLoanFromOverview = useMemo(
    () => (selectedLoanId ? overview.loans.find((l) => Number(l.id) === Number(selectedLoanId)) || null : null),
    [overview.loans, selectedLoanId]
  );
  const displayLoanCode = selectedLoanFromOverview?.loan_number || activeLoanCode || '';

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

  // Profile inline edit state
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({ full_name: '', city: '', area: '', pincode: '' });
  const [profileErrors, setProfileErrors] = useState({});
  const [profileApiError, setProfileApiError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Change password dialog (voluntary from Profile)
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [curPassword, setCurPassword] = useState('');
  const [modalNewPassword, setModalNewPassword] = useState('');
  const [modalConfirmPassword, setModalConfirmPassword] = useState('');
  const [modalPwError, setModalPwError] = useState('');
  const [modalSavingPw, setModalSavingPw] = useState(false);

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

  useEffect(() => {
    if (selectedLoanId && tab === 'loans') return undefined;
    const prev = document.title;
    document.title = tab === 'loans'
      ? trText(lang, 'ui.borrower_loans_title')
      : trText(lang, 'ui.borrower_portal_title');
    return () => {
      document.title = prev;
    };
  }, [tab, selectedLoanId, lang]);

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
        if (data?.fields) err.fields = data.fields;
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

  function startEditProfile() {
    setProfileForm({
      full_name: borrower?.full_name || '',
      city: borrower?.city || '',
      area: borrower?.area || '',
      pincode: borrower?.pincode || '',
    });
    setProfileErrors({});
    setProfileApiError('');
    setEditingProfile(true);
  }

  function cancelEditProfile() {
    setEditingProfile(false);
    setProfileErrors({});
    setProfileApiError('');
  }

  function updateProfileField(key, value) {
    const nextValue = key === 'pincode' ? String(value || '').replace(/\D/g, '').slice(0, 6) : value;
    setProfileForm((prev) => ({ ...prev, [key]: nextValue }));
    if (profileErrors[key]) {
      setProfileErrors((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }
    if (profileApiError) setProfileApiError('');
  }

  const isProfileDirty = useMemo(() => {
    if (!editingProfile) return false;
    return (
      profileForm.full_name.trim() !== String(borrower?.full_name || '').trim()
      || profileForm.city.trim() !== String(borrower?.city || '').trim()
      || profileForm.area.trim() !== String(borrower?.area || '').trim()
      || profileForm.pincode.trim() !== String(borrower?.pincode || '').trim()
    );
  }, [editingProfile, profileForm, borrower]);

  async function handleSaveProfile(e) {
    e.preventDefault();
    if (savingProfile) return;

    const errs = {};
    const cleanName = profileForm.full_name.trim();
    const cleanCity = profileForm.city.trim();
    const cleanArea = profileForm.area.trim();
    const cleanPin = profileForm.pincode.trim();

    if (cleanName.length < 2) {
      errs.full_name = trText(lang, 'ui.borrower_full_name_error');
    } else if (cleanName.length > 120) {
      errs.full_name = 'Full name must be 120 characters or fewer.';
    }
    if (cleanCity.length > 80) {
      errs.city = trText(lang, 'ui.borrower_city_max_error');
    }
    if (cleanArea.length > 120) {
      errs.area = trText(lang, 'ui.borrower_area_max_error');
    }
    if (cleanPin && !/^\d{6}$/.test(cleanPin)) {
      errs.pincode = trText(lang, 'ui.borrower_pincode_error');
    }

    if (Object.keys(errs).length > 0) {
      setProfileErrors(errs);
      return;
    }

    setSavingProfile(true);
    setProfileErrors({});
    setProfileApiError('');
    try {
      const data = await borrowerFetch('/borrower-auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: cleanName,
          city: cleanCity || null,
          area: cleanArea || null,
          pincode: cleanPin || null,
        }),
      });
      if (data?.borrower) {
        setBorrower(data.borrower);
        onUpdateBorrowerSession?.({
          token: borrowerSession?.token,
          borrower: data.borrower,
          mustChangePassword: Boolean(data.mustChangePassword ?? data.borrower.must_change_password),
        });
      }
      setEditingProfile(false);
      toast.success(trText(lang, 'ui.borrower_profile_updated'));
    } catch (err) {
      if (err?.fields && typeof err.fields === 'object') {
        setProfileErrors(err.fields);
      }
      setProfileApiError(err.message || trText(lang, 'ui.borrower_request_failed'));
    } finally {
      setSavingProfile(false);
    }
  }

  function openPasswordModal() {
    setCurPassword('');
    setModalNewPassword('');
    setModalConfirmPassword('');
    setModalPwError('');
    setPwModalOpen(true);
  }

  async function handleModalPasswordSubmit(e) {
    e.preventDefault();
    if (modalSavingPw) return;
    setModalPwError('');
    if (!curPassword) {
      setModalPwError(trText(lang, 'ui.borrower_current_password_required'));
      return;
    }
    if (!modalNewPassword || modalNewPassword.length < 8) {
      setModalPwError(trText(lang, 'ui.new_password_must_be_at_least_8_characters'));
      return;
    }
    if (modalNewPassword !== modalConfirmPassword) {
      setModalPwError(trText(lang, 'ui.passwords_do_not_match'));
      return;
    }
    setModalSavingPw(true);
    try {
      const data = await borrowerFetch('/borrower-auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: curPassword, newPassword: modalNewPassword }),
      });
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
      setPwModalOpen(false);
      toast.success(trText(lang, 'ui.borrower_password_updated'));
    } catch (err) {
      setModalPwError(err.message || trText(lang, 'ui.borrower_request_failed'));
    } finally {
      setModalSavingPw(false);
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

  const overdueLoansCount = useMemo(
    () => (overview.loans || []).filter((l) => l.status === 'overdue').length,
    [overview.loans]
  );

  const sortedOverviewLoans = useMemo(() => {
    const rank = (status) => {
      if (status === 'overdue') return 0;
      if (status === 'partially_paid') return 1;
      if (status === 'active') return 2;
      return 3; // closed / rejected / other
    };
    return [...(overview.loans || [])].sort((a, b) => {
      const rDiff = rank(a.status) - rank(b.status);
      if (rDiff !== 0) return rDiff;
      if (a.next_due_date && b.next_due_date) {
        return String(a.next_due_date).localeCompare(String(b.next_due_date));
      }
      if (a.next_due_date) return -1;
      if (b.next_due_date) return 1;
      return 0;
    });
  }, [overview.loans]);

  const overdueLeadLoan = useMemo(() => {
    const overdue = sortedOverviewLoans.filter((l) => l.status === 'overdue');
    return overdue[0] || null;
  }, [sortedOverviewLoans]);

  const nextDueLoan = useMemo(() => {
    const withDue = sortedOverviewLoans.filter((l) => (l.status === 'active' || l.status === 'partially_paid') && l.next_due_date);
    return withDue[0] || null;
  }, [sortedOverviewLoans]);

  const sortedRecentRequests = useMemo(() => {
    const rank = (status) => {
      if (status === 'pending') return 0;
      if (status === 'approved') return 1;
      if (status === 'rejected') return 2;
      return 3;
    };
    return [...requests].sort((a, b) => {
      const rDiff = rank(a.status) - rank(b.status);
      if (rDiff !== 0) return rDiff;
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });
  }, [requests]);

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

  const borrowerNotifications = useMemo(() => {
    const items = [];
    // 1. Overdue loans (highest priority, red)
    for (const loan of sortedOverviewLoans) {
      if (loan.status === 'overdue') {
        items.push({
          id: `overdue-${loan.organization_id}-${loan.id}`,
          category: 'overdue',
          tone: 'danger',
          title: trText(lang, 'ui.borrower_notif_overdue_title'),
          lender: loan.lender_name,
          amount: formatINR(loan.total_outstanding),
          dateLabel: loan.next_due_date ? formatDueDate(loan.next_due_date) : '',
          onClick: () => {
            setNotifOpen(false);
            openLoanDetail(loan.id, loan.loan_number);
          },
        });
      }
    }
    // 2. Approved requests awaiting borrower handover confirmation (amber)
    for (const reqItem of pendingConfirmationRequests) {
      items.push({
        id: `confirm-${reqItem.id}`,
        category: 'requests',
        tone: 'warning',
        title: trText(lang, 'ui.borrower_action_needed_title'),
        lender: reqItem.lender_name,
        amount: formatINR(reqItem.disbursed_amount),
        dateLabel: '',
        onClick: () => {
          setNotifOpen(false);
          setRequestStatusFilter('approved');
          handleTabChange('requests');
        },
      });
    }
    // 3. Pending loan requests (amber)
    for (const reqItem of requests) {
      if (reqItem.status === 'pending') {
        items.push({
          id: `pending-req-${reqItem.id}`,
          category: 'requests',
          tone: 'warning',
          title: trText(lang, 'ui.borrower_notif_pending_title'),
          lender: reqItem.lender_name,
          amount: formatINR(reqItem.requested_amount),
          dateLabel: '',
          onClick: () => {
            setNotifOpen(false);
            setRequestStatusFilter('pending');
            handleTabChange('requests');
          },
        });
      }
    }
    // 4. Upcoming EMIs due within 7 days (blue info)
    for (const loan of sortedOverviewLoans) {
      if ((loan.status === 'active' || loan.status === 'partially_paid') && loan.next_due_date) {
        const d = daysUntil(loan.next_due_date);
        if (d !== null && d >= 0 && d <= 7) {
          items.push({
            id: `upcoming-${loan.organization_id}-${loan.id}`,
            category: 'upcoming',
            tone: 'info',
            title: trText(lang, 'ui.borrower_notif_next_due_title'),
            lender: loan.lender_name,
            amount: formatINR(loan.emi_amount),
            dateLabel: formatDueDate(loan.next_due_date),
            onClick: () => {
              setNotifOpen(false);
              openLoanDetail(loan.id, loan.loan_number);
            },
          });
        }
      }
    }
    return items;
  }, [sortedOverviewLoans, pendingConfirmationRequests, requests, lang, openLoanDetail, handleTabChange]);

  const borrowerNotifCount = borrowerNotifications.length;
  const hasUrgentNotif = borrowerNotifications.some((n) => n.tone === 'danger');

  const notifFilterOptions = useMemo(() => {
    const counts = { overdue: 0, requests: 0, upcoming: 0 };
    for (const n of borrowerNotifications) {
      if (n.category in counts) counts[n.category] += 1;
    }
    const opts = [{ value: 'all', label: trText(lang, 'ui.notif_filter_all') }];
    if (counts.overdue > 0) opts.push({ value: 'overdue', label: trText(lang, 'ui.notif_filter_overdue') });
    if (counts.requests > 0) opts.push({ value: 'requests', label: trText(lang, 'ui.notif_filter_requests') });
    if (counts.upcoming > 0) opts.push({ value: 'upcoming', label: trText(lang, 'ui.notif_filter_upcoming') });
    return opts;
  }, [borrowerNotifications, lang]);

  // Only display category pills when there are >= 4 notifications across >= 2 categories
  const showNotifFilter = borrowerNotifCount >= 4 && notifFilterOptions.length >= 3;

  useEffect(() => {
    if (!showNotifFilter && notifFilter !== 'all') setNotifFilter('all');
  }, [showNotifFilter, notifFilter]);

  const renderBorrowerBell = (isCompactMobile = false) => (
    <button
      ref={notifTriggerRef}
      type="button"
      onClick={() => {
        setAccountMenuOpen(false);
        if (isCompactMobile) {
          handleTabChange('notifications');
        } else {
          setNotifOpen((o) => !o);
        }
      }}
      aria-label={borrowerNotifCount > 0 ? trFormat(lang, 'ui.mobile_notifications_count', { count: borrowerNotifCount }) : trText(lang, 'ui.notifications')}
      aria-haspopup={isCompactMobile ? undefined : 'dialog'}
      aria-expanded={isCompactMobile ? undefined : notifOpen}
      className={`relative inline-flex items-center justify-center rounded-full border border-solid border-slate-200 bg-white text-slate-600 cursor-pointer shrink-0 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:border-[#3c3d41] dark:bg-[#222326] dark:text-zinc-200 dark:hover:bg-[#292a2d] ${
        isCompactMobile ? 'h-9 w-9 min-h-[36px] min-w-[36px]' : 'h-9 w-9'
      }`}
    >
      <Bell size={17} strokeWidth={1.8} aria-hidden="true" />
      {borrowerNotifCount > 0 && (
        <span
          aria-hidden="true"
          className={`absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold leading-none text-white inline-flex items-center justify-center tabular-nums ring-2 ring-white dark:ring-[#222326] ${
            hasUrgentNotif ? 'bg-rose-600' : 'bg-amber-600'
          }`}
        >
          {borrowerNotifCount > 9 ? '9+' : borrowerNotifCount}
        </span>
      )}
    </button>
  );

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

  const renderAccountMenuContent = ({ includePreferences = false } = {}) => {
    const displayName = toTitleCase(borrower?.full_name) || trText(lang, 'ui.customer_fallback');
    const identifier = borrower?.phone || borrower?.email;
    return (
      <div
        role="dialog"
        aria-label={trText(lang, 'ui.borrower_nav_profile')}
        className="absolute right-0 mt-2 z-50"
      >
        <AccountMenuContent
          name={displayName}
          identifier={identifier}
          lang={lang}
          setLang={setLang}
          showLanguage={includePreferences}
          actionItems={[
            {
              id: 'profile',
              label: trText(lang, 'ui.borrower_nav_profile'),
              icon: UserIcon,
              onClick: () => handleTabChange('profile'),
            },
          ]}
          onSignOut={() => {
            setAccountMenuOpen(false);
            onSignOut?.();
          }}
        />
      </div>
    );
  };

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
    if (r.status === 'rejected') {
      return (
        <span className="inline-flex items-center rounded-[5px] px-2 py-0.5 text-[12px] font-medium whitespace-nowrap bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300 tamil-text">
          {formatRequestStatus(r.status, lang)}
        </span>
      );
    }
    if (r.status === 'pending') {
      return (
        <span className="inline-flex items-center rounded-[5px] px-2 py-0.5 text-[12px] font-medium whitespace-nowrap bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 tamil-text">
          {formatRequestStatus(r.status, lang)}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap tamil-text">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
        <span>{formatRequestStatus(r.status, lang)}</span>
      </span>
    );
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

  if (isMobileNotifPage) {
    return (
      <NotificationsMobilePage
        onBack={handleNotifMobileBack}
        title={trText(lang, 'ui.notifications')}
        count={borrowerNotifCount}
        lang={lang}
      >
        <NotificationsContent
          items={borrowerNotifications}
          lang={lang}
          activeFilter={notifFilter}
          onFilterChange={setNotifFilter}
          filterOptions={notifFilterOptions}
          showFilter={showNotifFilter}
        />
      </NotificationsMobilePage>
    );
  }

  return (
    <div className={`app-shell borrower-portal-shell${isDesktopCollapsed ? ' is-sidebar-collapsed' : ''}`}>
      {sidebarOpen && !isSmallMobile && (
        <button type="button" className="sidebar-backdrop" aria-label={trText(lang, 'ui.close')} onClick={() => setSidebarOpen(false)} />
      )}

      {/* Docked Top Header — Option A: single unified bar on mobile detail views */}
      <header
        className={`topbar print:hidden${isSmallMobile ? ' topbar--mobile h-14' : ''}`}
        data-dashboard={tab === 'overview' ? 'true' : undefined}
        data-screen={isLoanDetailActive ? 'loan-detail' : tab}
      >
        {isSmallMobile ? (
          isLoanDetailActive ? (
            <div className="flex items-center justify-between gap-2 w-full min-w-0">
              <button
                type="button"
                onClick={closeLoanDetail}
                aria-label={trText(lang, 'ui.borrower_ld_back')}
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] -ml-2 rounded-full border-0 bg-transparent text-slate-700 cursor-pointer shrink-0 transition-colors hover:bg-slate-100 active:bg-slate-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-slate-200 dark:hover:bg-[#323438]"
              >
                <ChevronLeft size={22} strokeWidth={2} aria-hidden="true" />
              </button>
              <span className="flex-1 min-w-0 text-[15px] font-semibold tabular-nums text-slate-900 dark:text-slate-100 truncate">
                {displayLoanCode || trText(lang, 'ui.borrower_loan_details')}
              </span>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => printLoanRef.current?.()}
                  aria-label={trText(lang, 'ui.borrower_ld_print')}
                  title={trText(lang, 'ui.borrower_ld_print')}
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-full border-0 bg-transparent text-slate-600 cursor-pointer shrink-0 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-slate-300 dark:hover:bg-[#323438] dark:hover:text-slate-50"
                >
                  <Printer size={19} strokeWidth={1.8} aria-hidden="true" />
                </button>
                <div className="relative" ref={accountMenuRef}>
                  <button
                    type="button"
                    onClick={() => setAccountMenuOpen((o) => !o)}
                    aria-label={trText(lang, 'ui.borrower_nav_profile')}
                    aria-haspopup="menu"
                    aria-expanded={accountMenuOpen}
                    className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-full border-0 bg-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                  >
                    <Avatar name={toTitleCase(borrower?.full_name)} />
                  </button>
                  {accountMenuOpen && renderAccountMenuContent({ includePreferences: true })}
                </div>
              </div>
            </div>
          ) : (
            <>
              {tab === 'overview' ? (
                <>
                  <span className="mobile-brand-full"><FinanceProLogo variant="full" size={30} /></span>
                  <span className="mobile-brand-icon"><FinanceProLogo variant="icon" size={32} /></span>
                </>
              ) : (
                <span className="mobile-topbar-title tamil-text">{activeNavLabel}</span>
              )}
              <div className="flex items-center gap-2 shrink-0">
                <AiHeaderButton lang={lang} className="fp-ai-header-btn--mobile-visible" />
                {renderBorrowerBell(true)}
                <div className="relative" ref={accountMenuRef}>
                  <button
                    type="button"
                    onClick={() => setAccountMenuOpen((o) => !o)}
                    aria-label={trText(lang, 'ui.borrower_nav_profile')}
                    aria-haspopup="menu"
                    aria-expanded={accountMenuOpen}
                    className="inline-flex items-center justify-center h-9 w-9 min-h-[36px] min-w-[36px] rounded-full border-0 bg-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                  >
                    <Avatar name={toTitleCase(borrower?.full_name)} />
                  </button>
                  {accountMenuOpen && renderAccountMenuContent({ includePreferences: true })}
                </div>
              </div>
            </>
          )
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
              {isLoanDetailActive ? (
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 pl-3 border-l border-slate-200 dark:border-[#3c3d41] tamil-text whitespace-nowrap">
                  {trText(lang, 'ui.borrower_loan_details')}
                </span>
              ) : (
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
                        className="topbar-search-action"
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
              )}
            </div>

            <div className="topbar-right flex items-center gap-3">
              <div className="flex items-center gap-2.5">
                <AiHeaderButton lang={lang} />
                {renderBorrowerBell(false)}
                <ThemeToggle />
                <div
                  className="inline-flex items-center h-9 rounded-full p-0.5 bg-slate-100 border border-slate-200 dark:bg-[#292a2d] dark:border-[#3c3d41]"
                  role="group"
                  aria-label={trText(lang, 'ui.language_label')}
                >
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    aria-label={trText(lang, 'ui.switch_to_english')}
                    aria-pressed={lang === 'en'}
                    className={`h-full px-2.5 rounded-full text-xs font-medium border-0 cursor-pointer transition-colors ${
                      lang === 'en'
                        ? 'bg-blue-600 text-white font-medium'
                        : 'bg-transparent text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('ta')}
                    aria-label={trText(lang, 'ui.switch_to_tamil')}
                    aria-pressed={isTamil(lang)}
                    className={`h-full px-2.5 rounded-full text-xs font-medium border-0 cursor-pointer transition-colors tamil-text ${
                      isTamil(lang)
                        ? 'bg-blue-600 text-white font-medium'
                        : 'bg-transparent text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    தமிழ்
                  </button>
                </div>
              </div>

              <span className="topbar-divider hide-mobile" aria-hidden="true" />

              <div className="relative" ref={accountMenuRef}>
                <button
                  type="button"
                  className="inline-flex items-center justify-center h-9 w-9 rounded-full border-0 bg-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                  onClick={() => setAccountMenuOpen((o) => !o)}
                  aria-label={trText(lang, 'ui.borrower_nav_profile')}
                  aria-haspopup="menu"
                  aria-expanded={accountMenuOpen}
                  title={toTitleCase(borrower?.full_name) || trText(lang, 'ui.borrower_nav_profile')}
                >
                  <Avatar name={toTitleCase(borrower?.full_name)} />
                </button>
                {accountMenuOpen && renderAccountMenuContent({ includePreferences: false })}
              </div>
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
                {item.badge && (
                  <span className={`nav-badge ${item.id === 'requests' ? '!bg-amber-600 !text-white' : ''}`}>
                    {item.badge}
                  </span>
                )}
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
            <div className="grid-12 kpi-grid fp-anim-fade-up">
              <div className="col-12 page-header">
                <div style={{ minWidth: 0 }}>
                  <h1 className="tamil-text">{greetingText}</h1>
                  <p className="page-subtitle tamil-text">{trText(lang, 'ui.borrower_overview_sub')}</p>
                </div>
                <div className="page-actions desktop-only flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    className="btn btn-primary dashboard-action-btn dashboard-action-fill !bg-blue-600 hover:!bg-blue-700 !text-white border-0"
                    style={{ borderRadius: 9999, backgroundColor: '#2563EB', color: '#FFFFFF' }}
                    onClick={jumpToFindLenders}
                  >
                    <Search size={16} aria-hidden="true" />
                    {trText(lang, 'ui.borrower_find_lenders')}
                  </Button>
                  <Button
                    type="button"
                    className="btn btn-secondary dashboard-action-btn dashboard-action-outline border border-slate-300 dark:border-[#3c3d41]"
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

              {/* Row 2: Unified KPI Card (Clean Solid Surface + Same-Line Overdue Link + Neutral Recessed 3-Tile Row) */}
              <div className="col-12">
                {loadingOverview ? (
                  <div className="rounded-2xl overflow-hidden bg-white dark:bg-[#222326] border border-slate-200 dark:border-[#3c3d41] shadow-sm dark:shadow-none md:flex md:items-stretch">
                    <div className="bg-white dark:bg-[#222326] px-5 pt-4 pb-5 md:flex-[1.15] flex flex-col justify-center gap-3">
                      <div className="flex items-center justify-between">
                        <Skeleton height={20} width={116} radius={8} />
                        <Skeleton height={14} width={44} radius={6} />
                      </div>
                      <div className="flex items-baseline justify-between md:justify-start md:gap-5 gap-3">
                        <Skeleton height={40} width={96} radius={8} />
                        <Skeleton height={14} width={72} radius={6} />
                      </div>
                    </div>
                    <div className="bg-slate-50 dark:bg-[#292a2d] border-t md:border-t-0 md:border-l border-slate-200 dark:border-[#3c3d41] md:flex-1 grid grid-cols-3">
                      {[0, 1, 2].map((idx) => (
                        <div
                          key={idx}
                          className={`min-h-[72px] px-2 py-3.5 flex flex-col items-center justify-center gap-2 ${
                            idx < 2 ? 'border-r border-slate-200 dark:border-[#3c3d41]' : ''
                          }`}
                        >
                          <Skeleton height={24} width={30} radius={6} />
                          <Skeleton height={11} width={52} radius={6} />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl overflow-hidden bg-white dark:bg-[#222326] border border-slate-200 dark:border-[#3c3d41] shadow-sm dark:shadow-none md:flex md:items-stretch">
                    {/* Hero Section: Clean Solid Surface + Same-Line Overdue Link */}
                    <div className="bg-white dark:bg-[#222326] px-5 pt-4 pb-5 md:flex-[1.15] flex flex-col justify-center">
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2 min-w-0">
                          <span
                            className="h-6 w-6 rounded-lg bg-blue-100/80 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400 flex items-center justify-center shrink-0"
                            aria-hidden="true"
                          >
                            <Layers className="h-3.5 w-3.5" />
                          </span>
                          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400 tamil-text">
                            {trText(lang, 'ui.borrower_kpi_active_loans')}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleTabChange('loans')}
                          className="inline-flex items-center gap-0.5 text-[13px] font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 bg-transparent border-0 p-0 cursor-pointer shrink-0 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded-sm tamil-text"
                        >
                          <span>{trText(lang, 'ui.borrower_kpi_view')}</span>
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="mt-3 flex items-baseline justify-between md:justify-start md:gap-5 gap-3 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleTabChange('loans')}
                          className="inline-flex items-baseline gap-2.5 bg-transparent border-0 p-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded-sm"
                        >
                          <span className="text-[40px] sm:text-[44px] leading-none font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
                            {overview.active_loans_count}
                          </span>
                          <span className="text-sm text-slate-500 dark:text-slate-400 tamil-text">
                            {overview.active_loans_count === 0
                              ? trText(lang, 'ui.borrower_kpi_no_active')
                              : overview.active_loans_count === 1
                                ? trText(lang, 'ui.borrower_kpi_active_account')
                                : trText(lang, 'ui.borrower_kpi_active_accounts')}
                          </span>
                        </button>

                        {overdueLoansCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => (overdueLeadLoan ? openLoanDetail(overdueLeadLoan.id, overdueLeadLoan.loan_number) : handleTabChange('loans'))}
                            className="inline-flex items-center gap-0.5 text-[13px] font-semibold text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 bg-transparent border-0 p-0 cursor-pointer whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40 rounded-sm tamil-text"
                          >
                            <span>{trFormat(lang, 'ui.borrower_kpi_overdue_strip', { count: overdueLoansCount })}</span>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          </button>
                        ) : overview.active_loans_count > 0 ? (
                          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap tamil-text">
                            {trText(lang, 'ui.borrower_kpi_on_track')}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {/* Two-Tone Neutral Recessed Footer Row: Lenders | Pending | Total Loans */}
                    <div className="bg-slate-50 dark:bg-[#292a2d] border-t md:border-t-0 md:border-l border-slate-200 dark:border-[#3c3d41] md:flex-1 grid grid-cols-3">
                      <button
                        type="button"
                        onClick={() => handleTabChange('lenders')}
                        className="min-h-[72px] px-2 py-3.5 bg-transparent border-y-0 border-l-0 border-r border-solid border-slate-200 dark:border-[#3c3d41] flex flex-col items-center justify-center cursor-pointer transition-colors hover:bg-slate-100/80 dark:hover:bg-[#323438] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
                      >
                        <span className="text-[22px] sm:text-2xl leading-tight font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {overview.lender_count}
                        </span>
                        <span className="mt-1 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 tracking-wide leading-tight tamil-text">
                          {trText(lang, 'ui.borrower_kpi_lenders_short')}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setRequestStatusFilter('pending');
                          handleTabChange('requests');
                        }}
                        className="min-h-[72px] px-2 py-3.5 bg-transparent border-y-0 border-l-0 border-r border-solid border-slate-200 dark:border-[#3c3d41] flex flex-col items-center justify-center cursor-pointer transition-colors hover:bg-slate-100/80 dark:hover:bg-[#323438] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
                      >
                        <span
                          className={`text-[22px] sm:text-2xl leading-tight font-bold tabular-nums ${
                            overview.pending_requests_count > 0
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {overview.pending_requests_count}
                        </span>
                        <span className="mt-1 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 tracking-wide leading-tight tamil-text">
                          {trText(lang, 'ui.borrower_kpi_pending_short')}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleTabChange('loans')}
                        className="min-h-[72px] px-2 py-3.5 bg-transparent border-0 flex flex-col items-center justify-center cursor-pointer transition-colors hover:bg-slate-100/80 dark:hover:bg-[#323438] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
                      >
                        <span className="text-[22px] sm:text-2xl leading-tight font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {overview.total_loans_count}
                        </span>
                        <span className="mt-1 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 tracking-wide leading-tight tamil-text">
                          {trText(lang, 'ui.borrower_kpi_total_short')}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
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

                  {overdueLeadLoan ? (
                    <div className="rounded-xl border border-rose-200/80 bg-rose-50/70 px-4 py-3 dark:border-rose-900/60 dark:bg-rose-950/30">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                          <AlertTriangle size={16} className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                          <div className="min-w-0">
                            <div className="text-sm leading-snug text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span className="font-semibold text-rose-700 dark:text-rose-300 tamil-text">
                                {trText(lang, 'ui.borrower_overdue_label')}
                              </span>
                              <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">·</span>
                              <span className="font-semibold tabular-nums">{formatINR(overdueLeadLoan.total_outstanding)}</span>
                              <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">·</span>
                              <span className="text-slate-700 dark:text-slate-200 tamil-text">{overdueLeadLoan.lender_name}</span>
                              {overdueLeadLoan.next_due_date && (
                                <>
                                  <span className="hidden sm:inline text-slate-400 dark:text-slate-500" aria-hidden="true">·</span>
                                  <span className="basis-full sm:basis-auto text-slate-600 dark:text-slate-300 tabular-nums">{formatDueDate(overdueLeadLoan.next_due_date)}</span>
                                </>
                              )}
                            </div>
                            {nextDueLoan && (
                              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums tamil-text">
                                {trText(lang, 'ui.borrower_next_upcoming_label')}: {formatINR(nextDueLoan.emi_amount)} · {formatDueDate(nextDueLoan.next_due_date)}
                              </div>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openLoanDetail(overdueLeadLoan.id, overdueLeadLoan.loan_number)}
                          className="self-start sm:self-center inline-flex items-center gap-1 text-[13px] font-medium text-rose-700 hover:text-rose-800 dark:text-rose-300 dark:hover:text-rose-200 bg-transparent border-0 p-0 cursor-pointer whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 rounded-sm tamil-text"
                        >
                          <span>{trText(lang, 'ui.borrower_review_action')}</span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ) : nextDueLoan ? (
                    <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 dark:border-[#3c3d41] dark:bg-[#222326]">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                          <CalendarClock size={16} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                          <div className="text-sm leading-snug text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                            <span className="font-semibold tamil-text">{trText(lang, 'ui.borrower_next_due')}</span>
                            <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">·</span>
                            <span className="font-semibold tabular-nums">{formatINR(nextDueLoan.emi_amount)}</span>
                            <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">·</span>
                            <span className="text-slate-600 dark:text-slate-300 tabular-nums">{formatDueDate(nextDueLoan.next_due_date)}</span>
                            <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">·</span>
                            <span className="text-slate-600 dark:text-slate-300 tamil-text">{nextDueLoan.lender_name}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openLoanDetail(nextDueLoan.id, nextDueLoan.loan_number)}
                          className="self-start sm:self-center inline-flex items-center gap-1 text-[13px] font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 bg-transparent border-0 p-0 cursor-pointer whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded-sm tamil-text"
                        >
                          <span>{trText(lang, 'ui.borrower_view_loan_action')}</span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ) : pendingConfirmationRequests.length === 0 && overview.pending_requests_count > 0 ? (
                    <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 dark:border-[#3c3d41] dark:bg-[#222326]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <Clock size={16} className="text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 tamil-text">{trText(lang, 'ui.borrower_kpi_pending_requests')}</span>
                          <span className="fp-status-strip-pill fp-status-strip-pill--warning tabular">
                            {overview.pending_requests_count}
                          </span>
                        </span>
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 text-[13px] font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 bg-transparent border-0 p-0 cursor-pointer whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded-sm tamil-text"
                          onClick={() => handleTabChange('requests')}
                        >
                          <span>{trText(lang, 'ui.view_all')}</span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}

              {/* Row 4: 2-Column Grid (items-start so Recent Requests wraps snugly) */}
              <div className="col-12 grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                <Card className="shadow-none card">
                  <div className="card-header">
                    <h3 className="card-title tamil-text">
                      <Send size={17} className="text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                      {trText(lang, 'ui.borrower_recent_requests')}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleTabChange('requests')}
                      className="inline-flex items-center gap-1 text-[13px] font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 bg-transparent border-0 p-0 cursor-pointer whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded-sm tamil-text"
                    >
                      <span>{trText(lang, 'ui.view_all')}</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                  {loadingRequests ? (
                    <div className="stack stack-gap-2">
                      <Skeleton height={52} radius={10} />
                      <Skeleton height={52} radius={10} />
                    </div>
                  ) : sortedRecentRequests.length === 0 ? (
                    <EmptyState
                      icon={Inbox}
                      title={trText(lang, 'ui.borrower_no_requests_title')}
                      hint={trText(lang, 'ui.borrower_no_requests_desc')}
                    />
                  ) : (
                    <div className="stack stack-gap-2">
                      {sortedRecentRequests.slice(0, 4).map((r) => (
                        <div key={r.id} className="list-item row row-between row-wrap row-gap-2" style={{ alignItems: 'center' }}>
                          <div style={{ minWidth: 0 }}>
                            <div className="cell-strong tamil-text">{r.lender_name}</div>
                            <div className="cell-sub tabular tamil-text">
                              {formatLoanType(r.loan_type, lang)} · {r.tenure_months} {trText(lang, 'ui.borrower_months_short')}
                              {r.created_at ? ` · ${formatDueDate(r.created_at)}` : ''}
                            </div>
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

                <Card className="shadow-none card">
                  <div className="card-header">
                    <h3 className="card-title tamil-text">
                      <FileText size={17} className="text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                      {trText(lang, 'ui.borrower_loans_preview')}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleTabChange('loans')}
                      className="inline-flex items-center gap-1 text-[13px] font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 bg-transparent border-0 p-0 cursor-pointer whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded-sm tamil-text"
                    >
                      <span>{trText(lang, 'ui.view_all')}</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                  {loadingOverview ? (
                    <div className="stack stack-gap-2">
                      <Skeleton height={52} radius={10} />
                      <Skeleton height={52} radius={10} />
                    </div>
                  ) : sortedOverviewLoans.length === 0 ? (
                    <EmptyState
                      icon={FileSpreadsheet}
                      title={trText(lang, 'ui.borrower_no_loans_title')}
                      hint={trText(lang, 'ui.borrower_no_loans_desc')}
                    />
                  ) : (
                    <div className="stack stack-gap-2">
                      {sortedOverviewLoans.slice(0, 4).map((loan) => {
                        const dotCls = loan.status === 'overdue'
                          ? 'bg-red-500'
                          : loan.status === 'partially_paid'
                            ? 'bg-amber-500'
                            : loan.status === 'closed'
                              ? 'bg-slate-400 dark:bg-slate-500'
                              : 'bg-emerald-500';
                        const labelCls = loan.status === 'overdue'
                          ? 'text-red-600 dark:text-red-400'
                          : loan.status === 'partially_paid'
                            ? 'text-amber-700 dark:text-amber-300'
                            : loan.status === 'closed'
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'text-slate-700 dark:text-slate-200';
                        return (
                          <button
                            key={`${loan.organization_id}-${loan.id}`}
                            type="button"
                            onClick={() => openLoanDetail(loan.id, loan.loan_number)}
                            className="list-item w-full text-left row row-between row-wrap row-gap-2 bg-transparent cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-[#323438] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                            style={{ alignItems: 'center' }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div className="cell-strong tamil-text">{loan.lender_name}</div>
                              <div className="cell-sub tabular-nums">
                                {loan.loan_number}
                                {loan.status !== 'closed' && loan.next_due_date ? ` · ${formatDueDate(loan.next_due_date)}` : ''}
                              </div>
                            </div>
                            <div className="row row-gap-3" style={{ alignItems: 'center' }}>
                              <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                {formatINR(loan.total_outstanding)}
                              </span>
                              <span className={`inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap tamil-text ${labelCls}`}>
                                <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dotCls}`} aria-hidden="true" />
                                <span>{t.status[loan.status] || loan.status}</span>
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Card>
              </div>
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
                onLoanLoaded={(meta) => {
                  if (meta?.loan_number) setActiveLoanCode(meta.loan_number);
                }}
                printActionRef={printLoanRef}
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
                    </div>
                    <div className="stack stack-gap-2">
                      {group.loans.map((loan) => (
                        <button
                          key={`${group.organization_id}-${loan.id}`}
                          type="button"
                          onClick={() => openLoanDetail(loan.id, loan.loan_number)}
                          className="group w-full text-left rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 transition-[border-color,box-shadow] duration-150 hover:border-slate-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:border-[#3c3d41] dark:bg-[#222326] dark:hover:border-[#52525b] cursor-pointer"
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
                          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-[#3c3d41] flex items-center justify-end gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 tamil-text">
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
            <div className="stack stack-gap-4 fp-anim-fade-up">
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

                <SegmentedFilter
                  options={[
                    {
                      id: 'list',
                      label: (
                        <span className="inline-flex items-center gap-1.5">
                          <ListIcon size={14} aria-hidden="true" />
                          <span>{trText(lang, 'ui.borrower_list_view')}</span>
                        </span>
                      ),
                    },
                    {
                      id: 'map',
                      label: (
                        <span className="inline-flex items-center gap-1.5">
                          <MapIcon size={14} aria-hidden="true" />
                          <span>{trText(lang, 'ui.borrower_map_view')}</span>
                        </span>
                      ),
                    },
                  ]}
                  value={viewMode}
                  onChange={setViewMode}
                  ariaLabel={trText(lang, 'ui.borrower_view_mode')}
                  lang={lang}
                />
              </div>

              {gpsNotice && <div className="alert alert-info text-sm tamil-text" role="status">{gpsNotice}</div>}

              {gpsCoords && (
                <SegmentedFilter
                  options={RADIUS_OPTIONS.map((opt) => ({
                    id: opt.value,
                    label: opt.label || trText(lang, opt.key),
                  }))}
                  value={radiusKm}
                  onChange={setRadiusKm}
                  ariaLabel={trText(lang, 'ui.borrower_search_radius')}
                  lang={lang}
                />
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
            <div className="stack stack-gap-4 fp-anim-fade-up">
              <SegmentedFilter
                options={[
                  { id: 'all', label: trText(lang, 'ui.all') },
                  { id: 'pending', label: trText(lang, 'ui.loan_requests_pending') },
                  { id: 'approved', label: trText(lang, 'ui.loan_requests_approved') },
                  { id: 'rejected', label: trText(lang, 'ui.loan_requests_rejected') },
                ]}
                value={requestStatusFilter}
                onChange={setRequestStatusFilter}
                ariaLabel={trText(lang, 'ui.borrower_my_requests')}
                lang={lang}
              />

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
            <div className="space-y-4 pb-32 md:pb-8 max-w-[680px] fp-anim-fade-up">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs dark:border-[#3c3d41] dark:bg-[#222326]">
                <div className="flex items-start justify-between gap-3 pb-5 border-b border-slate-100 dark:border-[#3c3d41]">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Avatar name={toTitleCase(borrower?.full_name)} size="lg" />
                    <div className="min-w-0">
                      <h2 className="text-lg font-semibold leading-snug text-slate-900 dark:text-slate-100 truncate tamil-text m-0">
                        {toTitleCase(borrower?.full_name) || trText(lang, 'ui.borrower_profile_title')}
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 tamil-text m-0 mt-0.5">
                        {trText(lang, 'ui.borrower_profile_sub')}
                      </p>
                    </div>
                  </div>
                  {!editingProfile && (
                    <button
                      type="button"
                      onClick={startEditProfile}
                      className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[38px] px-3.5 rounded-full border border-slate-200 bg-white text-slate-700 text-sm font-medium shrink-0 whitespace-nowrap cursor-pointer transition-colors hover:bg-slate-50 hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:border-[#3c3d41] dark:bg-[#292a2d] dark:text-slate-200 dark:hover:bg-[#323438] tamil-text"
                    >
                      <Pencil size={14} aria-hidden="true" />
                      <span>{trText(lang, 'ui.borrower_edit_profile')}</span>
                    </button>
                  )}
                </div>

                {!editingProfile ? (
                  <div className="pt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                    <div>
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400 tamil-text">
                        {trText(lang, 'ui.borrower_full_name')}
                      </div>
                      <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 tamil-text">
                        {toTitleCase(borrower?.full_name) || '—'}
                      </div>
                    </div>

                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 tamil-text">
                        <span>{trText(lang, 'ui.email')}</span>
                        <Lock size={12} className="text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                      </div>
                      <div
                        className={`mt-1 text-sm font-semibold break-words ${
                          borrower?.email
                            ? 'text-slate-900 dark:text-slate-100'
                            : 'text-slate-400 dark:text-slate-500 font-medium italic tamil-text'
                        }`}
                      >
                        {borrower?.email || trText(lang, 'ui.borrower_not_provided')}
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-slate-400 dark:text-slate-500 tamil-text m-0">
                        {trText(lang, 'ui.borrower_login_field_hint')}
                      </p>
                    </div>

                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 tamil-text">
                        <span>{trText(lang, 'ui.mobile_number')}</span>
                        <Lock size={12} className="text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                      </div>
                      <div className="mt-1 text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {borrower?.phone || '—'}
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-slate-400 dark:text-slate-500 tamil-text m-0">
                        {trText(lang, 'ui.borrower_login_field_hint')}
                      </p>
                    </div>

                    <div>
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400 tamil-text">
                        {trText(lang, 'ui.city')}
                      </div>
                      <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 tamil-text">
                        {toTitleCase(borrower?.city) || '—'}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400 tamil-text">
                        {trText(lang, 'ui.borrower_area')}
                      </div>
                      <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 tamil-text">
                        {toTitleCase(borrower?.area) || '—'}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400 tamil-text">
                        {trText(lang, 'ui.borrower_pincode')}
                      </div>
                      <div className="mt-1 text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {borrower?.pincode || '—'}
                      </div>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSaveProfile} noValidate className="pt-5 space-y-5">
                    {profileApiError && (
                      <div
                        role="alert"
                        className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 tamil-text"
                      >
                        {profileApiError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
                      <div>
                        <label
                          htmlFor="profile-full-name"
                          className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5 tamil-text"
                        >
                          {trText(lang, 'ui.borrower_full_name')}
                        </label>
                        <input
                          id="profile-full-name"
                          type="text"
                          value={profileForm.full_name}
                          onChange={(e) => updateProfileField('full_name', e.target.value)}
                          maxLength={120}
                          required
                          autoComplete="name"
                          aria-invalid={Boolean(profileErrors.full_name)}
                          className={`w-full min-h-[44px] px-3.5 rounded-xl border bg-white text-sm text-slate-900 transition-colors focus:outline-none focus:ring-2 dark:bg-[#292a2d] dark:text-slate-100 tamil-text ${
                            profileErrors.full_name
                              ? 'border-red-400 focus:ring-red-400/30 dark:border-red-500'
                              : 'border-slate-200 focus:border-blue-500 focus:ring-blue-500/25 dark:border-[#3c3d41] dark:focus:border-blue-400'
                          }`}
                        />
                        {profileErrors.full_name && (
                          <p className="mt-1 text-xs text-red-600 dark:text-red-400 tamil-text m-0">
                            {profileErrors.full_name}
                          </p>
                        )}
                      </div>

                      <div>
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5 tamil-text">
                          <span>{trText(lang, 'ui.email')}</span>
                          <Lock size={12} className="text-slate-400 shrink-0" aria-hidden="true" />
                        </div>
                        <div
                          className={`w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200/80 bg-slate-50 flex items-center text-sm break-all dark:border-[#3c3d41] dark:bg-[#292a2d] ${
                            borrower?.email
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'text-slate-400 dark:text-slate-500 italic tamil-text'
                          }`}
                        >
                          {borrower?.email || trText(lang, 'ui.borrower_not_provided')}
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-400 dark:text-slate-500 tamil-text m-0">
                          {trText(lang, 'ui.borrower_login_field_hint')}
                        </p>
                      </div>

                      <div>
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5 tamil-text">
                          <span>{trText(lang, 'ui.mobile_number')}</span>
                          <Lock size={12} className="text-slate-400 shrink-0" aria-hidden="true" />
                        </div>
                        <div className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200/80 bg-slate-50 flex items-center text-sm tabular-nums text-slate-500 dark:border-[#3c3d41] dark:bg-[#292a2d] dark:text-slate-400">
                          {borrower?.phone || '—'}
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-400 dark:text-slate-500 tamil-text m-0">
                          {trText(lang, 'ui.borrower_login_field_hint')}
                        </p>
                      </div>

                      <div>
                        <label
                          htmlFor="profile-city"
                          className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5 tamil-text"
                        >
                          {trText(lang, 'ui.city')}
                        </label>
                        <input
                          id="profile-city"
                          type="text"
                          value={profileForm.city}
                          onChange={(e) => updateProfileField('city', e.target.value)}
                          maxLength={80}
                          placeholder={trText(lang, 'ui.borrower_city_placeholder')}
                          aria-invalid={Boolean(profileErrors.city)}
                          className={`w-full min-h-[44px] px-3.5 rounded-xl border bg-white text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 dark:bg-[#292a2d] dark:text-slate-100 dark:placeholder:text-slate-500 tamil-text ${
                            profileErrors.city
                              ? 'border-red-400 focus:ring-red-400/30 dark:border-red-500'
                              : 'border-slate-200 focus:border-blue-500 focus:ring-blue-500/25 dark:border-[#3c3d41] dark:focus:border-blue-400'
                          }`}
                        />
                        {profileErrors.city && (
                          <p className="mt-1 text-xs text-red-600 dark:text-red-400 tamil-text m-0">
                            {profileErrors.city}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="profile-area"
                          className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5 tamil-text"
                        >
                          {trText(lang, 'ui.borrower_area')}
                        </label>
                        <input
                          id="profile-area"
                          type="text"
                          value={profileForm.area}
                          onChange={(e) => updateProfileField('area', e.target.value)}
                          maxLength={120}
                          placeholder={trText(lang, 'ui.borrower_area_placeholder')}
                          aria-invalid={Boolean(profileErrors.area)}
                          className={`w-full min-h-[44px] px-3.5 rounded-xl border bg-white text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 dark:bg-[#292a2d] dark:text-slate-100 dark:placeholder:text-slate-500 tamil-text ${
                            profileErrors.area
                              ? 'border-red-400 focus:ring-red-400/30 dark:border-red-500'
                              : 'border-slate-200 focus:border-blue-500 focus:ring-blue-500/25 dark:border-[#3c3d41] dark:focus:border-blue-400'
                          }`}
                        />
                        {profileErrors.area && (
                          <p className="mt-1 text-xs text-red-600 dark:text-red-400 tamil-text m-0">
                            {profileErrors.area}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="profile-pincode"
                          className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5 tamil-text"
                        >
                          {trText(lang, 'ui.borrower_pincode')}
                        </label>
                        <input
                          id="profile-pincode"
                          type="text"
                          inputMode="numeric"
                          pattern="\d{6}"
                          maxLength={6}
                          value={profileForm.pincode}
                          onChange={(e) => updateProfileField('pincode', e.target.value)}
                          placeholder={trText(lang, 'ui.borrower_pincode_placeholder')}
                          aria-invalid={Boolean(profileErrors.pincode)}
                          className={`w-full min-h-[44px] px-3.5 rounded-xl border bg-white text-sm tabular-nums text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 dark:bg-[#292a2d] dark:text-slate-100 dark:placeholder:text-slate-500 ${
                            profileErrors.pincode
                              ? 'border-red-400 focus:ring-red-400/30 dark:border-red-500'
                              : 'border-slate-200 focus:border-blue-500 focus:ring-blue-500/25 dark:border-[#3c3d41] dark:focus:border-blue-400'
                          }`}
                        />
                        {profileErrors.pincode && (
                          <p className="mt-1 text-xs text-red-600 dark:text-red-400 tamil-text m-0">
                            {profileErrors.pincode}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-4 border-t border-slate-100 dark:border-[#3c3d41]">
                      <button
                        type="button"
                        onClick={cancelEditProfile}
                        disabled={savingProfile}
                        className="min-h-[44px] sm:min-h-[40px] px-5 rounded-full border border-slate-200 bg-white text-slate-700 text-sm font-medium cursor-pointer transition-colors hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed dark:border-[#3c3d41] dark:bg-[#292a2d] dark:text-slate-200 dark:hover:bg-[#323438] tamil-text"
                      >
                        {trText(lang, 'ui.cancel')}
                      </button>
                      <button
                        type="submit"
                        disabled={savingProfile || !isProfileDirty}
                        className="min-h-[44px] sm:min-h-[40px] px-6 rounded-full border-0 bg-blue-600 text-white text-sm font-semibold cursor-pointer transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:opacity-50 disabled:cursor-not-allowed dark:bg-blue-600 dark:hover:bg-blue-500 tamil-text"
                      >
                        {savingProfile ? trText(lang, 'ui.borrower_saving') : trText(lang, 'ui.save_changes')}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Change Password action row */}
              <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 flex items-center justify-between gap-3 shadow-xs dark:border-[#3c3d41] dark:bg-[#222326]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 dark:bg-[#292a2d] dark:text-slate-300">
                    <KeyRound size={16} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 tamil-text">
                      {trText(lang, 'ui.borrower_change_password')}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tamil-text">
                      {trText(lang, 'ui.borrower_change_password_sub')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={openPasswordModal}
                  className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-[36px] px-3.5 rounded-full border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-medium shrink-0 whitespace-nowrap cursor-pointer transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:border-[#3c3d41] dark:bg-[#292a2d] dark:text-slate-200 dark:hover:bg-[#323438] tamil-text"
                >
                  <span>{trText(lang, 'ui.borrower_edit_profile')}</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </div>

              {/* Calm separated footer Sign Out action */}
              <div className="pt-2 flex justify-start">
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 rounded-full border border-slate-200 bg-transparent text-slate-600 text-sm font-medium cursor-pointer transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/40 dark:border-[#3c3d41] dark:text-slate-300 dark:hover:bg-[#323438] dark:hover:text-slate-100 tamil-text"
                >
                  <LogOut size={15} aria-hidden="true" />
                  <span>{trText(lang, 'ui.sign_out')}</span>
                </button>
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
              {item.badge && (
                <span className={`mobile-bottom-nav-badge ${item.id === 'requests' ? '!bg-amber-600 !text-white' : ''}`}>
                  {item.badge}
                </span>
              )}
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

      {/* Voluntary Change Password Modal */}
      {pwModalOpen && (
        <FpDialog open={pwModalOpen} onOpenChange={(open) => { if (!open && !modalSavingPw) setPwModalOpen(false); }} className="modal modal-sm">
          <div className="modal-header" style={{ justifyContent: 'flex-start' }}>
            <h2 className="modal-title tamil-text">{trText(lang, 'ui.borrower_change_password')}</h2>
          </div>
          <p className="text-xs muted tamil-text" style={{ marginBottom: 14 }}>
            {trText(lang, 'ui.borrower_change_password_sub')}
          </p>
          {modalPwError && (
            <div className="alert alert-danger text-sm tamil-text" role="alert" style={{ marginBottom: 12 }}>
              {modalPwError}
            </div>
          )}
          <form onSubmit={handleModalPasswordSubmit} className="space-y-3">
            <div>
              <label htmlFor="pw-current" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5 tamil-text">
                {trText(lang, 'ui.borrower_current_password')}
              </label>
              <input
                id="pw-current"
                type="password"
                autoComplete="current-password"
                value={curPassword}
                onChange={(e) => setCurPassword(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25 dark:border-[#3c3d41] dark:bg-[#292a2d] dark:text-slate-100"
                required
              />
            </div>
            <div>
              <label htmlFor="pw-new" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5 tamil-text">
                {trText(lang, 'ui.new_password_min_8_characters')}
              </label>
              <input
                id="pw-new"
                type="password"
                autoComplete="new-password"
                value={modalNewPassword}
                onChange={(e) => setModalNewPassword(e.target.value)}
                minLength={8}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25 dark:border-[#3c3d41] dark:bg-[#292a2d] dark:text-slate-100"
                required
              />
            </div>
            <div>
              <label htmlFor="pw-confirm" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5 tamil-text">
                {trText(lang, 'ui.confirm_new_password')}
              </label>
              <input
                id="pw-confirm"
                type="password"
                autoComplete="new-password"
                value={modalConfirmPassword}
                onChange={(e) => setModalConfirmPassword(e.target.value)}
                minLength={8}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25 dark:border-[#3c3d41] dark:bg-[#292a2d] dark:text-slate-100"
                required
              />
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={modalSavingPw}
                onClick={() => setPwModalOpen(false)}
                className="min-h-[44px] sm:min-h-[40px] px-5 rounded-full border border-slate-200 bg-white text-slate-700 text-sm font-medium cursor-pointer hover:bg-slate-50 disabled:opacity-50 dark:border-[#3c3d41] dark:bg-[#292a2d] dark:text-slate-200 dark:hover:bg-[#323438] tamil-text"
              >
                {trText(lang, 'ui.cancel')}
              </button>
              <button
                type="submit"
                disabled={modalSavingPw}
                className="min-h-[44px] sm:min-h-[40px] px-6 rounded-full border-0 bg-blue-600 text-white text-sm font-semibold cursor-pointer hover:bg-blue-700 disabled:opacity-50 tamil-text"
              >
                {modalSavingPw ? trText(lang, 'ui.borrower_updating_password') : trText(lang, 'ui.save_changes')}
              </button>
            </div>
          </form>
        </FpDialog>
      )}
      {/* Desktop (>= 768px) Right-Side Notifications Slide-Over Drawer */}
      {!isSmallMobile && (
        <NotificationsDrawer
          open={notifOpen}
          onClose={closeNotifDrawer}
          triggerRef={notifTriggerRef}
          title={trText(lang, 'ui.notifications')}
          count={borrowerNotifCount}
          lang={lang}
        >
          <NotificationsContent
            items={borrowerNotifications}
            lang={lang}
            activeFilter={notifFilter}
            onFilterChange={setNotifFilter}
            filterOptions={notifFilterOptions}
            showFilter={showNotifFilter}
          />
        </NotificationsDrawer>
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
  onNotificationsPageChange,
}) {
  return (
    <GlobalBorrowerPortalView
      borrowerSession={borrowerSession}
      onUpdateBorrowerSession={onUpdateBorrowerSession}
      lang={lang}
      setLang={setLang}
      onSignOut={onSignOut}
      onNotificationsPageChange={onNotificationsPageChange}
    />
  );
}
