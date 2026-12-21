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
import { INR, Money, Skeleton, EmptyState, Stagger, StaggerItem } from './ui/primitives';
import { LineChart, DonutChart, Sparkline } from './ui/charts';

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
}) {
  const { can, user, organization, approvalLimit } = useWorkspace();
  const t = translations[lang];
  const roleSlug = user?.role || '';
  const isAgent = roleSlug === 'collection_agent';
  const isOfficer = roleSlug === 'loan_officer';
  const isManager = roleSlug === 'branch_manager';
  const isAuditor = roleSlug === 'auditor';

  const [roleLoans, setRoleLoans] = useState([]);
  const [pendingKycCustomers, setPendingKycCustomers] = useState([]);

  useEffect(() => {
    if (!isOfficer && !isManager) return;
    apiFetch('/loans')
      .then((rows) => setRoleLoans(Array.isArray(rows) ? rows : []))
      .catch(() => {});
    if (isOfficer) {
      apiFetch('/customers')
        .then((rows) =>
          setPendingKycCustomers(
            (Array.isArray(rows) ? rows : []).filter((c) => (c.kyc_status || 'pending') === 'pending')
          )
        )
        .catch(() => {});
    }
  }, [isOfficer, isManager]);

  const pendingApplications = useMemo(
    () =>
      roleLoans.filter((l) =>
        ['enquiry', 'application', 'document_collection', 'verification', 'review'].includes(
          l.pipeline_stage || l.status
        )
      ),
    [roleLoans]
  );

  const greetingText = useMemo(() => {
    const hour = new Date().getHours();
    const displayName =
      user?.name || user?.role || organization?.name || (trText(lang, 'ui.user'));
    if (hourIsAtOrAfter(hour, 5) && hourIsBefore(hour, 12)) {
      return trFormat(lang, 'ui.good_morning_greeting', { name: displayName });
    }
    if (hourIsAtOrAfter(hour, 12) && hourIsBefore(hour, 17)) {
      return trFormat(lang, 'ui.good_afternoon_greeting', { name: displayName });
    }
    return trFormat(lang, 'ui.good_evening_greeting', { name: displayName });
  }, [lang, user, organization]);

  // Portfolio trend (synthesized from recent payments to keep logic-free & no mock schema changes)
  const collectionTrend = useMemo(() => {
    if (!data?.recent_payments) return [0];
    const pts = data.recent_payments
      .slice(0, 7)
      .map((p) => Number(p.amount || 0))
      .reverse();
    return pts.length ? pts : [0];
  }, [data]);

  if (!data) {
    return (
      <div className="grid-12">
        <div className="col-12 page-header">
          <div className="stack stack-gap-2">
            <Skeleton width={220} height={26} />
            <Skeleton width="min(360px, 100%)" height={14} />
          </div>
          <Skeleton width={150} height={36} radius={8} />
        </div>
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} className="shadow-none col-3 card kpi-card" style={{ height: 150 }}>
            <Skeleton width="55%" height={12} />
            <Skeleton width="75%" height={28} />
            <Skeleton width="65%" height={12} />
          </Card>
        ))}
        <Card className="shadow-none col-8 card" style={{ height: 300 }}>
          <Skeleton width="100%" height="100%" radius={10} />
        </Card>
        <Card className="shadow-none col-4 card" style={{ height: 300 }}>
          <Skeleton width="100%" height="100%" radius={10} />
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

  return (
    <Stagger className="grid-12">
      <div className="col-12 page-header">
        <div style={{ minWidth: 0 }}>
          <h2
            className="tamil-text"
            style={{
              margin: 0,
              fontSize: 20,
              fontWeight: 600,
              lineHeight: 1.3,
              letterSpacing: '-0.015em',
              color: 'var(--text-primary)',
            }}
          >
            {greetingText}
          </h2>
          <p
            className="tamil-text"
            style={{
              margin: '2px 0 0',
              fontSize: 13,
              color: 'var(--text-secondary)',
            }}
          >
            {trText(lang, 'ui.here_s_today_s_lending_collection_overview')}
          </p>
        </div>
        {!isAuditor && (can('customers', 'create') || can('payments', 'create') || (can('loans', 'create') && !isAgent)) && (
          <div
            className="page-actions desktop-only flex flex-wrap items-center gap-3"
          >
            {can('customers', 'create') && !isAgent && (
              <Button className="btn btn-secondary" onClick={onOpenAddCustomer}>
                <UserPlus size={16} strokeWidth={1.8} />
                {t.actions.addCustomer}
              </Button>
            )}
            {can('payments', 'create') && (
              <button className={isAgent ? 'btn btn-primary' : 'btn btn-secondary'} onClick={() => onOpenRecordPayment(null)}>
                <IndianRupee size={16} strokeWidth={1.8} />
                {t.actions.recordPayment}
              </button>
            )}
            {can('loans', 'create') && !isAgent && (
              <Button className="btn btn-primary" onClick={onOpenCreateLoan}>
                <Plus size={16} strokeWidth={2} />
                {isOfficer ? (trText(lang, 'ui.new_application')) : t.actions.createLoan}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Role-Specific Priority Section: Collection Agent Route */}
      {isAgent && (
        <Card className="shadow-none col-12 card">
          <div className="card-header">
            <div>
              <h3 className="card-title tamil-text">
                <CalendarClock size={18} style={{ color: 'var(--primary)' }} />
                {trText(lang, 'ui.today_s_collection_route')}
              </h3>
              <div className="card-subtitle tamil-text">
                {trText(lang, 'ui.assigned_overdue_upcoming_accounts_ready_for_1_t')}
              </div>
            </div>
            <span className="pill-meta pill-meta-warning">{upcoming_dues.length} {trText(lang, 'ui.accounts')}</span>
          </div>
          {upcoming_dues.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title={trText(lang, 'ui.all_assigned_collections_are_up_to_date')}
            />
          ) : (
            <div className="stack stack-gap-2">
              {upcoming_dues.slice(0, 8).map((due) => (
                <div key={due.id} className="list-item row row-between row-wrap row-gap-3">
                  <div style={{ minWidth: 0 }}>
                    <div className="cell-strong tamil-text">{due.customer_name}</div>
                    <div className="cell-sub">
                      {due.loan_number} • {due.customer_phone} • {String(due.due_date).slice(0, 10)}
                    </div>
                  </div>
                  <div className="row row-gap-2 row-wrap">
                    <Money amount={due.total_due} status={due.status} className="font-bold text-md" />
                    {can('payments', 'create') && (
                      <Button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => onOpenRecordPayment(due.loan_id)}
                      >
                        <IndianRupee size={14} />
                        {trText(lang, 'ui.record_payment')}
                      </Button>
                    )}
                    {can('communications', 'create') && (
                      <Button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() => onOpenQuickReminder(due.loan_id)}
                      >
                        <MessageSquare size={14} />
                        {trText(lang, 'ui.remind')}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Role-Specific Priority Section: Loan Officer Originations & Pending KYC */}
      {isOfficer && (
        <>
          <Card className="shadow-none col-6 card">
            <div className="card-header">
              <h3 className="card-title tamil-text">
                <ClipboardCheck size={18} style={{ color: 'var(--primary)' }} />
                {trText(lang, 'ui.pending_applications')} ({pendingApplications.length})
              </h3>
              <Button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('loans')}>
                {trText(lang, 'ui.open_loans')} <ArrowUpRight size={14} />
              </Button>
            </div>
            {pendingApplications.length === 0 ? (
              <EmptyState icon={CheckCircle2} title={trText(lang, 'ui.no_pending_applications')} />
            ) : (
              <div className="stack stack-gap-2">
                {pendingApplications.slice(0, 5).map((l) => (
                  <div key={l.id} className="list-item row row-between row-gap-2">
                    <div>
                      <div className="cell-strong">{l.customer_name}</div>
                      <div className="cell-sub">{l.loan_number} • {t.status[l.pipeline_stage] || t.status[l.status] || l.pipeline_stage || l.status}</div>
                    </div>
                    <Money amount={l.principal_amount} tone="outstanding" className="font-semibold" />
                  </div>
                ))}
              </div>
            )}
          </Card>
          <Card className="shadow-none col-6 card">
            <div className="card-header">
              <h3 className="card-title tamil-text">
                <ShieldAlert size={18} style={{ color: 'var(--warning)' }} />
                {trText(lang, 'ui.pending_kyc_queue')} ({pendingKycCustomers.length})
              </h3>
              <Button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('customers')}>
                {trText(lang, 'ui.open_customers')} <ArrowUpRight size={14} />
              </Button>
            </div>
            {pendingKycCustomers.length === 0 ? (
              <EmptyState icon={CheckCircle2} title={trText(lang, 'ui.all_kyc_checks_completed')} />
            ) : (
              <div className="stack stack-gap-2">
                {pendingKycCustomers.slice(0, 5).map((c) => (
                  <div key={c.id} className="list-item row row-between row-gap-2">
                    <div>
                      <div className="cell-strong">{c.full_name}</div>
                      <div className="cell-sub">{c.customer_code} • {c.phone}</div>
                    </div>
                    <Badge className="badge badge-dot badge-pending">{trText(lang, 'ui.pending_kyc')}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      {/* Role-Specific Priority Section: Branch Manager Pending Approvals */}
      {isManager && (
        <Card className="shadow-none col-12 card">
          <div className="card-header" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
            <div className="row row-between items-center gap-2 flex-nowrap">
              <h3 className="card-title tamil-text" style={{ margin: 0 }}>
                <ClipboardCheck size={18} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                <span>{trText(lang, 'ui.pending_branch_approvals')} ({pendingApplications.length})</span>
              </h3>
              <Button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                onClick={() => onNavigate('loans')}
              >
                {trText(lang, 'ui.review_queue')} <ArrowUpRight size={14} />
              </Button>
            </div>
            <div className="card-subtitle tabular">
              {trText(lang, 'ui.your_approval_limit')} {formatINR(approvalLimit)}
            </div>
          </div>
          {pendingApplications.length === 0 ? (
            <EmptyState icon={CheckCircle2} title={trText(lang, 'ui.no_pending_loan_approvals')} />
          ) : (
            <div className="stack stack-gap-2">
              {pendingApplications.slice(0, 5).map((l) => {
                const exceedsLimit = Number(l.principal_amount || 0) > Number(approvalLimit || 0);
                return (
                  <div key={l.id} className="list-item row row-between row-wrap row-gap-2">
                    <div>
                      <div className="cell-strong">{l.customer_name}</div>
                      <div className="cell-sub">{l.loan_number} • {t.status[l.pipeline_stage] || t.status[l.status] || l.pipeline_stage || l.status}</div>
                    </div>
                    <div className="row row-gap-2">
                      {exceedsLimit && (
                        <Badge className="badge badge-pending">
                          {trText(lang, 'ui.exceeds_limit_escalate_to_owner')}
                        </Badge>
                      )}
                      <Money amount={l.principal_amount} tone="outstanding" className="font-semibold" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* KPI row */}
      <StaggerItem className="col-3">
      <Card className="shadow-none card kpi-card kpi-hero">
        <div className="kpi-head">
          <div>
            <div className="kpi-label">{trText(lang, 'ui.principal_disbursed')}</div>
            <div className="kpi-value"><INR amount={kpis.total_disbursed} /></div>
          </div>
          <div className="row row-gap-2">
            <div className="kpi-icon"><IndianRupee size={17} strokeWidth={1.8} /></div>
            <button
              type="button"
              className="kpi-action"
              onClick={() => onNavigate('loans')}
              aria-label={trText(lang, 'ui.hero_kpi_action')}
            >
              <ArrowUpRight size={16} />
            </button>
          </div>
        </div>
        <div className="split-row">
          <div className="split-item">
            <span className="split-label">{trText(lang, 'ui.principal_out')}</span>
            <Money amount={kpis.principal_outstanding} tone="outstanding" className="split-value" style={{ color: '#FFFFFF' }} />
          </div>
          <div className="split-item">
            <span className="split-label">{trText(lang, 'ui.interest_out')}</span>
            <Money amount={kpis.interest_outstanding} tone="outstanding" className="split-value" style={{ color: '#FFFFFF' }} />
          </div>
        </div>
      </Card>
      </StaggerItem>

      <StaggerItem className="col-3">
      <Card className="shadow-none card kpi-card">
        <div className="kpi-head">
          <div>
            <div className="kpi-label">{t.kpis.totalCollected}</div>
            <div className="kpi-value">
              <Money amount={kpis.total_collected} animateCount tone="received" decimals />
            </div>
          </div>
          <div className="row row-gap-2">
            <div className="kpi-icon success"><CheckCircle2 size={17} strokeWidth={1.8} /></div>
            <button type="button" className="kpi-action" onClick={() => onNavigate('payments')} aria-label={trText(lang, 'ui.kpi_action')}>
              <ArrowUpRight size={16} />
            </button>
          </div>
        </div>
        <div className="kpi-bar-track">
          <div className="kpi-bar-fill" style={{ width: `${Math.min(100, collectedPct)}%`, background: 'var(--text-muted)' }} />
        </div>
        <div className="kpi-foot">
          <span className="delta delta-up"><TrendingUp size={11} /> {collectedPct}% {trText(lang, 'ui.collected')}</span>
          <span>{kpis.closed_loans} {trText(lang, 'ui.closed')} • {kpis.active_loans} {trText(lang, 'ui.active_2')}</span>
        </div>
      </Card>
      </StaggerItem>

      <StaggerItem className="col-3">
      <Card className="shadow-none card kpi-card">
        <div className="kpi-head">
          <div>
            <div className="kpi-label">{t.kpis.overdueAmount}</div>
            <div className="kpi-value">
              <Money amount={kpis.overdue_amount} tone="overdue" decimals animateCount />
            </div>
          </div>
          <div className="row row-gap-2">
            <div className={`kpi-icon ${kpis.overdue_amount > 0 ? 'danger' : 'neutral'}`}>
              <AlertTriangle size={17} strokeWidth={1.8} />
            </div>
            <button type="button" className="kpi-action" onClick={() => onNavigate('loans')} aria-label={trText(lang, 'ui.kpi_action')}>
              <ArrowUpRight size={16} />
            </button>
          </div>
        </div>
        <div className="kpi-bar-track">
          <div className="kpi-bar-fill" style={{ width: `${Math.min(100, overduePct)}%`, background: 'var(--text-muted)' }} />
        </div>
        <div className="kpi-foot">
          {kpis.overdue_loans} {trText(lang, 'ui.accounts')} • {kpis.overdue_installments} EMIs
        </div>
      </Card>
      </StaggerItem>

      <StaggerItem className="col-3">
      <Card className="shadow-none card kpi-card">
        <div className="kpi-head">
          <div>
            <div className="kpi-label">{trText(lang, 'ui.expected_collections')}</div>
            <div className="kpi-value"><Money amount={expectedCollections} tone="outstanding" decimals animateCount /></div>
          </div>
          <div className="row row-gap-2">
            <div className="kpi-icon"><CalendarClock size={17} strokeWidth={1.8} /></div>
            <button type="button" className="kpi-action" onClick={() => onNavigate('payments')} aria-label={trText(lang, 'ui.kpi_action')}>
              <ArrowUpRight size={16} />
            </button>
          </div>
        </div>
        <Sparkline data={collectionTrend} width={220} height={36} color="var(--primary)" />
        <div className="kpi-foot">
          {upcoming_dues.length} {trText(lang, 'ui.dues')} • {kpis.total_customers} {t.kpis.customers}
        </div>
      </Card>
      </StaggerItem>

      {/* Collection trend chart */}
      <Card className="shadow-none col-8 card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <Activity size={18} style={{ color: 'var(--primary)' }} />
              {trText(lang, 'ui.recent_collection_trend')}
            </h3>
            <div className="card-subtitle">
              {trText(lang, 'ui.latest_recorded_repayments')}
            </div>
          </div>
          <Button className="btn btn-ghost btn-sm" onClick={() => onNavigate('payments')}>
            {trText(lang, 'ui.view_all')} <ArrowUpRight size={14} />
          </Button>
        </div>
        <LineChart
          labels={recent_payments.slice(0, 7).reverse().map((p) => String(p.payment_date || '').slice(5, 10))}
          series={[{ name: trText(lang, 'ui.collected'), color: 'var(--primary)', data: collectionTrend }]}
          height={220}
          lang={lang}
          ariaLabel={trText(lang, 'ui.dash_chart_collection_trend')}
          formatValue={(v) => formatCompactINR(v)}
        />
      </Card>

      {/* Loan status donut */}
      {statusDonutTotal > 0 && (
        <Card className="shadow-none col-4 card">
          <div className="card-header">
            <h3 className="card-title">
              <TrendingUp size={18} style={{ color: 'var(--primary)' }} />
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

      {/* Actionable dues queue */}
      <Card className="shadow-none col-8 card card-flush">
        <div className="card-header" style={{ margin: 0, padding: 'var(--space-4) var(--space-4) var(--space-3)' }}>
          <div>
            <h3 className="card-title">
              {trText(lang, 'ui.actionable_dues_overdue_queue')}
            </h3>
            <div className="card-subtitle">
              {trText(lang, 'ui.send_instant_english_tamil_reminders_directly_fr')}
            </div>
          </div>
          <Button className="btn btn-ghost btn-sm" onClick={() => onNavigate('loans')}>
            {trText(lang, 'ui.view_all_loans')} <ArrowUpRight size={14} />
          </Button>
        </div>
        <div className="table-wrap desktop-table-only" tabIndex={0} role="region" aria-label={trText(lang, 'ui.table_scroll_region')}>
          <table className="table">
            <thead>
              <tr>
                <th>{trText(lang, 'ui.loan_borrower')}</th>
                <th>{trText(lang, 'ui.due_date')}</th>
                <th className="num-right">{trText(lang, 'ui.principal_interest')}</th>
                <th>{trText(lang, 'ui.status')}</th>
                <th className="num-right">{trText(lang, 'ui.action_2')}</th>
              </tr>
            </thead>
            <tbody>
              {upcoming_dues.map((d) => (
                <tr key={d.id}>
                  <td className="table-name-cell">
                    <div className="cell-strong table-nowrap">{d.loan_number}</div>
                    <div className="cell-sub tamil-text" title={isTamil(lang) && d.tamil_name ? d.tamil_name : d.full_name}>
                      {isTamil(lang) && d.tamil_name ? d.tamil_name : d.full_name}
                    </div>
                  </td>
                  <td className="tabular table-nowrap">{String(d.due_date).slice(0, 10)}</td>
                  <td className="num-right">
                    <Money amount={d.total_due} status={d.status} className="cell-strong" />
                    <div className="cell-sub tabular">
                      {trText(lang, 'ui.dash_p_short')} {formatINR(d.principal_due)} | {trText(lang, 'ui.dash_i_short')} {formatINR(d.interest_due)}
                    </div>
                  </td>
                  <td className="table-nowrap">
                    <span className={`badge badge-dot badge-${d.status}`}>
                      {t.status[d.status] || d.status}
                    </span>
                  </td>
                  <td className="num-right">
                    <div className="table-actions">
                      <Button
                        className="btn btn-secondary btn-sm nowrap"
                        title={t.actions.sendReminder}
                        onClick={() => onOpenQuickReminder(d.loan_id, d.status === 'overdue' ? 'firm' : 'polite')}
                      >
                        <MessageSquare size={14} strokeWidth={1.7} />
                        <span>{trText(lang, 'ui.remind_2')}</span>
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {upcoming_dues.length === 0 && (
                <tr>
                  <td colSpan={5}>
                    <EmptyState title={trText(lang, 'ui.all_installments_are_up_to_date')} />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="mobile-card-list" style={{ padding: '0 var(--space-4) var(--space-4)' }}>
          {upcoming_dues.length === 0 ? (
            <EmptyState title={trText(lang, 'ui.all_installments_are_up_to_date')} />
          ) : (
            upcoming_dues.map((d) => (
              <div key={`m-due-${d.id}`} className="list-item">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 6 }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="cell-strong">{d.loan_number}</div>
                    <div className="cell-sub tamil-text">{isTamil(lang) && d.tamil_name ? d.tamil_name : d.full_name}</div>
                  </div>
                  <span className={`badge badge-dot badge-${d.status}`}>{t.status[d.status] || d.status}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingTop: 6, borderTop: '1px solid var(--border-inner)' }}>
                  <div>
                    <Money amount={d.total_due} status={d.status} className="cell-strong" />
                    <div className="cell-sub tabular">{String(d.due_date).slice(0, 10)}</div>
                  </div>
                  <Button
                    className="btn btn-secondary btn-sm nowrap"
                    onClick={() => onOpenQuickReminder(d.loan_id, d.status === 'overdue' ? 'firm' : 'polite')}
                  >
                    <MessageSquare size={14} strokeWidth={1.7} />
                    <span>{trText(lang, 'ui.remind_2')}</span>
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Right column: promises + recent payments */}
      <div className="col-4 stack stack-gap-4">
        <Card className="shadow-none card">
          <div className="card-header">
            <h3 className="card-title">
              <CalendarClock size={18} style={{ color: 'var(--primary)' }} />
              {trText(lang, 'ui.promise_to_pay_follow_ups_2')}
            </h3>
            <Button className="btn btn-ghost btn-sm" onClick={() => onNavigate('communications')}>
              {trText(lang, 'ui.hub')}
            </Button>
          </div>
          {pending_promises.length === 0 ? (
            <p className="muted text-sm">{trText(lang, 'ui.no_pending_payment_promises')}</p>
          ) : (
            <div className="stack stack-gap-3">
              {pending_promises.map((p) => (
                <div key={p.id} className={`list-item ${p.status === 'pending' ? 'warning' : ''}`}>
                  <div className="row row-between">
                    <span className="font-semibold text-md tamil-text">
                      {isTamil(lang) && p.tamil_name ? p.tamil_name : p.full_name}
                    </span>
                    <Money amount={p.promised_amount} status={p.status || 'pending'} className="font-semibold" />
                  </div>
                  <div className="row row-between" style={{ marginTop: 6 }}>
                    <span className="muted text-sm">{p.loan_number}</span>
                    <Badge className="badge badge-pending">{trText(lang, 'ui.due_2')} {String(p.promised_date).slice(0, 10)}</Badge>
                  </div>
                  {p.notes && <div className="muted text-sm mt-1">{p.notes}</div>}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="shadow-none card">
          <div className="card-header">
            <h3 className="card-title">{trText(lang, 'ui.recent_collections')}</h3>
            <Button className="btn btn-ghost btn-sm" onClick={() => onNavigate('payments')}>
              {trText(lang, 'ui.all')}
            </Button>
          </div>
          <div className="stack stack-gap-3">
            {recent_payments.map((pay) => (
              <div key={pay.id} className="row row-between" style={{ paddingBottom: 12, borderBottom: '1px solid var(--border-inner)' }}>
                <div className="stack gap-[2px]">
                  <div className="font-semibold text-md">{pay.full_name}</div>
                  <div className="muted text-xs">
                    {pay.receipt_number} • {formatPaymentMode(pay.payment_mode, lang)} • {String(pay.payment_date).slice(0, 10)}
                  </div>
                </div>
                <Money amount={pay.amount} tone="received" prefix="+" className="font-semibold" />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </Stagger>
  );
}
