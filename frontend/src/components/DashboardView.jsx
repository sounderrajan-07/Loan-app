import React, { useMemo, useState, useEffect } from 'react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import {
  IndianRupee,
  AlertTriangle,
  CheckCircle2,
  CalendarClock,
  MessageSquare,
  ArrowUpRight,
  TrendingUp,
  Activity,
  UserPlus,
  ClipboardCheck,
  ShieldAlert,
  Plus,
} from './icons';
import { apiFetch } from '../api/client';
import { formatINR, formatCompactINR, formatPaymentMode, translations, trText, trFormat, isTamil } from '../i18n/translations';
import { useWorkspace } from '../context/WorkspaceContext';
import { INR, Money, Skeleton, SkeletonLoadingLabel, EmptyState, Stagger, StaggerItem } from './ui/primitives';
import { DonutChart } from './ui/charts';
import { motion } from 'motion/react';
import { PieChart, MoreHorizontal, ChevronUp, ChevronDown } from 'lucide-react';
import { DUR, EASE, useReducedMotion } from '../lib/motion';
import DailyBriefingCard from './ai/DailyBriefingCard';
import OwnerAuditCard from './ai/OwnerAuditCard';
import MobileAdminDashboard from './MobileAdminDashboard';

function hourIsBefore(hour, limit) {
  return hour < limit;
}

function hourIsAtOrAfter(hour, start) {
  return hour >= start;
}

export default function DashboardView({
  data,
  lang,
  onOpenQuickReminder,
  onNavigate,
  onOpenRecordPayment,
  onOpenCreateLoan,
  onOpenAddCustomer,
  onOpenLoan,
}) {
  const reducedMotion = useReducedMotion();
  const { can, user, organization, approvalLimit } = useWorkspace();
  const t = translations[lang];
  const roleSlug = user?.role || '';
  const isAgent = roleSlug === 'collection_agent';
  const isOfficer = roleSlug === 'loan_officer';
  const isManager = roleSlug === 'branch_manager';
  const isAuditor = roleSlug === 'auditor';

  const pendingApplicationsCount = Number(data?.kpis?.pending_applications_count || 0);
  const pendingKycCount = Number(data?.kpis?.pending_kyc_count || 0);

  const greetingText = useMemo(() => {
    const hour = new Date().getHours();
    const displayName =
      user?.name || user?.role || organization?.name || (trText(lang, 'ui.user'));
    if (hourIsAtOrAfter(hour, 0) && hourIsBefore(hour, 5)) {
      return trFormat(lang, 'ui.borrower_hello_greeting', { name: displayName });
    }
    if (hourIsAtOrAfter(hour, 5) && hourIsBefore(hour, 12)) {
      return trFormat(lang, 'ui.good_morning_greeting', { name: displayName });
    }
    if (hourIsAtOrAfter(hour, 12) && hourIsBefore(hour, 17)) {
      return trFormat(lang, 'ui.good_afternoon_greeting', { name: displayName });
    }
    return trFormat(lang, 'ui.good_evening_greeting', { name: displayName });
  }, [lang, user, organization]);

  // Collections by day over the last 7 days from /api/dashboard/summary.
  const weekBars = useMemo(() => {
    const serverDays = Array.isArray(data?.last_7_days_collections) ? data.last_7_days_collections : null;
    let days;
    if (serverDays && serverDays.length > 0) {
      const todayKey = serverDays[serverDays.length - 1].date;
      days = serverDays.map((entry) => {
        const [y, m, d] = String(entry.date).split('-').map(Number);
        const date = new Date(y, (m || 1) - 1, d || 1);
        return {
          date,
          key: entry.date,
          label: new Intl.DateTimeFormat(isTamil(lang) ? 'ta-IN' : 'en-US', { weekday: 'short' }).format(date),
          total: Number(entry.amount || 0),
          isFuture: false,
          isToday: entry.date === todayKey,
        };
      });
    } else {
      const dayKey = (d) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const source = (data?.recent_payments || []).filter((p) => p.status !== 'reversed');
      const anchor = new Date();
      anchor.setHours(0, 0, 0, 0);
      const anchorKey = dayKey(anchor);
      const start = new Date(anchor);
      start.setDate(anchor.getDate() - 6);
      const totals = new Map();
      source.forEach((p) => {
        const key = String(p.payment_date || '').slice(0, 10);
        totals.set(key, (totals.get(key) || 0) + Number(p.amount || 0));
      });
      days = Array.from({ length: 7 }, (_, i) => {
        const date = new Date(start);
        date.setDate(start.getDate() + i);
        return {
          date,
          key: dayKey(date),
          label: new Intl.DateTimeFormat(isTamil(lang) ? 'ta-IN' : 'en-US', { weekday: 'short' }).format(date),
          total: totals.get(dayKey(date)) || 0,
          isFuture: false,
          isToday: dayKey(date) === anchorKey,
        };
      });
    }
    const collected = days.filter((d) => d.total > 0);
    const maxCollected = Math.max(0, ...collected.map((d) => d.total));
    const scaleMax = Math.max(maxCollected, 1);
    return days.map((d) => ({
      ...d,
      heightPct: d.total > 0 ? Math.max(14, (d.total / scaleMax) * 100) : 14,
      isPeak: d.total === maxCollected && maxCollected > 0,
    }));
  }, [data, lang]);

  const [overdueExpanded, setOverdueExpanded] = useState(false);
  const [promisesExpanded, setPromisesExpanded] = useState(false);
  const [routeStripExpanded, setRouteStripExpanded] = useState(false);

  const pendingPromises = useMemo(() => {
    const list = (data?.pending_promises || []).filter((p) => p.status === 'pending');
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return [...list].sort((a, b) => {
      const aToday = String(a.promised_date || '').slice(0, 10) === todayKey ? 0 : 1;
      const bToday = String(b.promised_date || '').slice(0, 10) === todayKey ? 0 : 1;
      return aToday - bToday;
    });
  }, [data]);

  const topPromise = pendingPromises[0] || null;
  const visiblePromises = promisesExpanded ? pendingPromises : pendingPromises.slice(0, 3);

  const overdueDues = useMemo(
    () => (data?.upcoming_dues || []).filter((d) => d.status === 'overdue'),
    [data]
  );
  const visibleOverdueDues = overdueExpanded ? overdueDues : overdueDues.slice(0, 3);

  if (!data) {
    /* Skeleton matches real layout dimensions; avoid broken half-sentences
       while loading by showing a clean full-line skeleton bar for the greeting. */
    return (
      <div className="grid-12" aria-busy="true">
        <SkeletonLoadingLabel lang={lang} />
        <div className="col-12 page-header" style={{ minHeight: 44 }}>
          <div className="stack stack-gap-2" aria-hidden="true">
            <Skeleton width={220} height={28} radius={8} />
            <Skeleton width={170} height={14} radius={6} />
          </div>
          <div className="page-actions desktop-only flex flex-wrap items-center gap-3" aria-hidden="true">
            <Skeleton width={150} height={44} radius={10} />
            <Skeleton width={170} height={44} radius={10} />
            <Skeleton width={160} height={44} radius={10} />
          </div>
        </div>
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} className="shadow-none col-3 card kpi-card dashboard-skel-kpi" style={{ minHeight: 150 }} aria-hidden="true">
            <Skeleton width="55%" height={12} />
            <Skeleton width="75%" height={28} />
            <div className="kpi-bar-track"><Skeleton width="100%" height={4} radius={999} /></div>
            <Skeleton width="65%" height={12} />
          </Card>
        ))}
        <Card className="shadow-none col-8 card dashboard-skel-chart" style={{ minHeight: 300 }} aria-hidden="true">
          <Skeleton width="45%" height={18} />
          <Skeleton width="100%" height={260} radius={10} className="dashboard-skel-chart-body" />
        </Card>
        <Card className="shadow-none col-4 card dashboard-skel-chart" style={{ minHeight: 300 }} aria-hidden="true">
          <Skeleton width="55%" height={18} />
          <Skeleton width="100%" height={260} radius={10} className="dashboard-skel-chart-body" />
        </Card>
        <Card className="shadow-none col-8 card dashboard-skel-list" style={{ minHeight: 260 }} aria-hidden="true">
          <Skeleton width="40%" height={18} />
          {[1, 2, 3, 4, 5].map((r) => (
            <Skeleton key={r} width="100%" height={40} radius={8} className={r > 3 ? 'dashboard-skel-list-extra' : ''} />
          ))}
        </Card>
        <Card className="shadow-none col-4 card dashboard-skel-list" style={{ minHeight: 260 }} aria-hidden="true">
          <Skeleton width="55%" height={18} />
          {[1, 2, 3, 4, 5].map((r) => (
            <Skeleton key={r} width="100%" height={40} radius={8} className={r > 3 ? 'dashboard-skel-list-extra' : ''} />
          ))}
        </Card>
      </div>
    );
  }

  const { kpis, upcoming_dues, recent_payments, pending_promises } = data;

  const collectedPct = kpis.total_disbursed
    ? Math.round((kpis.total_collected / kpis.total_disbursed) * 100)
    : 0;
  const overduePct = kpis.total_outstanding
    ? Math.round((kpis.overdue_amount / kpis.total_outstanding) * 100)
    : 0;
  const expectedCollections = upcoming_dues.reduce((acc, d) => acc + Number(d.total_due || 0), 0);

  // Donut: loan status mix
  const statusDonut = [
    { label: t.status.active, value: kpis.active_loans, color: 'var(--success)' },
    { label: t.status.overdue, value: kpis.overdue_loans, color: 'var(--danger)' },
    { label: t.status.closed, value: kpis.closed_loans, color: 'var(--text-muted)' },
  ].filter((d) => d.value > 0);
  const statusDonutTotal = statusDonut.reduce((sum, d) => sum + (Number(d.value) || 0), 0);
  const isOwnerForMobile = ['business_owner', 'super_admin', 'platform_super_admin'].includes(roleSlug);

  return (
    <>
    <div className="md:hidden">
      <MobileAdminDashboard
        data={data}
        lang={lang}
        user={user}
        organization={organization}
        isOwner={isOwnerForMobile}
        collectedPct={collectedPct}
        expectedCollections={expectedCollections}
        weekBars={weekBars}
        statusDonut={statusDonut}
        statusDonutTotal={statusDonutTotal}
        onNavigate={onNavigate}
      />
    </div>
    <div className="hidden md:block">
    <Stagger className="grid-12 kpi-grid">
      <div className="col-12 page-header">
        <div style={{ minWidth: 0 }}>
          <h1 className="tamil-text">{greetingText}</h1>
          <p className="page-subtitle tamil-text">
            {trText(lang, 'ui.here_s_today_s_lending_collection_overview')}
          </p>
        </div>
        {!isAuditor && (can('customers', 'create') || can('payments', 'create') || (can('loans', 'create') && !isAgent)) && (
          <div
            className="page-actions desktop-only flex flex-wrap items-center gap-3"
          >
            {can('customers', 'create') && !isAgent && (
              <Button className="btn btn-secondary dashboard-action-btn dashboard-action-outline" onClick={onOpenAddCustomer}>
                <UserPlus size={16} strokeWidth={1.8} />
                {t.actions.addCustomer}
              </Button>
            )}
            {can('payments', 'create') && (
              <button className={isAgent ? 'btn btn-primary dashboard-action-btn' : 'btn btn-secondary dashboard-action-btn dashboard-action-outline'} onClick={() => onOpenRecordPayment(null)}>
                <IndianRupee size={16} strokeWidth={1.8} />
                {t.actions.recordPayment}
              </button>
            )}
            {can('loans', 'create') && !isAgent && (
              <Button className="btn btn-primary dashboard-action-btn dashboard-action-fill" onClick={onOpenCreateLoan}>
                <Plus size={16} strokeWidth={2} />
                {isOfficer ? (trText(lang, 'ui.new_application')) : t.actions.createLoan}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Row 2: 4 KPI Cards Grid (never pushed down by banners or approval cards) */}
      <StaggerItem className="col-3">
      <Card
        className="shadow-none card kpi-card kpi-hero kpi-clickable"
        role="button"
        tabIndex={0}
        aria-label={trText(lang, 'ui.hero_kpi_action')}
        onClick={() => onNavigate('loans')}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate('loans'); } }}
      >
        <div className="kpi-head">
          <div>
            <div className="kpi-label">{trText(lang, 'ui.principal_disbursed')}</div>
            <div className="kpi-value"><INR amount={kpis.total_disbursed} /></div>
          </div>
        </div>
        <div className="kpi-foot kpi-hero-foot">
          <span className="whitespace-nowrap">{trText(lang, 'ui.principal_out')} {formatINR(kpis.principal_outstanding)}</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">{trText(lang, 'ui.interest_out')} {formatINR(kpis.interest_outstanding)}</span>
        </div>
      </Card>
      </StaggerItem>

      <StaggerItem className="col-3">
      <Card
        className="shadow-none card kpi-card kpi-standard kpi-collected kpi-clickable"
        role="button"
        tabIndex={0}
        aria-label={trText(lang, 'ui.kpi_action')}
        onClick={() => onNavigate('payments')}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate('payments'); } }}
      >
        <div className="kpi-head">
          <div>
            <div className="kpi-label">{t.kpis.totalCollected}</div>
            <div className="kpi-value">
              <Money amount={kpis.total_collected} tone="received" decimals />
            </div>
          </div>
        </div>
        <div className="kpi-bar-track">
          <motion.div
            className="kpi-bar-fill"
            style={{ width: `${Math.min(100, collectedPct)}%`, background: 'var(--money-received)', transformOrigin: 'left' }}
            initial={reducedMotion ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={reducedMotion ? { duration: 0 } : { duration: DUR.bar, ease: EASE.calm }}
          />
        </div>
        <div className="kpi-foot kpi-meta-stack">
          <span className="delta delta-up"><TrendingUp size={11} /> {collectedPct}% {trText(lang, 'ui.collected')}</span>
          <span>{kpis.closed_loans} {trText(lang, 'ui.closed')} · {kpis.active_loans} {trText(lang, 'ui.active_2')}</span>
        </div>
      </Card>
      </StaggerItem>

      <StaggerItem className="col-3">
      <Card
        className="shadow-none card kpi-card kpi-standard kpi-overdue kpi-clickable"
        role="button"
        tabIndex={0}
        aria-label={trText(lang, 'ui.kpi_action')}
        onClick={() => onNavigate('loans')}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate('loans'); } }}
      >
        <div className="kpi-head">
          <div>
            <div className="kpi-label">{t.kpis.overdueAmount}</div>
            <div className="kpi-value">
              <Money amount={kpis.overdue_amount} tone="overdue" decimals />
            </div>
          </div>
        </div>
        <div className="kpi-bar-track">
          <motion.div
            className="kpi-bar-fill"
            style={{ width: `${Math.min(100, overduePct)}%`, background: 'var(--money-overdue)', transformOrigin: 'left' }}
            initial={reducedMotion ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={reducedMotion ? { duration: 0 } : { duration: DUR.bar, ease: EASE.calm, delay: 0.08 }}
          />
        </div>
        <div className="kpi-foot tabular-nums">
          {isTamil(lang)
            ? `${kpis.overdue_loans} ${trText(lang, 'ui.accounts')} · ${kpis.overdue_installments} தவணைகள்`
            : `${kpis.overdue_loans} ${Number(kpis.overdue_loans) === 1 ? 'account' : 'accounts'} · ${kpis.overdue_installments} ${Number(kpis.overdue_installments) === 1 ? 'EMI' : 'EMIs'}`}
        </div>
      </Card>
      </StaggerItem>

      <StaggerItem className="col-3">
      <Card
        className="shadow-none card kpi-card kpi-standard kpi-expected kpi-clickable"
        role="button"
        tabIndex={0}
        aria-label={trText(lang, 'ui.kpi_action')}
        onClick={() => onNavigate('payments')}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate('payments'); } }}
      >
        <div className="kpi-head">
          <div>
            <div className="kpi-label">{trText(lang, 'ui.expected_collections')}</div>
            <div className="kpi-value"><Money amount={expectedCollections} tone="outstanding" decimals /></div>
          </div>
        </div>
        <div className="kpi-foot tabular-nums">
          {isTamil(lang)
            ? `${upcoming_dues.length} ${trText(lang, 'ui.dues')} · ${kpis.total_customers} ${t.kpis.customers}`
            : `${upcoming_dues.length} ${upcoming_dues.length === 1 ? 'due' : 'dues'} · ${kpis.total_customers} ${Number(kpis.total_customers) === 1 ? 'borrower' : 'borrowers'}`}
        </div>
      </Card>
      </StaggerItem>

      {/* Row 3: Compact Single-Line Status & AI Strip (Below KPIs, Collapsed by Default) */}
      {(() => {
        const isOwner = ['business_owner', 'super_admin', 'platform_super_admin'].includes(roleSlug);
        const overduePreview =
          Number(kpis.overdue_loans || 0) > 0
            ? `${kpis.overdue_loans} ${t.status.overdue} · ${formatINR(kpis.overdue_amount)}`
            : isTamil(lang)
              ? 'நிலுவை கடன்கள் இல்லை'
              : 'No overdue loans';
        const showOfficerStrip = isOfficer && (pendingApplicationsCount > 0 || pendingKycCount > 0);
        const isTwoCol = isOwner || isManager || isAgent || showOfficerStrip;

        return (
          <div className={`col-12 fp-ai-strip ${isTwoCol ? '' : 'fp-ai-strip--single'}`}>
            {/* Manager: Single-line Pending Branch Approvals strip (1 button only) */}
            {isManager && (
              <div className="fp-ai-accordion">
                <div className="fp-ai-accordion-head fp-ai-accordion-head--row">
                  <span className="fp-ai-accordion-left">
                    <ClipboardCheck size={15} className="fp-ai-accordion-icon" aria-hidden="true" />
                    <span className="fp-ai-accordion-title tamil-text">
                      {trText(lang, 'ui.pending_branch_approvals')}
                    </span>
                    <span className={`fp-status-strip-pill tabular ${pendingApplicationsCount > 0 ? 'fp-status-strip-pill--warning' : ''}`}>
                      {pendingApplicationsCount}
                    </span>
                    {approvalLimit > 0 && (
                      <span className="fp-ai-accordion-preview tabular hide-mobile">
                        {trText(lang, 'ui.your_approval_limit')} {formatINR(approvalLimit)}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    className="fp-status-strip-btn tamil-text"
                    onClick={() => onNavigate('loans')}
                  >
                    {trText(lang, 'ui.review_queue')} <ArrowUpRight size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* Agent: Compact collapsible Today's Route / Collections strip */}
            {isAgent && (
              <div className={`fp-ai-accordion ${routeStripExpanded ? 'is-open' : ''}`}>
                <button
                  type="button"
                  className="fp-ai-accordion-head"
                  onClick={() => setRouteStripExpanded((v) => !v)}
                  aria-expanded={routeStripExpanded}
                >
                  <span className="fp-ai-accordion-left">
                    <CalendarClock size={15} className="fp-ai-accordion-icon" aria-hidden="true" />
                    <span className="fp-ai-accordion-title tamil-text">
                      {trText(lang, 'ui.today_s_collection_route')}
                    </span>
                    <span className="fp-status-strip-pill tabular">
                      {upcoming_dues.length} {trText(lang, 'ui.accounts')}
                    </span>
                  </span>
                  <ChevronDown
                    size={16}
                    className={`fp-ai-accordion-chevron ${routeStripExpanded ? 'is-rotated' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {routeStripExpanded && (
                  <div className="fp-ai-accordion-body">
                    {upcoming_dues.length === 0 ? (
                      <div className="text-sm muted tamil-text">
                        {trText(lang, 'ui.all_assigned_collections_are_up_to_date')}
                      </div>
                    ) : (
                      <div className="stack stack-gap-2" style={{ maxHeight: 280, overflowY: 'auto' }}>
                        {upcoming_dues.slice(0, 8).map((due) => (
                          <div key={due.id} className="list-item row row-between row-wrap row-gap-2">
                            <div style={{ minWidth: 0 }}>
                              <div className="cell-strong tamil-text">{due.customer_name}</div>
                              <div className="cell-sub tabular">
                                {due.loan_number} • {due.customer_phone} • {String(due.due_date).slice(0, 10)}
                              </div>
                            </div>
                            <div className="row row-gap-2 row-wrap items-center">
                              <Money amount={due.total_due} status={due.status} className="font-bold text-sm" />
                              {can('payments', 'create') && (
                                <Button
                                  type="button"
                                  className="btn btn-xs btn-primary"
                                  onClick={() => onOpenRecordPayment(due.loan_id)}
                                >
                                  <IndianRupee size={13} />
                                  {trText(lang, 'ui.record_payment')}
                                </Button>
                              )}
                              {can('communications', 'create') && (
                                <Button
                                  type="button"
                                  className="btn btn-xs btn-secondary"
                                  onClick={() => onOpenQuickReminder(due.loan_id)}
                                >
                                  <MessageSquare size={13} />
                                  {trText(lang, 'ui.remind')}
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <DailyBriefingCard lang={lang} previewText={overduePreview} />

            {isOwner && <OwnerAuditCard lang={lang} days={7} />}

            {/* Officer: Compact Due / Follow-ups strip (only when pending items exist) */}
            {showOfficerStrip && (
              <div className="fp-ai-accordion">
                <div className="fp-ai-accordion-head fp-ai-accordion-head--row">
                  <span className="fp-ai-accordion-left">
                    <ClipboardCheck size={15} className="fp-ai-accordion-icon" aria-hidden="true" />
                    <span className="fp-ai-accordion-title tamil-text">
                      {pendingApplicationsCount > 0 ? trText(lang, 'ui.pending_applications') : trText(lang, 'ui.pending_kyc_queue')}
                    </span>
                    {pendingApplicationsCount > 0 && (
                      <span className="fp-status-strip-pill fp-status-strip-pill--warning tabular">
                        {pendingApplicationsCount}
                      </span>
                    )}
                    {pendingKycCount > 0 && (
                      <span className="fp-status-strip-pill tabular">
                        {pendingKycCount} {trText(lang, 'ui.pending_kyc')}
                      </span>
                    )}
                  </span>
                  <div className="row row-gap-2" style={{ flexShrink: 0 }}>
                    {pendingApplicationsCount > 0 && (
                      <button
                        type="button"
                        className="fp-status-strip-btn tamil-text"
                        onClick={() => onNavigate('loans')}
                      >
                        {trText(lang, 'ui.open_loans')} <ArrowUpRight size={13} aria-hidden="true" />
                      </button>
                    )}
                    {pendingKycCount > 0 && (
                      <button
                        type="button"
                        className="fp-status-strip-btn tamil-text"
                        onClick={() => onNavigate('customers')}
                      >
                        {trText(lang, 'ui.open_customers')} <ArrowUpRight size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Owner: Compact pending approvals pill strip only if > 0 */}
            {isOwner && pendingApplicationsCount > 0 && (
              <div className="fp-ai-accordion" style={{ gridColumn: '1 / -1' }}>
                <div className="fp-ai-accordion-head fp-ai-accordion-head--row">
                  <span className="fp-ai-accordion-left">
                    <ClipboardCheck size={15} className="fp-ai-accordion-icon" aria-hidden="true" />
                    <span className="fp-ai-accordion-title tamil-text">
                      {trText(lang, 'ui.pending_branch_approvals')}
                    </span>
                    <span className="fp-status-strip-pill fp-status-strip-pill--warning tabular">
                      {pendingApplicationsCount}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="fp-status-strip-btn tamil-text"
                    onClick={() => onNavigate('loans')}
                  >
                    {trText(lang, 'ui.review_queue')} <ArrowUpRight size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Collections this week */}
      <Card className="shadow-none col-8 card dashboard-collection-chart">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="card-title">
              <Activity size={18} style={{ color: 'var(--primary)' }} />
              {trText(lang, 'ui.collections_this_week')}
            </h3>
            <div className="card-subtitle">
              {trText(lang, 'ui.chart_solid_hatched')}
            </div>
          </div>
        </div>
        <div className="week-chart" role="img" aria-label={trText(lang, 'ui.collections_this_week')}>
          {weekBars.map((d, i) => (
            <div key={d.key} className="week-bar-col">
              <div className="week-bar-wrap">
                {d.isPeak && !d.isFuture && (
                  <span className="week-bar-tip tabular">{formatCompactINR(d.total)}</span>
                )}
                <motion.div
                  className={d.total > 0 ? 'week-bar week-bar-solid' : d.isFuture ? 'week-bar hatched-bar' : 'week-bar week-bar-baseline'}
                  style={{
                    height: `${Math.max(8, d.heightPct)}%`,
                    background: d.total > 0 && !d.isFuture
                      ? d.isToday
                        ? 'linear-gradient(180deg, var(--accent-highlight), var(--primary-hover))'
                        : 'linear-gradient(180deg, var(--accent-highlight), var(--primary))'
                      : undefined,
                    transformOrigin: 'bottom',
                  }}
                  initial={reducedMotion ? false : { scaleY: 0.15, opacity: 0.35 }}
                  animate={{ scaleY: 1, opacity: 1 }}
                  transition={reducedMotion ? { duration: 0 } : { duration: DUR.chart, ease: EASE.calm, delay: i * 0.045 }}
                />
              </div>
              <span className={`week-bar-day${d.isToday ? ' week-bar-day-today' : ''}`}>{d.label}</span>
            </div>
          ))}
        </div>
      </Card>

      {/* Loan status donut */}
      {statusDonutTotal > 0 && (
        <Card className="shadow-none col-4 card">
          <div className="card-header">
            <h3 className="card-title">
              <PieChart size={18} style={{ color: 'var(--primary)' }} />
              {trText(lang, 'ui.loan_status_mix')}
            </h3>
          </div>
          <div style={{ padding: '8px 0' }}>
            <DonutChart
              data={statusDonut}
              centerValue={String(statusDonutTotal)}
              centerLabel={trText(lang, 'ui.total_loans')}
              lang={lang}
              ariaLabel={trText(lang, 'ui.dash_chart_loan_status')}
            />
          </div>
        </Card>
      )}

      {/* Overdue queue */}
      <Card className="shadow-none col-8 card">
        <div className="card-header">
          <h3 className="card-title">{trText(lang, 'ui.overdue_queue_title')}</h3>
          <span className="text-xs muted tabular">
            {overdueDues.length} of {kpis.overdue_installments} EMIs
          </span>
        </div>
        {overdueDues.length === 0 ? (
          <EmptyState title={trText(lang, 'ui.overdue_empty')} />
        ) : (
          <>
            <div
              className="overdue-list"
              style={overdueExpanded ? { maxHeight: 280, overflowY: 'auto', minHeight: 0, paddingRight: 14, scrollbarGutter: 'stable' } : undefined}
            >
              {visibleOverdueDues.map((d) => {
                const name = isTamil(lang) && d.tamil_name ? d.tamil_name : d.full_name || '';
                const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join('').toUpperCase() || '?';
                const due = new Date(`${String(d.due_date).slice(0, 10)}T00:00:00`);
                const days = Math.max(0, Math.floor((new Date().setHours(0, 0, 0, 0) - due.getTime()) / 86400000));
                return (
                  <button
                    key={d.id}
                    type="button"
                    className="overdue-row"
                    onClick={() => (onOpenLoan ? onOpenLoan(d.loan_id) : onNavigate('loans'))}
                  >
                    <span className="overdue-avatar" aria-hidden="true">{initials}</span>
                    <span className="overdue-row-main">
                      <span className="overdue-row-name tamil-text">{name} · {d.loan_number}</span>
                      <span className="cell-sub">{trFormat(lang, 'ui.days_overdue_label', { days })}</span>
                    </span>
                    <span className="overdue-amount tabular">{formatINR(d.total_due)}</span>
                  </button>
                );
              })}
            </div>
            {overdueDues.length > 3 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  marginTop: 10,
                  paddingTop: 10,
                  borderTop: '1px solid var(--border)',
                }}
              >
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 px-4 py-1.5 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
                  aria-expanded={overdueExpanded}
                  onClick={() => setOverdueExpanded((v) => !v)}
                >
                  <span className="tamil-text">
                    {overdueExpanded ? trText(lang, 'ui.show_less') : (isTamil(lang) ? 'மேலும்' : 'More')}
                  </span>
                  {overdueExpanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                </button>
              </div>
            )}
          </>
        )}
      </Card>

      {/* Promise-to-Pay today */}
      <Card className="shadow-none col-4 card dashboard-promise-card">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h3 className="card-title">
            <CalendarClock size={18} style={{ color: 'var(--primary)' }} />
            {trText(lang, 'ui.promise_to_pay_today')}
          </h3>
        </div>
        {pendingPromises.length === 0 ? (
          <EmptyState title={trText(lang, 'ui.no_pending_payment_promises')} />
        ) : pendingPromises.length === 1 && topPromise ? (
          <>
            <div className="dashboard-promise-name tamil-text">
              {isTamil(lang) && topPromise.tamil_name ? topPromise.tamil_name : topPromise.full_name}
            </div>
            <div className="dashboard-promise-amount tabular">
              {formatINR(topPromise.promised_amount)}
              {String(topPromise.promised_date || '').includes('T')
                ? ` · ${String(topPromise.promised_date).slice(11, 16)}`
                : ` · ${String(topPromise.promised_date || '').slice(0, 10)}`}
            </div>
            <div className="dashboard-promise-sub tabular">
              {topPromise.loan_number}
              {(() => {
                const n = upcoming_dues.filter((d) => d.loan_id === topPromise.loan_id && d.status === 'overdue').length;
                return n > 0 ? ` · ${n} ${t.status.overdue}` : '';
              })()}
            </div>
            <div className="dashboard-call-wrap">
              {topPromise.phone ? (
                <a className="btn btn-primary dashboard-call-btn" href={`tel:${topPromise.phone}`}>
                  {trText(lang, 'ui.call_now')}
                </a>
              ) : (
                <Button
                  className="btn btn-primary dashboard-call-btn"
                  onClick={() => onOpenQuickReminder(topPromise.loan_id, 'firm')}
                >
                  {trText(lang, 'ui.call_now')}
                </Button>
              )}
            </div>
          </>
        ) : (
          <>
          <div
            className="stack stack-gap-2"
            style={{
              marginTop: 12,
              ...(promisesExpanded ? { maxHeight: 280, overflowY: 'auto', minHeight: 0, paddingRight: 14, scrollbarGutter: 'stable' } : {}),
            }}
          >
            {visiblePromises.map((p) => {
              const pName = isTamil(lang) && p.tamil_name ? p.tamil_name : p.full_name;
              const pDate = String(p.promised_date || '').includes('T')
                ? String(p.promised_date).slice(11, 16)
                : String(p.promised_date || '').slice(0, 10);
              return (
                <div key={p.id} className="list-item row row-between row-gap-2">
                  <div style={{ minWidth: 0 }}>
                    <div className="cell-strong tamil-text" style={{ overflowWrap: 'anywhere' }}>{pName}</div>
                    <div className="cell-sub tabular">{p.loan_number} · {pDate}</div>
                  </div>
                  <div className="row row-gap-2 items-center" style={{ flexShrink: 0 }}>
                    <span className="font-semibold tabular text-sm">{formatINR(p.promised_amount)}</span>
                    {p.phone ? (
                      <a className="btn btn-primary btn-xs" href={`tel:${p.phone}`}>
                        {trText(lang, 'ui.call_now')}
                      </a>
                    ) : (
                      <Button
                        type="button"
                        className="btn btn-primary btn-xs"
                        onClick={() => onOpenQuickReminder(p.loan_id, 'firm')}
                      >
                        {trText(lang, 'ui.call_now')}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {pendingPromises.length > 3 && (
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 30, height: 30 }}
                aria-expanded={promisesExpanded}
                aria-label={
                  promisesExpanded
                    ? trText(lang, 'ui.show_less')
                    : trFormat(lang, 'ui.show_more_count', { count: pendingPromises.length - 3 })
                }
                title={
                  promisesExpanded
                    ? trText(lang, 'ui.show_less')
                    : trFormat(lang, 'ui.show_more_count', { count: pendingPromises.length - 3 })
                }
                onClick={() => setPromisesExpanded((v) => !v)}
              >
                {promisesExpanded ? <ChevronUp size={15} /> : <MoreHorizontal size={15} />}
              </button>
            </div>
          )}
          </>
        )}
      </Card>
    </Stagger>
    </div>
    </>
  );
}
