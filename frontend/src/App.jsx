import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  FileSpreadsheet,
  Users,
  IndianRupee,
  MessageSquare,
  Calculator,
  BarChart3,
  Menu,
  LogOut,
  Database,
} from 'lucide-react';
import { apiFetch, getToken, setToken } from './api/client';
import { translations } from './i18n/translations';
import AuthScreen from './components/AuthScreen';
import DashboardView from './components/DashboardView';
import LoansView from './components/LoansView';
import CustomersView from './components/CustomersView';
import PaymentsView from './components/PaymentsView';
import CommHubView from './components/CommHubView';
import CalculatorView from './components/CalculatorView';
import ReportsView from './components/ReportsView';
import CreateLoanModal from './components/CreateLoanModal';
import RecordPaymentModal from './components/RecordPaymentModal';

export default function App() {
  const [user, setUser] = useState(null);
  const [dbEngine, setDbEngine] = useState('PostgreSQL');
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [lang, setLang] = useState('en');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [dashboardData, setDashboardData] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [showCreateLoan, setShowCreateLoan] = useState(false);
  const [paymentModalLoanId, setPaymentModalLoanId] = useState(null);
  const [showRecordPayment, setShowRecordPayment] = useState(false);

  const [commLoanId, setCommLoanId] = useState(null);
  const [commTone, setCommTone] = useState('polite');

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    apiFetch('/auth/me')
      .then((res) => {
        setUser(res.user);
        if (res.dbEngine) setDbEngine(res.dbEngine);
      })
      .catch(() => setToken(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  useEffect(() => {
    if (user) {
      apiFetch('/dashboard/summary').then((data) => {
        setDashboardData(data);
        if (data.dbEngine) setDbEngine(data.dbEngine);
      });
    }
  }, [user, refreshKey]);

  function triggerRefresh() {
    setRefreshKey((k) => k + 1);
  }

  function handleOpenQuickReminder(loanId, tone = 'polite') {
    setCommLoanId(loanId);
    setCommTone(tone);
    setActiveTab('communications');
    setSidebarOpen(false);
  }

  function handleOpenRecordPayment(loanId = null) {
    setPaymentModalLoanId(loanId);
    setShowRecordPayment(true);
  }

  function handleSignOut() {
    setToken(null);
    setUser(null);
  }

  if (checkingAuth) {
    return <div style={{ padding: 40, textAlign: 'center' }}>Loading FinancePro...</div>;
  }

  if (!user) {
    return (
      <AuthScreen
        lang={lang}
        setLang={setLang}
        onAuthenticated={(u, engine) => {
          setUser(u);
          if (engine) setDbEngine(engine);
        }}
      />
    );
  }

  const t = translations[lang];
  const overdueCount = dashboardData?.kpis?.overdue_loans || 0;

  const navItems = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'loans', label: t.nav.loans, icon: FileSpreadsheet, badge: overdueCount > 0 ? overdueCount : null },
    { id: 'customers', label: t.nav.customers, icon: Users },
    { id: 'payments', label: t.nav.payments, icon: IndianRupee },
    { id: 'communications', label: t.nav.communications, icon: MessageSquare },
    { id: 'calculator', label: t.nav.calculator, icon: Calculator },
    { id: 'reports', label: t.nav.reports, icon: BarChart3 },
  ];

  return (
    <div className="app-shell">
      {/* Sidebar */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">FP</div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>FinancePro</div>
            <div className="tamil-text" style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)' }}>
              {t.brandSub}
            </div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
              >
                <span className="nav-item-left">
                  <Icon size={18} />
                  <span className="tamil-text">{item.label}</span>
                </span>
                {item.badge && <span className="nav-badge">{item.badge}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <Database size={13} />
            <span style={{ fontSize: 11 }}>{dbEngine.includes('pg-mem') ? 'PostgreSQL (Embedded)' : 'PostgreSQL'}</span>
          </div>
          <div style={{ fontWeight: 600, color: '#fff' }}>{user.name}</div>
          <div style={{ fontSize: 11, marginBottom: 10 }}>{user.branch_name}</div>
          <button
            className="btn btn-sm"
            style={{ width: '100%', background: 'rgba(255,255,255,0.1)', color: '#fff', minHeight: 34 }}
            onClick={handleSignOut}
          >
            <LogOut size={14} />
            {t.actions.signOut}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu-btn" onClick={() => setSidebarOpen(!sidebarOpen)}>
              <Menu size={20} />
            </button>
            <div style={{ fontWeight: 600, fontSize: 15 }} className="tamil-text">
              {navItems.find((n) => n.id === activeTab)?.label}
            </div>
          </div>

          <div className="topbar-right">
            <div className="lang-toggle">
              <button
                className={`lang-btn ${lang === 'en' ? 'active' : ''}`}
                onClick={() => setLang('en')}
              >
                EN
              </button>
              <button
                className={`lang-btn tamil-text ${lang === 'ta' ? 'active' : ''}`}
                onClick={() => setLang('ta')}
              >
                தமிழ்
              </button>
            </div>
          </div>
        </header>

        <main className="workspace">
          {activeTab === 'dashboard' && (
            <DashboardView
              data={dashboardData}
              lang={lang}
              onNavigate={setActiveTab}
              onOpenQuickReminder={handleOpenQuickReminder}
              onOpenCreateLoan={() => setShowCreateLoan(true)}
              onOpenRecordPayment={() => handleOpenRecordPayment(null)}
            />
          )}
          {activeTab === 'loans' && (
            <LoansView
              lang={lang}
              refreshKey={refreshKey}
              onOpenCreateLoan={() => setShowCreateLoan(true)}
              onOpenRecordPayment={handleOpenRecordPayment}
              onOpenQuickReminder={handleOpenQuickReminder}
            />
          )}
          {activeTab === 'customers' && (
            <CustomersView
              lang={lang}
              refreshKey={refreshKey}
              onCustomerCreated={triggerRefresh}
            />
          )}
          {activeTab === 'payments' && (
            <PaymentsView
              lang={lang}
              refreshKey={refreshKey}
              onOpenRecordPayment={() => handleOpenRecordPayment(null)}
            />
          )}
          {activeTab === 'communications' && (
            <CommHubView
              lang={lang}
              preselectedLoanId={commLoanId}
              preselectedTone={commTone}
              refreshKey={refreshKey}
              onDataChanged={triggerRefresh}
            />
          )}
          {activeTab === 'calculator' && <CalculatorView lang={lang} />}
          {activeTab === 'reports' && <ReportsView lang={lang} />}
        </main>
      </div>

      {showCreateLoan && (
        <CreateLoanModal
          onClose={() => setShowCreateLoan(false)}
          onCreated={triggerRefresh}
        />
      )}

      {showRecordPayment && (
        <RecordPaymentModal
          preselectedLoanId={paymentModalLoanId}
          onClose={() => setShowRecordPayment(false)}
          onRecorded={triggerRefresh}
        />
      )}
    </div>
  );
}
