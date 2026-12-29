import React, { useState, useEffect } from 'react';
import { FpDialog } from './ui/fp-dialog';
import { Card } from './ui/card';
import { Button } from './ui/button';
import {
  Building2,
  Plus,
  Pencil,
  Eye,
  X,
  ArrowLeft,
  AlertTriangle,
  CheckCircle2,
  Copy,
  UserX,
  UserCheck,
  Users,
  GitBranch,
  FileSpreadsheet,
  ArrowRightCircle,
  Search,
} from './icons';
import { apiFetch } from '../api/client';
import { useWorkspace } from '../context/WorkspaceContext';
import { Skeleton, EmptyState } from './ui/primitives';
import { StatusBadge } from './ui/StatusBadge';
import ReasonModal from './ReasonModal';
import { trText } from '../i18n/translations';
import { useMediaQuery } from '../lib/useMediaQuery';

const OPERATING_MODES = [
  { id: 'solo', labelKey: 'ui.mode_solo_lender' },
  { id: 'small', labelKey: 'ui.mode_small_business' },
  { id: 'medium', labelKey: 'ui.mode_medium_business' },
  { id: 'enterprise', labelKey: 'ui.mode_enterprise_full' },
];

const MODE_LABEL_KEYS = {
  solo: 'ui.mode_solo_lender',
  small: 'ui.mode_small_business',
  medium: 'ui.mode_medium_business',
  enterprise: 'ui.mode_enterprise_full',
};

function modeLabel(lang, mode) {
  return trText(lang, MODE_LABEL_KEYS[mode] || 'ui.mode_medium_business');
}

const MODE_DEFAULT_MODULES = {
  solo: ['dashboard', 'customers', 'loans', 'payments', 'calculator', 'communications', 'reports', 'settings'],
  small: ['dashboard', 'customers', 'loans', 'payments', 'calculator', 'communications', 'reports', 'audit', 'settings'],
  medium: ['dashboard', 'customers', 'loans', 'payments', 'calculator', 'communications', 'reports', 'branches', 'audit', 'settings'],
  enterprise: ['dashboard', 'customers', 'loans', 'payments', 'calculator', 'communications', 'reports', 'branches', 'audit', 'settings'],
};

const ALL_MODULES = [
  { id: 'dashboard', labelKey: 'ui.module_dashboard' },
  { id: 'customers', labelKey: 'ui.module_customers' },
  { id: 'loans', labelKey: 'ui.module_loans' },
  { id: 'payments', labelKey: 'ui.module_payments' },
  { id: 'calculator', labelKey: 'ui.module_calculator' },
  { id: 'communications', labelKey: 'ui.module_communications' },
  { id: 'reports', labelKey: 'ui.module_reports' },
  { id: 'branches', labelKey: 'ui.module_branches' },
  { id: 'audit', labelKey: 'ui.module_audit' },
  { id: 'settings', labelKey: 'ui.module_settings' },
];

export default function OrganizationsView({ lang = 'en', showSummary = false, onEnterWorkspace, openCreateTrigger = 0 }) {
  const narrowSearch = useMediaQuery('(max-width: 480px)');
  const { user, refreshWorkspace, enterManagedOrg } = useWorkspace();
  const [orgs, setOrgs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Create Organization Wizard
  const [showCreateOrg, setShowCreateOrg] = useState(false);
  const [orgForm, setOrgForm] = useState({
    name: '',
    branch_name: 'Main Branch',
    branch_code: 'MAIN-01',
    currency: 'INR',
    operating_mode: 'medium',
    enabled_modules: MODE_DEFAULT_MODULES.medium,
    owner_name: '',
    owner_email: '',
    owner_password: '',
  });
  const [creatingOrg, setCreatingOrg] = useState(false);
  const [createOrgError, setCreateOrgError] = useState('');
  const [onboardedCreds, setOnboardedCreds] = useState(null);

  // Organization Detail View
  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Edit Organization Modal
  const [editOrg, setEditOrg] = useState(null);
  const [editOrgForm, setEditOrgForm] = useState({
    name: '',
    phone: '',
    address: '',
    receipt_prefix: '',
    status: 'active',
    operating_mode: 'medium',
    enabled_modules: [],
  });
  const [savingOrg, setSavingOrg] = useState(false);
  const [editOrgError, setEditOrgError] = useState('');

  // Edit / Deactivate Staff inside Organization Detail
  const [editStaff, setEditStaff] = useState(null);
  const [editStaffForm, setEditStaffForm] = useState({ name: '', role_slug: '', branch_id: '', password: '' });
  const [editStaffError, setEditStaffError] = useState('');
  const [staffBusy, setStaffBusy] = useState(false);
  const [reasonModalState, setReasonModalState] = useState(null);
  const [reasonError, setReasonError] = useState('');

  // Support Access Modal
  const [supportTargetOrg, setSupportTargetOrg] = useState(null);
  const [supportForm, setSupportForm] = useState({ reason: '', scope: 'read_only', duration_minutes: 30 });
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportError, setSupportError] = useState('');

  function openSupportAccessModal(org) {
    setSupportTargetOrg(org);
    setSupportForm({ reason: '', scope: 'read_only', duration_minutes: 30 });
    setSupportError('');
  }

  async function handleStartSupportAccess(e) {
    e.preventDefault();
    if (!supportTargetOrg) return;
    if ((supportForm.reason || '').trim().length < 5) {
      setSupportError(trText(lang, 'ui.please_provide_a_reason_at_least_5_characters'));
      return;
    }
    setSupportBusy(true);
    setSupportError('');
    try {
      await enterManagedOrg(supportTargetOrg, supportForm);
      setSupportTargetOrg(null);
      onEnterWorkspace?.();
    } catch (err) {
      setSupportError(err.message);
    } finally {
      setSupportBusy(false);
    }
  }

  async function loadOrganizations() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/organizations');
      setOrgs(res.organizations || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOrganizations();
  }, []);

  useEffect(() => {
    if (openCreateTrigger > 0) {
      setShowCreateOrg(true);
    }
  }, [openCreateTrigger]);

  const filteredOrgs = orgs.filter((org) => {
    if (modeFilter !== 'all' && org.operating_mode !== modeFilter) return false;
    const statusVal = org.status === 'suspended' ? 'suspended' : 'active';
    if (statusFilter !== 'all' && statusVal !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hay = `${org.name || ''} ${org.slug || ''} ${org.owner_name || ''} ${org.owner_email || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  async function openOrgDetail(orgId) {
    setDetailLoading(true);
    setError('');
    try {
      const data = await apiFetch(`/organizations/${orgId}`);
      setDetailData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setDetailLoading(false);
    }
  }

  function startEditOrg(org) {
    setEditOrg(org);
    setEditOrgForm({
      name: org.name || '',
      phone: org.phone || org.settings?.phone || '',
      address: org.address || org.settings?.address || '',
      receipt_prefix: org.receipt_prefix || org.settings?.loan_prefix || '',
      status: org.status || 'active',
      operating_mode: org.operating_mode || 'medium',
      enabled_modules: Array.isArray(org.enabled_modules)
        ? org.enabled_modules
        : MODE_DEFAULT_MODULES[org.operating_mode] || MODE_DEFAULT_MODULES.medium,
    });
    setEditOrgError('');
  }

  async function handleSaveEditOrg(e) {
    e.preventDefault();
    if (!editOrg) return;
    setSavingOrg(true);
    setEditOrgError('');
    setMessage('');
    try {
      await apiFetch(`/organizations/${editOrg.id}`, {
        method: 'PATCH',
        body: JSON.stringify(editOrgForm),
      });
      const updatedOrgId = editOrg.id;
      setEditOrg(null);
      setMessage(trText(lang, 'ui.organization_updated_successfully'));
      await loadOrganizations();
      if (detailData?.organization?.id === updatedOrgId) {
        await openOrgDetail(updatedOrgId);
      }
      if (user?.organization_id === updatedOrgId) {
        await refreshWorkspace();
      }
    } catch (err) {
      setEditOrgError(err.message);
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleCreateOrganization(e) {
    e.preventDefault();
    setCreatingOrg(true);
    setCreateOrgError('');
    setOnboardedCreds(null);
    try {
      const res = await apiFetch('/organizations', {
        method: 'POST',
        body: JSON.stringify(orgForm),
      });
      setOnboardedCreds(res.credentials);
      setShowCreateOrg(false);
      setOrgForm({
        name: '',
        branch_name: 'Main Branch',
        branch_code: 'MAIN-01',
        currency: 'INR',
        operating_mode: 'medium',
        enabled_modules: MODE_DEFAULT_MODULES.medium,
        owner_name: '',
        owner_email: '',
        owner_password: '',
      });
      await loadOrganizations();
    } catch (err) {
      setCreateOrgError(err.message);
    } finally {
      setCreatingOrg(false);
    }
  }

  async function handleSaveStaffEdit(e) {
    e.preventDefault();
    if (!editStaff) return;
    setStaffBusy(true);
    setEditStaffError('');
    try {
      const payload = {
        full_name: editStaffForm.name,
        branch_id: editStaffForm.branch_id ? Number(editStaffForm.branch_id) : undefined,
      };
      if (editStaff.id !== user?.id && editStaffForm.role_slug) {
        payload.role_slug = editStaffForm.role_slug;
      }
      if (editStaffForm.password && editStaffForm.password.trim() !== '') {
        payload.password = editStaffForm.password;
      }
      await apiFetch(`/users/${editStaff.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setEditStaff(null);
      if (detailData?.organization?.id) {
        await openOrgDetail(detailData.organization.id);
      }
    } catch (err) {
      setEditStaffError(err.message);
    } finally {
      setStaffBusy(false);
    }
  }

  async function handleConfirmStaffStatus(reason) {
    if (!reasonModalState) return;
    setStaffBusy(true);
    setReasonError('');
    try {
      const { mode, targetUser } = reasonModalState;
      await apiFetch(`/users/${targetUser.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: mode === 'reactivate', reason }),
      });
      setReasonModalState(null);
      if (detailData?.organization?.id) {
        await openOrgDetail(detailData.organization.id);
      }
    } catch (err) {
      setReasonError(err.message);
    } finally {
      setStaffBusy(false);
    }
  }

  const totalStaff = orgs.reduce((acc, o) => acc + Number(o.staff_count || o.user_count || 0), 0);
  const totalCustomers = orgs.reduce((acc, o) => acc + Number(o.customers_count || 0), 0);
  const totalActiveLoans = orgs.reduce((acc, o) => acc + Number(o.active_loans_count || 0), 0);

  return (
    <div className="stack stack-gap-4">
      {message && (
        <div className="alert alert-success">
          <CheckCircle2 size={17} />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="alert alert-danger" role="alert">
          <AlertTriangle size={17} />
          <span>{error}</span>
        </div>
      )}

      {showSummary && (
        <div className="grid-12">
          <div className="col-3 stat-tile">
            <span className="stat-tile-label">{trText(lang, 'ui.organizations_2')}</span>
            <span className="stat-tile-value">{orgs.length}</span>
          </div>
          <div className="col-3 stat-tile">
            <span className="stat-tile-label">{trText(lang, 'ui.total_staff')}</span>
            <span className="stat-tile-value">{totalStaff}</span>
          </div>
          <div className="col-3 stat-tile">
            <span className="stat-tile-label">{trText(lang, 'ui.total_customers')}</span>
            <span className="stat-tile-value">{totalCustomers}</span>
          </div>
          <div className="col-3 stat-tile">
            <span className="stat-tile-label">{trText(lang, 'ui.active_loans_2')}</span>
            <span className="stat-tile-value">{totalActiveLoans}</span>
          </div>
        </div>
      )}

      {onboardedCreds && (
        <div className="alert alert-success flex-col items-start gap-[6px]">
          <div className="row row-between w-full">
            <strong>
              {trText(lang, 'ui.organization_business_admin_created')}
            </strong>
            <Button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() =>
                navigator.clipboard.writeText(
                  `Organization: ${onboardedCreds.organization}\nEmail: ${onboardedCreds.email}\nPassword: ${onboardedCreds.initial_password}`
                )
              }
            >
              <Copy size={12} aria-hidden="true" /> {trText(lang, 'ui.copy')}
            </Button>
          </div>
          <div className="text-sm tabular">
            {trText(lang, 'ui.org_colon')} <strong>{onboardedCreds.organization}</strong> • {trText(lang, 'ui.login_colon')} <strong>{onboardedCreds.email}</strong> • {trText(lang, 'ui.password_colon')} <strong>{onboardedCreds.initial_password}</strong>
          </div>
        </div>
      )}

      {/* Organizations Directory */}
      <Card className="shadow-none card card-flush">
        <div className="table-toolbar flex-wrap gap-[10px]">
          <div className="row row-gap-2">
            <Building2 size={18} style={{ color: 'var(--primary)' }} />
            <strong className="text-md tamil-text">
              {trText(lang, 'ui.platform_organizations')} ({filteredOrgs.length})
            </strong>
          </div>
          <div className="row row-gap-2 row-wrap org-toolbar-controls" style={{ marginLeft: 'auto' }}>
            <div style={{ position: 'relative', minWidth: 200 }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="input"
                style={{ paddingLeft: 30, height: 36, fontSize: 13 }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={trText(lang, narrowSearch ? 'ui.search_short_org' : 'ui.search_org_or_owner')}
              />
            </div>
            <select
              className="select"
              style={{ height: 36, fontSize: 13, width: 'auto', minWidth: 120 }}
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              aria-label={trText(lang, 'ui.filter_by_mode')}
            >
              <option value="all">{trText(lang, 'ui.all_modes')}</option>
              <option value="solo">{trText(lang, 'ui.mode_solo')}</option>
              <option value="small">{trText(lang, 'ui.mode_small')}</option>
              <option value="medium">{trText(lang, 'ui.mode_medium')}</option>
              <option value="enterprise">{trText(lang, 'ui.mode_enterprise')}</option>
            </select>
            <select
              className="select"
              style={{ height: 36, fontSize: 13, width: 'auto', minWidth: 120 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label={trText(lang, 'ui.filter_by_status')}
            >
              <option value="all">{trText(lang, 'ui.all_status')}</option>
              <option value="active">{trText(lang, 'ui.active')}</option>
              <option value="suspended">{trText(lang, 'ui.suspended')}</option>
            </select>
            <Button type="button" className="btn btn-primary org-create-btn" onClick={() => setShowCreateOrg(true)}>
              <Plus size={15} />
              {trText(lang, 'ui.create_organization_business_admin')}
            </Button>
          </div>
        </div>

        <div>
          {loading ? (
            <div style={{ padding: 24 }}>
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} style={{ marginBottom: 10 }}>
                  <Skeleton height={22} />
                </div>
              ))}
            </div>
          ) : filteredOrgs.length === 0 ? (
            <EmptyState icon={Building2} title={trText(lang, 'ui.no_organizations_found')} />
          ) : (
            <div className="table-wrap">
              <table className="table org-table">
                <thead>
                  <tr>
                    <th>{trText(lang, 'ui.organization')}</th>
                    <th className="org-col-owner">{trText(lang, 'ui.business_owner')}</th>
                    <th className="org-col-mode">{trText(lang, 'ui.mode_2')}</th>
                    <th className="org-col-status">{trText(lang, 'ui.status')}</th>
                    <th className="num-right org-col-counts">{trText(lang, 'ui.branches_staff_customers')}</th>
                    <th className="num-right org-col-actions">{trText(lang, 'ui.actions')}</th>
                  </tr>
                </thead>
              <tbody>
                {filteredOrgs.map((org) => {
                  const isSuspended = org.status === 'suspended';
                  return (
                    <tr
                      key={org.id}
                      style={{ cursor: 'pointer' }}
                      tabIndex={0}
                      onClick={() => openOrgDetail(org.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openOrgDetail(org.id);
                        }
                      }}
                    >
                      <td className="table-name-cell">
                        <div className="cell-strong" title={org.name}>{org.name}</div>
                        <div className="cell-sub">{org.slug} • {org.currency || 'INR'}</div>
                      </td>
                      <td className="table-name-cell org-col-owner">
                        <div className="text-sm font-medium" title={org.owner_name || '—'}>{org.owner_name || '—'}</div>
                        <div className="cell-sub" title={org.owner_email || '—'}>{org.owner_email || '—'}</div>
                      </td>
                      <td className="table-nowrap org-col-mode">
                        <span className="pill-meta pill-meta-primary">
                          {modeLabel(lang, org.operating_mode)}
                        </span>
                      </td>
                      <td className="table-nowrap org-col-status">
                        <StatusBadge
                          status={isSuspended ? 'rejected' : 'active'}
                          lang={lang}
                          label={isSuspended ? trText(lang, 'ui.suspended') : trText(lang, 'ui.active')}
                        />
                      </td>
                      <td className="num-right tabular text-sm table-nowrap org-col-counts">
                        {org.branches_count ?? org.branch_count ?? 0} / {org.staff_count ?? org.user_count ?? 0} / {org.customers_count ?? 0}
                      </td>
                      <td className="num-right org-col-actions" onClick={(e) => e.stopPropagation()}>
                        <div className="table-actions">
                          <Button
                            type="button"
                            className="btn btn-xs btn-primary org-manage-btn"
                            onClick={() => openSupportAccessModal(org)}
                            title={trText(lang, 'ui.manage_workspace')}
                            aria-label={trText(lang, 'ui.manage_workspace')}
                          >
                            <ArrowRightCircle size={13} />
                            <span className="org-manage-label">{trText(lang, 'ui.manage_workspace')}</span>
                          </Button>
                          <button
                            type="button"
                            className="action-icon-btn action-icon-btn--blue org-act-inspect"
                            title={trText(lang, 'ui.inspect')}
                            data-tooltip={trText(lang, 'ui.inspect')}
                            aria-label={`${trText(lang, 'ui.inspect')} ${org.name}`}
                            onClick={() => openOrgDetail(org.id)}
                          >
                            <Eye size={13} />
                          </button>
                          <button
                            type="button"
                            className="action-icon-btn action-icon-btn--blue"
                            title={trText(lang, 'ui.edit')}
                            data-tooltip={trText(lang, 'ui.edit')}
                            aria-label={`${trText(lang, 'ui.edit')} ${org.name}`}
                            onClick={() => startEditOrg(org)}
                          >
                            <Pencil size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>

      {/* Organization Detail Modal — hidden while a child dialog is open so forms never stack */}
      {(detailData || detailLoading) && !editOrg && !editStaff && !reasonModalState && (
        <FpDialog open onOpenChange={(open) => { if (!open) { setDetailData(null); } }} className="modal modal-lg">
          
            {detailLoading ? (
              <div style={{ padding: 24 }}>
                <Skeleton height={28} width="50%" />
                <div style={{ marginTop: 14 }}>
                  <Skeleton height={160} />
                </div>
              </div>
            ) : (
              detailData && (
                <>
                  <div className="modal-header">
                    <div className="row row-gap-3" style={{ alignItems: 'flex-start', minWidth: 0 }}>
                      <Button
                        type="button"
                        className="btn btn-secondary btn-sm btn-icon"
                        onClick={() => setDetailData(null)}
                        aria-label={trText(lang, 'ui.back')}
                      >
                        <ArrowLeft size={16} aria-hidden="true" />
                      </Button>
                      <div>
                        <div className="row row-gap-2 row-wrap">
                          <h2 className="modal-title">{detailData.organization.name}</h2>
                          <span className="pill-meta pill-meta-primary">
                            {modeLabel(lang, detailData.organization.operating_mode)}
                          </span>
                          <span
                            className={`badge badge-dot ${
                              detailData.organization.status === 'suspended' ? 'badge-overdue' : 'badge-active'
                            }`}
                          >
                            {detailData.organization.status === 'suspended'
                              ? trText(lang, 'ui.suspended')
                              : trText(lang, 'ui.active')}
                          </span>
                        </div>
                        <div className="modal-subtitle">
                          {detailData.organization.slug} • {detailData.organization.currency}
                          {detailData.organization.phone ? ` • ${detailData.organization.phone}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="row row-gap-2">
                      <Button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          const target = detailData.organization;
                          setDetailData(null);
                          openSupportAccessModal(target);
                        }}
                      >
                        <ArrowRightCircle size={14} />
                        {trText(lang, 'ui.manage_workspace')}
                      </Button>
                      <Button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => startEditOrg(detailData.organization)}
                      >
                        <Pencil size={14} />
                        {trText(lang, 'ui.edit_organization')}
                      </Button>
                    </div>
                  </div>

                  {/* Quick Summary Tiles */}
                  <div className="grid-12 mb-4">
                    <div className="col-4 stat-tile">
                      <span className="stat-tile-label"><GitBranch size={11} aria-hidden="true" /> {trText(lang, 'ui.branches')}</span>
                      <span className="stat-tile-value">{detailData.branches?.length || 0}</span>
                    </div>
                    <div className="col-4 stat-tile">
                      <span className="stat-tile-label"><Users size={11} aria-hidden="true" /> {trText(lang, 'ui.staff')}</span>
                      <span className="stat-tile-value">{detailData.staff?.length || 0}</span>
                    </div>
                    <div className="col-4 stat-tile">
                      <span className="stat-tile-label"><FileSpreadsheet size={11} aria-hidden="true" /> {trText(lang, 'ui.active_loans')}</span>
                      <span className="stat-tile-value">{detailData.organization.active_loans_count || 0}</span>
                    </div>
                  </div>

                  {/* Business Owner & Staff List */}
                  <h3 className="text-md font-semibold" style={{ margin: '8px 0 10px' }}>
                    {trText(lang, 'ui.business_owner_staff')} ({detailData.staff?.length || 0})
                  </h3>
                  <div className="table-wrap" tabIndex={0} role="region" aria-label={trText(lang, 'ui.table_scroll_region')} style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
                    <table className="table">
                      <thead>
                        <tr>
                          <th>{trText(lang, 'ui.name')}</th>
                          <th>{trText(lang, 'ui.role')}</th>
                          <th>{trText(lang, 'ui.branch')}</th>
                          <th>{trText(lang, 'ui.status')}</th>
                          <th>{trText(lang, 'ui.actions')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(detailData.staff || []).map((st) => {
                          const active = st.is_active !== false;
                          const isSelf = st.id === user?.id;
                          return (
                            <tr key={st.id}>
                              <td>
                                <div className="cell-strong">{st.name}</div>
                                <div className="cell-sub">{st.email}</div>
                              </td>
                              <td><span className="pill-meta">{st.role_name || st.role}</span></td>
                              <td className="muted">{st.branch_name || '—'}</td>
                              <td>
                                <span className={`badge badge-dot ${active ? 'badge-active' : 'badge-overdue'}`}>
                                  {active ? trText(lang, 'ui.active') : trText(lang, 'ui.deactivated')}
                                </span>
                              </td>
                              <td>
                                <div className="row row-gap-2 whitespace-nowrap">
                                  <Button
                                    type="button"
                                    className="btn btn-xs btn-secondary"
                                    onClick={() => {
                                      setEditStaff(st);
                                      setEditStaffForm({
                                        name: st.name || '',
                                        role_slug: st.role_slug || st.role || 'business_owner',
                                        branch_id: st.branch_id ? String(st.branch_id) : '',
                                        password: '',
                                      });
                                      setEditStaffError('');
                                    }}
                                  >
                                    <Pencil size={12} aria-hidden="true" /> {trText(lang, 'ui.edit')}
                                  </Button>
                                  {!isSelf && (
                                    <Button
                                      type="button"
                                      className="btn btn-xs btn-secondary"
                                      onClick={() => {
                                        setReasonModalState({
                                          mode: active ? 'deactivate' : 'reactivate',
                                          targetUser: st,
                                        });
                                        setReasonError('');
                                      }}
                                    >
                                      {active ? <UserX size={12} aria-hidden="true" /> : <UserCheck size={12} aria-hidden="true" />}
                                      {active ? trText(lang, 'ui.deactivate') : trText(lang, 'ui.reactivate')}
                                    </Button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )
            )}
          
        </FpDialog>
      )}

      {/* Edit Organization Modal */}
      {editOrg && (
        <FpDialog open onOpenChange={(open) => { if (!open) { setEditOrg(null); } }} className="modal modal-lg">
          
            <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
              <Button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => setEditOrg(null)} aria-label={trText(lang, 'ui.back')}>
                <ArrowLeft size={16} aria-hidden="true" />
              </Button>
              <div>
                <h2 className="modal-title">{trText(lang, 'ui.edit_organization')}</h2>
                <div className="modal-subtitle">{editOrg.slug}</div>
              </div>
            </div>
            <form onSubmit={handleSaveEditOrg}>
              {editOrgError && (
                <div className="alert alert-danger mb-3" role="alert">
                  <AlertTriangle size={16} />
                  <span>{editOrgError}</span>
                </div>
              )}
              <div className="grid-12" style={{ gap: 12, marginBottom: 14 }}>
                <div className="col-6 form-group">
                  <label className="form-label" htmlFor="org-field-1">{trText(lang, 'ui.organization_name')}</label>
                  <input id="org-field-1"
                    className="input"
                    required
                    value={editOrgForm.name}
                    onChange={(e) => setEditOrgForm({ ...editOrgForm, name: e.target.value })}
                  />
                </div>
                <div className="col-3 form-group">
                  <label className="form-label" htmlFor="org-field-2">{trText(lang, 'ui.status')}</label>
                  <select id="org-field-2"
                    className="select"
                    value={editOrgForm.status}
                    onChange={(e) => setEditOrgForm({ ...editOrgForm, status: e.target.value })}
                  >
                    <option value="active">{trText(lang, 'ui.active')}</option>
                    <option value="suspended">{trText(lang, 'ui.suspended')}</option>
                  </select>
                </div>
                <div className="col-3 form-group">
                  <label className="form-label" htmlFor="org-field-3">{trText(lang, 'ui.operating_mode')}</label>
                  <select id="org-field-3"
                    className="select"
                    value={editOrgForm.operating_mode}
                    onChange={(e) => {
                      const mode = e.target.value;
                      setEditOrgForm({
                        ...editOrgForm,
                        operating_mode: mode,
                        enabled_modules: MODE_DEFAULT_MODULES[mode] || MODE_DEFAULT_MODULES.medium,
                      });
                    }}
                  >
                    {OPERATING_MODES.map((m) => (
                      <option key={m.id} value={m.id}>
                        {trText(lang, m.labelKey)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-4 form-group">
                  <label className="form-label" htmlFor="org-field-4">{trText(lang, 'ui.contact_phone')}</label>
                  <input id="org-field-4"
                    className="input"
                    value={editOrgForm.phone}
                    onChange={(e) => setEditOrgForm({ ...editOrgForm, phone: e.target.value })}
                  />
                </div>
                <div className="col-4 form-group">
                  <label className="form-label" htmlFor="org-field-5">{trText(lang, 'ui.receipt_prefix')}</label>
                  <input id="org-field-5"
                    className="input"
                    value={editOrgForm.receipt_prefix}
                    onChange={(e) => setEditOrgForm({ ...editOrgForm, receipt_prefix: e.target.value })}
                  />
                </div>
                <div className="col-4 form-group">
                  <label className="form-label" htmlFor="org-field-6">{trText(lang, 'ui.address')}</label>
                  <input id="org-field-6"
                    className="input"
                    value={editOrgForm.address}
                    onChange={(e) => setEditOrgForm({ ...editOrgForm, address: e.target.value })}
                  />
                </div>
                <div className="col-12 form-group">
                  <label className="form-label">{trText(lang, 'ui.enabled_modules')}</label>
                  <div className="row row-wrap gap-2">
                    {ALL_MODULES.map((m) => {
                      const checked = editOrgForm.enabled_modules.includes(m.id);
                      return (
                        <label key={m.id} className="chip" style={{ cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={m.id === 'settings'}
                            onChange={() => {
                              const next = checked
                                ? editOrgForm.enabled_modules.filter((id) => id !== m.id)
                                : [...editOrgForm.enabled_modules, m.id];
                              setEditOrgForm({ ...editOrgForm, enabled_modules: next });
                            }}
                          />
                          <span>{trText(lang, m.labelKey)}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <Button type="button" className="btn btn-secondary" onClick={() => setEditOrg(null)} disabled={savingOrg}>
                  {trText(lang, 'ui.cancel')}
                </Button>
                <Button type="submit" className="btn btn-primary" disabled={savingOrg}>
                  {savingOrg ? (trText(lang, 'ui.saving')) : (trText(lang, 'ui.save_organization'))}
                </Button>
              </div>
            </form>
          
        </FpDialog>
      )}

      {/* Create Organization & Business Admin Modal */}
      {showCreateOrg && (
        <FpDialog open onOpenChange={(open) => { if (!open) { setShowCreateOrg(false); } }} className="modal modal-lg">
          
            <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
              <Button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => setShowCreateOrg(false)} aria-label={trText(lang, 'ui.back')}>
                <ArrowLeft size={16} aria-hidden="true" />
              </Button>
              <div>
                <h2 className="modal-title tamil-text">
                  {trText(lang, 'ui.create_organization_business_admin_2')}
                </h2>
              </div>
            </div>
            <form onSubmit={handleCreateOrganization}>
              {createOrgError && (
                <div className="alert alert-danger mb-3" role="alert">
                  <AlertTriangle size={16} />
                  <span>{createOrgError}</span>
                </div>
              )}
              <div className="grid-12" style={{ gap: 12, marginBottom: 14 }}>
                <div className="col-6 form-group">
                  <label className="form-label" htmlFor="org-field-7">{trText(lang, 'ui.organization_name')}</label>
                  <input id="org-field-7"
                    className="input"
                    required
                    value={orgForm.name}
                    onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                    placeholder={trText(lang, 'ui.org_name_placeholder')}
                  />
                </div>
                <div className="col-4 form-group">
                  <label className="form-label" htmlFor="org-field-8">{trText(lang, 'ui.primary_branch_name')}</label>
                  <input id="org-field-8"
                    className="input"
                    required
                    value={orgForm.branch_name}
                    onChange={(e) => setOrgForm({ ...orgForm, branch_name: e.target.value })}
                  />
                </div>
                <div className="col-2 form-group">
                  <label className="form-label" htmlFor="org-field-9">{trText(lang, 'ui.code')}</label>
                  <input id="org-field-9"
                    className="input"
                    required
                    value={orgForm.branch_code}
                    onChange={(e) => setOrgForm({ ...orgForm, branch_code: e.target.value })}
                  />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label" htmlFor="org-field-10">{trText(lang, 'ui.operating_mode_preset')}</label>
                  <select id="org-field-10"
                    className="select"
                    value={orgForm.operating_mode}
                    onChange={(e) => {
                      const mode = e.target.value;
                      setOrgForm({
                        ...orgForm,
                        operating_mode: mode,
                        enabled_modules: MODE_DEFAULT_MODULES[mode] || MODE_DEFAULT_MODULES.medium,
                      });
                    }}
                  >
                    {OPERATING_MODES.map((m) => (
                      <option key={m.id} value={m.id}>
                        {trText(lang, m.labelKey)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-6 form-group">
                  <label className="form-label" htmlFor="org-field-11">{trText(lang, 'ui.currency')}</label>
                  <input id="org-field-11"
                    className="input"
                    value={orgForm.currency}
                    onChange={(e) => setOrgForm({ ...orgForm, currency: e.target.value })}
                  />
                </div>
                <div className="col-12 form-group">
                  <label className="form-label">{trText(lang, 'ui.enabled_modules')}</label>
                  <div className="row row-wrap gap-2">
                    {ALL_MODULES.map((m) => {
                      const checked = orgForm.enabled_modules.includes(m.id);
                      return (
                        <label key={m.id} className="chip" style={{ cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={m.id === 'settings'}
                            onChange={() => {
                              const next = checked
                                ? orgForm.enabled_modules.filter((id) => id !== m.id)
                                : [...orgForm.enabled_modules, m.id];
                              setOrgForm({ ...orgForm, enabled_modules: next });
                            }}
                          />
                          <span>{trText(lang, m.labelKey)}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <div className="col-4 form-group">
                  <label className="form-label" htmlFor="org-field-12">{trText(lang, 'ui.business_owner_name')}</label>
                  <input id="org-field-12"
                    className="input"
                    required
                    value={orgForm.owner_name}
                    onChange={(e) => setOrgForm({ ...orgForm, owner_name: e.target.value })}
                  />
                </div>
                <div className="col-4 form-group">
                  <label className="form-label" htmlFor="org-field-13">{trText(lang, 'ui.owner_email')}</label>
                  <input id="org-field-13"
                    type="email"
                    className="input"
                    required
                    value={orgForm.owner_email}
                    onChange={(e) => setOrgForm({ ...orgForm, owner_email: e.target.value })}
                  />
                </div>
                <div className="col-4 form-group">
                  <label className="form-label" htmlFor="org-field-14">{trText(lang, 'ui.initial_password')}</label>
                  <input id="org-field-14"
                    type="password"
                    className="input"
                    required
                    minLength={6}
                    value={orgForm.owner_password}
                    onChange={(e) => setOrgForm({ ...orgForm, owner_password: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <Button type="button" className="btn btn-secondary" onClick={() => setShowCreateOrg(false)}>
                  {trText(lang, 'ui.cancel')}
                </Button>
                <Button type="submit" className="btn btn-primary" disabled={creatingOrg}>
                  {creatingOrg ? (trText(lang, 'ui.creating')) : (trText(lang, 'ui.create_organization'))}
                </Button>
              </div>
            </form>
          
        </FpDialog>
      )}

      {/* Edit Staff / Business Owner inside Org Detail */}
      {editStaff && detailData && (
        <FpDialog open onOpenChange={(open) => { if (!open) { setEditStaff(null); } }} className="modal" style={{ maxWidth: 460 }}>
          
            <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
              <Button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => setEditStaff(null)} aria-label={trText(lang, 'ui.back')}>
                <ArrowLeft size={16} aria-hidden="true" />
              </Button>
              <div>
                <h2 className="modal-title">{trText(lang, 'ui.edit_user')}</h2>
                <div className="modal-subtitle">{editStaff.email}</div>
              </div>
            </div>
            <form onSubmit={handleSaveStaffEdit}>
              {editStaffError && (
                <div className="alert alert-danger mb-3" role="alert">
                  <AlertTriangle size={16} />
                  <span>{editStaffError}</span>
                </div>
              )}
              <div className="grid-12 gap-3">
                <div className="col-12 form-group">
                  <label className="form-label" htmlFor="org-field-15">{trText(lang, 'ui.full_name')}</label>
                  <input id="org-field-15"
                    className="input"
                    required
                    value={editStaffForm.name}
                    onChange={(e) => setEditStaffForm({ ...editStaffForm, name: e.target.value })}
                  />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label" htmlFor="org-field-16">{trText(lang, 'ui.role')}</label>
                  <select id="org-field-16"
                    className="select"
                    value={editStaffForm.role_slug}
                    disabled={editStaff.id === user?.id}
                    onChange={(e) => setEditStaffForm({ ...editStaffForm, role_slug: e.target.value })}
                  >
                    {(detailData.roles || []).map((r) => (
                      <option key={r.slug} value={r.slug}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-6 form-group">
                  <label className="form-label" htmlFor="org-field-17">{trText(lang, 'ui.branch')}</label>
                  <select id="org-field-17"
                    className="select"
                    value={editStaffForm.branch_id}
                    onChange={(e) => setEditStaffForm({ ...editStaffForm, branch_id: e.target.value })}
                  >
                    {(detailData.branches || []).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-12 form-group">
                  <label className="form-label" htmlFor="org-field-18">{trText(lang, 'ui.reset_password_optional')}</label>
                  <input id="org-field-18"
                    type="password"
                    className="input"
                    minLength={6}
                    placeholder={trText(lang, 'ui.leave_blank_to_keep_existing')}
                    value={editStaffForm.password}
                    onChange={(e) => setEditStaffForm({ ...editStaffForm, password: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <Button type="button" className="btn btn-secondary" onClick={() => setEditStaff(null)} disabled={staffBusy}>
                  {trText(lang, 'ui.cancel')}
                </Button>
                <Button type="submit" className="btn btn-primary" disabled={staffBusy}>
                  {staffBusy ? trText(lang, 'ui.saving') : trText(lang, 'ui.save_changes')}
                </Button>
              </div>
            </form>
          
        </FpDialog>
      )}

      {reasonModalState && (
        <ReasonModal
          lang={lang}
          title={
            reasonModalState.mode === 'deactivate'
              ? (trText(lang, 'ui.deactivate_account'))
              : (trText(lang, 'ui.reactivate_account'))
          }
          subtitle={`${reasonModalState.targetUser.name} (${reasonModalState.targetUser.email})`}
          confirmLabel={reasonModalState.mode === 'deactivate' ? trText(lang, 'ui.deactivate') : trText(lang, 'ui.reactivate')}
          confirmTone={reasonModalState.mode === 'reactivate' ? 'btn-primary' : 'btn-danger'}
          busy={staffBusy}
          error={reasonError}
          onClose={() => setReasonModalState(null)}
          onConfirm={handleConfirmStaffStatus}
        />
      )}

      {supportTargetOrg && (
        <FpDialog open onOpenChange={(open) => { if (!open) { !supportBusy && setSupportTargetOrg(null); } }} className="modal" style={{ maxWidth: 460 }}>
          
            <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
              <Button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => !supportBusy && setSupportTargetOrg(null)} aria-label={trText(lang, 'ui.back')}>
                <ArrowLeft size={16} aria-hidden="true" />
              </Button>
              <div>
                <h2 className="modal-title">
                  {trText(lang, 'ui.start_support_access')}
                </h2>
                <div className="modal-subtitle">{supportTargetOrg.name}</div>
              </div>
            </div>
            <form onSubmit={handleStartSupportAccess}>
              <div className="modal-body stack stack-gap-3">
                {supportError && (
                  <div className="alert alert-danger" role="alert">
                    <AlertTriangle size={16} />
                    <span>{supportError}</span>
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label" htmlFor="org-field-19">{trText(lang, 'ui.reason_for_access')}</label>
                  <textarea id="org-field-19"
                    className="input"
                    rows={3}
                    placeholder={trText(lang, 'ui.e_g_investigating_loan_approval_limit_issue')}
                    value={supportForm.reason}
                    onChange={(e) => setSupportForm((f) => ({ ...f, reason: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="org-field-20">{trText(lang, 'ui.access_scope')}</label>
                  <select id="org-field-20"
                    className="select"
                    value={supportForm.scope}
                    onChange={(e) => setSupportForm((f) => ({ ...f, scope: e.target.value }))}
                  >
                    <option value="read_only">{trText(lang, 'ui.read_only_inspection')}</option>
                    <option value="full_support">{trText(lang, 'ui.full_support_access_edit_enabled')}</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="org-field-21">{trText(lang, 'ui.duration')}</label>
                  <select id="org-field-21"
                    className="select"
                    value={supportForm.duration_minutes}
                    onChange={(e) => setSupportForm((f) => ({ ...f, duration_minutes: Number(e.target.value) }))}
                  >
                    <option value={15}>{trText(lang, 'ui.duration_15_mins')}</option>
                    <option value={30}>{trText(lang, 'ui.duration_30_mins')}</option>
                    <option value={60}>{trText(lang, 'ui.duration_60_mins')}</option>
                  </select>
                </div>
                <div className="text-xs muted">
                  {trText(lang, 'ui.this_session_is_logged_in_audit_logs_and_can_be')}
                </div>
              </div>
              <div className="modal-footer">
                <Button type="button" className="btn btn-secondary" disabled={supportBusy} onClick={() => setSupportTargetOrg(null)}>
                  {trText(lang, 'ui.cancel')}
                </Button>
                <Button type="submit" className="btn btn-primary" disabled={supportBusy}>
                  {supportBusy ? (trText(lang, 'ui.starting')) : (trText(lang, 'ui.start_support_session'))}
                </Button>
              </div>
            </form>
          
        </FpDialog>
      )}
    </div>
  );
}
