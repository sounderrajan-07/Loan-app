import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { RefreshCw, AlertTriangle, Inbox, ArrowRight, Shield } from './icons';
import { Search, X } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useWorkspace } from '../context/WorkspaceContext';
import { Pagination, EmptyState, Skeleton, SkeletonLoadingLabel } from './ui/primitives';
import { trText, isTamil, formatAuditAction } from '../i18n/translations';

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
  const label = formatAuditAction(action, lang);
  let cls = 'badge-info';
  if (a.includes('deleted') || a.includes('deactivated') || a.includes('rejected') || a.includes('revoked') || a.includes('disabled')) {
    cls = 'badge-overdue';
  } else if (a.includes('reactivated') || a.includes('approved') || a.includes('verified') || a.includes('fulfilled')) {
    cls = 'badge-active';
  } else if (a.includes('updated') || a.includes('changed') || a.includes('stage') || a.includes('logged') || a.includes('exported')) {
    cls = 'badge-pending';
  } else if (a.includes('created') || a.includes('started') || a.includes('login') || a.includes('onboard') || a.includes('recorded') || a.includes('provisioned')) {
    cls = 'badge-info';
  }
  return { label, cls, raw: action };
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
  const filterInputRef = useRef(null);
  const [page, setPage] = useState(1);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);
  const locale = isTamil(lang) ? 'ta-IN' : 'en-IN';

  const canManageSupportSessions =
    Boolean(organization?.id) &&
    (user?.role === 'business_owner' || (user?.is_super_admin && user?.acting_as_org));

  async function fetchLogs() {
    setLoading(true);
    setError(null);
    setVisibleCount(PAGE_SIZE);
    setPage(1);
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
          !`${l.action} ${formatAuditAction(l.action, lang)} ${l.actor_name || ''} ${l.actor_email || ''} ${l.actor_role || ''} ${l.reason || ''} ${l.resource_type || ''}`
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
  }, [logs, actionFilter, resourceFilter, lang]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice(0, visibleCount);

  const handlePageChange = (nextPage) => {
    setPage(nextPage);
    setVisibleCount(nextPage * PAGE_SIZE);
  };

  const handleLoadMore = () => {
    if (loadingMore || visibleCount >= filtered.length) return;
    setLoadingMore(true);
    window.setTimeout(() => {
      setVisibleCount((count) => Math.min(count + PAGE_SIZE, filtered.length));
      setLoadingMore(false);
    }, 250);
  };

  return (
    <div className="stack stack-gap-4">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h1 className="tamil-text">{trText(lang, 'nav.audit')}</h1>
      </div>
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
          <div className="support-session-list">
            {supportSessions.slice(0, 5).map((s) => {
              const isRevoked = Boolean(s.revoked_at);
              const isExpired = !isRevoked && new Date(s.expires_at).getTime() <= Date.now();
              const isActive = !isRevoked && !isExpired;
              return (
                <div key={s.id} className="list-item" style={{ padding: '12px 14px' }}>
                  <div className="row row-between row-wrap row-gap-2">
                    <div className="text-sm">
                      <strong>{s.super_admin_name || s.super_admin_email}</strong>{' '}
                      <span className="pill-meta ml-1">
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
          <div className="flex items-center gap-2.5 h-10 grow min-w-0 w-full md:max-w-[360px] rounded-full pl-3.5 pr-2 bg-white border border-slate-200 shadow-xs hover:border-slate-300 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 dark:bg-[#292a2d] dark:border-[#3c3d41] dark:hover:border-[#4b4d52] dark:focus-within:border-blue-500 dark:focus-within:ring-blue-500/25 transition-colors">
            <Search size={16} strokeWidth={1.75} className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" aria-hidden="true" />
            <input
              ref={filterInputRef}
              type="search"
              className="topbar-search-input flex-1 min-w-0 h-full bg-transparent border-0 shadow-none outline-none ring-0 focus:outline-none focus:ring-0 focus:border-0 px-0 text-sm text-slate-900 placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
              aria-label={trText(lang, 'ui.filter_by_action_actor_role_or_reason')}
              placeholder={trText(lang, 'ui.filter_by_action_actor_role_or_reason')}
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
                setVisibleCount(PAGE_SIZE);
              }}
            />
            {actionFilter && (
              <button
                type="button"
                aria-label={isTamil(lang) ? 'தேடலை அழி' : 'Clear search'}
                onClick={() => {
                  setActionFilter('');
                  setPage(1);
                  setVisibleCount(PAGE_SIZE);
                  filterInputRef.current?.focus();
                }}
                className="h-7 w-7 rounded-full border-0 bg-transparent inline-flex items-center justify-center shrink-0 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-[#323438] dark:hover:text-slate-200 cursor-pointer transition-colors"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
          <select
            className="select"
            aria-label={trText(lang, 'ui.filter_by_resource')}
            style={{ width: 200 }}
            value={resourceFilter}
            onChange={(e) => {
              setResourceFilter(e.target.value);
              setPage(1);
              setVisibleCount(PAGE_SIZE);
            }}
          >
            {resourceTypes.map((rt) => (
              <option key={rt} value={rt}>
                {rt === 'all' ? (trText(lang, 'ui.all_resources')) : rt}
              </option>
            ))}
          </select>
          <div className="row row-between row-gap-2 row-wrap" style={{ marginLeft: 'auto' }}>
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
          <div style={{ padding: 32 }} aria-busy="true">
            <SkeletonLoadingLabel lang={lang} />
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} style={{ marginBottom: 12 }} aria-hidden="true"><Skeleton height={18} /></div>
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
                    return (
                      <tr key={log.id}>
                        <td className="text-sm tabular" style={{ padding: '14px 16px', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                          {new Date(log.created_at).toLocaleString(locale, {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </td>
                        <td style={{ padding: '14px 16px', minWidth: 180 }}>
                          <div className="row row-gap-2 flex-wrap">
                            <span className="font-medium text-sm">{log.actor_name || trText(lang, 'ui.system_2')}</span>
                            {roleText && (
                              <span className="pill-meta" style={{ fontSize: 12 }}>{roleText}</span>
                            )}
                          </div>
                          {log.actor_email && <div className="cell-sub">{log.actor_email}</div>}
                        </td>
                        <td style={{ padding: '14px 16px', minWidth: 170 }}>
                          <span className={`badge badge-dot ${meta.cls}`} title={meta.label}>
                            {meta.label}
                          </span>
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
                            <div className="row row-wrap gap-2">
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
                      <div className="row row-wrap gap-2">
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
            onPageChange={handlePageChange}
            lang={lang}
            shown={paged.length}
            onLoadMore={handleLoadMore}
            loadingMore={loadingMore}
          />
        )}
      </Card>
    </div>
  );
}
