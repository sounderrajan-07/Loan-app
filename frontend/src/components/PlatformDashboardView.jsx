import React, { useState, useEffect, useMemo } from 'react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import {
  Building2,
  Users,
  UserCheck,
  FileSpreadsheet,
  Plus,
  ArrowRight,
  Activity,
  Layers,
} from './icons';
import { apiFetch } from '../api/client';
import { useWorkspace } from '../context/WorkspaceContext';
import { Skeleton, EmptyState } from './ui/primitives';
import { trText, trFormat, isTamil } from '../i18n/translations';
import DailyBriefingCard from './ai/DailyBriefingCard';
import OwnerAuditCard from './ai/OwnerAuditCard';

export default function PlatformDashboardView({
  lang = 'en',
  onNavigateOrganizations,
  onOpenCreateOrganization,
}) {
  const { user } = useWorkspace();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const greetingText = useMemo(() => {
    const hour = new Date().getHours();
    const displayName = user?.name || trText(lang, 'ui.user');
    if (hour >= 0 && hour < 5) return trFormat(lang, 'ui.borrower_hello_greeting', { name: displayName });
    if (hour >= 5 && hour < 12) return trFormat(lang, 'ui.good_morning_greeting', { name: displayName });
    if (hour >= 12 && hour < 17) return trFormat(lang, 'ui.good_afternoon_greeting', { name: displayName });
    return trFormat(lang, 'ui.good_evening_greeting', { name: displayName });
  }, [lang, user?.name]);

  useEffect(() => {
    apiFetch('/organizations')
      .then((res) => setData(res))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const orgs = data?.organizations || [];
  const totals = data?.totals || {
    organizations_count: orgs.length,
    active_orgs_count: orgs.filter((o) => o.status !== 'suspended').length,
    suspended_orgs_count: orgs.filter((o) => o.status === 'suspended').length,
    staff_count: 0,
    customers_count: 0,
    active_loans_count: 0,
  };
  const recentActivity = data?.recent_activity || [];

  const modeCounts = useMemo(() => {
    const counts = { solo: 0, small: 0, medium: 0, enterprise: 0 };
    for (const o of orgs) {
      if (counts[o.operating_mode] !== undefined) counts[o.operating_mode] += 1;
    }
    return counts;
  }, [orgs]);

  if (loading) {
    return (
      <div className="grid-12">
        <div className="col-12 page-header" style={{ minHeight: 44 }}>
          <div className="stack stack-gap-2">
            <Skeleton width={220} height={28} radius={8} />
            <Skeleton width={240} height={14} radius={6} />
          </div>
          <div className="page-actions desktop-only flex flex-wrap items-center gap-3">
            <Skeleton width={170} height={44} radius={10} />
            <Skeleton width={190} height={44} radius={10} />
          </div>
        </div>
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} className="shadow-none col-3 card kpi-card" style={{ minHeight: 118 }}>
            <Skeleton height={14} width="50%" />
            <div style={{ marginTop: 10 }}><Skeleton height={28} width="35%" /></div>
          </Card>
        ))}
        <Card className="shadow-none col-5 card" style={{ height: 220 }}><Skeleton height={160} /></Card>
        <Card className="shadow-none col-7 card" style={{ height: 220 }}><Skeleton height={160} /></Card>
      </div>
    );
  }

  const briefingPreview = `${totals.active_orgs_count} ${trText(lang, 'ui.active')} · ${totals.suspended_orgs_count} ${trText(lang, 'ui.suspended')}`;

  return (
    <div className="grid-12 kpi-grid">
      {/* Row 1: Greeting Bar */}
      <div className="col-12 page-header">
        <div style={{ minWidth: 0 }}>
          <h1 className="tamil-text">{greetingText}</h1>
          <p className="page-subtitle tamil-text">
            {trText(lang, 'ui.cross_organization_metrics_mode_distribution_and')}
          </p>
        </div>
        <div className="page-actions desktop-only flex flex-wrap items-center gap-3 platform-cta-row">
          <Button type="button" className="btn btn-secondary dashboard-action-btn dashboard-action-outline" onClick={onNavigateOrganizations}>
            {trText(lang, 'ui.view_all_organizations')} <ArrowRight size={15} />
          </Button>
          <Button type="button" className="btn btn-primary dashboard-action-btn dashboard-action-fill" onClick={onOpenCreateOrganization}>
            <Plus size={16} strokeWidth={2} />
            {trText(lang, 'ui.create_organization_business_admin')}
          </Button>
        </div>
      </div>

      {/* Row 2: 4 Platform KPI Cards */}
      <div className="col-3">
        <Card
          className="shadow-none card kpi-card kpi-standard kpi-clickable"
          role="button"
          tabIndex={0}
          onClick={onNavigateOrganizations}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigateOrganizations?.(); } }}
        >
          <div className="kpi-head">
            <div>
              <div className="kpi-label tamil-text">{trText(lang, 'ui.organizations')}</div>
              <div className="kpi-value tabular" style={{ color: 'var(--primary)' }}>{totals.organizations_count}</div>
            </div>
          </div>
          <div className="kpi-bar-track">
            <div className="kpi-bar-fill" style={{ width: `${totals.organizations_count > 0 ? Math.round((totals.active_orgs_count / totals.organizations_count) * 100) : 0}%`, background: 'var(--primary)' }} />
          </div>
          <div className="kpi-foot tabular">{totals.active_orgs_count} {trText(lang, 'ui.active')} · {totals.suspended_orgs_count} {trText(lang, 'ui.suspended')}</div>
        </Card>
      </div>

      <div className="col-3">
        <Card className="shadow-none card kpi-card kpi-standard">
          <div className="kpi-head">
            <div>
              <div className="kpi-label tamil-text">{trText(lang, 'ui.total_staff')}</div>
              <div className="kpi-value tabular">{totals.staff_count}</div>
            </div>
          </div>
          <div className="kpi-bar-track">
            <div className="kpi-bar-fill" style={{ width: totals.staff_count > 0 ? '100%' : '0%', background: 'var(--primary)' }} />
          </div>
          <div className="kpi-foot row row-gap-1" style={{ alignItems: 'center' }}><UserCheck size={12} aria-hidden="true" /> {trText(lang, 'ui.organizations')}</div>
        </Card>
      </div>

      <div className="col-3">
        <Card className="shadow-none card kpi-card kpi-standard kpi-collected">
          <div className="kpi-head">
            <div>
              <div className="kpi-label tamil-text">{trText(lang, 'ui.total_customers_2')}</div>
              <div className="kpi-value tabular">{totals.customers_count}</div>
            </div>
          </div>
          <div className="kpi-bar-track">
            <div className="kpi-bar-fill" style={{ width: totals.customers_count > 0 ? '100%' : '0%', background: 'var(--money-received)' }} />
          </div>
          <div className="kpi-foot row row-gap-1" style={{ alignItems: 'center' }}><Users size={12} aria-hidden="true" /> {trText(lang, 'ui.active')}</div>
        </Card>
      </div>

      <div className="col-3">
        <Card className="shadow-none card kpi-card kpi-standard kpi-expected">
          <div className="kpi-head">
            <div>
              <div className="kpi-label tamil-text">{trText(lang, 'ui.active_loans_2')}</div>
              <div className="kpi-value tabular">{totals.active_loans_count}</div>
            </div>
          </div>
          <div className="kpi-bar-track">
            <div className="kpi-bar-fill" style={{ width: totals.active_loans_count > 0 ? '100%' : '0%', background: 'var(--primary)' }} />
          </div>
          <div className="kpi-foot row row-gap-1" style={{ alignItems: 'center' }}><FileSpreadsheet size={12} aria-hidden="true" /> {trText(lang, 'ui.active_loans_2')}</div>
        </Card>
      </div>

      {/* Row 3: Compact Single-Line Status & AI Strip (Collapsed by Default) */}
      <div className="col-12 fp-ai-strip">
        <DailyBriefingCard lang={lang} previewText={briefingPreview} />
        <OwnerAuditCard lang={lang} days={7} />
      </div>

      {/* Row 4: Mode Breakdown & Recent Platform Activity */}
      <Card className="shadow-none col-5 card">
        <div className="card-header">
          <h3 className="card-title tamil-text">
            <Layers size={17} style={{ color: 'var(--primary)' }} />
            {trText(lang, 'ui.mode_breakdown_status')}
          </h3>
        </div>
        <div className="stack stack-gap-3">
          <div className="row row-between" style={{ paddingBottom: 10, borderBottom: '1px solid var(--border-inner)' }}>
            <span className="text-sm muted">{trText(lang, 'ui.active_vs_suspended')}</span>
            <div className="row row-gap-2">
              <Badge className="badge badge-dot badge-active">{totals.active_orgs_count} {trText(lang, 'ui.active')}</Badge>
              <Badge className="badge badge-dot badge-overdue">{totals.suspended_orgs_count} {trText(lang, 'ui.suspended')}</Badge>
            </div>
          </div>
          {[
            { id: 'solo', labelKey: 'ui.mode_solo_lender', count: modeCounts.solo },
            { id: 'small', labelKey: 'ui.mode_small_business', count: modeCounts.small },
            { id: 'medium', labelKey: 'ui.mode_medium_business', count: modeCounts.medium },
            { id: 'enterprise', labelKey: 'ui.mode_enterprise_full', count: modeCounts.enterprise },
          ].map((m) => (
            <div key={m.id} className="row row-between">
              <span className="text-sm font-medium">{trText(lang, m.labelKey)}</span>
              <span className="pill-meta tabular">{m.count}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card className="shadow-none col-7 card">
        <div className="card-header">
          <h3 className="card-title tamil-text">
            <Activity size={17} style={{ color: 'var(--primary)' }} />
            {trText(lang, 'ui.recent_platform_activity')}
          </h3>
        </div>
        {recentActivity.length === 0 ? (
          <EmptyState icon={Activity} title={trText(lang, 'ui.no_recent_platform_activity')} />
        ) : (
          <div className="stack stack-gap-2">
            {recentActivity.map((act) => (
              <div key={act.id} className="list-item row row-between row-wrap row-gap-2">
                <div>
                  <div className="row row-gap-2">
                    <span className="chip" style={{ fontSize: 11 }}>{act.organization_name || `${trText(lang, 'ui.organization')} #${act.organization_id}`}</span>
                    <strong className="text-sm">{act.action}</strong>
                  </div>
                  <div className="cell-sub" style={{ marginTop: 3 }}>
                    {act.actor_name || trText(lang, 'ui.system_2')} • {act.resource_type}
                    {act.resource_id ? ` #${act.resource_id}` : ''}
                    {act.reason ? ` — ${act.reason}` : ''}
                  </div>
                </div>
                <span className="text-xs muted tabular">{new Date(act.created_at).toLocaleString(isTamil(lang) ? 'ta-IN' : 'en-IN')}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
