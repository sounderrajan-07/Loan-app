import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { FpDialog } from './ui/fp-dialog';
import { Card } from './ui/card';
import { Button } from './ui/button';
import {
  Plus,
  IndianRupee,
  MessageSquare,
  FileSpreadsheet,
  Inbox,
  ChevronLeft,
  ChevronDown,
  Lock,
  X,
  AlertTriangle,
} from './icons';
import { apiFetch, isAbortError, getTabCache, setTabCache } from '../api/client';
import { formatINR, formatLoanType, formatPaymentMode, translations, trText, trFormat } from '../i18n/translations';
import { useDebouncedValue } from '../lib/useDebouncedValue';
import { useWorkspace } from '../context/WorkspaceContext';
import { SegmentedControl, EmptyState, Skeleton, Money } from './ui/primitives';
import { ScreenHeader } from './ScreenHeader';
import LoanDetailHeader, { formatLoanDate } from './LoanDetailHeader';
import LoanListCard from './LoanListCard';
import AiAssistBadge from './ai/AiAssistBadge';
import ReminderDraftModal from './ai/ReminderDraftModal';
import ReceiptExplainDrawer from './ai/ReceiptExplainDrawer';
import { aiApi } from '../services/aiApi';
import { cleanAiText } from './ai/aiFormat';
import VoiceInputBar from './VoiceInput';

const PAGE_SIZE = 8;

export default function LoansView({
  lang,
  onOpenCreateLoan,
  onOpenRecordPayment,
  onOpenQuickReminder,
  refreshKey,
  searchQuery,
  jumpLoanId,
  mobileDetailOpen: controlledMobileDetailOpen,
  onMobileDetailOpenChange,
  createLoanPrefill = null,
  onConsumeLoanPrefill,
}) {
  const { can, user } = useWorkspace();
  const t = translations[lang];
  const roleSlug = user?.role || '';
  const isAuditor = roleSlug === 'auditor';
  const isCollectionAgent = roleSlug === 'collection_agent';
  const [aiReminderLoanId, setAiReminderLoanId] = useState(null);
  const [aiExplainLoanId, setAiExplainLoanId] = useState(null);
  const [riskResult, setRiskResult] = useState(null);
  const [riskLoading, setRiskLoading] = useState(false);

  async function handleCheckRisk(loanId) {
    setRiskLoading(true);
    try {
      const res = await aiApi.riskScore({ loanId, lang: String(lang || '').startsWith('ta') ? 'ta' : 'en' });
      setRiskResult({ loanId, ...res });
    } catch (err) {
      setRiskResult({ loanId, error: err.message || 'Risk score unavailable.' });
    } finally {
      setRiskLoading(false);
    }
  }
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
  const cachedLoans = getTabCache('loans:list');
  const [loans, setLoans] = useState(() => cachedLoans?.rows || []);
  const [hasServerMore, setHasServerMore] = useState(() => Boolean(cachedLoans?.hasMore));
  const [nextCursor, setNextCursor] = useState(() => cachedLoans?.nextCursor || null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [status, setStatus] = useState('all');
  const debouncedSearch = useDebouncedValue(searchQuery ?? '', 300);
  const [loading, setLoading] = useState(() => !cachedLoans);
  const [selectedLoanId, setSelectedLoanId] = useState(() => cachedLoans?.rows?.[0]?.id || null);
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
  const listPaneRef = useRef(null);
  const detailPaneRef = useRef(null);
  const savedMobileScrollRef = useRef(0);

  useEffect(() => {
    if (!createLoanPrefill) return;
    onOpenCreateLoan?.(createLoanPrefill);
    onConsumeLoanPrefill?.();
  }, [createLoanPrefill, onOpenCreateLoan, onConsumeLoanPrefill]);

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
    const isDefaultQuery = status === 'all' && !customSearch;
    if (!isDefaultQuery || loans.length === 0) {
      setLoading(true);
    }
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
      if (isDefaultQuery) {
        setTabCache('loans:list', { rows: data, hasMore: Boolean(res?.hasMore), nextCursor: res?.nextCursor || null });
      }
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
    if (!mobileDetailOpen) {
      const ws = listPaneRef.current?.closest('.workspace');
      savedMobileScrollRef.current = ws ? ws.scrollTop : 0;
    }
    setSelectedLoanId(id);
    setDetailTab('schedule');
    setMobileDetailOpen(true);
    if (detailPaneRef.current) detailPaneRef.current.scrollTop = 0;
  }

  useLayoutEffect(() => {
    if (!mobileDetailOpen && savedMobileScrollRef.current > 0) {
      const ws = listPaneRef.current?.closest('.workspace');
      if (ws) ws.scrollTop = savedMobileScrollRef.current;
    }
  }, [mobileDetailOpen]);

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

  const detailLoan = selectedLoanDetail?.loan || null;
  const detailIsLocked = detailLoan
    ? ['approved', 'agreement', 'disbursed', 'active', 'closed'].includes(
        detailLoan.pipeline_stage || detailLoan.status
      )
    : false;
  const canEditPreApproval =
    Boolean(detailLoan) && !detailIsLocked && can('loans', 'edit') && !isAuditor && !isCollectionAgent;
  const canAnnotateLocked = Boolean(detailLoan) && detailIsLocked && isManagerOrAdmin && !isAuditor;
  const showEditAction = canEditPreApproval || canAnnotateLocked;

  function openEditLoan() {
    if (!detailLoan) return;
    setEditLoanModal(detailLoan);
    setEditLoanForm({
      principal_amount: String(detailLoan.principal_amount || ''),
      interest_rate: String(detailLoan.interest_rate || ''),
      tenure_months: String(detailLoan.tenure_months || ''),
      loan_type: detailLoan.loan_type || '',
      notes: detailLoan.collateral_note || '',
    });
    setEditLoanError('');
  }

  const detailTabOptions = useMemo(
    () => [
      { value: 'schedule', label: trText(lang, 'ui.schedule') },
      { value: 'payments', label: trText(lang, 'ui.payments') },
      { value: 'comms', label: trText(lang, 'ui.activity') },
    ],
    [lang]
  );

  return (
    <div className="stack stack-gap-4 loans-view-shell fp-anim-fade-up">
      {/* Adaptive header: large collapsing title + sticky status tabs.
          Search stays in the global topbar (no inline pill here). */}
      <ScreenHeader
        variant="collapsing"
        title={trText(lang, 'ui.loan_portfolio')}
        tabs={{ options: filterOptions, value: status, onChange: setStatus }}
        action={can('loans', 'create') ? (
          <Button className="btn btn-primary" onClick={onOpenCreateLoan}>
            <Plus size={16} strokeWidth={2} />
            {t.actions.createLoan}
          </Button>
        ) : null}
      />

      {/* Master-Detail Split Layout */}
      <div className="split-layout">
        {/* Left: Loan Card List */}
        <div className="split-list" ref={listPaneRef} aria-busy={loading || undefined}>
          {loading ? (
            Array.from({ length: PAGE_SIZE }).map((_, i) => (
              <div key={i} className="loan-card" style={{ minHeight: 132 }}>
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
            visibleLoans.map((l) => (
              <LoanListCard
                key={l.id}
                loan={l}
                lang={lang}
                isSelected={selectedLoanId === l.id}
                statusLabel={t.status[l.status] || l.status}
                canCollect={can('payments', 'create')}
                canMessage={can('communications', 'create')}
                onSelect={handleSelectLoan}
                onCollect={onOpenRecordPayment}
                onMessage={onOpenQuickReminder}
              />
            ))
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

        {/* Right: Independent Detail Panel (Full-screen on mobile when open) */}
        <div
          ref={detailPaneRef}
          className={`@container split-detail ${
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
            <ChevronLeft size={24} aria-hidden="true" />
          </Button>

          {loading || detailLoading ? (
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
              {/* Detail Header: borrower-led rows + stats strip (sticky) */}
              <LoanDetailHeader
                loan={selectedLoanDetail.loan}
                schedule={selectedLoanDetail.schedule}
                lang={lang}
                statusLabel={t.status[selectedLoanDetail.loan.status] || selectedLoanDetail.loan.status}
                termsLocked={detailIsLocked}
                showRecordPayment={selectedLoanDetail.loan.status !== 'closed' && can('payments', 'create')}
                showRemind={selectedLoanDetail.loan.status !== 'closed' && can('communications', 'create')}
                editActionLabel={
                  showEditAction
                    ? detailIsLocked
                      ? trText(lang, 'ui.edit_notes')
                      : trText(lang, 'ui.edit_loan')
                    : null
                }
                onRecordPayment={() => onOpenRecordPayment(selectedLoanDetail.loan.id)}
                onRemind={() => onOpenQuickReminder(selectedLoanDetail.loan.id)}
                onEdit={openEditLoan}
              />

              {/* Detail Sub-tabs */}
              <div className="row row-between row-wrap row-gap-2">
                <SegmentedControl options={detailTabOptions} value={detailTab} onChange={setDetailTab} />
                <div className="fp-ai-actions-row">
                  {selectedLoanDetail.loan.status !== 'closed' && (
                    <AiAssistBadge
                      label={String(lang || '').startsWith('ta') ? 'AI நினைவூட்டல்' : 'Draft Reminder'}
                      onClick={() => setAiReminderLoanId(selectedLoanDetail.loan.id)}
                    />
                  )}
                  <AiAssistBadge
                    label={String(lang || '').startsWith('ta') ? 'AI ஆபத்து மதிப்பெண்' : 'Risk Score'}
                    loading={riskLoading}
                    onClick={() => handleCheckRisk(selectedLoanDetail.loan.id)}
                  />
                  <AiAssistBadge
                    label={String(lang || '').startsWith('ta') ? 'விளக்கம் / முன்பணம்' : 'Explain / Prepay'}
                    onClick={() => setAiExplainLoanId(selectedLoanDetail.loan.id)}
                  />
                </div>
              </div>
              {riskResult && riskResult.loanId === selectedLoanDetail.loan.id && (
                <div className="fp-ai-card" style={{ padding: '10px 12px', fontSize: 12 }}>
                  {riskResult.error ? (
                    <span style={{ color: 'var(--ai-muted)' }}>{riskResult.error}</span>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        className={`fp-ai-risk-pill ${
                          riskResult.tier === 'High Risk'
                            ? 'fp-ai-risk-pill--high'
                            : riskResult.tier === 'Watch'
                              ? 'fp-ai-risk-pill--watch'
                              : 'fp-ai-risk-pill--low'
                        }`}
                      >
                        {riskResult.tier} · {riskResult.score}/100
                      </span>
                      <span style={{ whiteSpace: 'pre-line' }}>{cleanAiText(riskResult.reason)}</span>
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'schedule' && (
                <>
                  {/* Mobile compact schedule rows (zero overflow, full Status badge) */}
                  <div className="loan-schedule-mobile" role="list" aria-label={trText(lang, 'ui.schedule')}>
                    {(selectedLoanDetail.schedule || []).map((row) => (
                      <div key={row.id} className="loan-schedule-card" role="listitem">
                        <div className="loan-schedule-card-left">
                          <div className="loan-schedule-card-title tabular">
                            <span className="loan-schedule-card-num">#{row.installment_no}</span>
                            <span>{formatLoanDate(row.due_date, lang) || String(row.due_date).slice(0, 10)}</span>
                          </div>
                          <div className="loan-schedule-card-sub tabular">
                            {trText(lang, 'ui.principal')}: {formatINR(row.principal_due)} · {trText(lang, 'ui.interest')}: {formatINR(row.interest_due)}
                          </div>
                        </div>
                        <div className="loan-schedule-card-right">
                          <span className="loan-schedule-card-amt tabular">{formatINR(row.total_due)}</span>
                          <span className={`badge badge-dot badge-${row.status}`} style={{ whiteSpace: 'nowrap' }}>
                            {t.status[row.status] || row.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop full 6-column schedule table */}
                  <div
                    className="table-wrap loan-schedule-table-wrap loan-schedule-desktop"
                    tabIndex={0}
                    role="region"
                    aria-label={trText(lang, 'ui.table_scroll_region')}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius)',
                      overflowX: 'auto',
                      WebkitOverflowScrolling: 'touch',
                      width: '100%',
                    }}
                  >
                    <table className="table loan-schedule-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th style={{ whiteSpace: 'nowrap' }}>{trText(lang, 'ui.due_date')}</th>
                          <th className="num-right" style={{ whiteSpace: 'nowrap' }}>{trText(lang, 'ui.principal')}</th>
                          <th className="num-right" style={{ whiteSpace: 'nowrap' }}>{trText(lang, 'ui.interest')}</th>
                          <th className="num-right" style={{ whiteSpace: 'nowrap' }}>{trText(lang, 'ui.total_emi')}</th>
                          <th style={{ whiteSpace: 'nowrap', minWidth: 112 }}>{trText(lang, 'ui.status')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(selectedLoanDetail.schedule || []).map((row) => (
                          <tr key={row.id}>
                            <td className="tabular">{row.installment_no}</td>
                            <td className="tabular" style={{ whiteSpace: 'nowrap' }}>
                              {formatLoanDate(row.due_date, lang) || String(row.due_date).slice(0, 10)}
                            </td>
                            <td className="num-right" style={{ whiteSpace: 'nowrap' }}>{formatINR(row.principal_due)}</td>
                            <td className="num-right" style={{ whiteSpace: 'nowrap' }}>{formatINR(row.interest_due)}</td>
                            <td className="num-right cell-strong" style={{ whiteSpace: 'nowrap' }}>{formatINR(row.total_due)}</td>
                            <td style={{ whiteSpace: 'nowrap', minWidth: 112 }}>
                              <span className={`badge badge-dot badge-${row.status}`} style={{ whiteSpace: 'nowrap' }}>
                                {t.status[row.status] || row.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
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
                  <div className="modal-header" style={{ justifyContent: 'flex-start' }}>
                    <div>
                      <h2 className="modal-title tamil-text">
                        {isLocked
                          ? (trText(lang, 'ui.edit_loan_notes'))
                          : (trText(lang, 'ui.edit_pre_approval_loan'))}
                      </h2>
                      <div className="modal-subtitle">{editLoanModal.loan_number}</div>
                    </div>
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
                        <VoiceInputBar
                          lang={lang}
                          mode="confirm"
                          enableAudioPlayback
                          compact
                          className="mt-2"
                          onConfirm={(text) =>
                            setEditLoanForm((prev) => ({
                              ...prev,
                              notes: prev.notes ? `${prev.notes.trim()} ${text}` : text,
                            }))
                          }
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
      {aiReminderLoanId && (
        <ReminderDraftModal
          loanId={aiReminderLoanId}
          initialLang={lang}
          onClose={() => setAiReminderLoanId(null)}
        />
      )}
      {aiExplainLoanId && (
        <ReceiptExplainDrawer
          loanId={aiExplainLoanId}
          lang={lang}
          onClose={() => setAiExplainLoanId(null)}
        />
      )}
    </div>
  );
}
