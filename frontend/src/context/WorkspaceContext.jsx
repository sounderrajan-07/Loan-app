import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { ShieldAlert } from '../components/icons';
import { apiFetch, getToken, setToken, getActiveManagedOrg, setActiveManagedOrg } from '../api/client';
import { translations, trText, isTamil } from '../i18n/translations';

const WorkspaceContext = createContext(null);

const READ_ONLY_ALLOWED_ACTIONS = new Set(['view', 'export']);

export function canPerformWrite(user, activeManagedOrg) {
  if (!user) return false;
  const isSuper = user.is_super_admin || ['platform_super_admin', 'super_admin'].includes(user.role);
  if (isSuper && activeManagedOrg?.id && activeManagedOrg?.scope === 'read_only') {
    return false;
  }
  if (user.role === 'auditor') {
    return false;
  }
  return true;
}

export function WorkspaceProvider({ children }) {
  const [workspace, setWorkspace] = useState(null);
  const [activeManagedOrg, setActiveManagedOrgState] = useState(() => getActiveManagedOrg());
  const [supportNotice, setSupportNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [forbidden, setForbidden] = useState(false);

  const refreshWorkspace = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setWorkspace(null);
      setError(null);
      setForbidden(false);
      setLoading(false);
      return null;
    }

    setLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const data = await apiFetch('/me/workspace');
      setWorkspace(data);
      return data;
    } catch (err) {
      if (err.status === 401) {
        setToken(null);
        setWorkspace(null);
      } else if (err.status === 403) {
        setForbidden(true);
        setError(err.message || 'Access denied');
      } else {
        setError(err.message || 'Failed to load workspace');
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshWorkspace();
  }, [refreshWorkspace]);

  const clearWorkspace = useCallback(() => {
    setToken(null);
    setActiveManagedOrg(null);
    setActiveManagedOrgState(null);
    setWorkspace(null);
    setError(null);
    setForbidden(false);
    setLoading(false);
  }, []);

  const enterManagedOrg = useCallback(
    async (org, { reason, scope = 'read_only', duration_minutes = 30 } = {}) => {
      const session = await apiFetch(`/organizations/${org.id}/support-access`, {
        method: 'POST',
        body: JSON.stringify({ reason, scope, duration_minutes }),
      });
      setSupportNotice('');
      setActiveManagedOrg({
        ...org,
        session_id: session.session_id,
        scope: session.scope,
        expires_at: session.expires_at,
        reason: session.reason,
      });
      setActiveManagedOrgState(getActiveManagedOrg());
      return refreshWorkspace();
    },
    [refreshWorkspace]
  );

  const exitManagedOrg = useCallback(
    async (noticeMsg = '') => {
      const current = getActiveManagedOrg();
      if (current?.id) {
        try {
          await apiFetch(`/organizations/${current.id}/support-access/revoke`, {
            method: 'POST',
            body: JSON.stringify({ reason: noticeMsg || 'Super Admin exited support session' }),
          });
        } catch {
          // Ignore if already expired or revoked
        }
      }
      setActiveManagedOrg(null);
      setActiveManagedOrgState(null);
      if (noticeMsg) setSupportNotice(noticeMsg);
      return refreshWorkspace();
    },
    [refreshWorkspace]
  );

  useEffect(() => {
    function onSupportExpired(e) {
      setActiveManagedOrg(null);
      setActiveManagedOrgState(null);
      const htmlLang = typeof document !== 'undefined' ? document.documentElement.lang : 'en';
      const noticeLang = isTamil(htmlLang) ? 'ta' : 'en';
      setSupportNotice(e?.detail?.error || trText(noticeLang, 'ui.support_expired_or_revoked'));
      refreshWorkspace();
    }
    window.addEventListener('fp:support-access-expired', onSupportExpired);
    return () => window.removeEventListener('fp:support-access-expired', onSupportExpired);
  }, [refreshWorkspace]);

  const permissionSet = useMemo(
    () => new Set(workspace?.permissions || []),
    [workspace?.permissions]
  );

  const enabledModulesSet = useMemo(
    () => new Set(workspace?.organization?.enabled_modules || []),
    [workspace?.organization?.enabled_modules]
  );

  const isReadOnlyMode = useMemo(
    () => Boolean(workspace?.user) && !canPerformWrite(workspace.user, activeManagedOrg),
    [workspace?.user, activeManagedOrg]
  );

  const can = useCallback(
    (module, action) => {
      if (!workspace) return false;
      if (isReadOnlyMode && !READ_ONLY_ALLOWED_ACTIONS.has(action)) {
        return false;
      }
      return permissionSet.has(`${module}:${action}`);
    },
    [workspace, permissionSet, isReadOnlyMode]
  );

  const isModuleEnabled = useCallback(
    (module) => {
      if (!workspace) return false;
      return enabledModulesSet.has(module);
    },
    [workspace, enabledModulesSet]
  );

  const value = useMemo(
    () => ({
      workspace,
      user: workspace?.user || null,
      organization: workspace?.organization || null,
      operatingMode: workspace?.organization?.operating_mode || 'small',
      enabledModules: workspace?.organization?.enabled_modules || [],
      permissions: workspace?.permissions || [],
      recordScope: workspace?.record_scope || 'own',
      approvalLimit: workspace?.approval_limit ?? 0,
      navigation: workspace?.navigation || [],
      loading,
      error,
      forbidden,
      can,
      isModuleEnabled,
      isReadOnlyMode,
      canMutate: !isReadOnlyMode,
      activeManagedOrg,
      supportNotice,
      clearSupportNotice: () => setSupportNotice(''),
      enterManagedOrg,
      exitManagedOrg,
      refreshWorkspace,
      clearWorkspace,
    }),
    [workspace, loading, error, forbidden, isReadOnlyMode, supportNotice, activeManagedOrg, can, isModuleEnabled, enterManagedOrg, exitManagedOrg, refreshWorkspace, clearWorkspace]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

const WORKSPACE_PROVIDER_ERROR = 'useWorkspace must be used within a WorkspaceProvider';

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error(WORKSPACE_PROVIDER_ERROR);
  }
  return ctx;
}

export function RequirePermission({ module, action, checkModule = true, lang = 'en', fallback = null, children }) {
  const { can, isModuleEnabled, loading } = useWorkspace();
  if (loading) return null;

  const allowed = can(module, action) && (!checkModule || isModuleEnabled(module));
  if (allowed) return children;

  if (fallback) return fallback;

  const t = translations[lang] || translations.en;
  return (
    <div className="card" style={{ padding: 32, textAlign: 'center', maxWidth: 520, margin: '32px auto' }}>
      <ShieldAlert size={36} style={{ color: '#dc2626', marginBottom: 12 }} />
      <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>{t.accessDenied.title}</h2>
      <p className="tamil-text" style={{ margin: 0, color: 'var(--text-muted)', fontSize: 14 }}>
        {t.accessDenied.description}
      </p>
    </div>
  );
}
