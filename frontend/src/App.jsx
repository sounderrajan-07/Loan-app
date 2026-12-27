import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { SPRING, TWEEN, motionTransition, useReducedMotion } from './lib/motion';
import { Button } from './components/ui/button';
import { FpSheet } from './components/ui/fp-sheet';
import GlobalSearch from './components/GlobalSearch';
import { Toaster } from './components/ui/sonner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './components/ui/dropdown-menu';
import {
  LayoutDashboard,
  FileSpreadsheet,
  Users,
  IndianRupee,
  MessageSquare,
  Calculator,
  BarChart3,
  Building2,
  Shield,
  Settings,
  LogOut,
  ShieldAlert,
  Plus,
  UserPlus,
  X,
  Sun,
  Moon,
  Monitor,
  Wallet,
  PanelLeft,
  Inbox,
  Search as SearchSolidIcon,
} from './components/icons';
import { Bell as BellIcon, Search as SearchIcon, ArrowLeft as ArrowLeftIcon, MoreHorizontal, ChevronLeft as ChevronLeftIcon } from 'lucide-react';
import { formatBadgeCount, getBottomNavSlots, groupMoreItems } from './lib/mobileNav';
import { apiFetch } from './api/client';
import { translations, trText, trFormat, isTamil, BRAND } from './i18n/translations';
import { useWorkspace, RequirePermission } from './context/WorkspaceContext';
import { ThemeToggle, useTheme } from './context/ThemeContext';
import AuthScreen from './components/AuthScreen';
import FinanceProLogo from './components/FinanceProLogo';
import CustomerPortalView from './components/CustomerPortalView';
import LoanRequestsView from './components/LoanRequestsView';
import DashboardView from './components/DashboardView';
import LoansView from './components/LoansView';
import CustomersView from './components/CustomersView';
import PaymentsView from './components/PaymentsView';
import CashbookView from './components/CashbookView';
import CommHubView from './components/CommHubView';
import CalculatorView from './components/CalculatorView';
import ReportsView from './components/ReportsView';
import WorkspaceSettingsView from './components/WorkspaceSettingsView';
import OrganizationsView from './components/OrganizationsView';
import PlatformDashboardView from './components/PlatformDashboardView';
import PlatformSystemSettingsView from './components/PlatformSystemSettingsView';
import AuditLogsView from './components/AuditLogsView';
import CreateLoanModal from './components/CreateLoanModal';
import RecordPaymentModal from './components/RecordPaymentModal';
import AddCustomerModal from './components/AddCustomerModal';
import { Avatar, Breadcrumb, Skeleton } from './components/ui/primitives';
import { useModalA11y } from './components/ModalA11y';
import { usePathRoute, navigate, PUBLIC_ROUTES, LEGACY_APP_PATHS } from './lib/router';
import { PublicLayout, HomePage, CalculatorPage, ProductsPage, FaqPage, LegalPage, ContactPage, NotFoundPage } from './pages/public/PublicPages';
import FinanceProChatbot, { AiHeaderButton } from './components/ai/FinanceProChatbot';

const NAV_ICON_MAP = {
  dashboard: LayoutDashboard,
  organizations: Building2,
  loans: FileSpreadsheet,
  customers: Users,
  payments: IndianRupee,
  cashbook: Wallet,
  communications: MessageSquare,
  calculator: Calculator,
  reports: BarChart3,
  branches: Building2,
  loan_requests: Inbox,
  audit: Shield,
  settings: Settings,
};

const ROLE_NAV_ALLOWLIST = {
  super_admin: ['platform_dashboard', 'organizations', 'audit', 'settings'],
  business_owner: ['dashboard', 'customers', 'loans', 'loan_requests', 'payments', 'cashbook', 'calculator', 'communications', 'reports', 'branches', 'audit', 'settings'],
  branch_manager: ['dashboard', 'customers', 'loans', 'loan_requests', 'payments', 'cashbook', 'calculator', 'communications', 'reports', 'branches'],
  loan_officer: ['dashboard', 'customers', 'loans', 'loan_requests', 'calculator'],
  collection_agent: ['dashboard', 'customers', 'loans', 'loan_requests', 'payments', 'cashbook', 'communications'],
  auditor: ['dashboard', 'customers', 'loans', 'payments', 'cashbook', 'reports', 'audit'],
};

function getRoleNavLabel(itemId, role, lang, tNav, fallbackLabel) {
  if (role === 'branch_manager' && itemId === 'branches') {
    return trText(lang, 'ui.branch_team');
  }
  if (role === 'collection_agent') {
    if (itemId === 'customers') return trText(lang, 'ui.my_customers');
    if (itemId === 'loans') return trText(lang, 'ui.my_loans');
  }
  return tNav[itemId] || fallbackLabel;
}

const MODE_LABEL_KEYS = {
  solo: 'ui.mode_solo_lender',
  small: 'ui.mode_small_business',
  medium: 'ui.mode_medium_business',
  enterprise: 'ui.mode_enterprise_full',
};

function toTitleCase(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  return raw
    .split(/\s+/)
    .map((word) => (word ? `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}` : ''))
    .join(' ');
}

function getEffectiveRole(user) {
  if (!user) return '';
  if (user.is_super_admin || ['platform_super_admin', 'super_admin'].includes(user.role)) {
    return 'super_admin';
  }
  return user.role || '';
}

export default function App() {
  const reducedMotion = useReducedMotion();
  const {
    user,
    organization,
    operatingMode,
    recordScope,
    navigation,
    earlySummary,
    loading: checkingAuth,
    forbidden,
    bootError,
    error: workspaceError,
    can,
    isReadOnlyMode,
    activeManagedOrg,
    supportNotice,
    clearSupportNotice,
    exitManagedOrg,
    refreshWorkspace,
    clearWorkspace,
  } = useWorkspace();

  const [dbEngine, setDbEngine] = useState('PostgreSQL');
  const [lang, setLang] = useState(() => {
    try {
      return localStorage.getItem('fp_lang') === 'ta' ? 'ta' : 'en';
    } catch {
      return 'en';
    }
  });
  const routePath = usePathRoute();
  const [customerSession, setCustomerSession] = useState(() => {
    try {
      const raw = localStorage.getItem('financepro_customer_session');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [borrowerSession, setBorrowerSession] = useState(() => {
    try {
      const tkn = localStorage.getItem('fp_borrower_token');
      return tkn ? { token: tkn, borrower: null } : null;
    } catch {
      return null;
    }
  });
  const [pendingLoanPrefill, setPendingLoanPrefill] = useState(null);
  const [modalLoanPrefill, setModalLoanPrefill] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isSmallMobile, setIsSmallMobile] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem('financepro_sidebar_collapsed');
      if (saved === '1') return true;
      if (saved === '0') return false;
      return typeof window !== 'undefined' && window.innerWidth >= 900 && window.innerWidth < 1280;
    } catch {
      return false;
    }
  });
  const [sidebarTooltip, setSidebarTooltip] = useState(null);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [topbarScrolled, setTopbarScrolled] = useState(false);
  const [mobileSearch, setMobileSearch] = useState('');
  const [loanDetailMobile, setLoanDetailMobile] = useState(false);
  const [loanJumpId, setLoanJumpId] = useState(null);
  const skipSearchResetRef = useRef(false);
  const workspaceRef = useRef(null);
  const sidebarRef = useRef(null);
  const tooltipTimerRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        const tag = e.target?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
        e.preventDefault();
        setSidebarCollapsed((prev) => {
          const next = !prev;
          try {
            localStorage.setItem('financepro_sidebar_collapsed', next ? '1' : '0');
          } catch {
            // Ignore storage errors
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarTooltip(null);
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('financepro_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  useLayoutEffect(() => {
    const el = workspaceRef.current;
    if (el) {
      el.scrollTop = 0;
      const heading = el.querySelector('h1, h2, .page-title');
      if (heading instanceof HTMLElement) {
        if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
        try {
          heading.focus({ preventScroll: true });
        } catch {
          // Ignore focus errors
        }
      }
    }
    setTopbarScrolled(false);
  }, [activeTab, routePath]);

  useEffect(() => {
    const el = workspaceRef.current;
    if (!el) return undefined;
    let rafId = null;
    const updateScrollState = () => {
      rafId = null;
      const y = el.scrollTop || 0;
      const next = y > 40;
      setTopbarScrolled((prev) => (prev === next ? prev : next));
    };
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateScrollState);
    };
    updateScrollState();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', onScroll);
    };
  }, [activeTab, user?.id]);

  // Lock background scroll, trap focus, close on Escape, and return focus (tablet drawer; never below 768px).
  useEffect(() => {
    if (!sidebarOpen || isSmallMobile) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = requestAnimationFrame(() => {
      const firstFocusable = sidebarRef.current?.querySelector('button, [href], [tabindex]:not([tabindex="-1"])');
      firstFocusable?.focus();
    });
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        setSidebarOpen(false);
        return;
      }
      if (e.key === 'Tab' && sidebarRef.current) {
        const focusables = Array.from(sidebarRef.current.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'))
          .filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(focusTimer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [sidebarOpen, isSmallMobile]);

  // Mobile header search: reset per tab (unless a quick-result jump set it),
  // and clear the loan-detail back state when leaving Loans.
  useEffect(() => {
    if (skipSearchResetRef.current) {
      skipSearchResetRef.current = false;
    } else {
      setMobileSearch('');
    }
    if (activeTab !== 'loans') setLoanDetailMobile(false);
  }, [activeTab]);

  useEffect(() => {
    document.documentElement.lang = isTamil(lang) ? 'ta' : 'en';
    try {
      localStorage.setItem('fp_lang', lang);
    } catch {
      // Ignore storage errors
    }
  }, [lang]);

  // Per-route document title (localized), fallback keeps previous static title text localized via ng home key.
  useEffect(() => {
    const TITLE_KEYS = {
      '/': 'ui.page_title_home',
      '/customer/login': 'ui.page_title_customer_login',
      '/customer-login': 'ui.page_title_customer_login',
      '/staff/login': 'ui.page_title_staff_login',
      '/login': 'ui.page_title_staff_login',
      '/privacy': 'ui.page_title_privacy',
      '/terms': 'ui.page_title_terms',
      '/grievance': 'ui.page_title_grievance',
      '/contact': 'ui.page_title_contact',
      '/calculator': 'ui.page_title_calculator',
      '/faq': 'ui.page_title_faq',
    };
    if (routePath === '/loans' && !user) {
      document.title = trText(lang, 'ui.page_title_products');
    } else if (TITLE_KEYS[routePath]) {
      document.title = trText(lang, TITLE_KEYS[routePath]);
    } else if (!PUBLIC_ROUTES.has(routePath) && !LEGACY_APP_PATHS[routePath]) {
      document.title = trText(lang, 'ui.page_title_not_found');
    }
  }, [routePath, lang]);

  // Legacy app URLs: logged-in staff open the matching tab; logged-out
  // visits redirect to staff login with a path-only return target.
  useEffect(() => {
    const tab = LEGACY_APP_PATHS[routePath];
    if (!tab) return;
    if (routePath === '/loans' && !user) return; // public products page
    if (user) {
      setActiveTab(tab === 'calculator' ? 'calculator' : tab);
    } else if (!customerSession?.token) {
      try {
        sessionStorage.setItem('fp_return_path', routePath);
      } catch {
        // Ignore storage errors
      }
      navigate('/staff/login');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routePath, user?.id]);



  const [dashboardData, setDashboardData] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [fabOpen, setFabOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(max-width: 899px)');
    const onChange = (e) => setIsMobile(e.matches);
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else mq.removeListener(onChange);
    };
  }, []);

  // Small-mobile (<768px) shell: Indeed-style top bar + bottom nav, no drawer.
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const profileButtonRef = useRef(null);
  const moreButtonRef = useRef(null);
  const accountCloseRef = useRef(null);
  const moreCloseRef = useRef(null);
  const mobileSearchTriggerRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e) => setIsSmallMobile(e.matches);
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else mq.removeListener(onChange);
    };
  }, []);

  // The sidebar drawer is a tablet/desktop path only: never open below 768px.
  useEffect(() => {
    if (isSmallMobile && sidebarOpen) setSidebarOpen(false);
  }, [isSmallMobile, sidebarOpen]);

  // Move focus to the close button when a mobile sheet opens; trapped by Vaul.
  useEffect(() => {
    if (!accountSheetOpen) return undefined;
    const timer = window.setTimeout(() => accountCloseRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [accountSheetOpen]);
  useEffect(() => {
    if (!moreSheetOpen) return undefined;
    const timer = window.setTimeout(() => moreCloseRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [moreSheetOpen]);

  const handleAccountOpenChange = (open) => {
    setAccountSheetOpen(open);
    if (!open) window.setTimeout(() => profileButtonRef.current?.focus(), 0);
  };
  const handleMoreOpenChange = (open) => {
    setMoreSheetOpen(open);
    if (!open) window.setTimeout(() => moreButtonRef.current?.focus(), 0);
  };

  // Hide the bottom nav while the on-screen keyboard is open.
  useEffect(() => {
    const isEditable = (t) => Boolean(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable));
    const onFocusIn = (e) => { if (isEditable(e.target)) setKeyboardOpen(true); };
    const onFocusOut = () => {
      window.setTimeout(() => setKeyboardOpen(isEditable(document.activeElement)), 0);
    };
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const onViewportResize = () => {
      if (vv && window.innerHeight > 0 && vv.height < window.innerHeight * 0.75) setKeyboardOpen(true);
      else if (!isEditable(document.activeElement)) setKeyboardOpen(false);
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    vv?.addEventListener('resize', onViewportResize);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      vv?.removeEventListener('resize', onViewportResize);
    };
  }, []);

  useEffect(() => {
    if (!notifOpen && !profileOpen && !fabOpen) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setProfileOpen(false);
        setFabOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [notifOpen, profileOpen, fabOpen]);
  const { theme, setTheme } = useTheme();
  useModalA11y(lang);

  const [showCreateLoan, setShowCreateLoan] = useState(false);
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [paymentModalLoanId, setPaymentModalLoanId] = useState(null);
  const [showRecordPayment, setShowRecordPayment] = useState(false);
  const [openCreateOrgTick, setOpenCreateOrgTick] = useState(0);
  const [openHandoverTick, setOpenHandoverTick] = useState(0);
  const [reportExportReq, setReportExportReq] = useState(null);

  const [commLoanId, setCommLoanId] = useState(null);
  const [commTone, setCommTone] = useState('polite');
  const [supportRemainingSec, setSupportRemainingSec] = useState(null);
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(max-width: 899px)').matches : false));

  const fabRef = useRef(null);

  useEffect(() => {
    if (!user || !can('dashboard', 'view')) return;
    if (
      refreshKey === 0 &&
      earlySummary &&
      earlySummary.userId === user.id &&
      Number(earlySummary.organizationId) === Number(organization?.id)
    ) {
      setDashboardData(earlySummary.data);
      if (earlySummary.data?.dbEngine) setDbEngine(earlySummary.data.dbEngine);
      return;
    }
    apiFetch('/dashboard/summary')
      .then((data) => {
        setDashboardData(data);
        if (data.dbEngine) setDbEngine(data.dbEngine);
      })
      .catch(() => {
        // Handled cleanly if 403 or temporary error
      });
  }, [user, organization?.id, refreshKey, can, earlySummary]);

  // Close popovers on outside click
  useEffect(() => {
    function onDocClick(e) {
      if (fabRef.current && !fabRef.current.contains(e.target)) setFabOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const t = translations[lang];
  const overdueCount = dashboardData?.kpis?.overdue_loans || 0;
  const effectiveRole = getEffectiveRole(user);
  const isManagingTenant = effectiveRole === 'super_admin' && Boolean(activeManagedOrg?.id);
  const navRole = isManagingTenant ? 'business_owner' : effectiveRole;

  // Live countdown for time-bound Super Admin support access
  useEffect(() => {
    if (!isManagingTenant || !activeManagedOrg?.expires_at) {
      setSupportRemainingSec(null);
      return;
    }
    const updateCountdown = () => {
      const diffSec = Math.max(0, Math.floor((new Date(activeManagedOrg.expires_at).getTime() - Date.now()) / 1000));
      setSupportRemainingSec(diffSec);
      if (diffSec === 0) {
        exitManagedOrg(
          trText(lang, 'ui.support_access_session_expired')
        ).then(() => setActiveTab('organizations'));
      }
    };
    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [isManagingTenant, activeManagedOrg?.expires_at, exitManagedOrg, lang]);

  const navItems = useMemo(() => {
    if (!user) return [];
    if (navRole === 'super_admin') {
      return [
        {
          id: 'platform_dashboard',
          label: trText(lang, 'ui.dashboard'),
          icon: LayoutDashboard,
          badge: null,
        },
        {
          id: 'organizations',
          label: trText(lang, 'ui.organizations'),
          icon: Building2,
          badge: null,
        },
        {
          id: 'audit',
          label: trText(lang, 'ui.platform_audit_logs'),
          icon: Shield,
          badge: null,
        },
        {
          id: 'settings',
          label: trText(lang, 'ui.system_settings'),
          icon: Settings,
          badge: null,
        },
      ];
    }

    const allowed = new Set(ROLE_NAV_ALLOWLIST[navRole] || ROLE_NAV_ALLOWLIST.business_owner);
    const items = (navigation || [])
      .filter((item) => allowed.has(item.id))
      .map((item) => ({
        id: item.id,
        label: getRoleNavLabel(item.id, navRole, lang, t.nav, item.label),
        icon: NAV_ICON_MAP[item.id] || LayoutDashboard,
        badge: item.id === 'loans' && overdueCount > 0 ? overdueCount : null,
      }));
    if (allowed.has('loan_requests')) {
      const existingIdx = items.findIndex((i) => i.id === 'loan_requests');
      const loanRequestsItem = existingIdx !== -1
        ? items.splice(existingIdx, 1)[0]
        : {
            id: 'loan_requests',
            label: t.nav.loan_requests || trText(lang, 'ui.loan_requests_title'),
            icon: NAV_ICON_MAP.loan_requests,
            badge: null,
          };
      const loansIdx = items.findIndex((i) => i.id === 'loans');
      const customersIdx = items.findIndex((i) => i.id === 'customers');
      const insertAt = loansIdx !== -1 ? loansIdx + 1 : customersIdx !== -1 ? customersIdx + 1 : items.length;
      items.splice(insertAt, 0, loanRequestsItem);
    }
    return items;
  }, [user, navRole, navigation, t.nav, overdueCount, lang]);

  // Set role-specific default landing view when user logs in / switches workspace
  useEffect(() => {
    if (!user) return;
    const legacyTab = LEGACY_APP_PATHS[window.location.pathname];
    if (legacyTab && navRole !== 'super_admin') {
      setActiveTab(legacyTab);
      return;
    }
    setActiveTab(navRole === 'super_admin' ? 'platform_dashboard' : 'dashboard');
  }, [user?.id, navRole, activeManagedOrg?.id]);

  const groupedNav = useMemo(() => {
    if (navRole === 'super_admin' || navRole === 'auditor') {
      return { core: navItems, ops: [] };
    }
    const coreIds = new Set(['dashboard', 'customers', 'loans', 'loan_requests', 'payments', 'cashbook', 'communications', 'calculator']);
    const core = navItems.filter((n) => coreIds.has(n.id));
    const ops = navItems.filter((n) => !coreIds.has(n.id));
    return { core, ops };
  }, [navItems, navRole]);

  const fabConfig = useMemo(() => {
    if (!user || isReadOnlyMode || navRole === 'super_admin' || navRole === 'auditor' || navRole === 'customer') {
      return null;
    }

    const allowCustomer = ['business_owner', 'branch_manager', 'loan_officer'].includes(navRole) && can('customers', 'create');
    const allowLoan = ['business_owner', 'branch_manager', 'loan_officer'].includes(navRole) && can('loans', 'create');
    const allowPayment = ['business_owner', 'branch_manager', 'collection_agent'].includes(navRole) && can('payments', 'create');
    const allowHandover = ['business_owner', 'branch_manager', 'collection_agent'].includes(navRole) && can('payments', 'create');
    const allowReportExport = can('reports', 'export');

    if (activeTab === 'dashboard') {
      const actions = [];
      if (allowCustomer) {
        actions.push({
          id: 'add_customer',
          label: t.actions.addCustomer,
          icon: UserPlus,
          onClick: () => {
            setFabOpen(false);
            setShowAddCustomer(true);
          },
        });
      }
      if (allowLoan) {
        actions.push({
          id: 'create_loan',
          label: t.actions.createLoan,
          icon: FileSpreadsheet,
          onClick: () => {
            setFabOpen(false);
            setShowCreateLoan(true);
          },
        });
      }
      if (allowPayment) {
        actions.push({
          id: 'record_payment',
          label: t.actions.recordPayment,
          icon: IndianRupee,
          onClick: () => {
            setFabOpen(false);
            handleOpenRecordPayment(null);
          },
        });
      }
      return actions.length > 0 ? { mode: 'menu', actions } : null;
    }

    if (activeTab === 'customers' && allowCustomer) {
      return {
        mode: 'direct',
        label: t.actions.addCustomer,
        icon: UserPlus,
        onClick: () => setShowAddCustomer(true),
      };
    }

    if (activeTab === 'loans' && allowLoan) {
      return {
        mode: 'direct',
        label: t.actions.createLoan,
        icon: FileSpreadsheet,
        onClick: () => setShowCreateLoan(true),
      };
    }

    if (activeTab === 'payments' && allowPayment) {
      return {
        mode: 'direct',
        label: t.actions.recordPayment,
        icon: IndianRupee,
        onClick: () => handleOpenRecordPayment(null),
      };
    }

    if (activeTab === 'cashbook' && allowHandover) {
      return {
        mode: 'direct',
        label: t.cashbook.submitHandover,
        icon: Wallet,
        onClick: () => setOpenHandoverTick((n) => n + 1),
      };
    }

    if (activeTab === 'reports' && allowReportExport) {
      return {
        mode: 'menu',
        actions: [
          {
            id: 'export_xlsx',
            label: t.reports.exportXlsx,
            icon: FileSpreadsheet,
            onClick: () => {
              setFabOpen(false);
              setReportExportReq({ type: 'xlsx', tick: Date.now() });
            },
          },
          {
            id: 'export_pdf',
            label: t.reports.exportPdf,
            icon: FileSpreadsheet,
            onClick: () => {
              setFabOpen(false);
              setReportExportReq({ type: 'pdf', tick: Date.now() });
            },
          },
          {
            id: 'export_csv',
            label: t.reports.exportCsv,
            icon: FileSpreadsheet,
            onClick: () => {
              setFabOpen(false);
              setReportExportReq({ type: 'csv', tick: Date.now() });
            },
          },
        ],
      };
    }

    return null;
  }, [user, isReadOnlyMode, navRole, activeTab, can, t]);

  useEffect(() => {
    setFabOpen(false);
    setMoreSheetOpen(false);
  }, [activeTab]);

  useEffect(() => {
    if (!moreSheetOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setMoreSheetOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreSheetOpen]);

  // Route Guard: if activeTab is not permitted for the role, redirect to default landing tab
  useEffect(() => {
    if (navItems.length > 0 && !navItems.some((n) => n.id === activeTab)) {
      setActiveTab(navRole === 'super_admin' ? 'platform_dashboard' : navItems[0].id);
    }
  }, [navItems, activeTab, navRole]);

  function triggerRefresh() {
    setRefreshKey((k) => k + 1);
  }

  function handleOpenQuickReminder(loanId, tone = 'polite') {
    if (!can('communications', 'create')) return;
    setCommLoanId(loanId);
    setCommTone(tone);
    setActiveTab('communications');
    setSidebarOpen(false);
  }

  function handleOpenRecordPayment(loanId = null) {
    if (!can('payments', 'create')) return;
    setPaymentModalLoanId(loanId);
    setShowRecordPayment(true);
  }

  function handleSignOut() {
    clearWorkspace();
    setDashboardData(null);
  }

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label || t.nav.dashboard;

  const notifications = useMemo(() => {
    if (!dashboardData) return [];
    const list = [];
    if (overdueCount > 0) {
      list.push({
        id: 'overdue',
        tone: 'danger',
        title: trFormat(lang, 'ui.overdue_loans_notice', { count: overdueCount }),
        desc: trFormat(lang, 'ui.overdue_exposure_notice', {
          amount: Math.round(dashboardData.kpis.overdue_amount || 0).toLocaleString('en-IN'),
        }),
      });
    }
    const upcoming = dashboardData.upcoming_dues?.length || 0;
    if (upcoming > 0) {
      list.push({
        id: 'dues',
        tone: 'warning',
        title: trFormat(lang, 'ui.upcoming_dues_notice', { count: upcoming }),
        desc: trText(lang, 'ui.send_reminders_to_stay_on_track'),
      });
    }
    const promises = dashboardData.pending_promises?.length || 0;
    if (promises > 0) {
      list.push({
        id: 'promises',
        tone: 'info',
        title: trFormat(lang, 'ui.pending_promises_notice', { count: promises }),
        desc: trText(lang, 'ui.promise_to_pay_follow_ups'),
      });
    }
    return list;
  }, [dashboardData, overdueCount, lang]);

  /* Instant boot shell (also mirrored by the static shell in index.html):
     real logo, usable search input, working language + theme controls, and
     skeleton bell/avatar — none of these depend on the server. Sidebar
     shows skeleton rows only (never a cached role menu) until workspace
     permissions arrive, so read-only roles never flash mutating items. */
  const bootCollapsed = !isMobile && sidebarCollapsed;
  const renderBootShell = (mainContent, busy = true, showMobileSearchCard = false) => (
    <div className={`app-shell${bootCollapsed ? ' is-sidebar-collapsed' : ''}`}>
      <header className="topbar">
        <div className="topbar-left">
          <span className="topbar-brand-btn" aria-hidden="true">
            <FinanceProLogo variant="full" size={32} />
          </span>
          {!(isSmallMobile && showMobileSearchCard) && (
            <GlobalSearch
              lang={lang}
              canLoans={false}
              canCustomers={false}
              resetKey=""
            />
          )}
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
          {user?.name && (
            <>
              <span className="topbar-divider hide-mobile" aria-hidden="true" />
              <span className="profile-chip topbar-profile" aria-hidden="true">
                <Avatar name={user.name} />
              </span>
            </>
          )}
        </div>
      </header>
      <aside className={`sidebar${bootCollapsed ? ' collapsed' : ''}`} aria-busy={busy || undefined}>
        <nav className="sidebar-nav" aria-hidden="true">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
            <div key={i} className="nav-item" style={{ pointerEvents: 'none', minHeight: 44 }}>
              <span className="nav-item-left relative" style={{ display: 'flex', alignItems: 'center', gap: bootCollapsed ? 0 : 12 }}>
                <Skeleton width={20} height={20} radius={6} />
                {!bootCollapsed && <Skeleton width={i % 2 ? '62%' : '48%'} height={14} radius={6} />}
              </span>
            </div>
          ))}
        </nav>
        <div className="sidebar-footer" aria-hidden="true">
          <Skeleton width={36} height={36} radius={999} />
          {!bootCollapsed && <Skeleton width={90} height={14} radius={6} />}
        </div>
      </aside>
      <div className="main-area dashboard-shell">
        <main className="workspace workspace-dashboard">
          {isSmallMobile && showMobileSearchCard && (
            <div className="mobile-search-card" aria-hidden="true">
              <SearchSolidIcon size={20} aria-hidden="true" />
              <span className="mobile-search-card-text tamil-text">{trText(lang, 'ui.search_placeholder')}</span>
            </div>
          )}
          {mainContent}
        </main>
      </div>
    </div>
  );

  if (checkingAuth) {
    return renderBootShell(<DashboardView data={null} lang={lang} />, true, true);
  }

  if (bootError && !user) {
    return renderBootShell(
      <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px 0' }}>
        <div className="card" role="alert" style={{ padding: 32, textAlign: 'center', maxWidth: 520, width: '100%', margin: '0 auto' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>{trText(lang, 'ui.request_timed_out')}</h2>
          <p className="tamil-text" style={{ margin: '0 0 16px', color: 'var(--text-muted)', fontSize: 14 }}>
            {workspaceError}
          </p>
          <Button className="btn btn-primary" onClick={() => refreshWorkspace({ prefetchDashboard: true })}>
            {trText(lang, 'ui.retry')}
          </Button>
        </div>
      </div>,
      false,
    );
  }

  if (forbidden) {
    return (
      <div className="loading-screen">
        <ShieldAlert size={40} style={{ color: 'var(--danger)', marginBottom: 8 }} />
        <h2 style={{ fontSize: 20 }}>{t.accessDenied.title}</h2>
        <p className="text-sm" style={{ color: 'var(--text-muted)', maxWidth: 420, textAlign: 'center' }}>
          {workspaceError}
        </p>
        <Button className="btn btn-secondary mt-2" onClick={handleSignOut}>
          <LogOut size={15} />
          {t.actions.signOut}
        </Button>
      </div>
    );
  }

  // Public routes (front door): legal/faq/contact always public; home,
  // calculator and products are the logged-out front door.
  const LEGAL_ROUTES = { '/privacy': 'privacy', '/terms': 'terms', '/grievance': 'grievance' };
  if (LEGAL_ROUTES[routePath]) {
    return <><PublicLayout lang={lang} setLang={setLang}><LegalPage lang={lang} docKey={LEGAL_ROUTES[routePath]} /></PublicLayout><FinanceProChatbot role="public" lang={lang} /></>;
  }
  if (routePath === '/faq') {
    return <><PublicLayout lang={lang} setLang={setLang}><FaqPage lang={lang} /></PublicLayout><FinanceProChatbot role="public" lang={lang} /></>;
  }
  if (routePath === '/contact') {
    return <><PublicLayout lang={lang} setLang={setLang}><ContactPage lang={lang} /></PublicLayout><FinanceProChatbot role="public" lang={lang} /></>;
  }
  if (routePath === '/' && !user && !customerSession?.token) {
    return <><PublicLayout lang={lang} setLang={setLang}><HomePage lang={lang} /></PublicLayout><FinanceProChatbot role="public" lang={lang} /></>;
  }
  if (routePath === '/calculator' && !user) {
    return <><PublicLayout lang={lang} setLang={setLang}><CalculatorPage lang={lang} /></PublicLayout><FinanceProChatbot role="public" lang={lang} /></>;
  }
  if (routePath === '/loans' && !user) {
    return <><PublicLayout lang={lang} setLang={setLang}><ProductsPage lang={lang} /></PublicLayout><FinanceProChatbot role="public" lang={lang} /></>;
  }
  const isKnownRoute = PUBLIC_ROUTES.has(routePath) || Boolean(LEGACY_APP_PATHS[routePath]) || routePath === '/loans';
  if (!isKnownRoute) {
    return <><PublicLayout lang={lang} setLang={setLang}><NotFoundPage lang={lang} /></PublicLayout><FinanceProChatbot role="public" lang={lang} /></>;
  }

  if (borrowerSession?.token) {
    return (
      <>
        <CustomerPortalView
          borrowerSession={borrowerSession}
          lang={lang}
          setLang={setLang}
          onSignOut={() => {
            setBorrowerSession(null);
            try {
              localStorage.removeItem('fp_borrower_token');
            } catch {
              // ignore
            }
            navigate('/customer/login');
          }}
        />
        <FinanceProChatbot role="customer" lang={lang} authToken={borrowerSession.token} />
      </>
    );
  }

  if (customerSession?.token) {
    return (
      <>
        <CustomerPortalView
          session={customerSession}
          lang={lang}
          setLang={setLang}
          onUpdateSession={(next) => {
            setCustomerSession(next);
            localStorage.setItem('financepro_customer_session', JSON.stringify(next));
          }}
          onSignOut={() => {
            setCustomerSession(null);
            localStorage.removeItem('financepro_customer_session');
          }}
        />
        <FinanceProChatbot role="customer" lang={lang} authToken={customerSession.token} />
      </>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        lang={lang}
        setLang={setLang}
        initialMode={routePath === '/staff/login' || routePath === '/login' ? 'staff' : 'customer'}
        onModeChange={(mode) => navigate(mode === 'staff' ? '/staff/login' : '/customer/login')}
        onAuthenticated={async (_u, engine) => {
          if (engine) setDbEngine(engine);
          await refreshWorkspace();
          try {
            const returnPath = sessionStorage.getItem('fp_return_path');
            if (returnPath) {
              sessionStorage.removeItem('fp_return_path');
              navigate(returnPath);
            }
          } catch {
            // Ignore storage errors
          }
        }}
        onCustomerAuthenticated={(data) => {
          setCustomerSession(data);
          localStorage.setItem('financepro_customer_session', JSON.stringify(data));
        }}
        onBorrowerAuthenticated={(data) => {
          setBorrowerSession({ token: data.token, borrower: data.borrower });
        }}
      />
    );
  }

  const isDesktopCollapsed = !isMobile && sidebarCollapsed;
  const showSidebarTooltip = (e, label) => {
    if (!isDesktopCollapsed || !label) return;
    if (tooltipTimerRef.current) clearTimeout(tooltipTimerRef.current);
    const rect = e.currentTarget.getBoundingClientRect();
    tooltipTimerRef.current = setTimeout(() => {
      setSidebarTooltip({
        label,
        top: rect.top + rect.height / 2,
        left: rect.right + 10,
      });
    }, 300);
  };
  const hideSidebarTooltip = () => {
    if (tooltipTimerRef.current) {
      clearTimeout(tooltipTimerRef.current);
      tooltipTimerRef.current = null;
    }
    if (sidebarTooltip) setSidebarTooltip(null);
  };
  const toggleLabel = sidebarCollapsed
    ? trText(lang, 'ui.expand_sidebar')
    : trText(lang, 'ui.collapse_sidebar');
  const primarySectionLabel = navRole === 'super_admin'
    ? trText(lang, 'ui.platform')
    : navRole === 'auditor'
      ? trText(lang, 'ui.audit_view')
      : operatingMode === 'solo'
        ? trText(lang, 'ui.lending')
        : trText(lang, 'ui.operations');
  const secondarySectionLabel = operatingMode === 'solo'
    ? trText(lang, 'ui.system')
    : trText(lang, 'ui.governance');
  const roleSubtitle = effectiveRole === 'super_admin'
    ? BRAND.company
    : effectiveRole === 'business_owner'
      ? trText(lang, 'ui.business_owner_role')
      : effectiveRole === 'auditor'
        ? trText(lang, 'ui.internal_auditor_role')
        : (user.branch_name || user.role || '');

  // Mobile bottom nav (<768px): first four visible items + More when >5.
  const { slots: bottomNavSlots, moreItems, showMore: showMoreSlot } = getBottomNavSlots(navItems);
  const moreGroups = groupMoreItems(
    [
      { label: primarySectionLabel, items: groupedNav.core },
      { label: secondarySectionLabel, items: groupedNav.ops },
    ],
    moreItems,
  );
  const notifCount = notifications.length;
  const notifBadgeText = formatBadgeCount(notifCount);
  const userInitials = (user?.name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
  // Drill-down screens get the centered mobile bar (back / title / utilities).
  const isLoanDrillDown = Boolean(loanDetailMobile && activeTab === 'loans');
  const isSettingsDrillDown = activeTab === 'branches' || (activeTab === 'settings' && navRole !== 'super_admin');
  const isMobileDrillDown = isLoanDrillDown || isSettingsDrillDown;
  const mobileBellMenu = (
    <DropdownMenu open={notifOpen} onOpenChange={setNotifOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="mobile-icon-btn mobile-bell-btn"
          aria-label={notifCount > 0 ? trFormat(lang, 'ui.mobile_notifications_count', { count: notifCount }) : trText(lang, 'ui.notifications')}
          aria-haspopup="true"
          aria-expanded={notifOpen}
        >
          <BellIcon size={20} aria-hidden="true" />
          {notifBadgeText && <span className="mobile-bell-badge" aria-hidden="true">{notifBadgeText}</span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="dropdown-menu dropdown-menu--notif"
        align="end"
        sideOffset={8}
        collisionPadding={16}
        avoidCollisions
      >
        <DropdownMenuLabel className="dropdown-header">
          {trText(lang, 'ui.notifications')}
        </DropdownMenuLabel>
        {notifications.length === 0 && (
          <DropdownMenuItem className="dropdown-item" style={{ cursor: 'default', color: 'var(--text-muted)' }}>
            {trText(lang, 'ui.all_clear_no_alerts')}
          </DropdownMenuItem>
        )}
        {notifications.map((n) => (
          <DropdownMenuItem
            key={n.id}
            className="dropdown-item"
            style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2, cursor: 'default' }}
          >
            <div className="row row-gap-2">
              <span
                className="chart-legend-dot"
                style={{
                  background:
                    n.tone === 'danger'
                      ? 'var(--danger)'
                      : n.tone === 'warning'
                        ? 'var(--warning)'
                        : 'var(--primary)',
                }}
              />
              <span className="font-semibold text-sm tamil-text">{n.title}</span>
            </div>
            <span className="text-sm" style={{ color: 'var(--text-muted)', paddingLeft: 17 }}>
              {n.desc}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const mobileProfileChip = (
    <button
      type="button"
      ref={profileButtonRef}
      className="mobile-profile-chip"
      onClick={() => setAccountSheetOpen(true)}
      aria-label={trText(lang, 'ui.account_menu')}
      aria-haspopup="dialog"
      aria-expanded={accountSheetOpen}
      title={user.name}
    >
      <span aria-hidden="true">{userInitials}</span>
    </button>
  );

  return (
    <>
    <Toaster />
    <div className={`app-shell${isDesktopCollapsed ? ' is-sidebar-collapsed' : ''}`}>
      {sidebarOpen && !isSmallMobile && <button type="button" className="sidebar-backdrop" aria-label={trText(lang, 'ui.close')} onClick={() => setSidebarOpen(false)} />}

      {/* Docked Top Header (desktop/tablet) / mobile top bar (<768px) */}
      <header className={`topbar${isSmallMobile ? ' topbar--mobile' : ''}${topbarScrolled ? ' topbar--scrolled is-scrolled' : ''}`} data-dashboard={activeTab === 'dashboard' ? 'true' : undefined} data-screen={activeTab}>
        {isSmallMobile ? (
          <>
            {isMobileDrillDown ? (
              <div className="mobile-topbar-centered">
                <button
                  type="button"
                  className="mobile-icon-btn"
                  aria-label={trText(lang, 'ui.back')}
                  onClick={isLoanDrillDown ? () => setLoanDetailMobile(false) : () => setActiveTab(navRole === 'super_admin' ? 'platform_dashboard' : 'dashboard')}
                >
                  <ChevronLeftIcon size={24} />
                </button>
                <span className="mobile-topbar-title mobile-topbar-title--centered tamil-text">{activeNavLabel}</span>
                <div className="mobile-topbar-actions">
                  <AiHeaderButton lang={lang} />
                  {mobileBellMenu}
                  {mobileProfileChip}
                </div>
              </div>
            ) : topbarScrolled ? (
              <div className="staff-collapsed-topbar">
                <button
                  type="button"
                  className="topbar-brand-btn staff-collapsed-logo"
                  onClick={() => setActiveTab(navRole === 'super_admin' ? 'platform_dashboard' : 'dashboard')}
                  aria-label={trText(lang, 'ui.dashboard')}
                >
                  <FinanceProLogo variant="icon" size={28} />
                </button>
                {effectiveRole !== 'customer' && (
                  <button
                    type="button"
                    className="staff-collapsed-search"
                    onClick={() => mobileSearchTriggerRef.current?.click()}
                    aria-label={trText(lang, 'ui.search')}
                  >
                    <SearchIcon size={15} aria-hidden="true" />
                    <span className="tamil-text">{trText(lang, 'ui.search_placeholder_mobile')}</span>
                  </button>
                )}
                <div className="staff-collapsed-actions">
                  <div className="fp-pill-rail fp-pill-rail--sm lang-toggle topbar-lang staff-compact-lang" data-lang={isTamil(lang) ? 'ta' : 'en'}>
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
                  <AiHeaderButton lang={lang} />
                  {mobileProfileChip}
                </div>
              </div>
            ) : (
              <>
                {activeTab === 'dashboard' ? (
                  <button
                    type="button"
                    className="topbar-brand-btn"
                    onClick={() => setActiveTab(navRole === 'super_admin' ? 'platform_dashboard' : 'dashboard')}
                    aria-label={trText(lang, 'ui.dashboard')}
                  >
                    <FinanceProLogo variant="full" size={32} />
                  </button>
                ) : (
                  <span className="mobile-topbar-title tamil-text">{activeNavLabel}</span>
                )}
                <div className="mobile-topbar-actions">
                  <AiHeaderButton lang={lang} />
                  {mobileBellMenu}
                  {mobileProfileChip}
                </div>
              </>
            )}
            {/* Keep GlobalSearch trigger mounted for mobile expanded/collapsed search pills */}
            {effectiveRole !== 'customer' && (
              <div className="sr-only-search-mount" aria-hidden="true">
                <GlobalSearch
                  lang={lang}
                  canLoans={can('loans', 'view')}
                  canCustomers={can('customers', 'view')}
                  resetKey={`${user?.id || ''}:${activeManagedOrg?.id || ''}`}
                  mobileTriggerRefProp={mobileSearchTriggerRef}
                  onSelectCustomer={(c) => {
                    skipSearchResetRef.current = true;
                    setMobileSearch(c.full_name || '');
                    setActiveTab('customers');
                  }}
                  onSelectLoan={(l) => {
                    skipSearchResetRef.current = true;
                    setMobileSearch(l.loan_number || '');
                    setLoanJumpId(l.id);
                    setActiveTab('loans');
                  }}
                  onSeeAllCustomers={(q) => {
                    skipSearchResetRef.current = true;
                    setMobileSearch(q);
                    setActiveTab('customers');
                  }}
                  onSeeAllLoans={(q) => {
                    skipSearchResetRef.current = true;
                    setMobileSearch(q);
                    setActiveTab('loans');
                  }}
                />
              </div>
            )}
          </>
        ) : (
          <>
        <div className="topbar-left">
          {loanDetailMobile && activeTab === 'loans' ? (
            <div className="mobile-header-back">
              <button
                type="button"
                aria-label={trText(lang, 'ui.back')}
                onClick={() => setLoanDetailMobile(false)}
              >
                <ArrowLeftIcon size={20} />
              </button>
              <span className="mobile-header-back-title tamil-text">{activeNavLabel}</span>
            </div>
          ) : (
            <button
              type="button"
              className="topbar-brand-btn"
              onClick={() => setActiveTab(navRole === 'super_admin' ? 'platform_dashboard' : 'dashboard')}
              aria-label={trText(lang, 'ui.dashboard')}
            >
              <FinanceProLogo variant={topbarScrolled ? 'icon' : 'full'} size={topbarScrolled ? 28 : 32} />
            </button>
          )}
          {effectiveRole !== 'customer' && (
            <GlobalSearch
              lang={lang}
              canLoans={can('loans', 'view')}
              canCustomers={can('customers', 'view')}
              resetKey={`${user?.id || ''}:${activeManagedOrg?.id || ''}`}
              onSelectCustomer={(c) => {
                skipSearchResetRef.current = true;
                setMobileSearch(c.full_name || '');
                setActiveTab('customers');
              }}
              onSelectLoan={(l) => {
                skipSearchResetRef.current = true;
                setMobileSearch(l.loan_number || '');
                setLoanJumpId(l.id);
                setActiveTab('loans');
              }}
              onSeeAllCustomers={(q) => {
                skipSearchResetRef.current = true;
                setMobileSearch(q);
                setActiveTab('customers');
              }}
              onSeeAllLoans={(q) => {
                skipSearchResetRef.current = true;
                setMobileSearch(q);
                setActiveTab('loans');
              }}
            />
          )}
        </div>

        <div className="topbar-right">
          {effectiveRole === 'auditor' && (
            <span className="pill-meta hide-mobile" style={{ fontSize: 11 }}>
              <Shield size={12} />
              {trText(lang, 'ui.read_only_audit_mode')}
            </span>
          )}
          <div className="topbar-utility-group">
            <AiHeaderButton lang={lang} />
            <ThemeToggle lang={lang} />
            {/* Notifications shown in expanded state; compact scrolled bar keeps EN | த + Avatar */}
            {!topbarScrolled && (
            <DropdownMenu open={notifOpen} onOpenChange={setNotifOpen}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="icon-btn topbar-control"
                  aria-label={trText(lang, 'ui.notifications')}
                  aria-haspopup="true"
                  aria-expanded={notifOpen}
                >
                  <BellIcon size={18} />
                  {notifications.length > 0 && <span className="icon-btn-dot" />}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                className="dropdown-menu dropdown-menu--notif"
                align="end"
                sideOffset={8}
                collisionPadding={16}
                avoidCollisions
              >
                <DropdownMenuLabel className="dropdown-header">
                  {trText(lang, 'ui.notifications')}
                </DropdownMenuLabel>
                {notifications.length === 0 && (
                  <DropdownMenuItem className="dropdown-item" style={{ cursor: 'default', color: 'var(--text-muted)' }}>
                    {trText(lang, 'ui.all_clear_no_alerts')}
                  </DropdownMenuItem>
                )}
                {notifications.map((n) => (
                  <DropdownMenuItem
                    key={n.id}
                    className="dropdown-item"
                    style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2, cursor: 'default' }}
                  >
                    <div className="row row-gap-2">
                      <span
                        className="chart-legend-dot"
                        style={{
                          background:
                            n.tone === 'danger'
                              ? 'var(--danger)'
                              : n.tone === 'warning'
                                ? 'var(--warning)'
                                : 'var(--primary)',
                        }}
                      />
                      <span className="font-semibold text-sm tamil-text">{n.title}</span>
                    </div>
                    <span className="text-sm" style={{ color: 'var(--text-muted)', paddingLeft: 17 }}>
                      {n.desc}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            )}

            {/* Language toggle always visible next to FinancePro AI, Notifications, and Profile */}
            <div className="fp-pill-rail fp-pill-rail--sm lang-toggle topbar-lang whitespace-nowrap shrink-0" data-lang={isTamil(lang) ? 'ta' : 'en'} role="group" aria-label={trText(lang, 'ui.language')}>
              <span className="lang-toggle-indicator" aria-hidden="true" />
              <button
                type="button"
                className={`fp-pill-rail-item lang-btn whitespace-nowrap shrink-0 ${lang === 'en' ? 'active' : ''}`}
                onClick={() => setLang('en')}
                aria-label={trText(lang, 'ui.switch_to_english')}
                aria-pressed={lang === 'en'}
              >
                EN
              </button>
              <button
                type="button"
                className={`fp-pill-rail-item lang-btn tamil-text whitespace-nowrap shrink-0 ${isTamil(lang) ? 'active' : ''}`}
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

          {/* Profile menu */}
          <DropdownMenu open={profileOpen} onOpenChange={setProfileOpen}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="profile-chip topbar-profile"
                aria-label={trText(lang, 'ui.account_menu')}
                aria-haspopup="true"
                aria-expanded={profileOpen}
                title={user.name}
              >
                <Avatar name={user.name} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              className="dropdown-menu dropdown-menu--profile"
              align="end"
              sideOffset={8}
              collisionPadding={16}
              avoidCollisions
            >
                <DropdownMenuLabel className="dropdown-header">{trText(lang, 'ui.account')}</DropdownMenuLabel>
                <DropdownMenuItem className="dropdown-item" style={{ cursor: 'default', flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
                  <span className="font-semibold text-md">{user.name}</span>
                  <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{user.email || ''}</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="dropdown-divider" />
                <DropdownMenuItem className="dropdown-item" style={{ cursor: 'default' }}>
                  <span style={{ color: 'var(--text-muted)' }}>{trText(lang, 'ui.role')}</span>
                  <span className="grow" />
                  <span className="pill-meta pill-meta-primary">{user.role}</span>
                </DropdownMenuItem>
                {operatingMode !== 'solo' && user.branch_name && (
                  <DropdownMenuItem className="dropdown-item" style={{ cursor: 'default' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{trText(lang, 'ui.branch')}</span>
                    <span className="grow" />
                    <span className="pill-meta">{user.branch_name}</span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem className="dropdown-item" style={{ cursor: 'default' }}>
                  <span style={{ color: 'var(--text-muted)' }}>{trText(lang, 'ui.scope')}</span>
                  <span className="grow" />
                  <span className="pill-meta" style={{ textTransform: 'uppercase' }}>{recordScope}</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="dropdown-divider" />
                <div className="profile-lang-row">
                  <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{trText(lang, 'ui.language')}</span>
                  <div className="fp-pill-rail fp-pill-rail--sm lang-toggle" role="group" aria-label={trText(lang, 'ui.language')}>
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
                      தமிழ்
                    </button>
                  </div>
                </div>
                <div className="menu-label">{trText(lang, 'ui.theme')}</div>
                <div className="fp-pill-rail fp-pill-rail--sm theme-segmented" role="group" aria-label={trText(lang, 'ui.theme_selection')}>
                  <button
                    type="button"
                    className={`fp-pill-rail-item theme-seg-btn ${theme === 'light' ? 'active' : ''}`}
                    onClick={() => setTheme('light')}
                  >
                    <Sun size={13} />
                    <span>{trText(lang, 'ui.light')}</span>
                  </button>
                  <button
                    type="button"
                    className={`fp-pill-rail-item theme-seg-btn ${theme === 'dark' ? 'active' : ''}`}
                    onClick={() => setTheme('dark')}
                  >
                    <Moon size={13} />
                    <span>{trText(lang, 'ui.dark')}</span>
                  </button>
                  <button
                    type="button"
                    className={`fp-pill-rail-item theme-seg-btn ${theme === 'system' ? 'active' : ''}`}
                    onClick={() => setTheme('system')}
                  >
                    <Monitor size={13} />
                    <span>{trText(lang, 'ui.system_2')}</span>
                  </button>
                </div>
                {can('settings', 'view') && (
                  <>
                    <DropdownMenuSeparator className="dropdown-divider" />
                    <DropdownMenuItem
                      className="dropdown-item"
                      onClick={() => setActiveTab('settings')}
                    >
                      <Settings size={14} />
                      {trText(lang, 'ui.account_settings')}
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuSeparator className="dropdown-divider" />
                <DropdownMenuItem className="dropdown-item" onClick={handleSignOut} style={{ color: 'var(--danger)' }}>
                  <LogOut size={18} />
                  {t.actions.signOut}
                </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
          </>
        )}
      </header>

      {/* Floating Desktop Sidebar / Tablet Drawer (never below 768px) */}
      <aside
        ref={sidebarRef}
        id="app-sidebar"
        className={`sidebar ${sidebarOpen ? 'open' : ''} ${isDesktopCollapsed ? 'collapsed' : ''}`}
        inert={isMobile && !sidebarOpen ? '' : undefined}
        aria-hidden={isMobile && !sidebarOpen ? 'true' : undefined}
      >
        <div className="sidebar-header-row">
          {!isDesktopCollapsed && groupedNav.core.length > 0 && (
            <span className="nav-group-label tamil-text" title={primarySectionLabel}>
              {primarySectionLabel}
            </span>
          )}
          {isMobile && !isSmallMobile ? (
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={() => setSidebarOpen(false)}
              aria-label={trText(lang, 'ui.close')}
            >
              <X size={18} />
            </button>
          ) : (
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={toggleSidebarCollapsed}
              onMouseEnter={(e) => showSidebarTooltip(e, toggleLabel)}
              onMouseLeave={hideSidebarTooltip}
              onFocus={(e) => showSidebarTooltip(e, toggleLabel)}
              onBlur={hideSidebarTooltip}
              aria-label={toggleLabel}
              aria-expanded={!sidebarCollapsed}
              aria-controls="app-sidebar"
              title={toggleLabel}
            >
              <PanelLeft size={17} />
            </button>
          )}
        </div>

        <nav className="sidebar-nav" aria-label={trText(lang, 'ui.primary_navigation')}>
          {groupedNav.core.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                onMouseEnter={(e) => showSidebarTooltip(e, item.label)}
                onMouseLeave={hideSidebarTooltip}
                onFocus={(e) => showSidebarTooltip(e, item.label)}
                onBlur={hideSidebarTooltip}
                aria-label={item.label}
                aria-current={activeTab === item.id ? 'page' : undefined}
              >
                <span className="nav-item-left relative">
                  <span className="nav-item-icon"><Icon size={20} strokeWidth={1.7} /></span>
                  <span className="nav-item-label tamil-text">{item.label}</span>
                </span>
                {item.badge && <span className="nav-badge">{item.badge}</span>}
              </button>
            );
          })}

          {groupedNav.ops.length > 0 && (
            <div className="nav-section">
              {isDesktopCollapsed ? (
                <div className="nav-section-divider" aria-hidden="true" />
              ) : (
                <div className="nav-group-label tamil-text" title={secondarySectionLabel}>
                  {secondarySectionLabel}
                </div>
              )}
              {groupedNav.ops.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                    onClick={() => {
                      setActiveTab(item.id);
                      setSidebarOpen(false);
                    }}
                    onMouseEnter={(e) => showSidebarTooltip(e, item.label)}
                    onMouseLeave={hideSidebarTooltip}
                    onFocus={(e) => showSidebarTooltip(e, item.label)}
                    onBlur={hideSidebarTooltip}
                    aria-label={item.label}
                    aria-current={activeTab === item.id ? 'page' : undefined}
                  >
                    <span className="nav-item-left relative">
                      <span className="nav-item-icon"><Icon size={20} strokeWidth={1.7} /></span>
                      <span className="nav-item-label tamil-text">{item.label}</span>
                    </span>
                    {item.badge && <span className="nav-badge">{item.badge}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        <div className="sidebar-footer">
          <div
            className="sidebar-footer-avatar"
            onMouseEnter={(e) => showSidebarTooltip(e, user.name)}
            onMouseLeave={hideSidebarTooltip}
          >
            <Avatar name={user.name} />
          </div>
          {!isDesktopCollapsed && (
            <>
              <div className="sidebar-user-info" title={`${user.name}${roleSubtitle ? ` · ${roleSubtitle}` : ''}`}>
                <div className="sidebar-user-name tamil-text">
                  {effectiveRole === 'super_admin' ? trText(lang, 'ui.platform_super_admin') : user.name}
                </div>
                <div className="sidebar-user-meta tamil-text">{roleSubtitle}</div>
              </div>
              <button
                type="button"
                className="icon-btn sidebar-signout-icon-btn"
                onClick={handleSignOut}
                aria-label={t.actions.signOut}
                title={t.actions.signOut}
              >
                <LogOut size={18} />
              </button>
            </>
          )}
        </div>
      </aside>

      <AnimatePresence>
        {isDesktopCollapsed && sidebarTooltip && (
          <motion.div
            key={sidebarTooltip.label}
            role="tooltip"
            className="sidebar-collapsed-tooltip tamil-text"
            style={{ top: sidebarTooltip.top, left: sidebarTooltip.left }}
            initial={reducedMotion ? { opacity: 1, y: '-50%' } : { opacity: 0, x: -4, y: '-50%' }}
            animate={{ opacity: 1, x: 0, y: '-50%' }}
            exit={reducedMotion ? { opacity: 1, y: '-50%' } : { opacity: 0, x: -4, y: '-50%' }}
            transition={motionTransition(reducedMotion, TWEEN.popover)}
          >
            {sidebarTooltip.label}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className={`main-area ${isDesktopCollapsed ? 'sidebar-collapsed' : ''} ${activeTab === 'dashboard' ? 'dashboard-shell' : ''}`}>

        <main ref={workspaceRef} className={`workspace ${activeTab === 'dashboard' ? 'workspace-dashboard' : ''} ${activeTab === 'loans' ? 'workspace-loans' : ''}`}>
          {supportNotice && !isManagingTenant && (
            <div
              className="alert alert-danger row row-between row-gap-2"
              role="alert"
              style={{ marginBottom: 14 }}
            >
              <div className="row row-gap-2">
                <ShieldAlert size={16} />
                <span>{supportNotice}</span>
              </div>
              <Button type="button" className="btn btn-xs btn-secondary" onClick={clearSupportNotice} aria-label={trText(lang, 'ui.close')}>
                <X size={13} />
              </Button>
            </div>
          )}
          {isManagingTenant && (
            <div
              className="row row-between row-wrap row-gap-2"
              style={{
                padding: '8px 14px',
                marginBottom: 14,
                borderRadius: 'var(--radius)',
                background: 'var(--primary-tint)',
                border: '1px solid var(--border)',
              }}
            >
              <div className="row row-gap-2 text-sm row-wrap">
                <Building2 size={15} style={{ color: 'var(--primary)' }} />
                <strong style={{ color: 'var(--accent-highlight)' }}>
                  {trText(lang, 'ui.support_access_label')}: {activeManagedOrg.name} (
                  {activeManagedOrg.scope === 'full_support'
                    ? (trText(lang, 'ui.full_support'))
                    : (trText(lang, 'ui.read_only'))}
                  )
                  {supportRemainingSec !== null && (
                    <>
                      {' • '}
                      {trText(lang, 'ui.expires_in')}{' '}
                      <span className="tabular">
                        {String(Math.floor(supportRemainingSec / 60)).padStart(2, '0')}:
                        {String(supportRemainingSec % 60).padStart(2, '0')}
                      </span>
                    </>
                  )}
                </strong>
              </div>
              <Button
                type="button"
                className="btn btn-xs btn-secondary"
                onClick={async () => {
                  await exitManagedOrg();
                  setActiveTab('organizations');
                }}
              >
                {trText(lang, 'ui.revoke_exit')}
              </Button>
            </div>
          )}
          {isSmallMobile && !isMobileDrillDown && effectiveRole !== 'customer' && (
            <div className="mobile-expanded-subheader">
              <button
                type="button"
                className="mobile-search-card"
                onClick={() => mobileSearchTriggerRef.current?.click()}
                aria-label={trText(lang, 'ui.search')}
              >
                <SearchSolidIcon size={18} aria-hidden="true" />
                <span className="mobile-search-card-text tamil-text">{trText(lang, 'ui.search_placeholder')}</span>
              </button>
            </div>
          )}
          {activeTab === 'dashboard' && (
            <RequirePermission module="dashboard" action="view" lang={lang}>
              <DashboardView
                data={dashboardData}
                lang={lang}
                onNavigate={setActiveTab}
                onOpenQuickReminder={handleOpenQuickReminder}
                onOpenCreateLoan={() => setShowCreateLoan(true)}
                onOpenRecordPayment={() => handleOpenRecordPayment(null)}
                onOpenAddCustomer={() => setShowAddCustomer(true)}
                onOpenLoan={(loanId) => {
                  setLoanJumpId(loanId);
                  setActiveTab('loans');
                }}
              />
            </RequirePermission>
          )}
          {activeTab === 'loans' && (
            <RequirePermission module="loans" action="view" lang={lang}>
              <LoansView
                lang={lang}
                refreshKey={refreshKey}
                onOpenCreateLoan={(prefillArg) => {
                  setModalLoanPrefill(prefillArg && typeof prefillArg === 'object' ? prefillArg : null);
                  setShowCreateLoan(true);
                }}
                onOpenRecordPayment={handleOpenRecordPayment}
                onOpenQuickReminder={handleOpenQuickReminder}
                searchQuery={mobileSearch}
                onSearchQueryChange={setMobileSearch}
                jumpLoanId={loanJumpId}
                mobileDetailOpen={loanDetailMobile}
                onMobileDetailOpenChange={setLoanDetailMobile}
                createLoanPrefill={pendingLoanPrefill}
                onConsumeLoanPrefill={() => setPendingLoanPrefill(null)}
              />
            </RequirePermission>
          )}
          {activeTab === 'customers' && (
            <RequirePermission module="customers" action="view" lang={lang}>
              <CustomersView
                lang={lang}
                refreshKey={refreshKey}
                onOpenAddCustomer={() => setShowAddCustomer(true)}
                searchQuery={mobileSearch}
                onSearchQueryChange={setMobileSearch}
              />
            </RequirePermission>
          )}
          {activeTab === 'payments' && (
            <RequirePermission module="payments" action="view" lang={lang}>
              <PaymentsView
                lang={lang}
                refreshKey={refreshKey}
                onOpenRecordPayment={() => handleOpenRecordPayment(null)}
                onDataChanged={triggerRefresh}
                searchQuery={mobileSearch}
              />
            </RequirePermission>
          )}
          {activeTab === 'cashbook' && (
            <RequirePermission module="payments" action="view" lang={lang}>
              <CashbookView
                lang={lang}
                refreshKey={refreshKey}
                onDataChanged={triggerRefresh}
                openHandoverTrigger={openHandoverTick}
              />
            </RequirePermission>
          )}
          {activeTab === 'communications' && (
            <RequirePermission module="communications" action="view" lang={lang}>
              <CommHubView
                lang={lang}
                preselectedLoanId={commLoanId}
                preselectedTone={commTone}
                refreshKey={refreshKey}
                onDataChanged={triggerRefresh}
              />
            </RequirePermission>
          )}
          {activeTab === 'calculator' && (
            <RequirePermission module="loans" action="view" checkModule={false} lang={lang}>
              <CalculatorView lang={lang} />
            </RequirePermission>
          )}
          {activeTab === 'reports' && (
            <RequirePermission module="reports" action="view" lang={lang}>
              <ReportsView lang={lang} refreshKey={refreshKey} exportRequest={reportExportReq} />
            </RequirePermission>
          )}
          {activeTab === 'loan_requests' && (
            <RequirePermission module="loans" action="view" checkModule={false} lang={lang}>
              <LoanRequestsView
                lang={lang}
                onCreateLoanFromRequest={(prefill) => {
                  setPendingLoanPrefill(prefill);
                  setActiveTab('loans');
                }}
              />
            </RequirePermission>
          )}
          {activeTab === 'platform_dashboard' && effectiveRole === 'super_admin' && !isManagingTenant && (
            <PlatformDashboardView
              lang={lang}
              onNavigateOrganizations={() => setActiveTab('organizations')}
              onOpenCreateOrganization={() => {
                setOpenCreateOrgTick((n) => n + 1);
                setActiveTab('organizations');
              }}
            />
          )}
          {activeTab === 'organizations' && effectiveRole === 'super_admin' && !isManagingTenant && (
            <OrganizationsView
              lang={lang}
              openCreateTrigger={openCreateOrgTick}
              onEnterWorkspace={() => setActiveTab('dashboard')}
            />
          )}
          {activeTab === 'branches' && (
            <RequirePermission module="settings" action="view" checkModule={false} lang={lang}>
              <WorkspaceSettingsView lang={lang} section="branches" onBack={() => setActiveTab(navRole === 'super_admin' ? 'platform_dashboard' : 'dashboard')} />
            </RequirePermission>
          )}
          {activeTab === 'audit' && (
            <RequirePermission module="audit" action="view" checkModule={effectiveRole !== 'super_admin'} lang={lang}>
              <AuditLogsView lang={lang} />
            </RequirePermission>
          )}
          {activeTab === 'settings' && (
            effectiveRole === 'super_admin' && !isManagingTenant ? (
              <PlatformSystemSettingsView lang={lang} dbEngine={dbEngine} />
            ) : (
              <RequirePermission module="settings" action="view" lang={lang}>
                <WorkspaceSettingsView lang={lang} section="settings" onBack={() => setActiveTab(navRole === 'super_admin' ? 'platform_dashboard' : 'dashboard')} />
              </RequirePermission>
            )
          )}
        </main>
      </div>

      {showAddCustomer && can('customers', 'create') && (
        <AddCustomerModal
          lang={lang}
          onClose={() => setShowAddCustomer(false)}
          onCreated={triggerRefresh}
        />
      )}

      {showCreateLoan && can('loans', 'create') && (
        <CreateLoanModal
          lang={lang}
          prefill={modalLoanPrefill}
          onClose={() => {
            setShowCreateLoan(false);
            setModalLoanPrefill(null);
          }}
          onCreated={triggerRefresh}
        />
      )}

      {showRecordPayment && can('payments', 'create') && (
        <RecordPaymentModal
          lang={lang}
          preselectedLoanId={paymentModalLoanId}
          onClose={() => setShowRecordPayment(false)}
          onRecorded={triggerRefresh}
        />
      )}

      {/* Mobile bottom navigation (<768px): first four visible items + More */}
      {navItems.length > 0 && (
        <nav className={`mobile-bottom-nav${keyboardOpen ? ' is-keyboard-open' : ''}`} aria-label={trText(lang, 'ui.primary_navigation')}>
          {bottomNavSlots.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const shortKey = item.id === 'dashboard'
              ? 'ui.nav_dashboard_short'
              : item.id === 'customers'
                ? 'ui.nav_customers_short'
                : item.id === 'loans'
                  ? 'ui.nav_loans_short'
                  : item.id === 'payments'
                    ? 'ui.nav_payments_short'
                    : null;
            const shortLabel = shortKey ? trText(lang, shortKey) : item.label;
            const badgeText = formatBadgeCount(item.badge);
            return (
              <button
                key={`bn-${item.id}`}
                type="button"
                className={`mobile-bottom-nav-item ${active ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                aria-label={item.label}
                title={item.label}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={24} strokeWidth={1.8} aria-hidden="true" />
                <span className="tamil-text mobile-bottom-nav-label">{shortLabel}</span>
                {badgeText && <span className="mobile-bottom-nav-badge">{badgeText}</span>}
              </button>
            );
          })}
          {showMoreSlot && (
            <button
              type="button"
              ref={moreButtonRef}
              className={`mobile-bottom-nav-item ${moreSheetOpen || moreItems.some((m) => m.id === activeTab) ? 'active' : ''}`}
              onClick={() => setMoreSheetOpen((o) => !o)}
              aria-label={trText(lang, 'ui.nav_more')}
              aria-haspopup="dialog"
              aria-expanded={moreSheetOpen}
            >
              <MoreHorizontal size={24} strokeWidth={2} aria-hidden="true" />
              <span className="tamil-text mobile-bottom-nav-label">{trText(lang, 'ui.nav_more')}</span>
            </button>
          )}
        </nav>
      )}

      {/* Mobile "More" Bottom Sheet: remaining items under sidebar section labels */}
      {showMoreSlot && moreSheetOpen && (
        <FpSheet
          open={moreSheetOpen}
          onOpenChange={handleMoreOpenChange}
          title={trText(lang, 'ui.nav_more')}
        >
            <div className="more-sheet-handle" aria-hidden="true" />
            <div className="more-sheet-header">
              <span className="more-sheet-title tamil-text">{trText(lang, 'ui.nav_more')}</span>
              <button
                type="button"
                ref={moreCloseRef}
                className="btn btn-secondary btn-sm btn-icon"
                onClick={() => handleMoreOpenChange(false)}
                aria-label={trText(lang, 'ui.close')}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="more-sheet-list">
              {moreGroups.map((group) => (
                <div key={group.label} className="more-sheet-group">
                  <div className="more-sheet-group-label tamil-text" aria-hidden="true">{group.label}</div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    const badgeText = formatBadgeCount(item.badge);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`more-sheet-item ${active ? 'active' : ''}`}
                        onClick={() => {
                          setActiveTab(item.id);
                          handleMoreOpenChange(false);
                        }}
                        aria-current={active ? 'page' : undefined}
                      >
                        <Icon size={24} strokeWidth={1.8} aria-hidden="true" />
                        <span className="tamil-text grow text-left">{item.label}</span>
                        {badgeText && <span className="nav-badge">{badgeText}</span>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
        </FpSheet>
      )}

      {/* Mobile account bottom sheet: name/role, language, theme, settings, logout */}
      {accountSheetOpen && (
        <FpSheet
          open={accountSheetOpen}
          onOpenChange={handleAccountOpenChange}
          title={trText(lang, 'ui.account')}
        >
          <div className="mobile-account-panel">
            <div className="more-sheet-header">
              <div className="mobile-account-user">
                <span className="font-semibold text-md tamil-text">{user.name}</span>
                <span className="text-sm tamil-text" style={{ color: 'var(--text-muted)' }}>
                  {roleSubtitle}{user.email ? ` · ${user.email}` : ''}
                </span>
              </div>
              <button
                type="button"
                ref={accountCloseRef}
                className="btn btn-secondary btn-sm btn-icon"
                onClick={() => handleAccountOpenChange(false)}
                aria-label={trText(lang, 'ui.close')}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="mobile-account-row">
              <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{trText(lang, 'ui.role')}</span>
              <span className="pill-meta pill-meta-primary">{user.role}</span>
            </div>
            {operatingMode !== 'solo' && user.branch_name && (
              <div className="mobile-account-row">
                <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{trText(lang, 'ui.branch')}</span>
                <span className="pill-meta">{user.branch_name}</span>
              </div>
            )}
            <div className="mobile-account-row">
              <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{trText(lang, 'ui.scope')}</span>
              <span className="pill-meta" style={{ textTransform: 'uppercase' }}>{recordScope}</span>
            </div>
            <div className="mobile-account-row">
              <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{trText(lang, 'ui.language')}</span>
              <div className="fp-pill-rail fp-pill-rail--sm lang-toggle" role="group" aria-label={trText(lang, 'ui.language')}>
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
                  தமிழ்
                </button>
              </div>
            </div>
            <div className="mobile-account-row mobile-account-row--theme">
              <span className="text-sm" style={{ color: 'var(--text-muted)' }}>{trText(lang, 'ui.theme')}</span>
              <div className="fp-pill-rail fp-pill-rail--sm theme-segmented" role="group" aria-label={trText(lang, 'ui.theme_selection')}>
                <button
                  type="button"
                  className={`fp-pill-rail-item theme-seg-btn ${theme === 'light' ? 'active' : ''}`}
                  onClick={() => setTheme('light')}
                  aria-pressed={theme === 'light'}
                >
                  <Sun size={13} />
                  <span>{trText(lang, 'ui.light')}</span>
                </button>
                <button
                  type="button"
                  className={`fp-pill-rail-item theme-seg-btn ${theme === 'dark' ? 'active' : ''}`}
                  onClick={() => setTheme('dark')}
                  aria-pressed={theme === 'dark'}
                >
                  <Moon size={13} />
                  <span>{trText(lang, 'ui.dark')}</span>
                </button>
                <button
                  type="button"
                  className={`fp-pill-rail-item theme-seg-btn ${theme === 'system' ? 'active' : ''}`}
                  onClick={() => setTheme('system')}
                  aria-pressed={theme === 'system'}
                >
                  <Monitor size={13} />
                  <span>{trText(lang, 'ui.system_2')}</span>
                </button>
              </div>
            </div>
            {can('settings', 'view') && (
              <button
                type="button"
                className="more-sheet-item mobile-account-settings"
                onClick={() => { handleAccountOpenChange(false); setActiveTab('settings'); }}
              >
                <Settings size={20} aria-hidden="true" />
                <span className="tamil-text grow text-left">{trText(lang, 'ui.account_settings')}</span>
              </button>
            )}
            <button
              type="button"
              className="more-sheet-item mobile-account-logout"
              onClick={handleSignOut}
              style={{ color: 'var(--danger)' }}
            >
              <LogOut size={20} aria-hidden="true" />
              <span className="grow text-left">{t.actions.signOut}</span>
            </button>
          </div>
        </FpSheet>
      )}

      {/* Mobile Context-Aware Floating Action Button (FAB) */}
      {fabConfig && (
        <div className="mobile-fab-wrap" ref={fabRef}>
          {fabConfig.mode === 'menu' && fabOpen && (
            <div className="fab-menu" role="menu">
              <div className="dropdown-header">{trText(lang, 'ui.quick_action')}</div>
              {fabConfig.actions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.id}
                    type="button"
                    className="dropdown-item"
                    onClick={act.onClick}
                  >
                    <Icon size={15} strokeWidth={1.7} />
                    {act.label}
                  </button>
                );
              })}
            </div>
          )}
          <button
            type="button"
            className={`fab-btn ${fabConfig.mode === 'menu' && fabOpen ? 'open' : ''}`}
            onClick={() => {
              if (fabConfig.mode === 'direct') {
                fabConfig.onClick();
              } else {
                setFabOpen((o) => !o);
              }
            }}
            aria-label={fabConfig.mode === 'direct' ? fabConfig.label : trText(lang, 'ui.quick_action')}
            title={fabConfig.mode === 'direct' ? fabConfig.label : trText(lang, 'ui.quick_action')}
            aria-expanded={fabConfig.mode === 'menu' ? fabOpen : undefined}
          >
            {fabConfig.mode === 'menu' && fabOpen ? (
              <X size={22} strokeWidth={2} />
            ) : (
              <Plus size={22} strokeWidth={2.2} />
            )}
          </button>
        </div>
      )}
      <FinanceProChatbot
        role={['business_owner', 'super_admin', 'platform_super_admin'].includes(user?.role) ? 'owner' : 'staff'}
        lang={lang}
      />
    </div>
    </>
  );
}
