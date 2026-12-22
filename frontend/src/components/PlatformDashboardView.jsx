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
import { Skeleton, EmptyState } from './ui/primitives';
import { trText, isTamil } from '../i18n/translations';

export default function PlatformDashboardView({
  lang = 'en',
  onNavigateOrganizations,
  onOpenCreateOrganization,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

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
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} className="shadow-none col-3 card" style={{ height: 110 }}>
            <Skeleton height={16} width="50%" />
            <div style={{ marginTop: 12 }}><Skeleton height={28} width="35%" /></div>
          </Card>
        ))}
        <Card className="shadow-none col-6 card" style={{ height: 220 }}><Skeleton height={160} /></Card>
        <Card className="shadow-none col-6 card" style={{ height: 220 }}><Skeleton height={160} /></Card>
      </div>
    );
  }

  return (
    <div className="grid-12">
      {/* Quick CTAs */}
      <div className="col-12 row row-between row-wrap row-gap-3">
        <div>
          <div className="text-lg font-semibold tamil-text">
            {trText(lang, 'ui.atriowings_platform_overview')}
          </div>
          <div className="text-sm muted">
            {trText(lang, 'ui.cross_organization_metrics_mode_distribution_and')}
          </div>
        </div>
        <div className="row row-gap-2 row-wrap platform-cta-row">
          <Button type="button" className="btn btn-secondary" onClick={onNavigateOrganizations}>
            {trText(lang, 'ui.view_all_organizations')} <ArrowRight size={15} />
          </Button>
          <Button type="button" className="btn btn-primary" onClick={onOpenCreateOrganization}>
            <Plus size={15} />
            {trText(lang, 'ui.create_organization_business_admin')}
          </Button>
        </div>
      </div>

      {/* Top 4 Platform KPI Cards */}
      <div className="col-3 stat-tile">
        <span className="stat-tile-label">
          <Building2 size={12} />
          {trText(lang, 'ui.organizations')}
        </span>
        <span className="stat-tile-value">{totals.organizations_count}</span>
      </div>
      <div className="col-3 stat-tile">
        <span className="stat-tile-label">
          <UserCheck size={12} />
          {trText(lang, 'ui.total_staff')}
        </span>
        <span className="stat-tile-value">{totals.staff_count}</span>
      </div>
      <div className="col-3 stat-tile">
        <span className="stat-tile-label">
          <Users size={12} />
          {trText(lang, 'ui.total_customers_2')}
        </span>
        <span className="stat-tile-value">{totals.customers_count}</span>
      </div>
      <div className="col-3 stat-tile">
        <span className="stat-tile-label">
          <FileSpreadsheet size={12} />
          {trText(lang, 'ui.active_loans_2')}
        </span>
        <span className="stat-tile-value">{totals.active_loans_count}</span>
      </div>

      {/* Mode Breakdown & Active vs Suspended Summary */}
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

      {/* Recent Platform Activity */}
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
