import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { SPRING, TWEEN, motionTransition, useReducedMotion } from './lib/motion';
import { Button } from './components/ui/button';
import { FpSheet } from './components/ui/fp-sheet';
import CommandPalette from './components/CommandPalette';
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
  Menu,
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
} from './components/icons';
import { Bell as BellIcon, Search as SearchIcon, ArrowLeft as ArrowLeftIcon } from 'lucide-react';
import { apiFetch } from './api/client';
import { translations, trText, trFormat, isTamil, BRAND } from './i18n/translations';
import { useWorkspace, RequirePermission } from './context/WorkspaceContext';
import { ThemeToggle, useTheme } from './context/ThemeContext';
import AuthScreen from './components/AuthScreen';
import FinanceProLogo from './components/FinanceProLogo';
import CustomerPortalView from './components/CustomerPortalView';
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
  audit: Shield,
  settings: Settings,
};

const ROLE_NAV_ALLOWLIST = {
  super_admin: ['platform_dashboard', 'organizations', 'audit', 'settings'],
  business_owner: ['dashboard', 'customers', 'loans', 'payments', 'cashbook', 'calculator', 'communications', 'reports', 'branches', 'audit', 'settings'],
  branch_manager: ['dashboard', 'customers', 'loans', 'payments', 'cashbook', 'calculator', 'communications', 'reports', 'branches'],
  loan_officer: ['dashboard', 'customers', 'loans', 'calculator'],
  collection_agent: ['dashboard', 'customers', 'loans', 'payments', 'cashbook', 'communications'],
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
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('financepro_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [sidebarTooltip, setSidebarTooltip] = useState(null);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [topbarScrolled, setTopbarScrolled] = useState(false);
  const [mobileSearch, setMobileSearch] = useState('');
  const [quickResults, setQuickResults] = useState(null);
  const [loanDetailMobile, setLoanDetailMobile] = useState(false);
  const [loanJumpId, setLoanJumpId] = useState(null);
  const skipSearchResetRef = useRef(false);
  const workspaceRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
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
    const onScroll = () => {
      const y = workspaceRef.current ? workspaceRef.current.scrollTop : 0;
      const next = y > 8;
      setTopbarScrolled((prev) => (prev === next ? prev : next));
    };
    const el = workspaceRef.current;
    onScroll();
    el?.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el?.removeEventListener('scroll', onScroll);
    };
  }, [activeTab, user?.id]);

  // Lock background scroll and close the drawer on Escape (mobile navigation).
  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKeyDown(e) {
      if (e.key === 'Escape') setSidebarOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [sidebarOpen]);

  // Mobile header search: reset per tab (unless a quick-result jump set it),
  // and clear the loan-detail back state when leaving Loans.
  useEffect(() => {
    if (skipSearchResetRef.current) {
      skipSearchResetRef.current = false;
    } else {
      setMobileSearch('');
    }
    setQuickResults(null);
    if (activeTab !== 'loans') setLoanDetailMobile(false);
  }, [activeTab]);

  const SEARCHABLE_TABS = ['loans', 'customers', 'payments'];
  useEffect(() => {
    if (SEARCHABLE_TABS.includes(activeTab)) {
      setQuickResults(null);
      return undefined;
    }
    const q = mobileSearch.trim();
    if (q.length < 2) {
      setQuickResults(null);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const enc = encodeURIComponent(q);
        const [loanData, customerData] = await Promise.all([
          apiFetch(`/loans?search=${enc}`).catch(() => []),
          apiFetch(`/customers?search=${enc}`).catch(() => []),
        ]);
        if (!cancelled) {
          setQuickResults({
            loans: Array.isArray(loanData) ? loanData.slice(0, 5) : [],
            customers: Array.isArray(customerData) ? customerData.slice(0, 5) : [],
          });
        }
      } catch {
        if (!cancelled) setQuickResults(null);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mobileSearch, activeTab]);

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
    const mq = window.matchMedia('(max-width: 768px)');
    const onChange = (e) => setIsMobile(e.matches);
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else mq.removeListener(onChange);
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
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(max-width: 768px)').matches : false));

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
    const coreIds = new Set(['dashboard', 'customers', 'loans', 'payments', 'cashbook', 'communications', 'calculator']);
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

  if (checkingAuth) {
    return (
      <div className="app-shell">
        <aside className="sidebar" aria-hidden="true">
          <div className="sidebar-brand">
            <div className="brand-lockup">
              <div className="brand-mark">
                <FinanceProLogo variant="full" size={32} />
              </div>
            </div>
          </div>
          <nav className="sidebar-nav">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="nav-item" style={{ pointerEvents: 'none' }}>
                <Skeleton width="78%" height={16} radius={6} />
              </div>
            ))}
          </nav>
        </aside>
        <div className="main-area dashboard-shell">
          <header className="topbar">
            <div className="topbar-left">
              <Skeleton width={140} height={20} radius={6} />
            </div>
            <div className="topbar-right">
              <Skeleton width={110} height={30} radius={999} />
            </div>
          </header>
          <main className="workspace workspace-dashboard">
            <DashboardView data={null} lang={lang} />
          </main>
        </div>
      </div>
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
    return <PublicLayout lang={lang} setLang={setLang}><LegalPage lang={lang} docKey={LEGAL_ROUTES[routePath]} /></PublicLayout>;
  }
  if (routePath === '/faq') {
    return <PublicLayout lang={lang} setLang={setLang}><FaqPage lang={lang} /></PublicLayout>;
  }
  if (routePath === '/contact') {
    return <PublicLayout lang={lang} setLang={setLang}><ContactPage lang={lang} /></PublicLayout>;
  }
  if (routePath === '/' && !user && !customerSession?.token) {
    return <PublicLayout lang={lang} setLang={setLang}><HomePage lang={lang} /></PublicLayout>;
  }
  if (routePath === '/calculator' && !user) {
    return <PublicLayout lang={lang} setLang={setLang}><CalculatorPage lang={lang} /></PublicLayout>;
  }
  if (routePath === '/loans' && !user) {
    return <PublicLayout lang={lang} setLang={setLang}><ProductsPage lang={lang} /></PublicLayout>;
  }
  const isKnownRoute = PUBLIC_ROUTES.has(routePath) || Boolean(LEGACY_APP_PATHS[routePath]) || routePath === '/loans';
  if (!isKnownRoute) {
    return <PublicLayout lang={lang} setLang={setLang}><NotFoundPage lang={lang} /></PublicLayout>;
  }

  if (customerSession?.token) {
    return (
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
      />
    );
  }

  const isDesktopCollapsed = !isMobile && sidebarCollapsed;
  const showSidebarTooltip = (e, label) => {
    if (!isDesktopCollapsed || !label) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setSidebarTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 10,
    });
  };
  const hideSidebarTooltip = () => {
    if (sidebarTooltip) setSidebarTooltip(null);
  };
  const toggleLabel = sidebarCollapsed
    ? trText(lang, 'ui.expand_sidebar')
    : trText(lang, 'ui.collapse_sidebar');

  return (
    <div className="app-shell">
      <Toaster />
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        lang={lang}
        navItems={navItems.map((item) => ({
          id: item.id,
          label: item.label,
          icon: item.icon,
          onSelect: () => { setActiveTab(item.id); setSidebarOpen(false); },
        }))}
        quickActions={[
          ...(fabConfig?.mode === 'menu' ? fabConfig.actions : []),
          ...(fabConfig?.mode === 'direct' && fabConfig.label ? [{ id: 'fab-direct', label: fabConfig.label, icon: fabConfig.icon, onClick: fabConfig.onClick }] : []),
        ]}
      />
      {sidebarOpen && <button type="button" className="sidebar-backdrop" aria-label={trText(lang, 'ui.close')} onClick={() => setSidebarOpen(false)} />}

      {/* Sidebar */}
      <aside
        id="app-sidebar"
        className={`sidebar ${sidebarOpen ? 'open' : ''} ${isDesktopCollapsed ? 'collapsed' : ''}`}
        inert={isMobile && !sidebarOpen ? '' : undefined}
        aria-hidden={isMobile && !sidebarOpen ? 'true' : undefined}
      >
        <div className="sidebar-brand">
          <div className="brand-lockup">
            <div className="brand-mark">
              {isDesktopCollapsed ? (
                <FinanceProLogo variant="badge" size={32} />
              ) : (
                <FinanceProLogo variant="full" size={32} />
              )}
            </div>
            <div className="brand-text">
              {effectiveRole === 'auditor' && (
                <span className="pill-meta" style={{ fontSize: 9, padding: '1px 6px' }}>
                  {trText(lang, 'ui.read_only')}
                </span>
              )}
              <div className="brand-sub tamil-text">
                {navRole === 'super_admin'
                  ? `${trText(lang, 'ui.platform_console')} • ${BRAND.company}`
                  : (organization?.name || t.brandSub)}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn hide-mobile"
            onClick={toggleSidebarCollapsed}
            aria-label={toggleLabel}
            aria-expanded={!sidebarCollapsed}
            title={toggleLabel}
          >
            <PanelLeft size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label={trText(lang, 'ui.primary_navigation')}>
          <div className="nav-group-label">
            {navRole === 'super_admin'
              ? (trText(lang, 'ui.platform'))
              : navRole === 'auditor'
                ? (trText(lang, 'ui.audit_view'))
                : operatingMode === 'solo'
                  ? (trText(lang, 'ui.lending'))
                  : (trText(lang, 'ui.operations'))}
          </div>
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
                  <Icon size={18} strokeWidth={1.7} />
                  <span className="tamil-text">{item.label}</span>
                </span>
                {item.badge && <span className="nav-badge">{item.badge}</span>}
              </button>
            );
          })}

          {groupedNav.ops.length > 0 && (
            <>
              <div className="nav-group-label mt-2">
                {operatingMode === 'solo'
                  ? trText(lang, 'ui.system')
                  : trText(lang, 'ui.governance')}
              </div>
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
                      <Icon size={18} strokeWidth={1.7} />
                      <span className="tamil-text">{item.label}</span>
                    </span>
                    {item.badge && <span className="nav-badge">{item.badge}</span>}
                  </button>
                );
              })}
            </>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-info">
            {effectiveRole !== 'super_admin' && (
              <div className="sidebar-footer-row">
                <span className="pill-meta pill-meta-primary" style={{ fontSize: 10 }}>
                  {trText(lang, MODE_LABEL_KEYS[operatingMode] || 'ui.mode_medium_business')}
                </span>
              </div>
            )}
            {effectiveRole === 'super_admin' ? (
              <>
                <div className="sidebar-user-name">{trText(lang, 'ui.platform_super_admin')}</div>
                <div className="sidebar-user-meta">{BRAND.company}</div>
              </>
            ) : (
              <>
                <div className="sidebar-user-name">{user.name}</div>
                <div className="sidebar-user-meta">
                  {effectiveRole === 'business_owner'
                    ? trText(lang, 'ui.business_owner_role')
                    : effectiveRole === 'auditor'
                      ? trText(lang, 'ui.internal_auditor_role')
                      : (user.branch_name || user.role || '')}
                </div>
              </>
            )}
          </div>
          <Button
            type="button"
            className="btn btn-sm btn-secondary btn-block sidebar-signout-btn"
            onClick={handleSignOut}
            onMouseEnter={(e) => showSidebarTooltip(e, t.actions.signOut)}
            onMouseLeave={hideSidebarTooltip}
            onFocus={(e) => showSidebarTooltip(e, t.actions.signOut)}
            onBlur={hideSidebarTooltip}
            aria-label={t.actions.signOut}
          >
            <LogOut size={18} />
            <span className="sidebar-footer-label">{t.actions.signOut}</span>
          </Button>
          <div className="sidebar-footer-powered" style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: 2 }}>
            {trText(lang, 'ui.powered_by_atriowings_technologies')}
          </div>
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
        <motion.header animate={{ scale: topbarScrolled && !reducedMotion ? 0.995 : 1 }} transition={motionTransition(reducedMotion, TWEEN.fast)} className={`topbar${topbarScrolled ? ' topbar--scrolled' : ''}`}>
          <div className="topbar-left">
            <button
              className="mobile-menu-btn"
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              aria-label={trText(lang, 'ui.toggle_navigation')}
              aria-expanded={sidebarOpen}
              aria-controls="app-sidebar"
            >
              <Menu size={19} strokeWidth={1.8} />
            </button>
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
              <FinanceProLogo variant="full" size={28} className="mobile-header-logo" />
            )}
            <div key={activeTab} className="topbar-title tamil-text">{activeNavLabel}</div>
            <form
              role="search"
              className="topbar-search-desktop"
              onSubmit={(e) => e.preventDefault()}
            >
              <SearchIcon size={16} className="topbar-search-icon" aria-hidden="true" />
              <input
                type="search"
                inputMode="search"
                className="topbar-search-input"
                value={mobileSearch}
                onChange={(e) => setMobileSearch(e.target.value)}
                placeholder={trText(lang, 'ui.search_placeholder')}
                aria-label={trText(lang, 'ui.search')}
              />
              {quickResults && (quickResults.loans.length > 0 || quickResults.customers.length > 0) && (
                <div className="topbar-search-results" role="listbox" aria-label={trText(lang, 'ui.search')}>
                  {quickResults.loans.map((l) => (
                    <button
                      key={`dloan-${l.id}`}
                      type="button"
                      className="mobile-search-result"
                      onClick={() => {
                        skipSearchResetRef.current = true;
                        setMobileSearch(l.loan_number);
                        setActiveTab('loans');
                        setQuickResults(null);
                      }}
                    >
                      <span className="mobile-search-result-title tabular">{l.loan_number}</span>
                      <span className="mobile-search-result-sub tamil-text">{l.customer_name || ''}</span>
                    </button>
                  ))}
                  {quickResults.customers.map((c) => (
                    <button
                      key={`dcust-${c.id}`}
                      type="button"
                      className="mobile-search-result"
                      onClick={() => {
                        skipSearchResetRef.current = true;
                        setMobileSearch(c.full_name);
                        setActiveTab('customers');
                        setQuickResults(null);
                      }}
                    >
                      <span className="mobile-search-result-title tamil-text">{c.full_name}</span>
                      <span className="mobile-search-result-sub tabular">{c.phone || ''}</span>
                    </button>
                  ))}
                </div>
              )}
            </form>
          </div>

          <div className="topbar-right">
            {effectiveRole === 'auditor' && (
              <span className="pill-meta hide-mobile" style={{ fontSize: 11 }}>
                <Shield size={12} />
                {trText(lang, 'ui.read_only_audit_mode')}
              </span>
            )}
            <div className="topbar-utility-group">
              {/* Notifications */}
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

              {/* Desktop Theme toggle (hidden on mobile; inside Profile menu) */}
              <ThemeToggle lang={lang} className="hide-mobile topbar-control" />

              {/* Language toggle (EN | த on mobile, EN | தமிழ் on desktop) */}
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

          {/* Mobile search pill (Row 2, < 768px only) */}
          <div className="mobile-search-row">
            <form role="search" onSubmit={(e) => e.preventDefault()} className="mobile-search-form">
              <SearchIcon size={18} className="mobile-search-icon" aria-hidden="true" />
              <input
                type="search"
                inputMode="search"
                className="mobile-search-input"
                value={mobileSearch}
                onChange={(e) => setMobileSearch(e.target.value)}
                placeholder={trText(lang, 'ui.search_placeholder')}
                aria-label={trText(lang, 'ui.search')}
              />
            </form>
            {quickResults && (quickResults.loans.length > 0 || quickResults.customers.length > 0) && (
              <div className="mobile-search-results" role="listbox" aria-label={trText(lang, 'ui.search')}>
                {quickResults.loans.map((l) => (
                  <button
                    key={`loan-${l.id}`}
                    type="button"
                    className="mobile-search-result"
                    onClick={() => {
                      skipSearchResetRef.current = true;
                      setMobileSearch(l.loan_number);
                      setActiveTab('loans');
                      setQuickResults(null);
                    }}
                  >
                    <span className="mobile-search-result-title tabular">{l.loan_number}</span>
                    <span className="mobile-search-result-sub tamil-text">{l.customer_name || ''}</span>
                  </button>
                ))}
                {quickResults.customers.map((c) => (
                  <button
                    key={`cust-${c.id}`}
                    type="button"
                    className="mobile-search-result"
                    onClick={() => {
                      skipSearchResetRef.current = true;
                      setMobileSearch(c.full_name);
                      setActiveTab('customers');
                      setQuickResults(null);
                    }}
                  >
                    <span className="mobile-search-result-title tamil-text">{c.full_name}</span>
                    <span className="mobile-search-result-sub tabular">{c.phone || ''}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </motion.header>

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
                onOpenCreateLoan={() => setShowCreateLoan(true)}
                onOpenRecordPayment={handleOpenRecordPayment}
                onOpenQuickReminder={handleOpenQuickReminder}
                searchQuery={mobileSearch}
                onSearchQueryChange={setMobileSearch}
                jumpLoanId={loanJumpId}
                mobileDetailOpen={loanDetailMobile}
                onMobileDetailOpenChange={setLoanDetailMobile}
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
              <WorkspaceSettingsView lang={lang} section="branches" />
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
                <WorkspaceSettingsView lang={lang} section="settings" />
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
          onClose={() => setShowCreateLoan(false)}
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

      {/* Mobile bottom navigation: primary tabs + More opens the sidebar drawer */}
      {navItems.length > 0 && (
        <nav className="mobile-bottom-nav" aria-label={trText(lang, 'ui.primary_navigation')}>
          {navItems.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={`bn-${item.id}`}
                type="button"
                className={`mobile-bottom-nav-item ${active ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                <span className="tamil-text">{item.label}</span>
                {item.badge && <span className="mobile-bottom-nav-badge">{item.badge}</span>}
              </button>
            );
          })}
          {navItems.length > 4 && (
            <button
              type="button"
              className={`mobile-bottom-nav-item ${moreSheetOpen || navItems.slice(4).some((m) => m.id === activeTab) ? 'active' : ''}`}
              onClick={() => setMoreSheetOpen((o) => !o)}
              aria-label={trText(lang, 'ui.nav_more')}
              aria-expanded={moreSheetOpen}
            >
              <Menu size={18} strokeWidth={1.8} aria-hidden="true" />
              <span className="tamil-text">{trText(lang, 'ui.nav_more')}</span>
            </button>
          )}
        </nav>
      )}

      {/* Mobile "More" Bottom Sheet (only items not in bottom nav) */}
      {navItems.length > 4 && moreSheetOpen && (
        <FpSheet
          open={moreSheetOpen}
          onOpenChange={setMoreSheetOpen}
          title={trText(lang, 'ui.nav_more')}
        >
            <div className="more-sheet-handle" aria-hidden="true" />
            <div className="more-sheet-header">
              <span className="more-sheet-title tamil-text">{trText(lang, 'ui.nav_more')}</span>
              <Button
                type="button"
                className="btn btn-secondary btn-sm btn-icon"
                onClick={() => setMoreSheetOpen(false)}
                aria-label={trText(lang, 'ui.close')}
              >
                <X size={16} aria-hidden="true" />
              </Button>
            </div>
            <div className="more-sheet-list">
              {navItems.slice(4).map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`more-sheet-item ${active ? 'active' : ''}`}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMoreSheetOpen(false);
                    }}
                    aria-current={active ? 'page' : undefined}
                  >
                    <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                    <span className="tamil-text grow text-left">{item.label}</span>
                    {item.badge && <span className="nav-badge">{item.badge}</span>}
                  </button>
                );
              })}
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
    </div>
  );
}
