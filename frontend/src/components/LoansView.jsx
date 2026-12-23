import React, { useState, useEffect, useMemo, useRef } from 'react';
import { FpDialog } from './ui/fp-dialog';
import { Card } from './ui/card';
import { Button } from './ui/button';
import {
  Search,
  Plus,
  IndianRupee,
  MessageSquare,
  FileSpreadsheet,
  Inbox,
  ArrowLeft,
  ChevronDown,
  Phone,
  Calendar,
  Pencil,
  Lock,
  X,
  AlertTriangle,
} from './icons';
import { apiFetch, isAbortError } from '../api/client';
import { formatINR, formatLoanType, formatPaymentMode, translations, trText, trFormat } from '../i18n/translations';
import { useMediaQuery } from '../lib/useMediaQuery';
import { useDebouncedValue } from '../lib/useDebouncedValue';
import { useWorkspace } from '../context/WorkspaceContext';
import { SegmentedControl, EmptyState, Skeleton, Money } from './ui/primitives';

const PAGE_SIZE = 8;

export default function LoansView({
  lang,
  onOpenCreateLoan,
  onOpenRecordPayment,
  onOpenQuickReminder,
  refreshKey,
  searchQuery,
  onSearchQueryChange,
  jumpLoanId,
  mobileDetailOpen: controlledMobileDetailOpen,
  onMobileDetailOpenChange,
}) {
  const narrowSearch = useMediaQuery('(max-width: 480px)');
  const { can, user } = useWorkspace();
  const t = translations[lang];
  const roleSlug = user?.role || '';
  const isAuditor = roleSlug === 'auditor';
  const isCollectionAgent = roleSlug === 'collection_agent';
  const isManagerOrAdmin = ['super_admin', 'platform_super_admin', 'business_owner', 'branch_manager'].includes(roleSlug);
  const [editLoanModal, setEditLoanModal] = useState(null);
  const [editLoanForm, setEditLoanForm] = useState({
    principal_amount: '',
    interest_rate: '',
    tenure_months: '',
    loan_type: '',
    notes: '',
  });
  const [editLoanError, setEditLoanError] = useState('');
  const [savingLoanEdit, setSavingLoanEdit] = useState(false);
  const [loans, setLoans] = useState([]);
  const [hasServerMore, setHasServerMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [status, setStatus] = useState('all');
  const [search, setSearchState] = useState(() => searchQuery ?? '');
  const setSearch = (value) => {
    setSearchState(value);
    onSearchQueryChange?.(value);
  };
  const debouncedSearch = useDebouncedValue(search, 300);
  const [loading, setLoading] = useState(true);
  const [selectedLoanId, setSelectedLoanId] = useState(null);
  const [selectedLoanDetail, setSelectedLoanDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [internalMobileDetailOpen, setInternalMobileDetailOpen] = useState(false);
  const mobileDetailOpen = controlledMobileDetailOpen ?? internalMobileDetailOpen;
  const setMobileDetailOpen = (open) => {
    setInternalMobileDetailOpen(open);
    onMobileDetailOpenChange?.(open);
  };
  const [detailTab, setDetailTab] = useState('schedule');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    if (searchQuery !== undefined && searchQuery !== search) {
      setSearchState(searchQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  useEffect(() => {
    const controller = new AbortController();
    loadLoans(debouncedSearch, controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, debouncedSearch, refreshKey]);

  useEffect(() => {
    if (!selectedLoanId) {
      setSelectedLoanDetail(null);
      setDetailLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    fetchDetail(selectedLoanId, controller.signal);
    return () => controller.abort();
  }, [selectedLoanId]);

  async function loadLoans(customSearch = debouncedSearch, signal) {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '50' });
      if (status !== 'all') qs.set('status', status);
      if (customSearch) qs.set('search', customSearch);
      const res = await apiFetch(`/loans?${qs.toString()}`, { signal, withPaginationHeaders: true });
      if (signal?.aborted) return;
      const data = Array.isArray(res?.rows) ? res.rows : [];
      setLoans(data);
      setHasServerMore(Boolean(res?.hasMore));
      setNextCursor(res?.nextCursor || null);
      setVisibleCount(PAGE_SIZE);
      if (data.length > 0) {
        const keep = data.find((item) => item.id === selectedLoanId);
        const nextId = keep ? keep.id : data[0].id;
        setSelectedLoanId(nextId);
      } else {
        setSelectedLoanId(null);
        setSelectedLoanDetail(null);
      }
    } catch (err) {
      if (isAbortError(err)) return;
      throw err;
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  async function fetchDetail(id, signal) {
    if (!id) return;
    setDetailLoading(true);
    try {
      const data = await apiFetch(`/loans/${id}`, { signal });
      if (!signal?.aborted) setSelectedLoanDetail(data);
    } catch (err) {
      if (isAbortError(err)) return;
      throw err;
    } finally {
      if (!signal?.aborted) setDetailLoading(false);
    }
  }

  function handleSelectLoan(id) {
    setSelectedLoanId(id);
    setDetailTab('schedule');
    setMobileDetailOpen(true);
  }

  const handledJumpRef = useRef(null);
  useEffect(() => {
    if (!jumpLoanId || handledJumpRef.current === jumpLoanId || loans.length === 0) return;
    handledJumpRef.current = jumpLoanId;
    handleSelectLoan(jumpLoanId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpLoanId, loans]);

  async function handleSaveLoanEdit(e) {
    e.preventDefault();
    if (!editLoanModal) return;
    setSavingLoanEdit(true);
    setEditLoanError('');
    try {
      const isLocked = ['approved', 'agreement', 'disbursed', 'active', 'closed'].includes(
        editLoanModal.pipeline_stage || editLoanModal.status
      );
      const payload = isLocked
        ? { notes: editLoanForm.notes }
        : {
            principal_amount: Number(editLoanForm.principal_amount),
            interest_rate: Number(editLoanForm.interest_rate),
            tenure_months: Number(editLoanForm.tenure_months),
            loan_type: editLoanForm.loan_type,
            notes: editLoanForm.notes,
          };
      await apiFetch(`/loans/${editLoanModal.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setEditLoanModal(null);
      await loadLoans();
      await fetchDetail(editLoanModal.id);
    } catch (err) {
      setEditLoanError(err.message);
    } finally {
      setSavingLoanEdit(false);
    }
  }

  const visibleLoans = loans.slice(0, visibleCount);
  const hasMore = visibleCount < loans.length || hasServerMore;

  async function handleShowMoreLoans() {
    if (visibleCount < loans.length) {
      setVisibleCount((c) => c + PAGE_SIZE);
      return;
    }
    if (!hasServerMore || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const qs = new URLSearchParams({ limit: '50', cursor: nextCursor });
      if (status !== 'all') qs.set('status', status);
      if (debouncedSearch) qs.set('search', debouncedSearch);
      const res = await apiFetch(`/loans?${qs.toString()}`, { withPaginationHeaders: true });
      const moreRows = Array.isArray(res?.rows) ? res.rows : [];
      setLoans((prev) => [...prev, ...moreRows]);
      setVisibleCount((c) => c + PAGE_SIZE);
      setHasServerMore(Boolean(res?.hasMore));
      setNextCursor(res?.nextCursor || null);
    } finally {
      setLoadingMore(false);
    }
  }

  const filterOptions = useMemo(
    () => [
      { value: 'all', label: trText(lang, 'ui.all') },
      { value: 'active', label: t.status.active },
      { value: 'overdue', label: t.status.overdue },
      { value: 'closed', label: t.status.closed },
    ],
    [lang, t]
  );

  const detailTabOptions = useMemo(
    () => [
      { value: 'schedule', label: trText(lang, 'ui.schedule') },
      { value: 'payments', label: trText(lang, 'ui.payments') },
      { value: 'comms', label: trText(lang, 'ui.activity') },
    ],
    [lang]
  );

  return (
    <div className="stack stack-gap-4">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h1 className="tamil-text">{t.nav.loans}</h1>
      </div>
      {/* Filter & Search Bar */}
      <Card className="shadow-none card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
        <div className="row row-between row-wrap row-gap-3">
          <SegmentedControl options={filterOptions} value={status} onChange={setStatus} />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadLoans(search);
            }}
            className="row row-gap-2 grow view-search-form"
          >
            <div className="search-pill grow">
              <Search size={15} />
              <input
                placeholder={trText(lang, narrowSearch ? 'ui.search_short_loans' : 'ui.search_loan_borrower_phone')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Button className="btn btn-pill-outline btn-pill-sm" type="submit">
              {trText(lang, 'ui.search')}
            </Button>
          </form>
          {can('loans', 'create') && (
            <Button className="btn btn-primary desktop-only" onClick={onOpenCreateLoan}>
              <Plus size={16} strokeWidth={2} />
              {t.actions.createLoan}
            </Button>
          )}
        </div>
      </Card>

      {/* Master-Detail Split Layout */}
      <div className="split-layout">
        {/* Left: Loan Card List */}
        <div className="split-list">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="loan-card">
                <Skeleton height={18} width="55%" />
                <Skeleton height={14} width="40%" />
                <Skeleton height={28} width="70%" />
              </div>
            ))
          ) : visibleLoans.length === 0 ? (
            <Card className="shadow-none card">
              <EmptyState icon={Inbox} title={trText(lang, 'ui.no_loans_match_the_filter')} />
            </Card>
          ) : (
            visibleLoans.map((l) => {
              const isSelected = selectedLoanId === l.id;
              return (
                <div
                  key={l.id}
                  className={`loan-card ${isSelected ? 'selected' : ''}`}
                >
                  <button
                    type="button"
                    className="loan-card-main"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectLoan(l.id)}
                  >
                    <span className="row row-between items-start gap-2">
                      <span style={{ minWidth: 0, textAlign: 'left' }}>
                        <span className="cell-strong text-md tamil-text" style={{ display: 'block', overflowWrap: 'anywhere' }}>{l.customer_name}</span>
                        <span className="cell-sub block">
                          {l.loan_number}
                          {l.customer_phone ? ` • ${l.customer_phone}` : ''}
                        </span>
                      </span>
                      <span className={`badge badge-dot badge-${l.status}`}>{t.status[l.status] || l.status}</span>
                    </span>

                    <span className="row row-wrap gap-2">
                      <span className="chip">{formatLoanType(l.loan_type, lang)}</span>
                      <span className="chip tabular">
                        {l.interest_rate}% {l.rate_period === 'monthly' ? trText(lang, 'ui.per_month') : trText(lang, 'ui.per_annum')}
                      </span>
                      <span className="chip tabular">EMI {formatINR(l.emi_amount)}</span>
                    </span>
                  </button>

                  <div
                    className="row row-between row-wrap row-gap-2"
                    style={{
                      paddingTop: 10,
                      borderTop: '1px solid var(--border-inner)',
                    }}
                  >
                    <button
                      type="button"
                      className="loan-card-outstanding"
                      aria-pressed={isSelected}
                      onClick={() => handleSelectLoan(l.id)}
                    >
                      <span className="text-xs muted block">{trText(lang, 'ui.total_outstanding')}</span>
                      <Money amount={l.total_outstanding} status={l.status} className="font-bold text-lg" />
                    </button>
                    <div className="row row-gap-2">
                      {l.status !== 'closed' && can('payments', 'create') && (
                        <Button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => onOpenRecordPayment(l.id)}
                        >
                          <IndianRupee size={14} />
                          <span>{trText(lang, 'ui.collect')}</span>
                        </Button>
                      )}
                      {l.status !== 'closed' && can('communications', 'create') && (
                        <Button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          onClick={() => onOpenQuickReminder(l.id)}
                          aria-label={trText(lang, 'ui.remind')}
                          title={trText(lang, 'ui.send_reminder')}
                        >
                          <MessageSquare size={14} />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {!loading && loans.length > 0 && (
            <div className="loans-more-footer">
              <span className="text-xs muted tabular" aria-live="polite">
                {trFormat(lang, 'ui.showing_x_of_y', { shown: visibleLoans.length, total: loans.length })}
              </span>
              {hasMore && (
                <Button
                  type="button"
                  className="btn btn-secondary loans-load-more-btn"
                  onClick={handleShowMoreLoans}
                  disabled={loadingMore}
                >
                  {trText(lang, 'ui.more')}
                  <ChevronDown size={14} aria-hidden="true" />
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Right: Sticky Detail Panel (Full-screen on mobile when open) */}
        <div
          className={`split-detail ${
            mobileDetailOpen ? 'split-detail-mobile-fullscreen' : 'split-detail-pane-desktop-hidden'
          }`}
        >
          <Button
            type="button"
            className="btn btn-secondary btn-sm mobile-detail-back"
            onClick={() => setMobileDetailOpen(false)}
            aria-label={trText(lang, 'ui.back_to_loans')}
            title={trText(lang, 'ui.back_to_loans')}
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </Button>

          {detailLoading ? (
            <div className="stack stack-gap-4">
              <Skeleton height={28} width="45%" />
              <Skeleton height={16} width="65%" />
              <div className="grid-12">
                <div className="col-4"><Skeleton height={76} radius={12} /></div>
                <div className="col-4"><Skeleton height={76} radius={12} /></div>
                <div className="col-4"><Skeleton height={76} radius={12} /></div>
              </div>
              <Skeleton height={220} radius={12} />
            </div>
          ) : !selectedLoanDetail ? (
            <EmptyState
              icon={FileSpreadsheet}
              title={trText(lang, 'ui.select_a_loan')}
              description={
                trText(lang, 'ui.choose_a_loan_from_the_list_to_inspect_its_repay')
              }
            />
          ) : (
            <div className="stack stack-gap-4">
              {/* Detail Header */}
              <div className="row row-between row-wrap row-gap-3 items-start">
                <div style={{ minWidth: 0 }}>
                  <div className="row row-gap-2 row-wrap">
                    <h2 className="page-title" style={{ fontSize: 'var(--fs-xl)' }}>
                      {selectedLoanDetail.loan.loan_number}
                    </h2>
                    <span className={`badge badge-dot badge-${selectedLoanDetail.loan.status}`}>
                      {t.status[selectedLoanDetail.loan.status] || selectedLoanDetail.loan.status}
                    </span>
                  </div>
                  <div className="font-semibold text-md tamil-text mt-1">
                    {selectedLoanDetail.loan.customer_name}
                  </div>
                  <div className="row row-wrap row-gap-2 muted text-sm" style={{ marginTop: 6 }}>
                    <span className="chip">{formatLoanType(selectedLoanDetail.loan.loan_type, lang)}</span>
                    {selectedLoanDetail.loan.customer_phone && (
                      <span className="chip">
                        <Phone size={12} />
                        {selectedLoanDetail.loan.customer_phone}
                      </span>
                    )}
                    <span className="chip">
                      <Calendar size={12} />
                      {trText(lang, 'ui.disbursed')}{' '}
                      {String(selectedLoanDetail.loan.disbursement_date).slice(0, 10)}
                    </span>
                  </div>
                </div>

                <div className="row row-gap-2 row-wrap">
                  {(() => {
                    const isLocked = ['approved', 'agreement', 'disbursed', 'active', 'closed'].includes(
                      selectedLoanDetail.loan.pipeline_stage || selectedLoanDetail.loan.status
                    );
                    const canEditPreApproval = !isLocked && can('loans', 'edit') && !isAuditor && !isCollectionAgent;
                    const canAnnotateLocked = isLocked && isManagerOrAdmin && !isAuditor;
                    return (
                      <>
                        {isLocked && (
                          <span
                            className="pill-meta"
                            title={trText(lang, 'ui.approved_terms_are_locked')}
                          >
                            <Lock size={12} />
                            {trText(lang, 'ui.approved_terms_are_locked_2')}
                          </span>
                        )}
                        {(canEditPreApproval || canAnnotateLocked) && (
                          <Button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => {
                              const ln = selectedLoanDetail.loan;
                              setEditLoanModal(ln);
                              setEditLoanForm({
                                principal_amount: String(ln.principal_amount || ''),
                                interest_rate: String(ln.interest_rate || ''),
                                tenure_months: String(ln.tenure_months || ''),
                                loan_type: ln.loan_type || '',
                                notes: ln.collateral_note || '',
                              });
                              setEditLoanError('');
                            }}
                          >
                            <Pencil size={15} />
                            {isLocked
                              ? (trText(lang, 'ui.edit_notes'))
                              : (trText(lang, 'ui.edit_loan'))}
                          </Button>
                        )}
                      </>
                    );
                  })()}
                  {selectedLoanDetail.loan.status !== 'closed' && can('payments', 'create') && (
                    <Button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => onOpenRecordPayment(selectedLoanDetail.loan.id)}
                    >
                      <IndianRupee size={15} />
                      {t.actions.recordPayment}
                    </Button>
                  )}
                  {selectedLoanDetail.loan.status !== 'closed' && can('communications', 'create') && (
                    <Button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => onOpenQuickReminder(selectedLoanDetail.loan.id)}
                    >
                      <MessageSquare size={15} />
                      {trText(lang, 'ui.remind')}
                    </Button>
                  )}
                </div>
              </div>

              {/* Financial Breakdown */}
              <div className="grid-12">
                <div className="col-4 stat-tile">
                  <div className="stat-tile-label">{trText(lang, 'ui.principal_outstanding')}</div>
                  <Money
                    amount={selectedLoanDetail.loan.principal_outstanding}
                    status={selectedLoanDetail.loan.status}
                    className="stat-tile-value"
                  />
                  <div className="muted text-xs">
                    {trText(lang, 'ui.of')} {formatINR(selectedLoanDetail.loan.principal_amount)}
                  </div>
                </div>
                <div className="col-4 stat-tile">
                  <div className="stat-tile-label">{trText(lang, 'ui.interest_outstanding')}</div>
                  <Money
                    amount={selectedLoanDetail.loan.interest_outstanding}
                    status={selectedLoanDetail.loan.status}
                    className="stat-tile-value"
                  />
                  <div className="muted text-xs">
                    {selectedLoanDetail.loan.interest_rate}%{' '}
                    {selectedLoanDetail.loan.rate_period === 'monthly' ? trText(lang, 'ui.per_month_full') : trText(lang, 'ui.per_annum')}
                  </div>
                </div>
                <div className="col-4 stat-tile">
                  <div className="stat-tile-label">{trText(lang, 'ui.total_outstanding')}</div>
                  <Money
                    amount={selectedLoanDetail.loan.total_outstanding}
                    status={selectedLoanDetail.loan.status}
                    className="stat-tile-value"
                  />
                  <div className="muted text-xs">
                    EMI: {formatINR(selectedLoanDetail.loan.emi_amount)}{trText(lang, 'ui.per_month')}
                  </div>
                </div>
              </div>

              {/* Detail Sub-tabs */}
              <div className="row row-between row-wrap row-gap-2">
                <SegmentedControl options={detailTabOptions} value={detailTab} onChange={setDetailTab} />
              </div>

              {detailTab === 'schedule' && (
                <div
                  className="table-wrap"
                  tabIndex={0}
                  role="region"
                  aria-label={trText(lang, 'ui.table_scroll_region')}
                  style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}
                >
                  <table className="table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>{trText(lang, 'ui.due_date')}</th>
                        <th className="num-right">{trText(lang, 'ui.principal')}</th>
                        <th className="num-right">{trText(lang, 'ui.interest')}</th>
                        <th className="num-right">{trText(lang, 'ui.total_emi')}</th>
                        <th>{trText(lang, 'ui.status')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedLoanDetail.schedule || []).map((row) => (
                        <tr key={row.id}>
                          <td className="tabular">{row.installment_no}</td>
                          <td className="tabular">{String(row.due_date).slice(0, 10)}</td>
                          <td className="num-right">{formatINR(row.principal_due)}</td>
                          <td className="num-right">{formatINR(row.interest_due)}</td>
                          <td className="num-right cell-strong">{formatINR(row.total_due)}</td>
                          <td>
                            <span className={`badge badge-dot badge-${row.status}`}>
                              {t.status[row.status] || row.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {detailTab === 'payments' && (
                <div
                  className="table-wrap"
                  tabIndex={0}
                  role="region"
                  aria-label={trText(lang, 'ui.table_scroll_region')}
                  style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}
                >
                  {(selectedLoanDetail.payments || []).length === 0 ? (
                    <EmptyState icon={IndianRupee} title={trText(lang, 'ui.no_payments_recorded_yet')} />
                  ) : (
                    <table className="table">
                      <thead>
                        <tr>
                          <th>{trText(lang, 'ui.date')}</th>
                          <th>{trText(lang, 'ui.mode')}</th>
                          <th className="num-right">{trText(lang, 'ui.amount')}</th>
                          <th>{trText(lang, 'ui.reference')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedLoanDetail.payments.map((p) => (
                          <tr key={p.id}>
                            <td className="tabular">{String(p.payment_date || p.created_at).slice(0, 10)}</td>
                            <td>
                              <span className="chip">{formatPaymentMode(p.payment_mode, lang)}</span>
                            </td>
                            <td className="num-right">
                              <Money amount={p.amount_paid} tone="received" className="font-semibold" />
                            </td>
                            <td className="muted">{p.receipt_number || p.notes || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {detailTab === 'comms' && (
                <div className="stack stack-gap-2">
                  {(selectedLoanDetail.communications || []).length === 0 ? (
                    <EmptyState icon={MessageSquare} title={trText(lang, 'ui.no_communication_logs_yet')} />
                  ) : (
                    selectedLoanDetail.communications.map((c) => (
                      <div key={c.id} className="list-item">
                        <div className="row row-between row-gap-2">
                          <span className="chip">{c.channel}</span>
                          <span className="text-xs muted tabular">{String(c.created_at).slice(0, 10)}</span>
                        </div>
                        <div className="text-sm tamil-text" style={{ marginTop: 6 }}>
                          {c.message}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Edit Loan / Notes Modal */}
      {editLoanModal && (
        <FpDialog open onOpenChange={(open) => { if (!open) { setEditLoanModal(null); } }} className="modal modal-md">
          
            {(() => {
              const isLocked = ['approved', 'agreement', 'disbursed', 'active', 'closed'].includes(
                editLoanModal.pipeline_stage || editLoanModal.status
              );
              return (
                <>
                  <div className="modal-header">
                    <div>
                      <h2 className="modal-title tamil-text">
                        {isLocked
                          ? (trText(lang, 'ui.edit_loan_notes'))
                          : (trText(lang, 'ui.edit_pre_approval_loan'))}
                      </h2>
                      <div className="modal-subtitle">{editLoanModal.loan_number}</div>
                    </div>
                    <Button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => setEditLoanModal(null)} aria-label={trText(lang, 'ui.close')}>
                      <X size={16} aria-hidden="true" />
                    </Button>
                  </div>
                  <form onSubmit={handleSaveLoanEdit}>
                    {editLoanError && (
                      <div className="alert alert-danger mb-3" role="alert">
                        <AlertTriangle size={16} />
                        <span>{editLoanError}</span>
                      </div>
                    )}
                    {isLocked && (
                      <div className="alert alert-info mb-3">
                        <Lock size={15} />
                        <span className="text-sm">
                          {trText(lang, 'ui.approved_principal_interest_rate_and_tenure_term')}
                        </span>
                      </div>
                    )}
                    <div className="grid-12" style={{ gap: 12, marginBottom: 14 }}>
                      {!isLocked && (
                        <>
                          <div className="col-6 form-group">
                            <label className="form-label">{trText(lang, 'ui.principal_3')}</label>
                            <input
                              type="number"
                              className="input"
                              required
                              min={1000}
                              value={editLoanForm.principal_amount}
                              onChange={(e) => setEditLoanForm({ ...editLoanForm, principal_amount: e.target.value })}
                            />
                          </div>
                          <div className="col-6 form-group">
                            <label className="form-label">{trText(lang, 'ui.interest_rate')}</label>
                            <input
                              type="number"
                              step="0.1"
                              className="input"
                              required
                              min={0}
                              value={editLoanForm.interest_rate}
                              onChange={(e) => setEditLoanForm({ ...editLoanForm, interest_rate: e.target.value })}
                            />
                          </div>
                          <div className="col-6 form-group">
                            <label className="form-label">{trText(lang, 'ui.tenure_months_2')}</label>
                            <input
                              type="number"
                              className="input"
                              required
                              min={1}
                              value={editLoanForm.tenure_months}
                              onChange={(e) => setEditLoanForm({ ...editLoanForm, tenure_months: e.target.value })}
                            />
                          </div>
                          <div className="col-6 form-group">
                            <label className="form-label">{trText(lang, 'ui.purpose_type')}</label>
                            <input
                              className="input"
                              value={editLoanForm.loan_type}
                              onChange={(e) => setEditLoanForm({ ...editLoanForm, loan_type: e.target.value })}
                            />
                          </div>
                        </>
                      )}
                      <div className="col-12 form-group">
                        <label className="form-label">{trText(lang, 'ui.notes_collateral_note')}</label>
                        <input
                          className="input"
                          value={editLoanForm.notes}
                          onChange={(e) => setEditLoanForm({ ...editLoanForm, notes: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="modal-footer">
                      <Button type="button" className="btn btn-secondary" onClick={() => setEditLoanModal(null)} disabled={savingLoanEdit}>
                        {trText(lang, 'ui.cancel')}
                      </Button>
                      <Button type="submit" className="btn btn-primary" disabled={savingLoanEdit}>
                        {savingLoanEdit ? (trText(lang, 'ui.saving')) : (trText(lang, 'ui.save_changes'))}
                      </Button>
                    </div>
                  </form>
                </>
              );
            })()}
          
        </FpDialog>
      )}
    </div>
  );
}
