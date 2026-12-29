import React, { useState, useEffect, useMemo, useRef } from 'react';
import { FpDialog } from './ui/fp-dialog';
import {
  Settings,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Info,
  Lock,
  UserPlus,
  Copy,
  Check,
  Trash2,
  UserX,
  UserCheck,
  ArrowLeft,
  Pencil,
  Building2,
  Plus,
} from './icons';
import { MapPin, ShieldCheck as LucideShieldCheck, Info as LucideInfo } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, isAbortError } from '../api/client';
import { useWorkspace } from '../context/WorkspaceContext';
import { useMediaQuery } from '../lib/useMediaQuery';
import { formatINR, isTamil, trText, trFormat } from '../i18n/translations';
import { SUPER_ADMIN_ROLES, getCanonicalRoleSlug, getRoleLabel, sortStaffUsers } from '../lib/roleLabels';

function formatScopeLabel(scope, lang) {
  const key = String(scope || '').trim().toLowerCase();
  const ta = isTamil(lang);
  if (key === 'org' || key === 'organization' || key === 'all') return ta ? 'நிறுவனம்' : 'Organization';
  if (key === 'branch' || key === 'all_branches') return ta ? 'கிளை' : 'Branch';
  if (key === 'assigned' || key === 'self') return ta ? 'ஒதுக்கப்பட்டவை' : 'Assigned';
  return key ? key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '';
}

function formatScopeSentence(scope, lang) {
  const key = String(scope || '').trim().toLowerCase();
  const ta = isTamil(lang);
  if (key === 'org' || key === 'organization' || key === 'all') {
    return ta ? 'முழு நிறுவனத்திற்கும் அணுகல்' : 'Access scoped to entire organization';
  }
  if (key === 'branch' || key === 'all_branches') {
    return ta ? 'ஒதுக்கப்பட்ட கிளைக்கு அணுகல்' : 'Access scoped to assigned branch';
  }
  if (key === 'assigned' || key === 'self') {
    return ta ? 'ஒதுக்கப்பட்ட பதிவுகளுக்கு மட்டுமே அணுகல்' : 'Access scoped to assigned records';
  }
  return ta ? 'வரையறுக்கப்பட்ட அணுகல்' : 'Access scoped by role';
}

const MODULE_ORDER = [
  'dashboard',
  'customers',
  'loans',
  'payments',
  'loan_requests',
  'cashbook',
  'communications',
  'loan_products',
  'reports',
  'branches',
  'employees',
  'audit_logs',
  'audit',
  'settings',
];

function formatOrderedModuleList(modules, lang) {
  const unique = Array.from(new Set((modules || []).map((m) => String(m || '').trim().toLowerCase()).filter(Boolean)));
  unique.sort((a, b) => {
    const ia = MODULE_ORDER.indexOf(a);
    const ib = MODULE_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  return unique.map((m) => formatModuleLabel(m, lang)).join(', ');
}

function formatModuleLabel(mod, lang) {
  const key = String(mod || '').trim().toLowerCase();
  const mapEn = {
    dashboard: 'Dashboard',
    customers: 'Customers',
    loans: 'Loans',
    loan_products: 'Loan Products',
    loan_requests: 'Loan Requests',
    payments: 'Payments',
    cashbook: 'Cashbook',
    reports: 'Reports',
    communications: 'Communications',
    branches: 'Branches',
    employees: 'Staff',
    audit_logs: 'Audit Logs',
    audit: 'Audit',
    settings: 'Settings',
  };
  const mapTa = {
    dashboard: 'முகப்பு',
    customers: 'வாடிக்கையாளர்கள்',
    loans: 'கடன்கள்',
    loan_products: 'கடன் வகைகள்',
    loan_requests: 'கடன் கோரிக்கைகள்',
    payments: 'வசூல் பதிவு',
    cashbook: 'ரொக்கப் புத்தகம்',
    reports: 'அறிக்கைகள்',
    communications: 'தொடர்பு மையம்',
    branches: 'கிளைகள்',
    employees: 'பணியாளர்கள்',
    audit_logs: 'தணிக்கை பதிவுகள்',
    audit: 'தணிக்கை',
    settings: 'அமைப்புகள்',
  };
  if (isTamil(lang)) return mapTa[key] || mapEn[key] || key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return mapEn[key] || key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
import ReasonModal from './ReasonModal';
import { ScreenHeader } from './ScreenHeader';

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

export default function WorkspaceSettingsView({ lang = 'en', section = 'all', onBack }) {
  const { user, organization, operatingMode, recordScope, approvalLimit, can, isReadOnlyMode, refreshWorkspace } =
    useWorkspace();
  const isSmallMobile = useMediaQuery('(max-width: 767px)');
  const canWrite = !isReadOnlyMode;

  const isSuperAdminUser =
    Boolean(user?.is_super_admin) || ['super_admin', 'platform_super_admin'].includes(user?.role);
  const isOwnerOrSuper = isSuperAdminUser || user?.role === 'business_owner';
  const canViewUsers = can('employees', 'view');
  const canCreateUsers = can('employees', 'create');
  const canUpdateUsers = can('employees', 'update');
  const canDeleteUsers = can('employees', 'delete');

  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  // Organization Profile (Business Owner / Super Admin)
  const [orgName, setOrgName] = useState(organization?.name || '');
  const [orgPhone, setOrgPhone] = useState(organization?.settings?.phone || '');
  const [orgAddress, setOrgAddress] = useState(organization?.settings?.address || '');
  const [loanPrefix, setLoanPrefix] = useState(organization?.settings?.loan_prefix || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Public Lender Directory (opt-in, default ON)
  const DIR_LOAN_TYPES = ['Personal Loan', 'Business Loan', 'Gold Loan', 'Vehicle Loan', 'Home Loan', 'Emergency Loan'];
  const [dirForm, setDirForm] = useState({
    is_listed: true,
    is_verified: false,
    display_name: '',
    city: '',
    area: '',
    pincode: '',
    address: '',
    latitude: '',
    longitude: '',
    loan_types: [],
    min_amount: '',
    max_amount: '',
    indicative_rate_note: '',
    working_hours: '',
  });
  const [dirLoading, setDirLoading] = useState(false);
  const [dirSaving, setDirSaving] = useState(false);
  const [dirError, setDirError] = useState('');
  const [dirGpsLoading, setDirGpsLoading] = useState(false);

  useEffect(() => {
    if (!isOwnerOrSuper || (section !== 'all' && section !== 'settings')) return undefined;
    if (isSuperAdminUser && !organization?.id) return undefined;
    const ac = new AbortController();
    setDirLoading(true);
    setDirError('');
    apiFetch('/lender-directory/me', { signal: ac.signal })
      .then((d) => {
        setDirForm({
          is_listed: Boolean(d?.is_listed),
          is_verified: Boolean(d?.is_verified),
          display_name: d?.display_name || organization?.name || '',
          city: d?.city || '',
          area: d?.area || '',
          pincode: d?.pincode || '',
          address: d?.address || '',
          latitude: d?.latitude !== null && d?.latitude !== undefined ? String(d.latitude) : '',
          longitude: d?.longitude !== null && d?.longitude !== undefined ? String(d.longitude) : '',
          loan_types: Array.isArray(d?.loan_types) ? d.loan_types : [],
          min_amount: d?.min_amount !== null && d?.min_amount !== undefined ? String(d.min_amount) : '',
          max_amount: d?.max_amount !== null && d?.max_amount !== undefined ? String(d.max_amount) : '',
          indicative_rate_note: d?.indicative_rate_note || '',
          working_hours: d?.working_hours || '',
        });
      })
      .catch((err) => {
        if (!isAbortError(err)) setDirError(err.message);
      })
      .finally(() => setDirLoading(false));
    return () => ac.abort();
  }, [isOwnerOrSuper, isSuperAdminUser, organization?.id, organization?.name, section]);

  function handleDirUseLocation() {
    if (!navigator.geolocation) {
      setDirError(trText(lang, 'ui.borrower_gps_unsupported'));
      return;
    }
    setDirGpsLoading(true);
    setDirError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDirForm((prev) => ({
          ...prev,
          latitude: String(Number(pos.coords.latitude.toFixed(5))),
          longitude: String(Number(pos.coords.longitude.toFixed(5))),
        }));
        setDirGpsLoading(false);
      },
      () => {
        setDirGpsLoading(false);
        setDirError(trText(lang, 'ui.borrower_gps_error'));
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  }

  function toggleDirLoanType(type) {
    setDirForm((prev) => {
      const exists = prev.loan_types.includes(type);
      return {
        ...prev,
        loan_types: exists ? prev.loan_types.filter((t) => t !== type) : [...prev.loan_types, type],
      };
    });
  }

  async function handleSaveDirectory(e) {
    e.preventDefault();
    setDirError('');
    setDirSaving(true);
    try {
      const saved = await apiFetch('/lender-directory/me', {
        method: 'PUT',
        body: JSON.stringify({
          is_listed: dirForm.is_listed,
          display_name: dirForm.display_name.trim(),
          city: dirForm.city.trim(),
          area: dirForm.area.trim() || null,
          pincode: dirForm.pincode.trim(),
          address: dirForm.address.trim() || null,
          latitude: dirForm.latitude.trim() === '' ? null : Number(dirForm.latitude),
          longitude: dirForm.longitude.trim() === '' ? null : Number(dirForm.longitude),
          loan_types: dirForm.loan_types,
          min_amount: dirForm.min_amount.trim() === '' ? null : Number(dirForm.min_amount),
          max_amount: dirForm.max_amount.trim() === '' ? null : Number(dirForm.max_amount),
          indicative_rate_note: dirForm.indicative_rate_note.trim() || null,
          working_hours: dirForm.working_hours.trim() || null,
        }),
      });
      setDirForm((prev) => ({ ...prev, is_listed: Boolean(saved.is_listed), is_verified: Boolean(saved.is_verified) }));
      toast.success(trText(lang, 'ui.dir_saved'));
    } catch (err) {
      setDirError(err.message);
    } finally {
      setDirSaving(false);
    }
  }

  useEffect(() => {
    setOrgName(organization?.name || '');
    setOrgPhone(organization?.settings?.phone || '');
    setOrgAddress(organization?.settings?.address || '');
    setLoanPrefix(organization?.settings?.loan_prefix || '');
  }, [organization]);

  // Staff Directory & Role Limits
  const [staffUsers, setStaffUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [allRoles, setAllRoles] = useState([]);
  const [branches, setBranches] = useState([]);
  const [limitDrafts, setLimitDrafts] = useState({});
  const [savingRoleId, setSavingRoleId] = useState(null);

  // Staff Create Form
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState('collection_agent');
  const [staffBranchId, setStaffBranchId] = useState('');
  const [staffApprovalLimit, setStaffApprovalLimit] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);
  const [userError, setUserError] = useState(null);
  const [provisionedCreds, setProvisionedCreds] = useState(null);
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [roleInfoOpen, setRoleInfoOpen] = useState(false);
  const roleInfoRef = useRef(null);

  useEffect(() => {
    if (!roleInfoOpen) return undefined;
    const onPointerDown = (e) => {
      if (roleInfoRef.current && !roleInfoRef.current.contains(e.target)) {
        setRoleInfoOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setRoleInfoOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [roleInfoOpen]);

  // Staff Edit & Reason Modal
  const [editTargetUser, setEditTargetUser] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', role_slug: '', branch_id: '', password: '' });
  const [editUserError, setEditUserError] = useState(null);
  const [reasonModalState, setReasonModalState] = useState(null);
  const [reasonModalError, setReasonModalError] = useState('');
  const [userActionBusy, setUserActionBusy] = useState(false);

  // Super Admin: Organizations Management & Onboarding Wizard
  const [orgsList, setOrgsList] = useState([]);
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
  const [editOrgTarget, setEditOrgTarget] = useState(null);
  const [editOrgMode, setEditOrgMode] = useState('medium');
  const [editOrgModules, setEditOrgModules] = useState([]);
  const [savingOrgEdit, setSavingOrgEdit] = useState(false);

  async function loadStaffDirectory() {
    if (!canViewUsers && !canCreateUsers) return;
    try {
      const res = await apiFetch('/users');
      setStaffUsers(res.users || []);
      setRoles(res.roles || []);
      setAllRoles(res.all_roles || res.roles || []);
      setBranches(res.branches || []);
      const drafts = {};
      for (const r of res.all_roles || res.roles || []) {
        drafts[r.id] = String(r.approval_limit ?? 0);
      }
      setLimitDrafts(drafts);
      if (res.branches?.[0] && !staffBranchId) setStaffBranchId(String(res.branches[0].id));
      if (res.roles?.some((r) => r.slug === 'collection_agent')) {
        setStaffRole((prev) => prev || 'collection_agent');
      } else if (res.roles?.[0]) {
        setStaffRole((prev) => prev || res.roles[0].slug);
      }
    } catch {
      // Handled gracefully
    }
  }

  async function loadOrganizations() {
    if (!isSuperAdminUser) return;
    try {
      const res = await apiFetch('/organizations');
      setOrgsList(res.organizations || []);
    } catch {
      // Handled gracefully
    }
  }

  useEffect(() => {
    loadStaffDirectory();
  }, [canViewUsers, canCreateUsers]);

  useEffect(() => {
    loadOrganizations();
  }, [isSuperAdminUser]);

  const selectedRolePreview = useMemo(() => {
    return roles.find((r) => r.slug === staffRole) || null;
  }, [roles, staffRole]);

  const limitConfigurableRoles = useMemo(() => {
    return allRoles.filter((r) => ['branch_manager', 'loan_officer'].includes(r.slug));
  }, [allRoles]);

  async function handleSaveOrgProfile(e) {
    e.preventDefault();
    if (!organization?.id || !isOwnerOrSuper) return;
    setSavingProfile(true);
    setMessage(null);
    setError(null);
    try {
      await apiFetch(`/organizations/${organization.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: orgName.trim(),
          settings: {
            phone: orgPhone.trim(),
            address: orgAddress.trim(),
            loan_prefix: loanPrefix.trim().toUpperCase(),
          },
        }),
      });
      await refreshWorkspace();
      setMessage(trText(lang, 'ui.organization_profile_updated'));
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveRoleLimit(role) {
    setSavingRoleId(role.id);
    setMessage(null);
    setError(null);
    try {
      await apiFetch(`/roles/${role.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ approval_limit: Number(limitDrafts[role.id] || 0) }),
      });
      await loadStaffDirectory();
      setMessage(trFormat(lang, 'ui.role_limit_updated', { role: role.name }));
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingRoleId(null);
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

  async function handleSaveEditOrg(e) {
    e.preventDefault();
    if (!editOrgTarget) return;
    setSavingOrgEdit(true);
    setError(null);
    try {
      await apiFetch(`/organizations/${editOrgTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          operating_mode: editOrgMode,
          enabled_modules: editOrgModules,
        }),
      });
      setEditOrgTarget(null);
      await loadOrganizations();
      if (editOrgTarget.id === organization?.id) {
        await refreshWorkspace();
      }
      setMessage(trText(lang, 'ui.organization_mode_and_modules_updated'));
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingOrgEdit(false);
    }
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    setCreatingUser(true);
    setUserError(null);
    setProvisionedCreds(null);
    try {
      const payload = {
        name: staffName,
        email: staffEmail,
        password: staffPassword,
        role_slug: staffRole,
        branch_id: staffBranchId ? Number(staffBranchId) : undefined,
      };
      if (['branch_manager', 'loan_officer'].includes(staffRole) && staffApprovalLimit !== '') {
        payload.approval_limit = Number(staffApprovalLimit);
      }
      const res = await apiFetch('/users', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setProvisionedCreds(res.credentials);
      setStaffName('');
      setStaffEmail('');
      setStaffPassword('');
      setStaffApprovalLimit('');
      await loadStaffDirectory();
    } catch (err) {
      setUserError(err.message);
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleSaveEditUser(e) {
    e.preventDefault();
    if (!editTargetUser) return;
    setUserActionBusy(true);
    setEditUserError(null);
    try {
      const payload = {
        full_name: editForm.name,
        branch_id: editForm.branch_id ? Number(editForm.branch_id) : undefined,
      };
      if (editTargetUser.id !== user?.id && editForm.role_slug) {
        payload.role_slug = editForm.role_slug;
      }
      if (editForm.password && editForm.password.trim() !== '') {
        payload.password = editForm.password;
      }
      await apiFetch(`/users/${editTargetUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setEditTargetUser(null);
      await loadStaffDirectory();
    } catch (err) {
      setEditUserError(err.message);
    } finally {
      setUserActionBusy(false);
    }
  }

  async function handleConfirmReasonAction(reason) {
    if (!reasonModalState) return;
    setUserActionBusy(true);
    setReasonModalError('');
    try {
      const { mode, user: target } = reasonModalState;
      if (mode === 'delete') {
        await apiFetch(`/users/${target.id}`, {
          method: 'DELETE',
          body: JSON.stringify({ reason }),
        });
      } else {
        await apiFetch(`/users/${target.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ is_active: mode === 'reactivate', reason }),
        });
      }
      setReasonModalState(null);
      await loadStaffDirectory();
    } catch (err) {
      setReasonModalError(err.message);
    } finally {
      setUserActionBusy(false);
    }
  }

  return (
    <div className="stack stack-gap-5">
      <ScreenHeader
        variant="centered"
        className="sh-centered--start sh-settings-head"
        title={trText(lang, section === 'branches' ? 'nav.branches' : isSmallMobile ? 'ui.settings_short' : 'nav.settings')}
        onBack={onBack}
        backLabel={trText(lang, 'ui.back')}
      />
      {!isOwnerOrSuper && (
        <div className="row row-end">
          <span className="pill-meta">
            <Lock size={12} /> {trText(lang, 'ui.read_only_2')}
          </span>
        </div>
      )}

      {message && (
        <div className="alert alert-success">
          <CheckCircle2 size={18} />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="alert alert-danger" role="alert">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* 1. Active Plan Summary (Read-Only) */}
      {(section === 'all' || section === 'settings') && (
      <div className="card">
        <div className="row row-between row-wrap row-gap-3" style={{ marginBottom: 10 }}>
          <div>
            <div className="text-xs muted" style={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {trText(lang, 'ui.active_plan_summary')}
            </div>
            <div className="row row-gap-2 row-wrap" style={{ marginTop: 4 }}>
              <span className="text-xl font-semibold">{organization?.name}</span>
              <span className="pill-meta pill-meta-primary">
                {modeLabel(lang, operatingMode)}
              </span>
            </div>
          </div>
          <div className="row row-gap-3 row-wrap text-sm" style={{ gap: '12px 16px' }}>
            <div>
              <span className="muted">{trText(lang, 'ui.approval_limit')} </span>
              <strong className="tabular">{formatINR(approvalLimit)}</strong>
            </div>
          </div>
        </div>
        <div className="text-xs muted row row-gap-2">
          <Info size={13} />
          <span className="tamil-text">
            {trText(lang, 'ui.contact_platform_super_admin_to_upgrade_operatin')}
          </span>
        </div>
      </div>
      )}

      {/* 2. Super Admin Only: Organizations & Business Owner Provisioning */}
      {isSuperAdminUser && (section === 'all' || section === 'organizations') && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title tamil-text">
                <Building2 size={18} style={{ color: 'var(--primary)' }} />
                {trText(lang, 'ui.organizations_business_admins')}
              </h2>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowCreateOrg(true)}>
              <Plus size={15} />
              {trText(lang, 'ui.create_organization_business_admin')}
            </button>
          </div>

          {onboardedCreds && (
            <div className="alert alert-success" style={{ marginBottom: 14, flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
              <div className="row row-between" style={{ width: '100%' }}>
                <strong>
                  {trText(lang, 'ui.organization_business_admin_created_2')}
                </strong>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => {
                    navigator.clipboard.writeText(
                      `Organization: ${onboardedCreds.organization}\nEmail: ${onboardedCreds.email}\nPassword: ${onboardedCreds.initial_password}`
                    );
                  }}
                >
                  <Copy size={12} aria-hidden="true" /> {trText(lang, 'ui.copy')}
                </button>
              </div>
              <div className="text-sm tabular">
                {trText(lang, 'ui.org_colon')} <strong>{onboardedCreds.organization}</strong> • {trText(lang, 'ui.login_colon')} <strong>{onboardedCreds.email}</strong> • {trText(lang, 'ui.password_colon')} <strong>{onboardedCreds.initial_password}</strong>
              </div>
            </div>
          )}

          <div className="table-wrap" style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>{trText(lang, 'ui.organization')}</th>
                  <th>{trText(lang, 'ui.mode_2')}</th>
                  <th>{trText(lang, 'ui.modules')}</th>
                  <th>{trText(lang, 'ui.branches_users')}</th>
                  <th>{trText(lang, 'ui.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {orgsList.map((org) => (
                  <tr key={org.id}>
                    <td>
                      <div className="cell-strong">{org.name}</div>
                      <div className="cell-sub">{org.slug} • {org.currency}</div>
                    </td>
                    <td>
                      <span className="pill-meta pill-meta-primary">
                        {modeLabel(lang, org.operating_mode)}
                      </span>
                    </td>
                    <td className="text-sm">{Array.isArray(org.enabled_modules) ? org.enabled_modules.length : 0} active</td>
                    <td className="text-sm tabular">{org.branch_count || 0} / {org.user_count || 0}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-xs btn-secondary"
                        onClick={() => {
                          setEditOrgTarget(org);
                          setEditOrgMode(org.operating_mode);
                          setEditOrgModules(
                            Array.isArray(org.enabled_modules)
                              ? org.enabled_modules
                              : MODE_DEFAULT_MODULES[org.operating_mode] || []
                          );
                        }}
                      >
                        <Pencil size={13} />
                        {trText(lang, 'ui.edit_mode_modules')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. Organization Profile (Business Owner & Super Admin) */}
      {isOwnerOrSuper && (section === 'all' || section === 'settings') && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title tamil-text">
                <Settings size={18} style={{ color: 'var(--primary)' }} />
                {trText(lang, 'ui.organization_profile')}
              </h2>
            </div>
          </div>
          <form onSubmit={handleSaveOrgProfile}>
            <div className="grid-12" style={{ gap: 12 }}>
              <div className="col-6 form-group">
                <label className="form-label" htmlFor="ws-org-name">{trText(lang, 'ui.company_display_name')}</label>
                <input id="ws-org-name" className="input" required disabled={!canWrite} value={orgName} onChange={(e) => setOrgName(e.target.value)} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label" htmlFor="ws-org-phone">{trText(lang, 'ui.contact_phone_2')}</label>
                <input id="ws-org-phone" className="input" disabled={!canWrite} value={orgPhone} onChange={(e) => setOrgPhone(e.target.value)} placeholder="+91 98400 00000" />
              </div>
              <div className="col-8 form-group">
                <label className="form-label" htmlFor="ws-org-address">{trText(lang, 'ui.registered_address')}</label>
                <input id="ws-org-address" className="input" disabled={!canWrite} value={orgAddress} onChange={(e) => setOrgAddress(e.target.value)} placeholder={trText(lang, 'ui.address_placeholder')} />
              </div>
              <div className="col-4 form-group">
                <label className="form-label" htmlFor="ws-loan-prefix">{trText(lang, 'ui.loan_receipt_prefix')}</label>
                <input id="ws-loan-prefix" className="input" disabled={!canWrite} value={loanPrefix} onChange={(e) => setLoanPrefix(e.target.value)} placeholder={trText(lang, 'ui.loan_prefix_placeholder')} />
              </div>
            </div>
            {canWrite && (
              <div className="row row-end">
                <button type="submit" className="btn btn-primary" disabled={savingProfile}>
                  {savingProfile ? (trText(lang, 'ui.saving')) : (trText(lang, 'ui.save_profile'))}
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* 3b. Public Lender Directory (Opt-in, Owner & Super Admin) */}
      {isOwnerOrSuper && (section === 'all' || section === 'settings') && (!isSuperAdminUser || organization?.id) && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title tamil-text">
                <MapPin size={18} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                {trText(lang, 'ui.dir_settings_title')}
                {dirForm.is_verified && (
                  <span className="badge badge-active" style={{ marginLeft: 8 }}>
                    <LucideShieldCheck size={12} aria-hidden="true" /> {trText(lang, 'ui.borrower_verified')}
                  </span>
                )}
              </h2>
              <p className="card-subtitle tamil-text">{trText(lang, 'ui.dir_settings_sub')}</p>
            </div>
          </div>
          {dirError && (
            <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
              <AlertTriangle size={16} />
              <span>{dirError}</span>
            </div>
          )}
          <form onSubmit={handleSaveDirectory}>
            <div className="form-group" style={{ marginBottom: 14 }}>
              <label className="row row-gap-2" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  disabled={!canWrite || dirLoading}
                  checked={dirForm.is_listed}
                  onChange={(e) => setDirForm((p) => ({ ...p, is_listed: e.target.checked }))}
                />
                <span className="font-semibold tamil-text">{trText(lang, 'ui.dir_is_listed_label')}</span>
              </label>
            </div>
            <div className="grid-12" style={{ gap: 12 }}>
              <div className="col-6 form-group">
                <label className="form-label tamil-text" htmlFor="dir-display-name">{trText(lang, 'ui.dir_display_name')}</label>
                <input id="dir-display-name" className="input" style={{ fontSize: 16 }} disabled={!canWrite} required value={dirForm.display_name} onChange={(e) => setDirForm((p) => ({ ...p, display_name: e.target.value }))} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label tamil-text" htmlFor="dir-city">{trText(lang, 'ui.dir_city')}</label>
                <input id="dir-city" className="input" style={{ fontSize: 16 }} disabled={!canWrite} required value={dirForm.city} onChange={(e) => setDirForm((p) => ({ ...p, city: e.target.value }))} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label tamil-text" htmlFor="dir-area">{trText(lang, 'ui.dir_area')}</label>
                <input id="dir-area" className="input" style={{ fontSize: 16 }} disabled={!canWrite} value={dirForm.area} onChange={(e) => setDirForm((p) => ({ ...p, area: e.target.value }))} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label tamil-text" htmlFor="dir-pincode">{trText(lang, 'ui.dir_pincode')}</label>
                <input id="dir-pincode" className="input tabular" style={{ fontSize: 16 }} disabled={!canWrite} required value={dirForm.pincode} onChange={(e) => setDirForm((p) => ({ ...p, pincode: e.target.value }))} />
              </div>
              <div className="col-12 form-group">
                <label className="form-label tamil-text" htmlFor="dir-address">{trText(lang, 'ui.dir_address')}</label>
                <input id="dir-address" className="input" style={{ fontSize: 16 }} disabled={!canWrite} value={dirForm.address} onChange={(e) => setDirForm((p) => ({ ...p, address: e.target.value }))} />
              </div>
              <div className="col-12 form-group">
                <span className="form-label tamil-text">{trText(lang, 'ui.dir_loan_types')}</span>
                <div className="grid grid-cols-2 gap-2.5 mt-1 md:flex md:flex-wrap md:gap-4">
                  {DIR_LOAN_TYPES.map((lt) => (
                    <label
                      key={lt}
                      className="inline-flex items-center gap-2.5 py-2 px-3 rounded-xl border border-slate-200 bg-white text-sm cursor-pointer select-none dark:border-[#3c3d41] dark:bg-[#292a2d] md:border-0 md:bg-transparent md:dark:bg-transparent md:p-0 md:gap-2"
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 accent-blue-600"
                        disabled={!canWrite}
                        checked={dirForm.loan_types.includes(lt)}
                        onChange={() => toggleDirLoanType(lt)}
                      />
                      <span>{lt.replace(' Loan', '')}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="space-y-4 mt-4">
              {/* Row 1: Min Loan Amount | Max Loan Amount (50/50 spine) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="form-group !mb-0 min-w-0">
                  <label className="form-label tamil-text" htmlFor="dir-min-amt">{trText(lang, 'ui.dir_min_amount')}</label>
                  <input
                    id="dir-min-amt"
                    type="number"
                    min={0}
                    className="input tabular-nums no-spinner !h-[42px] w-full"
                    style={{ fontSize: 16 }}
                    disabled={!canWrite}
                    value={dirForm.min_amount}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setDirForm((p) => ({ ...p, min_amount: e.target.value }))}
                  />
                </div>
                <div className="form-group !mb-0 min-w-0">
                  <label className="form-label tamil-text" htmlFor="dir-max-amt">{trText(lang, 'ui.dir_max_amount')}</label>
                  <input
                    id="dir-max-amt"
                    type="number"
                    min={0}
                    className="input tabular-nums no-spinner !h-[42px] w-full"
                    style={{ fontSize: 16 }}
                    disabled={!canWrite}
                    value={dirForm.max_amount}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setDirForm((p) => ({ ...p, max_amount: e.target.value }))}
                  />
                </div>
              </div>

              {/* Row 2: Indicative Rate Note | Working Hours (50/50 spine) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="form-group !mb-0 min-w-0">
                  <label className="form-label tamil-text" htmlFor="dir-rate-note">{trText(lang, 'ui.dir_rate_note')}</label>
                  <input
                    id="dir-rate-note"
                    className="input !h-[42px] w-full"
                    style={{ fontSize: 16 }}
                    disabled={!canWrite}
                    value={dirForm.indicative_rate_note}
                    onChange={(e) => setDirForm((p) => ({ ...p, indicative_rate_note: e.target.value }))}
                    placeholder={trText(lang, 'ui.dir_rate_note_placeholder')}
                  />
                </div>
                <div className="form-group !mb-0 min-w-0">
                  <label className="form-label tamil-text" htmlFor="dir-hours">{trText(lang, 'ui.dir_working_hours')}</label>
                  <input
                    id="dir-hours"
                    className="input !h-[42px] w-full"
                    style={{ fontSize: 16 }}
                    disabled={!canWrite}
                    value={dirForm.working_hours}
                    onChange={(e) => setDirForm((p) => ({ ...p, working_hours: e.target.value }))}
                    placeholder={trText(lang, 'ui.dir_working_hours_placeholder')}
                  />
                </div>
              </div>

              {/* Row 3: Left 50% (Lat + Lng) | Right 50% (compact Use current location button) */}
              <div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:items-end">
                  <div className="grid grid-cols-2 gap-3 min-w-0">
                    <div className="form-group !mb-0 min-w-0">
                      <label className="form-label tamil-text" htmlFor="dir-lat">{trText(lang, 'ui.dir_latitude')}</label>
                      <input
                        id="dir-lat"
                        type="number"
                        step="any"
                        className="input tabular-nums no-spinner !h-[42px] w-full"
                        style={{ fontSize: 16 }}
                        disabled={!canWrite}
                        value={dirForm.latitude}
                        onWheel={(e) => e.currentTarget.blur()}
                        onChange={(e) => setDirForm((p) => ({ ...p, latitude: e.target.value }))}
                      />
                    </div>
                    <div className="form-group !mb-0 min-w-0">
                      <label className="form-label tamil-text" htmlFor="dir-lng">{trText(lang, 'ui.dir_longitude')}</label>
                      <input
                        id="dir-lng"
                        type="number"
                        step="any"
                        className="input tabular-nums no-spinner !h-[42px] w-full"
                        style={{ fontSize: 16 }}
                        disabled={!canWrite}
                        value={dirForm.longitude}
                        onWheel={(e) => e.currentTarget.blur()}
                        onChange={(e) => setDirForm((p) => ({ ...p, longitude: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="flex md:items-end">
                    <button
                      type="button"
                      disabled={!canWrite || dirGpsLoading}
                      onClick={handleDirUseLocation}
                      className={`w-full sm:w-fit h-[42px] px-4 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium whitespace-nowrap bg-white border border-[#2563EB] text-[#2563EB] hover:bg-blue-50 dark:bg-transparent dark:border-blue-500/70 dark:text-blue-400 dark:hover:bg-blue-500/10 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${isTamil(lang) ? 'tamil-text' : ''}`}
                    >
                      <MapPin size={16} className="shrink-0" aria-hidden="true" />
                      <span>{dirGpsLoading ? trText(lang, 'ui.borrower_locating') : trText(lang, 'ui.dir_use_current_location')}</span>
                    </button>
                  </div>
                </div>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tamil-text">
                  {trText(lang, 'ui.dir_gps_hint')}
                </p>
              </div>
            </div>

            {canWrite && (
              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-[#3c3d41] flex justify-end">
                <button
                  type="submit"
                  disabled={dirSaving || dirLoading}
                  className={`w-full sm:w-auto h-10 px-5 rounded-full border-0 text-sm font-medium bg-[#2563EB] text-white hover:bg-[#1D4ED8] active:bg-[#1E40AF] cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 whitespace-nowrap ${isTamil(lang) ? 'tamil-text' : ''}`}
                >
                  {dirSaving ? trText(lang, 'ui.dir_saving') : trText(lang, 'ui.dir_save_btn')}
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* 4. Role Approval Limits (Business Owner & Super Admin) */}
      {isOwnerOrSuper && limitConfigurableRoles.length > 0 && (section === 'all' || section === 'settings') && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title tamil-text">
                <ShieldCheck size={18} style={{ color: 'var(--primary)' }} />
                {trText(lang, 'ui.role_approval_limits')}
              </h2>
            </div>
          </div>
          {/* Desktop table (unchanged) */}
          <div className="hidden md:block">
            <div className="table-wrap" style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>{trText(lang, 'ui.role')}</th>
                    <th>{trText(lang, 'ui.record_scope')}</th>
                    <th>{trText(lang, 'ui.approval_limit_2')}</th>
                    {canWrite && <th>{trText(lang, 'ui.action')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {limitConfigurableRoles.map((r) => (
                    <tr key={r.id}>
                      <td className="cell-strong">{r.name}</td>
                      <td>
                        <span className="pill-meta">{formatScopeLabel(r.record_scope, lang)}</span>
                      </td>
                      <td style={{ maxWidth: 200 }}>
                        {canWrite ? (
                          <input
                            type="number"
                            min={0}
                            className="input"
                            value={limitDrafts[r.id] ?? String(r.approval_limit ?? 0)}
                            onChange={(e) => setLimitDrafts({ ...limitDrafts, [r.id]: e.target.value })}
                          />
                        ) : (
                          <strong className="tabular">{formatINR(r.approval_limit ?? 0)}</strong>
                        )}
                      </td>
                      {canWrite && (
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            disabled={savingRoleId === r.id}
                            onClick={() => handleSaveRoleLimit(r)}
                          >
                            {savingRoleId === r.id ? '...' : (trText(lang, 'ui.update'))}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile stacked cards (<768px) */}
          <div className="md:hidden space-y-3">
            {limitConfigurableRoles.map((r) => (
              <div
                key={`mobile-limit-${r.id}`}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-3 dark:border-[#3c3d41] dark:bg-[#292a2d]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 truncate dark:text-slate-100">
                    {r.name}
                  </span>
                  <span className="pill-meta shrink-0">
                    {formatScopeLabel(r.record_scope, lang)}
                  </span>
                </div>
                <div>
                  <label
                    htmlFor={`role-limit-mobile-${r.id}`}
                    className="block text-xs font-medium text-slate-500 mb-1.5 dark:text-slate-400"
                  >
                    {trText(lang, 'ui.approval_limit_2')}
                  </label>
                  {canWrite ? (
                    <div className="flex items-center gap-2">
                      <input
                        id={`role-limit-mobile-${r.id}`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        className="input flex-1 min-w-0 w-auto tabular [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        value={limitDrafts[r.id] ?? String(r.approval_limit ?? 0)}
                        onChange={(e) => setLimitDrafts({ ...limitDrafts, [r.id]: e.target.value })}
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary shrink-0"
                        disabled={savingRoleId === r.id}
                        onClick={() => handleSaveRoleLimit(r)}
                      >
                        {savingRoleId === r.id ? '...' : (trText(lang, 'ui.update'))}
                      </button>
                    </div>
                  ) : (
                    <strong className="tabular text-sm">{formatINR(r.approval_limit ?? 0)}</strong>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. Staff Provisioning & Directory */}
      {(canCreateUsers || canViewUsers) && (section === 'all' || section === 'branches') && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title tamil-text">
                <UserPlus size={18} style={{ color: 'var(--primary)' }} />
                {trText(lang, 'ui.staff_accounts_provisioning')}
              </h2>
            </div>
          </div>

          {canCreateUsers && (
            <>
              {userError && (
                <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
                  <AlertTriangle size={16} />
                  <span>{userError}</span>
                </div>
              )}

              {provisionedCreds && (
                <div className="alert alert-success" style={{ marginBottom: 14, flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  <div className="row row-between" style={{ width: '100%' }}>
                    <strong>
                      {trText(lang, 'ui.staff_account_created_share_these_credentials')}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        navigator.clipboard.writeText(
                          `Email: ${provisionedCreds.email}\nPassword: ${provisionedCreds.initial_password}\nRole: ${provisionedCreds.role}\nBranch: ${provisionedCreds.branch}`
                        );
                        setCopiedCreds(true);
                        setTimeout(() => setCopiedCreds(false), 2000);
                      }}
                    >
                      {copiedCreds ? <Check size={13} /> : <Copy size={13} />}
                      {copiedCreds ? trText(lang, 'ui.copied') : trText(lang, 'ui.copy')}
                    </button>
                  </div>
                  <div className="text-sm tabular">
                    {trText(lang, 'ui.login_id')}: <strong>{provisionedCreds.email}</strong> • {trText(lang, 'ui.initial_password')}: <strong>{provisionedCreds.initial_password}</strong> • {trText(lang, 'ui.role_colon')} <strong>{provisionedCreds.role}</strong> ({provisionedCreds.branch})
                  </div>
                </div>
              )}

              <form onSubmit={handleCreateUser}>
                <div className="grid-12" style={{ gap: 12 }}>
                  <div className="col-4 form-group">
                    <label className="form-label" htmlFor="ws-staff-name">{trText(lang, 'ui.full_name')}</label>
                    <input
                      id="ws-staff-name"
                      className="input"
                      value={staffName}
                      onChange={(e) => setStaffName(e.target.value)}
                      placeholder={trText(lang, 'ui.staff_name_placeholder')}
                      required
                    />
                  </div>
                  <div className="col-4 form-group">
                    <label className="form-label" htmlFor="ws-staff-email">{trText(lang, 'ui.email_login_id')}</label>
                    <input
                      id="ws-staff-email"
                      type="email"
                      className="input"
                      value={staffEmail}
                      onChange={(e) => setStaffEmail(e.target.value)}
                      placeholder={trText(lang, 'ui.staff_email_placeholder')}
                      required
                    />
                  </div>
                  <div className="col-4 form-group">
                    <label className="form-label" htmlFor="ws-staff-password">{trText(lang, 'ui.initial_password')}</label>
                    <input
                      id="ws-staff-password"
                      type="password"
                      className="input"
                      value={staffPassword}
                      onChange={(e) => setStaffPassword(e.target.value)}
                      placeholder={trText(lang, 'ui.min_6_characters')}
                      minLength={6}
                      required
                    />
                  </div>
                  <div className="col-4 form-group">
                    <div className="relative flex items-center gap-1.5" ref={roleInfoRef}>
                      <label className="form-label !mb-0" htmlFor="ws-staff-role">{trText(lang, 'ui.role_2')}</label>
                      {selectedRolePreview && (
                        <>
                          <button
                            type="button"
                            onClick={() => setRoleInfoOpen((o) => !o)}
                            aria-expanded={roleInfoOpen}
                            aria-label={isTamil(lang) ? 'பங்கு அணுகல் விவரங்கள்' : 'View role permissions'}
                            title={isTamil(lang) ? 'பங்கு அணுகல் விவரங்கள்' : 'View role permissions'}
                            className="h-4 w-4 rounded-full inline-flex items-center justify-center border-0 bg-transparent text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-500 dark:hover:text-slate-200 dark:hover:bg-[#292a2d] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 shrink-0"
                          >
                            <LucideInfo size={13} strokeWidth={2} aria-hidden="true" />
                          </button>
                          {roleInfoOpen && (
                            <div
                              role="dialog"
                              aria-label={selectedRolePreview.name}
                              className="absolute left-0 top-full mt-1.5 z-50 w-64 max-w-[calc(100vw-2.5rem)] rounded-xl border border-slate-200 bg-white p-3 shadow-lg dark:border-[#3c3d41] dark:bg-[#222326] dark:shadow-[0_12px_32px_-8px_rgba(0,0,0,0.65)] fp-anim-fade-up"
                              style={{ animationDuration: '190ms' }}
                            >
                              <div className={`text-xs font-semibold text-slate-900 dark:text-slate-100 ${isTamil(lang) ? 'tamil-text' : ''}`}>
                                {selectedRolePreview.name}
                              </div>
                              <div className={`text-[11px] font-medium text-blue-600 dark:text-blue-400 mt-0.5 ${isTamil(lang) ? 'tamil-text' : ''}`}>
                                {formatScopeSentence(selectedRolePreview.record_scope, lang)}
                              </div>
                              {(selectedRolePreview.modules || []).length > 0 && (
                                <p className={`text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-2 mb-0 ${isTamil(lang) ? 'tamil-text' : ''}`}>
                                  {formatOrderedModuleList(selectedRolePreview.modules, lang)}
                                </p>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                    <select id="ws-staff-role" className="select" value={staffRole} onChange={(e) => setStaffRole(e.target.value)}>
                      {roles.map((r) => (
                        <option key={r.slug} value={r.slug}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-4 form-group">
                    <label className="form-label" htmlFor="ws-staff-branch">{trText(lang, 'ui.assigned_branch')}</label>
                    <select id="ws-staff-branch" className="select" value={staffBranchId} onChange={(e) => setStaffBranchId(e.target.value)}>
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  {['branch_manager', 'loan_officer'].includes(staffRole) && (
                    <div className="col-4 form-group">
                      <label className="form-label" htmlFor="ws-staff-approval">
                        {trText(lang, 'ui.approval_limit_override_optional')}
                      </label>
                      <input
                        id="ws-staff-approval"
                        type="number"
                        min={0}
                        className="input tabular-nums no-spinner"
                        placeholder={String(selectedRolePreview?.approval_limit ?? 0)}
                        value={staffApprovalLimit}
                        onWheel={(e) => e.currentTarget.blur()}
                        onChange={(e) => setStaffApprovalLimit(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                <div className="row row-end mt-2">
                  <button type="submit" className="btn btn-primary" disabled={creatingUser}>
                    <UserPlus size={15} />
                    {creatingUser
                      ? trText(lang, 'ui.creating')
                      : trText(lang, 'ui.create_user_account')}
                  </button>
                </div>
              </form>
            </>
          )}

          {staffUsers.length > 0 && (() => {
            const visibleStaff = sortStaffUsers(
              staffUsers.filter((u) => !SUPER_ADMIN_ROLES.has(getCanonicalRoleSlug(u)))
            );
            if (visibleStaff.length === 0) return null;
            return (
              <div className="mt-6 pt-5 pb-24 md:pb-2 border-t border-slate-200/80 dark:border-[#3c3d41]">
                <div className="row row-between" style={{ marginBottom: 12 }}>
                  <h3 className="text-md font-semibold text-slate-900 dark:text-slate-100 tamil-text m-0">
                    {trText(lang, 'ui.staff_accounts')} ({visibleStaff.length})
                  </h3>
                </div>

                {/* Mobile (< 768px): Stacked cards — zero horizontal clipping */}
                <div className="md:hidden space-y-3">
                  {visibleStaff.map((u, idx) => {
                    const isSelf = u.id === user?.id;
                    const roleSlug = getCanonicalRoleSlug(u);
                    const isTargetSuperAdmin = SUPER_ADMIN_ROLES.has(roleSlug);
                    const canManageTarget = isSuperAdminUser || !isTargetSuperAdmin;
                    const active = u.is_active !== false;
                    return (
                      <div
                        key={u.id}
                        className="rounded-2xl bg-white dark:bg-[#222326] border border-slate-200 dark:border-[#3c3d41] p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06)] dark:shadow-none fp-anim-fade-up active:scale-[0.985] motion-reduce:active:scale-100 transition-transform"
                        style={{ animationDelay: `${Math.min(idx, 6) * 75}ms` }}
                      >
                        <div className="flex items-start justify-between gap-2.5 min-w-0">
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {u.name}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 break-all">
                              {u.email}
                            </div>
                          </div>
                          <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-700 dark:bg-[#292a2d] dark:text-zinc-200 px-2.5 py-0.5 text-[11px] font-medium shrink-0 whitespace-nowrap tamil-text">
                            {getRoleLabel(u, lang)}
                          </span>
                        </div>

                        <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-[#3c3d41] flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs min-w-0">
                            <span className="text-slate-500 dark:text-zinc-400 truncate max-w-[160px] tamil-text">
                              {u.branch_name || '—'}
                            </span>
                            <span className="text-slate-300 dark:text-zinc-600" aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-zinc-200 whitespace-nowrap tamil-text">
                              <span
                                className={`h-1.5 w-1.5 rounded-full shrink-0 ${active ? 'bg-emerald-500' : 'bg-red-500'}`}
                                aria-hidden="true"
                              />
                              {active ? trText(lang, 'ui.active') : trText(lang, 'ui.deactivated')}
                            </span>
                          </div>

                          {isOwnerOrSuper && canWrite && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isSelf ? (
                                <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-600 dark:bg-[#292a2d] dark:text-zinc-300 px-2.5 py-1 text-[11px] font-medium tamil-text">
                                  {trText(lang, 'ui.you')}
                                </span>
                              ) : !canManageTarget ? (
                                <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-600 dark:bg-[#292a2d] dark:text-zinc-300 px-2.5 py-1 text-[11px] font-medium tamil-text">
                                  {trText(lang, 'ui.protected')}
                                </span>
                              ) : (
                                <>
                                  {canUpdateUsers && (
                                    <button
                                      type="button"
                                      className="action-icon-btn action-icon-btn--blue !h-9 !w-9"
                                      disabled={userActionBusy}
                                      title={trText(lang, 'ui.edit')}
                                      aria-label={`${trText(lang, 'ui.edit')} ${u.name}`}
                                      onClick={() => {
                                        setEditTargetUser(u);
                                        setEditForm({
                                          name: u.name || '',
                                          role_slug: roleSlug || 'collection_agent',
                                          branch_id: u.branch_id ? String(u.branch_id) : '',
                                          password: '',
                                        });
                                        setEditUserError(null);
                                      }}
                                    >
                                      <Pencil size={14} />
                                    </button>
                                  )}
                                  {canUpdateUsers && (
                                    <button
                                      type="button"
                                      className={`action-icon-btn !h-9 !w-9 ${active ? 'action-icon-btn--amber' : 'action-icon-btn--green'}`}
                                      disabled={userActionBusy}
                                      title={active ? trText(lang, 'ui.deactivate') : trText(lang, 'ui.reactivate')}
                                      aria-label={`${active ? trText(lang, 'ui.deactivate') : trText(lang, 'ui.reactivate')} ${u.name}`}
                                      onClick={() => {
                                        setReasonModalState({
                                          mode: active ? 'deactivate' : 'reactivate',
                                          user: u,
                                        });
                                        setReasonModalError('');
                                      }}
                                    >
                                      {active ? <UserX size={14} /> : <UserCheck size={14} />}
                                    </button>
                                  )}
                                  {canDeleteUsers && u.can_hard_delete === true && (
                                    <button
                                      type="button"
                                      className="action-icon-btn action-icon-btn--danger !h-9 !w-9"
                                      disabled={userActionBusy}
                                      title={trText(lang, 'ui.delete')}
                                      aria-label={`${trText(lang, 'ui.delete')} ${u.name}`}
                                      onClick={() => {
                                        setReasonModalState({ mode: 'delete', user: u });
                                        setReasonModalError('');
                                      }}
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop (>= 768px): Intact multi-column table inside crisp neutral card */}
                <div className="hidden md:block rounded-2xl bg-white dark:bg-[#222326] border border-slate-200 dark:border-[#3c3d41] overflow-hidden">
                  <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                    <table className="table">
                      <thead>
                        <tr>
                          <th>{trText(lang, 'ui.staff_member')}</th>
                          <th>{trText(lang, 'ui.role')}</th>
                          <th>{trText(lang, 'ui.branch')}</th>
                          <th>{trText(lang, 'ui.status')}</th>
                          {isOwnerOrSuper && canWrite && <th className="num-right">{trText(lang, 'ui.actions')}</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {visibleStaff.map((u) => {
                          const isSelf = u.id === user?.id;
                          const roleSlug = getCanonicalRoleSlug(u);
                          const isTargetSuperAdmin = SUPER_ADMIN_ROLES.has(roleSlug);
                          const canManageTarget = isSuperAdminUser || !isTargetSuperAdmin;
                          const active = u.is_active !== false;
                          return (
                            <tr key={u.id}>
                              <td className="table-name-cell">
                                <div className="cell-strong" title={u.name}>{u.name}</div>
                                <div className="cell-sub" title={u.email}>{u.email}</div>
                              </td>
                              <td className="table-nowrap">
                                <span className="pill-meta tamil-text">{getRoleLabel(u, lang)}</span>
                              </td>
                              <td className="muted table-nowrap">{u.branch_name || '—'}</td>
                              <td className="table-nowrap">
                                <span className={`badge badge-dot ${active ? 'badge-active' : 'badge-overdue'}`}>
                                  {active ? (trText(lang, 'ui.active')) : (trText(lang, 'ui.deactivated'))}
                                </span>
                              </td>
                              {isOwnerOrSuper && canWrite && (
                                <td className="num-right">
                                  {isSelf ? (
                                    <span className="pill-meta">{trText(lang, 'ui.you')}</span>
                                  ) : !canManageTarget ? (
                                    <span className="pill-meta">{trText(lang, 'ui.protected')}</span>
                                  ) : (
                                    <div className="table-actions">
                                      {canUpdateUsers && (
                                        <button
                                          type="button"
                                          className="action-icon-btn action-icon-btn--blue"
                                          disabled={userActionBusy}
                                          title={trText(lang, 'ui.edit')}
                                          data-tooltip={trText(lang, 'ui.edit')}
                                          aria-label={`${trText(lang, 'ui.edit')} ${u.name}`}
                                          onClick={() => {
                                            setEditTargetUser(u);
                                            setEditForm({
                                              name: u.name || '',
                                              role_slug: roleSlug || 'collection_agent',
                                              branch_id: u.branch_id ? String(u.branch_id) : '',
                                              password: '',
                                            });
                                            setEditUserError(null);
                                          }}
                                        >
                                          <Pencil size={13} />
                                        </button>
                                      )}
                                      {canUpdateUsers && (
                                        <button
                                          type="button"
                                          className={`action-icon-btn ${active ? 'action-icon-btn--amber' : 'action-icon-btn--green'}`}
                                          disabled={userActionBusy}
                                          title={
                                            u.can_hard_delete === false
                                              ? trText(lang, 'ui.has_operational_history_deactivate_instead_of_de')
                                              : (active ? trText(lang, 'ui.deactivate') : trText(lang, 'ui.reactivate'))
                                          }
                                          data-tooltip={active ? trText(lang, 'ui.deactivate') : trText(lang, 'ui.reactivate')}
                                          aria-label={`${active ? trText(lang, 'ui.deactivate') : trText(lang, 'ui.reactivate')} ${u.name}`}
                                          onClick={() => {
                                            setReasonModalState({
                                              mode: active ? 'deactivate' : 'reactivate',
                                              user: u,
                                            });
                                            setReasonModalError('');
                                          }}
                                        >
                                          {active ? <UserX size={13} /> : <UserCheck size={13} />}
                                        </button>
                                      )}
                                      {canDeleteUsers && u.can_hard_delete === true && (
                                        <button
                                          type="button"
                                          className="action-icon-btn action-icon-btn--danger"
                                          disabled={userActionBusy}
                                          title={trText(lang, 'ui.delete')}
                                          data-tooltip={trText(lang, 'ui.delete')}
                                          aria-label={`${trText(lang, 'ui.delete')} ${u.name}`}
                                          onClick={() => {
                                            setReasonModalState({ mode: 'delete', user: u });
                                            setReasonModalError('');
                                          }}
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Super Admin: Create Organization & Business Admin Modal */}
      {showCreateOrg && isSuperAdminUser && (
        <FpDialog open onOpenChange={(open) => { if (!open) { setShowCreateOrg(false); } }} className="modal modal-lg">
          
            <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
              <button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => setShowCreateOrg(false)} aria-label={trText(lang, 'ui.back')}>
                <ArrowLeft size={16} aria-hidden="true" />
              </button>
              <div>
                <h2 className="modal-title tamil-text">
                  {trText(lang, 'ui.create_organization_business_admin_2')}
                </h2>
              </div>
            </div>
            <form onSubmit={handleCreateOrganization}>
              {createOrgError && (
                <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
                  <AlertTriangle size={16} />
                  <span>{createOrgError}</span>
                </div>
              )}
              <div className="grid-12" style={{ gap: 12, marginBottom: 14 }}>
                <div className="col-6 form-group">
                  <label className="form-label" htmlFor="ws-create-org-name">{trText(lang, 'ui.organization_name')}</label>
                  <input
                    id="ws-create-org-name"
                    className="input"
                    required
                    value={orgForm.name}
                    onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                    placeholder={trText(lang, 'ui.org_name_placeholder')}
                  />
                </div>
                <div className="col-4 form-group">
                  <label className="form-label" htmlFor="ws-create-branch-name">{trText(lang, 'ui.primary_branch_name')}</label>
                  <input
                    id="ws-create-branch-name"
                    className="input"
                    required
                    value={orgForm.branch_name}
                    onChange={(e) => setOrgForm({ ...orgForm, branch_name: e.target.value })}
                  />
                </div>
                <div className="col-2 form-group">
                  <label className="form-label" htmlFor="ws-create-branch-code">{trText(lang, 'ui.code')}</label>
                  <input
                    id="ws-create-branch-code"
                    className="input"
                    required
                    value={orgForm.branch_code}
                    onChange={(e) => setOrgForm({ ...orgForm, branch_code: e.target.value })}
                  />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label" htmlFor="ws-create-mode">{trText(lang, 'ui.operating_mode_preset')}</label>
                  <select
                    id="ws-create-mode"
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
                  <label className="form-label" htmlFor="ws-create-currency">{trText(lang, 'ui.currency')}</label>
                  <input id="ws-create-currency" className="input" value={orgForm.currency} onChange={(e) => setOrgForm({ ...orgForm, currency: e.target.value })} />
                </div>
                <div className="col-12 form-group">
                  <label className="form-label">{trText(lang, 'ui.enabled_modules')}</label>
                  <div className="row row-wrap" style={{ gap: 8 }}>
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
                  <label className="form-label" htmlFor="ws-create-owner-name">{trText(lang, 'ui.business_owner_name')}</label>
                  <input
                    id="ws-create-owner-name"
                    className="input"
                    required
                    value={orgForm.owner_name}
                    onChange={(e) => setOrgForm({ ...orgForm, owner_name: e.target.value })}
                  />
                </div>
                <div className="col-4 form-group">
                  <label className="form-label" htmlFor="ws-create-owner-email">{trText(lang, 'ui.owner_email')}</label>
                  <input
                    id="ws-create-owner-email"
                    type="email"
                    className="input"
                    required
                    value={orgForm.owner_email}
                    onChange={(e) => setOrgForm({ ...orgForm, owner_email: e.target.value })}
                  />
                </div>
                <div className="col-4 form-group">
                  <label className="form-label" htmlFor="ws-create-owner-password">{trText(lang, 'ui.initial_password')}</label>
                  <input
                    id="ws-create-owner-password"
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
                <button type="button" className="btn btn-secondary" onClick={() => setShowCreateOrg(false)}>
                  {trText(lang, 'ui.cancel')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={creatingOrg}>
                  {creatingOrg ? (trText(lang, 'ui.creating')) : (trText(lang, 'ui.create_organization'))}
                </button>
              </div>
            </form>
          
        </FpDialog>
      )}

      {/* Super Admin: Edit Org Mode & Modules Modal */}
      {editOrgTarget && isSuperAdminUser && (
        <FpDialog open onOpenChange={(open) => { if (!open) { setEditOrgTarget(null); } }} className="modal" style={{ maxWidth: 520 }}>
          
            <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
              <button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => setEditOrgTarget(null)} aria-label={trText(lang, 'ui.back')}>
                <ArrowLeft size={16} aria-hidden="true" />
              </button>
              <div>
                <h2 className="modal-title">{trText(lang, 'ui.edit_mode_modules_2')}</h2>
                <div className="modal-subtitle">{editOrgTarget.name}</div>
              </div>
            </div>
            <form onSubmit={handleSaveEditOrg}>
              <div className="form-group" style={{ marginBottom: 12 }}>
                <label className="form-label" htmlFor="ws-edit-org-mode">{trText(lang, 'ui.operating_mode')}</label>
                <select
                  id="ws-edit-org-mode"
                  className="select"
                  value={editOrgMode}
                  onChange={(e) => {
                    const mode = e.target.value;
                    setEditOrgMode(mode);
                    setEditOrgModules(MODE_DEFAULT_MODULES[mode] || MODE_DEFAULT_MODULES.medium);
                  }}
                >
                  {OPERATING_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {trText(lang, m.labelKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group" style={{ marginBottom: 16 }}>
                <label className="form-label">{trText(lang, 'ui.enabled_modules')}</label>
                <div className="row row-wrap" style={{ gap: 8 }}>
                  {ALL_MODULES.map((m) => {
                    const checked = editOrgModules.includes(m.id);
                    return (
                      <label key={m.id} className="chip" style={{ cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={m.id === 'settings'}
                          onChange={() => {
                            setEditOrgModules(
                              checked ? editOrgModules.filter((id) => id !== m.id) : [...editOrgModules, m.id]
                            );
                          }}
                        />
                        <span>{trText(lang, m.labelKey)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setEditOrgTarget(null)}>
                  {trText(lang, 'ui.cancel')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingOrgEdit}>
                  {savingOrgEdit ? (trText(lang, 'ui.saving')) : (trText(lang, 'ui.save_changes'))}
                </button>
              </div>
            </form>
          
        </FpDialog>
      )}

      {/* Edit Staff Modal */}
      {editTargetUser && (
        <FpDialog open onOpenChange={(open) => { if (!open) { setEditTargetUser(null); } }} className="modal" style={{ maxWidth: 480 }}>
          
            <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
              <button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => setEditTargetUser(null)} aria-label={trText(lang, 'ui.back')}>
                <ArrowLeft size={16} aria-hidden="true" />
              </button>
              <div>
                <h2 className="modal-title tamil-text">
                  {trText(lang, 'ui.edit_staff_member')}
                </h2>
                <div className="modal-subtitle">{editTargetUser.email}</div>
              </div>
            </div>
            <form onSubmit={handleSaveEditUser}>
              {editUserError && (
                <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
                  <AlertTriangle size={16} />
                  <span>{editUserError}</span>
                </div>
              )}
              <div className="grid-12" style={{ gap: 12 }}>
                <div className="col-12 form-group">
                  <label className="form-label" htmlFor="ws-edit-user-name">{trText(lang, 'ui.full_name')}</label>
                  <input
                    id="ws-edit-user-name"
                    className="input"
                    required
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label" htmlFor="ws-edit-role">{trText(lang, 'ui.role_3')}</label>
                  <select
                    id="ws-edit-role"
                    className="select"
                    value={editForm.role_slug}
                    disabled={editTargetUser.id === user?.id}
                    onChange={(e) => setEditForm({ ...editForm, role_slug: e.target.value })}
                  >
                    {roles.map((r) => (
                      <option key={r.slug} value={r.slug}>
                        {r.name} ({r.record_scope})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-6 form-group">
                  <label className="form-label" htmlFor="ws-edit-branch">{trText(lang, 'ui.branch_2')}</label>
                  <select
                    id="ws-edit-branch"
                    className="select"
                    value={editForm.branch_id}
                    onChange={(e) => setEditForm({ ...editForm, branch_id: e.target.value })}
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-12 form-group">
                  <label className="form-label" htmlFor="ws-edit-user-password">
                    {trText(lang, 'ui.reset_password_optional')}
                  </label>
                  <input
                    id="ws-edit-user-password"
                    type="password"
                    className="input"
                    minLength={6}
                    placeholder={trText(lang, 'ui.leave_blank_to_keep_existing_password')}
                    value={editForm.password}
                    onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setEditTargetUser(null)} disabled={userActionBusy}>
                  {trText(lang, 'ui.cancel')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={userActionBusy}>
                  {userActionBusy ? (trText(lang, 'ui.saving')) : (trText(lang, 'ui.save_changes'))}
                </button>
              </div>
            </form>
          
        </FpDialog>
      )}

      {reasonModalState && (
        <ReasonModal
          lang={lang}
          title={
            reasonModalState.mode === 'delete'
              ? (trText(lang, 'ui.delete_staff_account'))
              : reasonModalState.mode === 'deactivate'
                ? (trText(lang, 'ui.deactivate_staff_account'))
                : (trText(lang, 'ui.reactivate_staff_account'))
          }
          subtitle={`${reasonModalState.user.name} (${reasonModalState.user.email})`}
          description={
            reasonModalState.mode === 'delete'
              ? (trText(lang, 'ui.this_account_has_zero_operational_history_and_wi'))
              : reasonModalState.mode === 'deactivate'
                ? (trText(lang, 'ui.deactivating_blocks_login_immediately_while_pres'))
                : (trText(lang, 'ui.this_will_restore_sign_in_access_for_this_staff'))
          }
          confirmLabel={
            reasonModalState.mode === 'delete'
              ? (trText(lang, 'ui.delete_permanently'))
              : reasonModalState.mode === 'deactivate'
                ? (trText(lang, 'ui.deactivate_account_2'))
                : (trText(lang, 'ui.reactivate_account_2'))
          }
          confirmTone={reasonModalState.mode === 'reactivate' ? 'btn-primary' : 'btn-danger'}
          busy={userActionBusy}
          error={reasonModalError}
          onClose={() => setReasonModalState(null)}
          onConfirm={handleConfirmReasonAction}
        />
      )}
    </div>
  );
}
