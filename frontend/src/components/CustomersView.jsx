import React, { useState, useEffect, useRef } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { ScreenHeader } from './ScreenHeader';
import { FpDialog } from './ui/fp-dialog';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { UserPlus, ShieldCheck, ShieldAlert, Phone, MapPin, X, Users, Inbox, Trash2, AlertTriangle, Pencil, UserX, UserCheck, KeyRound, Copy, Check } from './icons';
import { apiFetch, isAbortError, getTabCache, setTabCache } from '../api/client';
import { formatINR, translations, trText } from '../i18n/translations';
import { useDebouncedValue } from '../lib/useDebouncedValue';
import { useWorkspace } from '../context/WorkspaceContext';
import { Skeleton, SkeletonLoadingLabel, EmptyState, ProgressBar, Money, Avatar } from './ui/primitives';
import ReasonModal from './ReasonModal';

export default function CustomersView({ lang, refreshKey, onOpenAddCustomer, searchQuery, onSearchQueryChange }) {
  const { can, user, isReadOnlyMode } = useWorkspace();
  const t = translations[lang];
  const cachedCustomers = getTabCache('customers:list');
  const [customers, setCustomers] = useState(() => cachedCustomers?.rows || []);
  const [hasServerMore, setHasServerMore] = useState(() => Boolean(cachedCustomers?.hasMore));
  const [nextCursor, setNextCursor] = useState(() => cachedCustomers?.nextCursor || null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearchState] = useState(() => searchQuery ?? '');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [loading, setLoading] = useState(() => !cachedCustomers);
  const [detail, setDetail] = useState(null);
  const [detailMenuOpen, setDetailMenuOpen] = useState(false);
  const detailMenuRef = useRef(null);

  useEffect(() => {
    if (!detail) setDetailMenuOpen(false);
  }, [detail]);

  useEffect(() => {
    if (!detailMenuOpen) return undefined;
    detailMenuRef.current?.querySelector('button')?.focus();
    function onPointerDown(event) {
      if (detailMenuRef.current && !detailMenuRef.current.contains(event.target)) {
        setDetailMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [detailMenuOpen]);
  const [reasonAction, setReasonAction] = useState(null); // { mode: 'delete' | 'deactivate' | 'reactivate', customer }
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    full_name: '',
    tamil_name: '',
    phone: '',
    city: '',
    address: '',
    notes: '',
  });
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const roleSlug = user?.role || '';
  const isAgentOnly = roleSlug === 'collection_agent';
  const canEditCustomer = can('customers', 'edit') && roleSlug !== 'auditor';
  const canVerifyKyc = !isReadOnlyMode && canEditCustomer && !isAgentOnly;
  const canProvisionPortal = !isReadOnlyMode && ['super_admin', 'platform_super_admin', 'business_owner', 'branch_manager', 'loan_officer'].includes(roleSlug);
  const canDeleteCustomer =
    can('customers', 'delete') &&
    ['super_admin', 'platform_super_admin', 'business_owner'].includes(roleSlug);

  const [portalCreds, setPortalCreds] = useState(null);
  const [portalBusy, setPortalBusy] = useState(false);
  const [portalError, setPortalError] = useState('');
  const [copiedPortalCreds, setCopiedPortalCreds] = useState(false);
  const [claimCodeInfo, setClaimCodeInfo] = useState(null);
  const [claimCodeBusy, setClaimCodeBusy] = useState(false);
  const [copiedClaimCode, setCopiedClaimCode] = useState(false);
  const [kycBusy, setKycBusy] = useState(false);
  const [kycError, setKycError] = useState('');

  async function handleGenerateClaimCode(customerId) {
    setClaimCodeBusy(true);
    setPortalError('');
    try {
      const res = await apiFetch(`/staff/customers/${customerId}/claim-code`, {
        method: 'POST',
      });
      setClaimCodeInfo(res);
      setCopiedClaimCode(false);
    } catch (err) {
      setPortalError(err.message || trText(lang, 'ui.portal_code_error'));
    } finally {
      setClaimCodeBusy(false);
    }
  }

  async function handleKycDecision(customerId, status) {
    setKycBusy(true);
    setKycError('');
    try {
      await apiFetch(`/customers/${customerId}/verifications`, {
        method: 'POST',
        body: JSON.stringify({ check_type: 'kyc_id', status }),
      });
      await openDetail(customerId);
      await loadCustomers();
    } catch (err) {
      setKycError(err.message || (lang === 'ta' ? 'KYC நிலையை புதுப்பிக்க முடியவில்லை' : 'Failed to update KYC status'));
    } finally {
      setKycBusy(false);
    }
  }

  useEffect(() => {
    if (searchQuery !== undefined && searchQuery !== search) {
      setSearchState(searchQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  useEffect(() => {
    const controller = new AbortController();
    loadCustomers(debouncedSearch, controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, refreshKey]);

  async function loadCustomers(q = debouncedSearch, signal) {
    if (q || customers.length === 0) setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '50' });
      if (q) qs.set('search', q);
      const res = await apiFetch(`/customers?${qs.toString()}`, { signal, withPaginationHeaders: true });
      if (!signal?.aborted) {
        const rows = Array.isArray(res?.rows) ? res.rows : [];
        setCustomers(rows);
        setHasServerMore(Boolean(res?.hasMore));
        setNextCursor(res?.nextCursor || null);
        if (!q) {
          setTabCache('customers:list', { rows, hasMore: Boolean(res?.hasMore), nextCursor: res?.nextCursor || null });
        }
      }
    } catch (err) {
      if (isAbortError(err)) return;
      throw err;
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  async function handleLoadMoreCustomers() {
    if (loadingMore || !hasServerMore || !nextCursor) return;
    setLoadingMore(true);
    try {
      const qs = new URLSearchParams({ limit: '50', cursor: nextCursor });
      if (debouncedSearch) qs.set('search', debouncedSearch);
      const res = await apiFetch(`/customers?${qs.toString()}`, { withPaginationHeaders: true });
      const moreRows = Array.isArray(res?.rows) ? res.rows : [];
      setCustomers((prev) => [...prev, ...moreRows]);
      setHasServerMore(Boolean(res?.hasMore));
      setNextCursor(res?.nextCursor || null);
    } finally {
      setLoadingMore(false);
    }
  }

  async function openDetail(id) {
    const data = await apiFetch(`/customers/${id}`);
    setDetail(data);
  }

  async function handleProvisionPortal(customerId) {
    setPortalBusy(true);
    setPortalError('');
    try {
      const res = await apiFetch(`/customers/${customerId}/portal-access`, {
        method: 'POST',
      });
      setPortalCreds(res);
      setCopiedPortalCreds(false);
      await openDetail(customerId);
    } catch (err) {
      setPortalError(err.message);
    } finally {
      setPortalBusy(false);
    }
  }

  async function handleSaveEditCustomer(e) {
    e.preventDefault();
    if (!editTarget) return;
    setEditError('');

    let payload;
    if (isAgentOnly) {
      payload = { notes: editForm.notes };
    } else {
      const trimmedName = String(editForm.full_name || '').trim().replace(/\s+/g, ' ');
      if (trimmedName.length < 3 || !/^[A-Za-z][A-Za-z\s.]{2,}$/.test(trimmedName)) {
        setEditError(
          trText(lang, 'ui.full_name_must_be_at_least_3_characters_letters')
        );
        return;
      }
      let digits = String(editForm.phone || '').trim().replace(/[\s\-()]/g, '');
      if (digits.startsWith('+91')) digits = digits.slice(3);
      else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
      else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
      if (!/^[6-9]\d{9}$/.test(digits)) {
        setEditError(
          trText(lang, 'ui.enter_a_valid_10_digit_indian_mobile_number_star')
        );
        return;
      }
      payload = {
        full_name: trimmedName,
        tamil_name: String(editForm.tamil_name || '').trim(),
        phone: digits,
        city: editForm.city,
        address: editForm.address,
        notes: editForm.notes,
      };
    }

    setSavingEdit(true);
    try {
      await apiFetch(`/customers/${editTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const updatedId = editTarget.id;
      setEditTarget(null);
      await loadCustomers();
      if (detail?.customer?.id === updatedId) {
        await openDetail(updatedId);
      }
    } catch (err) {
      setEditError(err.message);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmReasonAction(reason) {
    if (!reasonAction) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const { mode, customer } = reasonAction;
      if (mode === 'delete') {
        await apiFetch(`/customers/${customer.id}`, {
          method: 'DELETE',
          body: JSON.stringify({ reason }),
        });
        if (detail?.customer?.id === customer.id) setDetail(null);
      } else if (mode === 'portal_disable' || mode === 'portal_enable') {
        await apiFetch(`/customers/${customer.id}/portal-access/status`, {
          method: 'PATCH',
          body: JSON.stringify({ is_active: mode === 'portal_enable', reason }),
        });
        if (detail?.customer?.id === customer.id) {
          await openDetail(customer.id);
        }
      } else {
        await apiFetch(`/customers/${customer.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ is_active: mode === 'reactivate', reason }),
        });
        if (detail?.customer?.id === customer.id) {
          await openDetail(customer.id);
        }
      }
      setReasonAction(null);
      await loadCustomers();
    } catch (err) {
      setDeleteError(err.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="grid-12">
      <div className="col-12 page-head" style={{ marginBottom: 0 }}>
        <div className="fp-title-row">
          <h1 className="tamil-text">{t.nav.customers}</h1>
          {!loading && (
            <span className="fp-header-badge tabular">
              {customers.length} {trText(lang, 'ui.customers')}
            </span>
          )}
        </div>
        <div className="page-head-actions hide-mobile">
          {can('customers', 'create') && (
            <Button className="btn btn-pill-outline" onClick={onOpenAddCustomer}>
              <UserPlus size={16} strokeWidth={2} />
              {t.actions.addCustomer}
            </Button>
          )}
        </div>
      </div>
      {loading ? (
        <div className="col-12 grid-12" aria-busy="true">
          <SkeletonLoadingLabel lang={lang} />
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="shadow-none col-4 card" aria-hidden="true">
              <div className="row row-gap-2" style={{ marginBottom: 14 }}>
                <Skeleton width={40} height={40} radius={20} />
                <div style={{ flex: 1 }}>
                  <Skeleton width="65%" height={16} />
                  <div style={{ marginTop: 6 }}><Skeleton width="45%" height={12} /></div>
                </div>
              </div>
              <Skeleton width="100%" height={14} />
              <div style={{ marginTop: 8 }}><Skeleton width="80%" height={14} /></div>
            </Card>
          ))}
        </div>
      ) : customers.length === 0 ? (
        <Card className="shadow-none col-12 card">
          <EmptyState icon={Inbox} title={trText(lang, 'ui.no_customers_found')} />
        </Card>
      ) : (
        customers.map((c) => (
          <Card
            key={c.id}
            className="shadow-none col-4 card card-interactive card-eq"
            role="button"
            tabIndex={0}
            onClick={() => openDetail(c.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openDetail(c.id);
              }
            }}
          >
            <div className="row row-between items-start mb-3 customer-card-head">
              <div className="customer-card-name">
                <div className="text-lg font-semibold">{c.full_name}</div>
                {c.tamil_name && (
                  <div className="muted tamil-text text-sm">{c.tamil_name}</div>
                )}
              </div>
              {(() => {
                const kycStatus = c.kyc_status || (c.kyc_verified ? 'verified' : 'pending');
                if (kycStatus === 'verified') {
                  return (
                    <Badge className="badge badge-paid kyc-pill">
                      <ShieldCheck size={12} />
                      {trText(lang, 'ui.kyc_verified_2')}
                    </Badge>
                  );
                }
                if (kycStatus === 'rejected') {
                  return (
                    <Badge className="badge badge-overdue kyc-pill">
                      <ShieldAlert size={12} />
                      {trText(lang, 'ui.kyc_rejected_2')}
                    </Badge>
                  );
                }
                return (
                  <Badge className="badge badge-warning kyc-pill">
                    <ShieldAlert size={12} />
                    {trText(lang, 'ui.kyc_pending')}
                  </Badge>
                );
              })()}
            </div>

            <div className="row row-gap-3 text-sm muted customer-card-meta">
              <span className="row row-gap-2"><Phone size={12} /> {c.phone}</span>
              <span className="row row-gap-2"><MapPin size={12} /> {c.city}</span>
            </div>

            <div className="row row-between mt-auto" style={{ paddingTop: 12, borderTop: '1px solid var(--border-inner)' }}>
              <div className="stack gap-[2px]">
                <div className="split-label">{trText(lang, 'ui.principal')}</div>
                <Money amount={c.principal_outstanding} tone="outstanding" className="font-semibold" />
              </div>
              <div className="stack gap-[2px]">
                <div className="split-label">{trText(lang, 'ui.interest')}</div>
                <Money amount={c.interest_outstanding} tone="outstanding" className="font-semibold" />
              </div>
              <div className="stack gap-[2px] text-right">
                <div className="split-label">{trText(lang, 'ui.trust')}</div>
                <div className="tabular font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  {c.trust_score === null || c.trust_score === undefined
                    ? (trText(lang, 'ui.new'))
                    : `${c.trust_score}/100`}
                </div>
              </div>
            </div>
            <div style={{ marginTop: 10 }}>
              <ProgressBar
                value={c.trust_score ?? 0}
                max={100}
                color={(c.trust_score ?? 0) >= 70 ? 'var(--money-received)' : (c.trust_score ?? 0) >= 40 ? 'var(--primary)' : 'var(--money-overdue)'}
                height={3}
              />
            </div>
          </Card>
        ))
      )}

      {hasServerMore && (
        <div className="col-12 row row-center" style={{ paddingTop: 4 }}>
          <Button type="button" className="btn btn-secondary" onClick={handleLoadMoreCustomers} disabled={loadingMore}>
            {loadingMore ? trText(lang, 'ui.loading_more') : trText(lang, 'ui.more')}
          </Button>
        </div>
      )}

      {/* Customer 360 Ledger Modal — hidden while a child dialog is open so forms never stack */}
      {detail && !editTarget && !portalCreds && !reasonAction && (
        <FpDialog
          open
          onOpenChange={(open) => { if (!open) { setDetail(null); } }}
          onEscapeKeyDown={(event) => {
            // First Escape closes the overflow menu only; second closes modal.
            if (detailMenuOpen) {
              event.preventDefault();
              setDetailMenuOpen(false);
            }
          }}
          className="modal modal-lg"
        >
          
                        <ScreenHeader
              variant="centered"
              titleAs="h2"
              className="modal-header sh-centered--bare"
              title={trText(lang, 'ui.customer_details')}
              onBack={() => setDetail(null)}
              backLabel={trText(lang, 'ui.close')}
              action={(canEditCustomer || canDeleteCustomer || canProvisionPortal) ? (
                <div
                  className="sh-overflow-wrap"
                  ref={detailMenuRef}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.stopPropagation();
                      setDetailMenuOpen(false);
                    }
                  }}
                >
                  <button
                    type="button"
                    className="sh-icon-btn"
                    aria-haspopup="menu"
                    aria-expanded={detailMenuOpen}
                    aria-label={trText(lang, 'ui.more')}
                    onClick={() => setDetailMenuOpen((open) => !open)}
                  >
                    <MoreHorizontal size={20} aria-hidden="true" />
                  </button>
                  {detailMenuOpen && (
                    <div className="sh-overflow-menu dropdown-menu" role="menu">
                      {canProvisionPortal && (
                        <Button
                          type="button"
                          className="btn btn-secondary btn-sm dropdown-item"
                          style={{ justifyContent: 'flex-start' }}
                          disabled={claimCodeBusy}
                          onClick={() => {
                            setDetailMenuOpen(false);
                            handleGenerateClaimCode(detail.customer.id);
                          }}
                        >
                          <KeyRound size={14} />
                          {trText(lang, 'ui.portal_code_action')}
                        </Button>
                      )}
                      {canEditCustomer && (
                        <Button
                          type="button"
                          className="btn btn-secondary btn-sm dropdown-item"
                          style={{ justifyContent: 'flex-start' }}
                          onClick={() => {
                            setDetailMenuOpen(false);
                            setEditTarget(detail.customer);
                            setEditForm({
                              full_name: detail.customer.full_name || '',
                              tamil_name: detail.customer.tamil_name || '',
                              phone: detail.customer.phone || '',
                              city: detail.customer.city || '',
                              address: detail.customer.address || '',
                              notes: detail.customer.notes || '',
                            });
                            setEditError('');
                          }}
                        >
                          <Pencil size={14} />
                          {trText(lang, 'ui.edit')}
                        </Button>
                      )}
                      {canDeleteCustomer && detail.customer.can_hard_delete === true && (
                        <Button
                          type="button"
                          className="btn btn-secondary btn-sm dropdown-item"
                          style={{ justifyContent: 'flex-start', color: 'var(--danger)' }}
                          onClick={() => {
                            setDetailMenuOpen(false);
                            setReasonAction({ mode: 'delete', customer: detail.customer });
                            setDeleteError('');
                          }}
                        >
                          <Trash2 size={14} />
                          {trText(lang, 'ui.delete')}
                        </Button>
                      )}
                      {canDeleteCustomer && detail.customer.can_hard_delete === false && (
                        <Button
                          type="button"
                          className="btn btn-secondary btn-sm dropdown-item"
                          style={{ justifyContent: 'flex-start' }}
                          title={trText(lang, 'ui.has_loan_payment_history_deactivate_instead_of_d')}
                          onClick={() => {
                            setDetailMenuOpen(false);
                            const active = detail.customer.is_active !== false;
                            setReasonAction({
                              mode: active ? 'deactivate' : 'reactivate',
                              customer: detail.customer,
                            });
                            setDeleteError('');
                          }}
                        >
                          {detail.customer.is_active !== false ? <UserX size={14} /> : <UserCheck size={14} />}
                          {detail.customer.is_active !== false
                            ? (trText(lang, 'ui.deactivate'))
                            : (trText(lang, 'ui.reactivate'))}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              ) : null}
            />

            <ScreenHeader
              variant="profile"
              avatar={<Avatar name={detail.customer.full_name} />}
              name={detail.customer.full_name}
              subtitle={[detail.customer.tamil_name, detail.customer.phone, detail.customer.city].filter(Boolean).join(' • ')}
              badge={(() => {
                const kycStatus = detail.customer.kyc_status || (detail.customer.kyc_verified ? 'verified' : 'pending');
                if (kycStatus === 'verified') {
                  return <Badge className="badge badge-dot badge-active">{trText(lang, 'ui.kyc_verified_2')}</Badge>;
                }
                if (kycStatus === 'rejected') {
                  return <Badge className="badge badge-dot badge-overdue">{trText(lang, 'ui.kyc_rejected_2')}</Badge>;
                }
                return <Badge className="badge badge-dot badge-pending">{trText(lang, 'ui.kyc_pending')}</Badge>;
              })()}
              stats={[
                { value: detail.loans.length, label: trText(lang, 'ui.loans') },
                { value: formatINR(detail.loans.reduce((sum, l) => sum + Number(l.principal_amount || 0), 0)) },
                {
                  value: detail.customer.trust_score === null || detail.customer.trust_score === undefined
                    ? trText(lang, 'ui.new')
                    : `${detail.customer.trust_score}/100`,
                  label: trText(lang, 'ui.trust_2'),
                },
              ]}
            />


<h3 className="text-lg" style={{ margin: '12px 0 8px' }}>
              {trText(lang, 'ui.loans')} ({detail.loans.length})
            </h3>
            <div className="table-wrap" tabIndex={0} role="region" aria-label={trText(lang, 'ui.table_scroll_region')} style={{ marginBottom: 18, border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>{trText(lang, 'ui.loan_number_short')}</th>
                    <th>{trText(lang, 'ui.principal')}</th>
                    <th>{trText(lang, 'ui.principal_paid')}</th>
                    <th>{trText(lang, 'ui.interest_paid')}</th>
                    <th>{trText(lang, 'ui.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.loans.map((l) => (
                    <tr key={l.id}>
                      <td className="cell-strong">{l.loan_number}</td>
                      <td className="num-right">{formatINR(l.principal_amount)}</td>
                      <td className="num-right">{formatINR(l.principal_paid)}</td>
                      <td className="num-right">{formatINR(l.interest_paid)}</td>
                      <td><span className={`badge badge-dot badge-${l.status}`}>{t.status[l.status] || l.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h3 className="text-lg" style={{ margin: '12px 0 8px' }}>
              {trText(lang, 'ui.communication_history')} ({detail.communications.length})
            </h3>
            <div className="stack stack-gap-2">
              {detail.communications.map((cm) => (
                <div key={cm.id} className="list-item" style={{ background: 'var(--surface-subtle)' }}>
                  <div className="row row-between font-semibold text-sm mb-1">
                    <span>{cm.channel} ({cm.outcome})</span>
                    <span className="muted text-xs">{String(cm.created_at).slice(0, 10)}</span>
                  </div>
                  <div className="tamil-text text-sm">{cm.message_text}</div>
                </div>
              ))}
              {detail.communications.length === 0 && <div className="muted text-sm">{trText(lang, 'ui.no_communications_logged_yet')}</div>}
            </div>

            {/* KYC Verification Controls */}
            {canVerifyKyc && (
              <div
                style={{
                  marginTop: 18,
                  padding: '14px 16px',
                  borderRadius: 'var(--radius)',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-elevated)',
                }}
              >
                <div className="row row-between row-wrap row-gap-2">
                  <div className="row row-gap-2">
                    <ShieldCheck size={16} style={{ color: 'var(--primary)' }} />
                    <strong className="text-md tamil-text">
                      {lang === 'ta' ? 'KYC சரிபார்ப்பு' : 'KYC Verification'}
                    </strong>
                    {(() => {
                      const ks = detail.customer.kyc_status || (detail.customer.kyc_verified ? 'verified' : 'pending');
                      if (ks === 'verified') {
                        return <Badge className="badge badge-dot badge-active">{trText(lang, 'ui.kyc_verified_2')}</Badge>;
                      }
                      if (ks === 'rejected') {
                        return <Badge className="badge badge-dot badge-overdue">{trText(lang, 'ui.kyc_rejected_2')}</Badge>;
                      }
                      return <Badge className="badge badge-dot badge-pending">{trText(lang, 'ui.kyc_pending')}</Badge>;
                    })()}
                  </div>
                  <div className="row row-gap-2 row-wrap">
                    <Button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={kycBusy}
                      onClick={() => handleKycDecision(detail.customer.id, 'verified')}
                    >
                      <ShieldCheck size={13} />
                      {lang === 'ta' ? 'KYC சரிபார்' : 'Verify KYC'}
                    </Button>
                    <Button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      style={{ color: 'var(--danger)' }}
                      disabled={kycBusy}
                      onClick={() => handleKycDecision(detail.customer.id, 'rejected')}
                    >
                      <ShieldAlert size={13} />
                      {lang === 'ta' ? 'KYC நிராகரி' : 'Reject KYC'}
                    </Button>
                  </div>
                </div>
                {kycError && (
                  <div className="alert alert-danger mt-2">
                    <AlertTriangle size={14} />
                    <span>{kycError}</span>
                  </div>
                )}
              </div>
            )}

            {/* Customer Portal Access Section */}
            {canProvisionPortal && (
              <div
                style={{
                  marginTop: 18,
                  padding: '14px 16px',
                  borderRadius: 'var(--radius)',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-elevated)',
                }}
              >
                <div className="row row-between row-wrap row-gap-2 mb-2">
                  <div className="row row-gap-2">
                    <KeyRound size={16} style={{ color: 'var(--primary)' }} />
                    <strong className="text-md tamil-text">
                      {trText(lang, 'ui.customer_portal_access')}
                    </strong>
                    {detail.portal_account ? (
                      <span className={`badge badge-dot ${detail.portal_account.is_active ? 'badge-active' : 'badge-overdue'}`}>
                        {detail.portal_account.is_active
                          ? (trText(lang, 'ui.active'))
                          : (trText(lang, 'ui.disabled'))}
                      </span>
                    ) : (
                      <span className="pill-meta">{trText(lang, 'ui.not_enabled')}</span>
                    )}
                  </div>
                  <div className="row row-gap-2 row-wrap">
                    <Button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={portalBusy}
                      onClick={() => handleProvisionPortal(detail.customer.id)}
                    >
                      <KeyRound size={13} />
                      {detail.portal_account
                        ? (trText(lang, 'ui.reset_temp_password'))
                        : (trText(lang, 'ui.enable_portal_login'))}
                    </Button>
                    {detail.portal_account && (
                      <Button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        disabled={portalBusy}
                        onClick={() => {
                          setReasonAction({
                            mode: detail.portal_account.is_active ? 'portal_disable' : 'portal_enable',
                            customer: detail.customer,
                          });
                          setDeleteError('');
                        }}
                      >
                        {detail.portal_account.is_active
                          ? (trText(lang, 'ui.disable_access'))
                          : (trText(lang, 'ui.re_enable_access'))}
                      </Button>
                    )}
                  </div>
                </div>
                {portalError && (
                  <div className="alert alert-danger mt-2">
                    <AlertTriangle size={14} />
                    <span>{portalError}</span>
                  </div>
                )}
                {detail.portal_account && (
                  <div className="text-xs muted">
                    {trText(lang, 'ui.login_phone')} <strong>{detail.portal_account.login_phone}</strong>
                    {detail.portal_account.must_change_password && (
                      <> • {trText(lang, 'ui.pending_first_login_password_change')}</>
                    )}
                  </div>
                )}
              </div>
            )}
          
        </FpDialog>
      )}

      {/* Edit Customer Modal */}
      {editTarget && (
        <FpDialog open onOpenChange={(open) => { if (!open) { setEditTarget(null); } }} className="modal modal-lg">
          
            <div className="modal-header">
              <div>
                <h2 className="modal-title tamil-text">
                  {isAgentOnly
                    ? (trText(lang, 'ui.update_follow_up_notes'))
                    : (trText(lang, 'ui.edit_customer'))}
                </h2>
                <div className="modal-subtitle">{editTarget.customer_code}</div>
              </div>
              <Button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => setEditTarget(null)} aria-label={trText(lang, 'ui.close')}>
                <X size={16} aria-hidden="true" />
              </Button>
            </div>
            <form onSubmit={handleSaveEditCustomer}>
              {editError && (
                <div className="alert alert-danger mb-3" role="alert">
                  <AlertTriangle size={16} />
                  <span>{editError}</span>
                </div>
              )}
              <div className="grid-12 gap-3 mb-3">
                <div className="col-6 form-group">
                  <label className="form-label">{trText(lang, 'ui.full_name_english_2')}</label>
                  <input
                    className="input"
                    disabled={isAgentOnly}
                    required={!isAgentOnly}
                    value={editForm.full_name}
                    onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                  />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label tamil-text">{trText(lang, 'ui.name_tamil_english')}</label>
                  <input
                    className="input tamil-text"
                    disabled={isAgentOnly}
                    value={editForm.tamil_name}
                    onChange={(e) => setEditForm({ ...editForm, tamil_name: e.target.value })}
                  />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label">{trText(lang, 'ui.phone_number_2')}</label>
                  <input
                    className="input"
                    disabled={isAgentOnly}
                    required={!isAgentOnly}
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label">{trText(lang, 'ui.city')}</label>
                  <input
                    className="input"
                    disabled={isAgentOnly}
                    value={editForm.city}
                    onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
                  />
                </div>
                <div className="col-12 form-group">
                  <label className="form-label">{trText(lang, 'ui.address')}</label>
                  <input
                    className="input"
                    disabled={isAgentOnly}
                    value={editForm.address}
                    onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                  />
                </div>
                <div className="col-12 form-group">
                  <label className="form-label">{trText(lang, 'ui.notes_follow_up')}</label>
                  <input
                    className="input"
                    value={editForm.notes}
                    onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  />
                </div>
              </div>
              <div className="text-xs muted" style={{ marginBottom: 14 }}>
                {trText(lang, 'ui.kyc_status_and_trust_score_are_derived_automatic')}
              </div>
              <div className="modal-footer">
                <Button type="button" className="btn btn-secondary" onClick={() => setEditTarget(null)} disabled={savingEdit}>
                  {trText(lang, 'ui.cancel')}
                </Button>
                <Button type="submit" className="btn btn-primary" disabled={savingEdit}>
                  {savingEdit ? (trText(lang, 'ui.saving')) : (trText(lang, 'ui.save_changes'))}
                </Button>
              </div>
            </form>
          
        </FpDialog>
      )}

      {/* One-Time Temporary Portal Credentials Modal */}
      {portalCreds && (
        <FpDialog open onOpenChange={(open) => { if (!open) { setPortalCreds(null); } }} className="modal" style={{ maxWidth: 440 }}>
          
            <div className="modal-header">
              <div>
                <h2 className="modal-title tamil-text">
                  {trText(lang, 'ui.customer_portal_credentials')}
                </h2>
                <div className="modal-subtitle">
                  {trText(lang, 'ui.shown_once_share_securely_with_the_customer')}
                </div>
              </div>
              <Button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => setPortalCreds(null)} aria-label={trText(lang, 'ui.close')}>
                <X size={16} aria-hidden="true" />
              </Button>
            </div>
            <div className="stack stack-gap-2 mb-4">
              <div className="list-item row row-between">
                <span className="muted text-sm">{trText(lang, 'ui.login_phone_2')}</span>
                <strong className="tabular">{portalCreds.loginPhone}</strong>
              </div>
              <div className="list-item row row-between">
                <span className="muted text-sm">{trText(lang, 'ui.temporary_password')}</span>
                <strong className="mono">{portalCreds.temporaryPassword}</strong>
              </div>
            </div>
            <p className="text-xs muted tamil-text" style={{ marginBottom: 14 }}>
              {trText(lang, 'ui.the_customer_will_be_required_to_set_a_new_passw')}
            </p>
            <div className="modal-footer">
              <Button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  navigator.clipboard.writeText(
                    `FinancePro Customer Portal\nPhone: ${portalCreds.loginPhone}\nTemporary Password: ${portalCreds.temporaryPassword}`
                  );
                  setCopiedPortalCreds(true);
                }}
              >
                {copiedPortalCreds ? <Check size={14} /> : <Copy size={14} />}
                {copiedPortalCreds ? (trText(lang, 'ui.copied_2')) : (trText(lang, 'ui.copy_credentials'))}
              </Button>
              <Button type="button" className="btn btn-primary" onClick={() => setPortalCreds(null)}>
                {trText(lang, 'ui.done')}
              </Button>
            </div>
          
        </FpDialog>
      )}

      {/* One-time Borrower Portal Claim Code Modal */}
      {claimCodeInfo && (
        <FpDialog open={Boolean(claimCodeInfo)} onOpenChange={(open) => { if (!open) setClaimCodeInfo(null); }} className="modal modal-sm">
          <div className="modal-header">
            <h2 className="modal-title tamil-text">{trText(lang, 'ui.portal_code_modal_title')}</h2>
            <button type="button" className="btn-icon" onClick={() => setClaimCodeInfo(null)} aria-label={trText(lang, 'ui.close')}>
              <X size={18} />
            </button>
          </div>
          <p className="text-sm muted tamil-text" style={{ marginBottom: 14 }}>
            {trText(lang, 'ui.portal_code_modal_sub')}
          </p>
          <div
            style={{
              padding: '16px',
              borderRadius: 'var(--radius)',
              border: '1px solid var(--border)',
              background: 'var(--bg-elevated)',
              textAlign: 'center',
              marginBottom: 14,
            }}
          >
            <div className="tabular font-semibold" style={{ fontSize: 28, letterSpacing: '0.2em' }}>
              {claimCodeInfo.code}
            </div>
            {claimCodeInfo.expires_at && (
              <div className="text-xs muted" style={{ marginTop: 6 }}>
                {trText(lang, 'ui.portal_code_expires').replace('{date}', new Date(claimCodeInfo.expires_at).toLocaleString())}
              </div>
            )}
          </div>
          <div className="row row-end row-gap-2">
            <Button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                navigator.clipboard.writeText(claimCodeInfo.code);
                setCopiedClaimCode(true);
              }}
            >
              {copiedClaimCode ? <Check size={14} /> : <Copy size={14} />}
              {copiedClaimCode ? trText(lang, 'ui.copied') : trText(lang, 'ui.portal_code_copy')}
            </Button>
            <Button type="button" className="btn btn-primary" onClick={() => setClaimCodeInfo(null)}>
              {trText(lang, 'ui.done')}
            </Button>
          </div>
        </FpDialog>
      )}

      {/* Mandatory Reason Modal for Customer Delete / Deactivate */}
      {reasonAction && (
        <ReasonModal
          lang={lang}
          title={
            reasonAction.mode === 'delete'
              ? (trText(lang, 'ui.delete_customer'))
              : reasonAction.mode === 'portal_disable'
                ? (trText(lang, 'ui.disable_portal_access'))
                : reasonAction.mode === 'portal_enable'
                  ? (trText(lang, 'ui.re_enable_portal_access'))
              : reasonAction.mode === 'deactivate'
                ? (trText(lang, 'ui.deactivate_customer'))
                : (trText(lang, 'ui.reactivate_customer'))
          }
          subtitle={`${reasonAction.customer.full_name} (${reasonAction.customer.customer_code})`}
          description={
            reasonAction.mode === 'delete'
              ? (trText(lang, 'ui.this_customer_has_zero_loan_payment_history_and'))
              : reasonAction.mode === 'portal_disable'
                ? (trText(lang, 'ui.customer_will_immediately_be_blocked_from_signin'))
                : reasonAction.mode === 'portal_enable'
                  ? (trText(lang, 'ui.customer_will_be_able_to_sign_in_to_the_customer'))
              : reasonAction.mode === 'deactivate'
                ? (trText(lang, 'ui.customer_will_be_marked_inactive_while_preservin'))
                : (trText(lang, 'ui.this_will_restore_active_status_for_this_custome'))
          }
          confirmLabel={
            reasonAction.mode === 'delete'
              ? (trText(lang, 'ui.delete_customer_2'))
              : reasonAction.mode === 'portal_disable'
                ? (trText(lang, 'ui.disable_access'))
                : reasonAction.mode === 'portal_enable'
                  ? (trText(lang, 'ui.re_enable_access'))
              : reasonAction.mode === 'deactivate'
                ? (trText(lang, 'ui.deactivate_customer_2'))
                : (trText(lang, 'ui.reactivate_customer_2'))
          }
          confirmTone={reasonAction.mode === 'reactivate' || reasonAction.mode === 'portal_enable' ? 'btn-primary' : 'btn-danger'}
          busy={deleting}
          error={deleteError}
          onClose={() => setReasonAction(null)}
          onConfirm={handleConfirmReasonAction}
        />
      )}
    </div>
  );
}
