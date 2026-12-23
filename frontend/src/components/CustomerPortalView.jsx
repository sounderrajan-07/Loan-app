import React, { useState, useEffect } from 'react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import {
  LogOut,
  ShieldCheck,
  ShieldAlert,
  Lock,
  CalendarClock,
  FileSpreadsheet,
  Receipt,
  AlertTriangle,
  User,
  Menu,
} from './icons';
import { ThemeToggle } from '../context/ThemeContext';
import { fetchWithTimeout } from '../api/client';
import { translations, formatINR, formatLoanType, formatPaymentMode, trText, trFormat, isTamil } from '../i18n/translations';
import { navigate } from '../lib/router';
import FinanceProLogo from './FinanceProLogo';

function formatDueDate(value) {
  if (!value) return '—';
  const raw = String(value).slice(0, 10);
  const date = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function daysUntil(value) {
  if (!value) return null;
  const due = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((due.getTime() - today) / 86400000);
}
import { Money, EmptyState, Skeleton } from './ui/primitives';
import { useModalA11y } from './ModalA11y';

export default function CustomerPortalView({
  session,
  lang,
  setLang,
  onUpdateSession,
  onSignOut,
}) {
  const t = translations[lang] || translations.en;
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const [portalData, setPortalData] = useState(null);
  const [loading, setLoading] = useState(!session?.mustChangePassword);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('loans'); // 'loans' | 'payments' | 'profile'
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(max-width: 768px)').matches : false));
  useModalA11y(lang);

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

  async function fetchPortalData(token = session?.token) {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetchWithTimeout('/api/portal/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'PASSWORD_CHANGE_REQUIRED') {
          onUpdateSession({ ...session, mustChangePassword: true });
          return;
        }
        throw new Error(data.error || trText(lang, 'ui.failed_to_load_portal'));
      }
      setPortalData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (session?.token && !session?.mustChangePassword) {
      fetchPortalData(session.token);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.token, session?.mustChangePassword]);

  useEffect(() => {
    document.documentElement.lang = isTamil(lang) ? 'ta' : 'en';
  }, [lang]);

  async function handleChangePassword(e) {
    e.preventDefault();
    setPwError('');
    if (newPassword.length < 8) {
      setPwError(
        trText(lang, 'ui.new_password_must_be_at_least_8_characters')
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError(trText(lang, 'ui.passwords_do_not_match'));
      return;
    }
    setSavingPw(true);
    try {
      const res = await fetchWithTimeout('/api/customer-auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || trText(lang, 'ui.failed_to_update_password'));
      const nextSession = { ...session, token: data.token, mustChangePassword: false };
      onUpdateSession(nextSession);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwError(err.message);
    } finally {
      setSavingPw(false);
    }
  }

  const orgName = portalData?.organization?.name || session?.organization?.name || trText(lang, 'ui.customer_portal');
  const cust = portalData?.customer || session?.customer;
  const summary = portalData?.summary || {
    principal_outstanding: 0,
    interest_outstanding: 0,
    total_outstanding: 0,
    active_loans: 0,
  };
  const kycStatus = cust?.kyc_status || 'pending';

  if (session?.mustChangePassword) {
    return (
      <div style={{ minHeight: '100dvh', background: 'var(--bg-main)', padding: '24px 16px' }}>
        <div style={{ maxWidth: 420, margin: '48px auto' }}>
          <Card className="shadow-none card">
            <div className="row row-between" style={{ marginBottom: 14 }}>
              <div className="row row-gap-2">
                <FinanceProLogo variant="badge" size={30} />
                <strong className="text-md">{orgName}</strong>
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
                <label className="form-label" htmlFor="cp-confirm-password">{trText(lang, 'ui.confirm_new_password')}</label>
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
              <Button type="submit" className="btn btn-primary btn-block" disabled={savingPw}>
                {savingPw
                  ? (trText(lang, 'ui.updating'))
                  : (trText(lang, 'ui.save_password_continue'))}
              </Button>
            </form>
          </Card>
        </div>
      </div>
    );
  }

  const portalNavItems = [
    { id: 'loans', label: trText(lang, 'ui.my_loans'), icon: FileSpreadsheet },
    { id: 'payments', label: trText(lang, 'ui.payment_history_receipts'), icon: Receipt },
    { id: 'profile', label: trText(lang, 'ui.my_profile_kyc'), icon: User },
  ];

  const activeNavLabel = portalNavItems.find((n) => n.id === tab)?.label || portalNavItems[0]?.label || '';

  return (
    <div className="app-shell portal-shell">
      {sidebarOpen && <button type="button" className="sidebar-backdrop" aria-label={trText(lang, 'ui.close')} onClick={() => setSidebarOpen(false)} />}

      {/* Customer Portal Sidebar */}
      <aside id="portal-sidebar" className={`sidebar ${sidebarOpen ? 'open' : ''}`} inert={isMobile && !sidebarOpen ? '' : undefined} aria-hidden={isMobile && !sidebarOpen ? 'true' : undefined}>
        <div className="sidebar-brand">
          <div className="brand-lockup">
            <div className="brand-mark">
              <FinanceProLogo variant="full" size={32} />
            </div>
            <div className="brand-text">
              <div className="brand-sub tamil-text">{orgName}</div>
            </div>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label={trText(lang, 'ui.customer_portal')}>
          <div className="nav-group-label">
            {trText(lang, 'ui.portal_menu')}
          </div>
          {portalNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${tab === item.id ? 'active' : ''}`}
                onClick={() => {
                  setTab(item.id);
                  setSidebarOpen(false);
                }}
              >
                <span className="nav-item-left">
                  <Icon size={16} strokeWidth={1.7} />
                  <span className="tamil-text">{item.label}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-name">{cust?.full_name || trText(lang, 'ui.customer_fallback')}</div>
          <div className="sidebar-user-meta">
            {cust?.full_name} • {cust?.phone}
          </div>
          <Button type="button" className="btn btn-sm btn-secondary btn-block" onClick={onSignOut}>
            <LogOut size={14} />
            {trText(lang, 'ui.sign_out')}
          </Button>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: 2 }}>
            {trText(lang, 'ui.powered_by_atriowings_technologies')}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-area">
        <header className="topbar">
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
            <FinanceProLogo variant="full" size={28} className="mobile-header-logo portal-logo-full" />
            <FinanceProLogo variant="badge" size={30} className="mobile-header-logo portal-logo-badge" />
            <div className="topbar-title tamil-text">{activeNavLabel}</div>
          </div>
          <div className="topbar-right">
            <div className="topbar-utility-group">
              <ThemeToggle lang={lang} className="topbar-control" />
              <div className="fp-pill-rail fp-pill-rail--sm lang-toggle topbar-lang">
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
            </div>
          </div>
        </header>

        <main className="workspace stack stack-gap-4">
          {error && (
            <div className="alert alert-danger row row-between row-gap-2" role="alert">
              <div className="row row-gap-2">
                <AlertTriangle size={16} />
                <span>{error}</span>
              </div>
              <Button type="button" className="btn btn-xs btn-secondary" onClick={() => fetchPortalData(session?.token)}>
                {trText(lang, 'ui.retry')}
              </Button>
            </div>
          )}

          {loading ? (
            <div className="stack stack-gap-3" aria-busy="true">
              <Skeleton height={90} radius={16} />
              <Skeleton height={220} radius={16} />
            </div>
          ) : (
            <>
              {/* Summary KPI Tiles */}
              <div className="grid-12">
                <div className="col-4 stat-tile">
                  <span className="stat-tile-label">{trText(lang, 'ui.total_outstanding')}</span>
                  <Money amount={summary.total_outstanding} tone="outstanding" className="stat-tile-value" />
                </div>
                <div className="col-4 stat-tile">
                  <span className="stat-tile-label">{trText(lang, 'ui.principal_outstanding')}</span>
                  <Money amount={summary.principal_outstanding} tone="outstanding" className="stat-tile-value" />
                </div>
                <div className="col-4 stat-tile">
                  <span className="stat-tile-label">{trText(lang, 'ui.active_loans')}</span>
                  <span className="stat-tile-value">{summary.active_loans}</span>
                </div>
              </div>

              {tab === 'loans' && (
                <div className="stack stack-gap-4">
                  {(() => {
                    const nextLoan = [...(portalData?.loans || [])]
                      .filter((l) => l.next_due_date)
                      .sort((a, b) => String(a.next_due_date).localeCompare(String(b.next_due_date)))[0];
                    if (!nextLoan) return null;
                    const days = daysUntil(nextLoan.next_due_date);
                    return (
                      <Card className="shadow-none card portal-next-emi">
                        <div className="row row-between row-wrap row-gap-2">
                          <div>
                            <div className="text-sm text-muted tamil-text">{trText(lang, 'ui.next_emi')}</div>
                            <div className="portal-next-emi-amount tabular">{formatINR(nextLoan.emi_amount)}</div>
                            <div className="text-sm tamil-text" style={{ marginTop: 4 }}>
                              {formatDueDate(nextLoan.next_due_date)}
                              {days !== null && days >= 0 ? ` • ${trFormat(lang, 'ui.days_left', { days })}` : ''}
                            </div>
                          </div>
                          <span className={`badge badge-dot badge-${nextLoan.status}`}>{t.status[nextLoan.status] || nextLoan.status}</span>
                        </div>
                        <button type="button" className="btn btn-primary btn-block tamil-text" style={{ marginTop: 12 }} onClick={() => navigate('/contact')}>
                          {trText(lang, 'ui.pay_at_branch')}
                        </button>
                      </Card>
                    );
                  })()}
                  {(portalData?.loans || []).length === 0 ? (
                    <Card className="shadow-none card">
                      <EmptyState icon={FileSpreadsheet} title={trText(lang, 'ui.no_loans_found')} />
                    </Card>
                  ) : (
                    portalData.loans.map((l) => (
                      <Card key={l.id} className="shadow-none card">
                        <div className="row row-between row-wrap row-gap-2" style={{ marginBottom: 10 }}>
                          <div>
                            <div className="cell-strong text-md">{l.loan_number}</div>
                            <div className="cell-sub">{formatLoanType(l.loan_type, lang)} • {l.interest_rate}%</div>
                          </div>
                          <span className={`badge badge-dot badge-${l.status}`}>{t.status[l.status] || l.status}</span>
                        </div>
                        <div className="grid-12">
                          <div className="col-4">
                            <div className="text-xs muted">{trText(lang, 'ui.principal_2')}</div>
                            <div className="font-semibold tabular">{formatINR(l.principal_amount)}</div>
                          </div>
                          <div className="col-4">
                            <div className="text-xs muted">{trText(lang, 'ui.emi_amount')}</div>
                            <div className="font-semibold tabular">{formatINR(l.emi_amount)}</div>
                          </div>
                          <div className="col-4">
                            <div className="text-xs muted">{trText(lang, 'ui.next_due_date')}</div>
                            <div className="font-semibold tabular row portal-due-row">
                              <CalendarClock size={13} />
                              <span>{l.next_due_date ? formatDueDate(l.next_due_date) : '—'}</span>
                            </div>
                          </div>
                        </div>
                      </Card>
                    ))
                  )}

                  {(portalData?.schedule || []).length > 0 && (
                    <Card className="shadow-none card card-flush">
                      <div className="card-header" style={{ padding: '14px 18px', marginBottom: 0 }}>
                        <h3 className="card-title">{trText(lang, 'ui.repayment_schedule')}</h3>
                      </div>
                      <div className="table-wrap" tabIndex={0} role="region" aria-label={trText(lang, 'ui.table_scroll_region')}>
                        <table className="table">
                          <thead>
                            <tr>
                              <th>{trText(lang, 'ui.loan_number_short')}</th>
                              <th>#</th>
                              <th>{trText(lang, 'ui.due_date')}</th>
                              <th className="num-right">{trText(lang, 'ui.total_due')}</th>
                              <th>{trText(lang, 'ui.status')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {portalData.schedule.map((row) => (
                              <tr key={row.id}>
                                <td className="cell-strong">{row.loan_number}</td>
                                <td className="tabular">{row.installment_no}</td>
                                <td className="tabular">{formatDueDate(row.due_date)}</td>
                                <td className="num-right font-semibold">{formatINR(row.total_due)}</td>
                                <td><span className={`badge badge-dot badge-${row.status}`}>{t.status[row.status] || row.status}</span></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </Card>
                  )}
                </div>
              )}

              {tab === 'payments' && (
                <Card className="shadow-none card card-flush">
                  <div className="table-wrap desktop-only" tabIndex={0} role="region" aria-label={trText(lang, 'ui.table_scroll_region')}>
                    {(portalData?.payments || []).length === 0 ? (
                      <EmptyState icon={Receipt} title={trText(lang, 'ui.no_payment_receipts_yet')} />
                    ) : (
                      <table className="table">
                        <thead>
                          <tr>
                            <th>{trText(lang, 'ui.receipt')}</th>
                            <th>{trText(lang, 'ui.loan_number_short')}</th>
                            <th>{trText(lang, 'ui.date')}</th>
                            <th>{trText(lang, 'ui.mode')}</th>
                            <th className="num-right">{trText(lang, 'ui.amount')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {portalData.payments.map((p) => (
                            <tr key={p.id}>
                              <td className="cell-strong">{p.receipt_number}</td>
                              <td>{p.loan_number}</td>
                              <td className="tabular">{String(p.payment_date).slice(0, 10)}</td>
                              <td><span className="chip">{formatPaymentMode(p.payment_mode, lang)}</span></td>
                              <td className="num-right">
                                <Money amount={p.amount} tone="received" className="font-semibold" />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>

                  {/* Mobile payment cards */}
                  <div className="card-list">
                    {(portalData?.payments || []).length === 0 ? (
                      <EmptyState icon={Receipt} title={trText(lang, 'ui.no_payment_receipts_yet')} />
                    ) : (
                      portalData.payments.map((p) => (
                        <div key={p.id} className="audit-mobile-card">
                          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                            <span className="cell-strong tabular">{p.receipt_number}</span>
                            <Money amount={p.amount} tone="received" decimals className="cell-strong" />
                          </div>
                          <div className="cell-sub tabular">{p.loan_number} • {String(p.payment_date).slice(0, 10)}</div>
                          <div style={{ marginTop: 6 }}>
                            <span className="chip">{formatPaymentMode(p.payment_mode, lang)}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </Card>
              )}

              {tab === 'profile' && (
                <Card className="shadow-none card">
                  <div className="row row-between row-wrap row-gap-3 mb-4">
                    <div>
                      <h2 className="card-title tamil-text">{cust?.full_name}</h2>
                      <div className="text-sm muted tamil-text">
                        {cust?.tamil_name ? `${cust.tamil_name} • ` : ''}
                        {cust?.customer_code}
                      </div>
                    </div>
                    {kycStatus === 'verified' ? (
                      <Badge className="badge badge-paid">
                        <ShieldCheck size={13} /> {trText(lang, 'ui.kyc_verified')}
                      </Badge>
                    ) : kycStatus === 'rejected' ? (
                      <Badge className="badge badge-overdue">
                        <ShieldAlert size={13} /> {trText(lang, 'ui.kyc_rejected')}
                      </Badge>
                    ) : (
                      <Badge className="badge badge-warning">
                        <ShieldAlert size={13} /> {trText(lang, 'ui.kyc_pending')}
                      </Badge>
                    )}
                  </div>
                  <div className="grid-12 gap-3">
                    <div className="col-6">
                      <div className="text-xs muted">{trText(lang, 'ui.mobile_number')}</div>
                      <div className="font-semibold tabular">{cust?.phone}</div>
                    </div>
                    <div className="col-6">
                      <div className="text-xs muted">{trText(lang, 'ui.city')}</div>
                      <div className="font-semibold">{cust?.city || '—'}</div>
                    </div>
                    <div className="col-6">
                      <div className="text-xs muted">{trText(lang, 'ui.kyc_document')}</div>
                      <div className="font-semibold">{cust?.kyc_type || '—'}</div>
                    </div>
                    <div className="col-6">
                      <div className="text-xs muted">{trText(lang, 'ui.address')}</div>
                      <div className="font-semibold">{cust?.address || '—'}</div>
                    </div>
                  </div>
                </Card>
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile bottom nav — the sidebar drawer has no visible trigger on small screens */}
      <nav className="mobile-bottom-nav portal-bottom-nav" aria-label={trText(lang, 'ui.customer_portal')}>
        {portalNavItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-bottom-nav-item ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
              aria-current={tab === item.id ? 'page' : undefined}
            >
              <Icon size={20} strokeWidth={1.7} />
              <span className="tamil-text">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
