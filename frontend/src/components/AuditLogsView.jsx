import React, { useState, useEffect, useMemo } from 'react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Search, RefreshCw, AlertTriangle, Inbox, ArrowRight, Shield } from './icons';
import { apiFetch } from '../api/client';
import { useWorkspace } from '../context/WorkspaceContext';
import { Pagination, EmptyState, Skeleton } from './ui/primitives';
import { trText, isTamil } from '../i18n/translations';

const PAGE_SIZE = 15;

const ROLE_LABEL_KEYS = {
  platform_super_admin: 'ui.role_super_admin',
  super_admin: 'ui.role_super_admin',
  business_owner: 'ui.business_owner',
  branch_manager: 'ui.role_branch_manager',
  loan_officer: 'ui.role_loan_officer',
  collection_agent: 'ui.role_collection_agent',
  auditor: 'ui.role_auditor',
};

function formatRoleLabel(role = '', lang = 'en') {
  const r = String(role || '').toLowerCase();
  if (ROLE_LABEL_KEYS[r]) return trText(lang, ROLE_LABEL_KEYS[r]);
  return r
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function getActionMeta(action = '', lang = 'en') {
  const a = String(action || '').toLowerCase();
  const humanize = (raw) =>
    String(raw || '')
      .replace(/[._]+/g, ' ')
      .trim()
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ');

  if (a === 'support_access_started') {
    return { label: trText(lang, 'ui.support_access_started'), cls: 'badge-info', raw: action };
  }
  if (a === 'support_access_revoked') {
    return { label: trText(lang, 'ui.support_access_revoked'), cls: 'badge-overdue', raw: action };
  }
  if (a === 'organization.onboard') {
    return { label: trText(lang, 'ui.organization_onboarded'), cls: 'badge-active', raw: action };
  }
  if (a === 'user.login') {
    return { label: trText(lang, 'ui.user_login'), cls: 'badge-info', raw: action };
  }
  const labelFor = (key) => (isTamil(lang) ? trText(lang, key) : humanize(action));
  if (a.includes('deleted')) {
    return { label: labelFor('ui.audit_action_deleted'), cls: 'badge-overdue', raw: action };
  }
  if (a.includes('deactivated') || a.includes('rejected') || a.includes('revoked')) {
    return { label: labelFor('ui.audit_action_deactivated'), cls: 'badge-overdue', raw: action };
  }
  if (a.includes('reactivated') || a.includes('approved')) {
    return {
      label: labelFor(a.includes('approved') ? 'ui.audit_action_approved' : 'ui.audit_action_reactivated'),
      cls: 'badge-active',
      raw: action,
    };
  }
  if (a.includes('updated') || a.includes('stage')) {
    return { label: labelFor('ui.audit_action_updated'), cls: 'badge-pending', raw: action };
  }
  if (a.includes('created') || a.includes('provisioned') || a.includes('recorded')) {
    return { label: labelFor('ui.audit_action_created'), cls: 'badge-info', raw: action };
  }
  return { label: humanize(action), cls: 'badge-info', raw: action };
}

function formatDiffVal(v) {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'object') return JSON.stringify(v);
  const str = String(v);
  return str.length > 18 ? str.slice(0, 16) + '…' : str;
}

export default function AuditLogsView({ lang = 'en' }) {
  const { user, organization } = useWorkspace();
  const [logs, setLogs] = useState([]);
  const [supportSessions, setSupportSessions] = useState([]);
  const [revokingSession, setRevokingSession] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionFilter, setActionFilter] = useState('');
  const [resourceFilter, setResourceFilter] = useState('all');
  const [page, setPage] = useState(1);
  const locale = isTamil(lang) ? 'ta-IN' : 'en-IN';

  const canManageSupportSessions =
    Boolean(organization?.id) &&
    (user?.role === 'business_owner' || (user?.is_super_admin && user?.acting_as_org));

  async function fetchLogs() {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch('/audit-logs?limit=200');
      setLogs(Array.isArray(data) ? data : []);
      if (canManageSupportSessions) {
        try {
          const sessRes = await apiFetch(`/organizations/${organization.id}/support-access`);
          setSupportSessions(sessRes.sessions || []);
        } catch {
          setSupportSessions([]);
        }
      }
    } catch (err) {
      setError(err.status === 403 ? trText(lang, 'ui.error_access_denied_audit') : err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRevokeSupportAccess() {
    if (!organization?.id) return;
    setRevokingSession(true);
    try {
      await apiFetch(`/organizations/${organization.id}/support-access/revoke`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Revoked by Business Owner from Audit Logs' }),
      });
      await fetchLogs();
    } finally {
      setRevokingSession(false);
    }
  }

  useEffect(() => {
    fetchLogs();
  }, [organization?.id]);

  const resourceTypes = useMemo(() => {
    const set = new Set(logs.map((l) => l.resource_type).filter(Boolean));
    return ['all', ...Array.from(set).sort()];
  }, [logs]);

  const filtered = useMemo(() => {
    const q = actionFilter.trim().toLowerCase();
    return logs
      .filter((l) => {
        if (resourceFilter !== 'all' && l.resource_type !== resourceFilter) return false;
        if (
          q &&
          !`${l.action} ${l.actor_name || ''} ${l.actor_email || ''} ${l.actor_role || ''} ${l.reason || ''} ${l.resource_type || ''}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const diff = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        return diff !== 0 ? diff : Number(b.id || 0) - Number(a.id || 0);
      });
  }, [logs, actionFilter, resourceFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="stack stack-gap-4">
      {canManageSupportSessions && supportSessions.length > 0 && (
        <Card className="shadow-none card">
          <div className="row row-between row-wrap row-gap-2" style={{ marginBottom: 10 }}>
            <div className="row row-gap-2">
              <Shield size={16} style={{ color: 'var(--primary)' }} />
              <strong className="text-sm tamil-text">
                {trText(lang, 'ui.super_admin_support_access_sessions')}
              </strong>
            </div>
            {supportSessions.some((s) => !s.revoked_at && new Date(s.expires_at).getTime() > Date.now()) && (
              <Button
                type="button"
                className="btn btn-xs btn-danger"
                disabled={revokingSession}
                onClick={handleRevokeSupportAccess}
              >
                {revokingSession
                  ? (trText(lang, 'ui.revoking'))
                  : (trText(lang, 'ui.revoke_active_access'))}
              </Button>
            )}
          </div>
          <div className="stack stack-gap-2">
            {supportSessions.slice(0, 5).map((s) => {
              const isRevoked = Boolean(s.revoked_at);
              const isExpired = !isRevoked && new Date(s.expires_at).getTime() <= Date.now();
              const isActive = !isRevoked && !isExpired;
              return (
                <div key={s.id} className="list-item" style={{ padding: '8px 10px' }}>
                  <div className="row row-between row-wrap row-gap-2">
                    <div className="text-sm">
                      <strong>{s.super_admin_name || s.super_admin_email}</strong>{' '}
                      <span className="pill-meta" style={{ marginLeft: 4 }}>
                        {s.scope === 'full_support' ? trText(lang, 'ui.full_support') : trText(lang, 'ui.read_only')}
                      </span>
                      <div className="text-xs muted" style={{ marginTop: 2 }}>{s.reason}</div>
                    </div>
                    <div className="row row-gap-2">
                      <span className={`badge badge-dot ${isActive ? 'badge-active' : isRevoked ? 'badge-overdue' : 'badge-pending'}`}>
                        {isActive ? trText(lang, 'ui.active') : isRevoked ? trText(lang, 'ui.status_revoked') : trText(lang, 'ui.status_expired')}
                      </span>
                      <span className="text-xs muted tabular">
                        {new Date(s.created_at).toLocaleString(locale)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
      <Card className="shadow-none card card-flush">
        <div className="table-toolbar audit-filter-bar">
          <div className="search-input-wrap grow" style={{ maxWidth: 360 }}>
            <Search size={15} />
            <input
              className="input"
              aria-label={trText(lang, 'ui.filter_by_action_actor_role_or_reason')}
              placeholder={trText(lang, 'ui.filter_by_action_actor_role_or_reason')}
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <select
            className="select"
            aria-label={trText(lang, 'ui.filter_by_resource')}
            style={{ width: 200 }}
            value={resourceFilter}
            onChange={(e) => {
              setResourceFilter(e.target.value);
              setPage(1);
            }}
          >
            {resourceTypes.map((rt) => (
              <option key={rt} value={rt}>
                {rt === 'all' ? (trText(lang, 'ui.all_resources')) : rt}
              </option>
            ))}
          </select>
          <div className="row row-between row-gap-2 row-wrap" style={{ marginLeft: 'auto' }}>
            <span className="pill-meta">{filtered.length} {trText(lang, 'ui.entries')}</span>
            <Button className="btn btn-secondary" onClick={fetchLogs} disabled={loading}>
              <RefreshCw size={15} />
              {trText(lang, 'ui.refresh')}
            </Button>
          </div>
        </div>

        {error && (
          <div className="alert alert-danger" role="alert" style={{ margin: 'var(--space-4)' }}>
            <AlertTriangle size={18} />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div style={{ padding: 32 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} style={{ marginBottom: 12 }}><Skeleton height={18} /></div>
            ))}
          </div>
        ) : paged.length === 0 ? (
          <EmptyState icon={Inbox} title={trText(lang, 'ui.no_audit_log_entries_match_your_filter')} />
        ) : (
          <>
            {/* Desktop Table View */}
            <div className="table-wrap desktop-only" tabIndex={0} role="region" aria-label={trText(lang, 'ui.table_scroll_region')}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>{trText(lang, 'ui.timestamp')}</th>
                    <th style={{ padding: '12px 16px', minWidth: 180 }}>{trText(lang, 'ui.who')}</th>
                    <th style={{ padding: '12px 16px', minWidth: 170 }}>{trText(lang, 'ui.action')}</th>
                    <th style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>{trText(lang, 'ui.target')}</th>
                    <th style={{ padding: '12px 16px', minWidth: 140 }}>{trText(lang, 'ui.what_changed')}</th>
                    <th style={{ padding: '12px 16px', minWidth: 200, maxWidth: 280 }}>{trText(lang, 'ui.reason')}</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((log) => {
                    const meta = getActionMeta(log.action, lang);
                    const changeEntries = log.changes && typeof log.changes === 'object' ? Object.entries(log.changes) : [];
                    const roleText = log.actor_role ? formatRoleLabel(log.actor_role, lang) : null;
                    const showRawCode = meta.raw && meta.label.toLowerCase() !== meta.raw.toLowerCase();
                    return (
                      <tr key={log.id}>
                        <td className="text-sm tabular" style={{ padding: '14px 16px', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                          {new Date(log.created_at).toLocaleString(locale, {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </td>
                        <td style={{ padding: '14px 16px', minWidth: 180 }}>
                          <div className="row row-gap-2" style={{ flexWrap: 'wrap' }}>
                            <span className="font-medium text-sm">{log.actor_name || trText(lang, 'ui.system_2')}</span>
                            {roleText && (
                              <span className="pill-meta" style={{ fontSize: 12 }}>{roleText}</span>
                            )}
                          </div>
                          {log.actor_email && <div className="cell-sub">{log.actor_email}</div>}
                        </td>
                        <td style={{ padding: '14px 16px', minWidth: 170 }}>
                          <span className={`badge badge-dot ${meta.cls}`} title={meta.raw}>
                            {meta.label}
                          </span>
                          {showRawCode && (
                            <div className="cell-sub mono" style={{ fontSize: 12, marginTop: 3 }}>
                              {log.action}
                            </div>
                          )}
                        </td>
                        <td className="text-sm" style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                          <span className="chip">
                            {log.resource_type}
                            {log.resource_id ? ` #${log.resource_id}` : ''}
                          </span>
                        </td>
                        <td style={{ padding: '14px 16px', minWidth: 140, maxWidth: 280 }}>
                          {changeEntries.length === 0 ? (
                            <span className="muted text-xs">—</span>
                          ) : (
                            <div className="row row-wrap" style={{ gap: 8 }}>
                              {changeEntries.map(([field, diff]) => (
                                <span key={field} className="chip" style={{ fontSize: 12, padding: '2px 8px' }}>
                                  <strong>{field}:</strong>{' '}
                                  {diff?.changed ? (
                                    <span>{trText(lang, 'ui.changed')}</span>
                                  ) : (
                                    <>
                                      <span className="muted">{formatDiffVal(diff?.before)}</span>
                                      <ArrowRight size={11} />
                                      <span>{formatDiffVal(diff?.after)}</span>
                                    </>
                                  )}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="text-sm" style={{ padding: '14px 16px', minWidth: 200, maxWidth: 280, whiteSpace: 'normal', wordBreak: 'break-word' }}>
                          {log.reason ? (
                            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                              {log.reason}
                            </span>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View */}
            <div className="audit-mobile-list mobile-only">
              {paged.map((log) => {
                const meta = getActionMeta(log.action, lang);
                const changeEntries = log.changes && typeof log.changes === 'object' ? Object.entries(log.changes) : [];
                const roleText = log.actor_role ? formatRoleLabel(log.actor_role, lang) : null;
                const showRawCode = meta.raw && meta.label.toLowerCase() !== meta.raw.toLowerCase();
                return (
                  <div key={log.id} className="audit-mobile-card">
                    <div className="row row-between row-wrap row-gap-2">
                      <span className={`badge badge-dot ${meta.cls}`}>{meta.label}</span>
                      <span className="text-xs muted tabular">
                        {new Date(log.created_at).toLocaleString(locale, {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>
                    {showRawCode && (
                      <div className="text-xs muted mono">{log.action}</div>
                    )}
                    <div>
                      <div className="row row-gap-2 row-wrap">
                        <strong className="text-sm">{log.actor_name || trText(lang, 'ui.system_2')}</strong>
                        {roleText && <span className="pill-meta" style={{ fontSize: 12 }}>{roleText}</span>}
                      </div>
                      {log.actor_email && <div className="text-xs muted">{log.actor_email}</div>}
                    </div>
                    <div className="row row-gap-2 row-wrap">
                      <span className="chip" style={{ fontSize: 12 }}>
                        {log.resource_type}
                        {log.resource_id ? ` #${log.resource_id}` : ''}
                      </span>
                    </div>
                    {changeEntries.length > 0 && (
                      <div className="row row-wrap" style={{ gap: 8 }}>
                        {changeEntries.map(([field, diff]) => (
                          <span key={field} className="chip" style={{ fontSize: 12, padding: '2px 8px' }}>
                            <strong>{field}:</strong>{' '}
                            {diff?.changed ? (
                              <span>{trText(lang, 'ui.changed')}</span>
                            ) : (
                              <>
                                <span className="muted">{formatDiffVal(diff?.before)}</span>
                                <ArrowRight size={11} />
                                <span>{formatDiffVal(diff?.after)}</span>
                              </>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                    {log.reason && (
                      <div className="text-sm" style={{ color: 'var(--text-primary)' }}>
                        <span className="muted">{trText(lang, 'ui.reason_2')}</span>
                        {log.reason}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {!loading && filtered.length > 0 && (
          <Pagination
            page={page}
            totalPages={totalPages}
            total={filtered.length}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            lang={lang}
          />
        )}
      </Card>
    </div>
  );
}
