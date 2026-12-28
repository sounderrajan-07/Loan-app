import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { FpDialog } from './ui/fp-dialog';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Receipt, Plus, Inbox, Download, RotateCcw, ArrowLeft, AlertCircle, AlertTriangle, RefreshCw } from './icons';
import { apiFetch, getTabCache, setTabCache } from '../api/client';
import { translations, formatPaymentMode, trText } from '../i18n/translations';
import { useDebouncedValue } from '../lib/useDebouncedValue';
import { useMediaQuery } from '../lib/useMediaQuery';
import { ScreenHeader } from './ScreenHeader';
import { useWorkspace, canPerformWrite } from '../context/WorkspaceContext';
import { Pagination, EmptyState, Skeleton, SkeletonLoadingLabel, SegmentedControl, Money } from './ui/primitives';
import { toast } from 'sonner';
import { generatePaymentReceiptPDF } from '../utils/pdfReceipt';
import AiAssistBadge from './ai/AiAssistBadge';
import ReceiptExplainDrawer from './ai/ReceiptExplainDrawer';

const PAGE_SIZE = 10;
const REVERSE_ROLES = new Set(['business_owner', 'branch_manager', 'super_admin', 'platform_super_admin']);

function computeRemainingBalance(p) {
  const pOut = Math.max(0, Number(p.principal_amount || 0) - Number(p.principal_paid || 0));
  const iOut = Math.max(0, Number(p.total_interest || 0) - Number(p.interest_paid || 0));
  return +(pOut + iOut).toFixed(2);
}

export default function PaymentsView({ lang, refreshKey, onOpenRecordPayment, onDataChanged, searchQuery }) {
  const isSmallMobile = useMediaQuery('(max-width: 767px)');
  const { workspace, activeManagedOrg, isReadOnlyMode, can } = useWorkspace();
  const t = translations[lang] || translations.en;
  const pt = t.payments;

  const cachedPayments = getTabCache('payments:list');
  const [payments, setPayments] = useState(() => cachedPayments?.rows || []);
  const [hasServerMore, setHasServerMore] = useState(() => Boolean(cachedPayments?.hasMore));
  const [nextCursor, setNextCursor] = useState(() => cachedPayments?.nextCursor || null);
  const [explainTarget, setExplainTarget] = useState(null);
  const [loading, setLoading] = useState(() => !cachedPayments);
  const [loadError, setLoadError] = useState(false);
  const [mode, setMode] = useState('all');
  const [page, setPage] = useState(1);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);
  const [localRefresh, setLocalRefresh] = useState(0);
  const [textQuery, setTextQuery] = useState('');

  // Mobile header search filters already-fetched payments by receipt/loan/borrower/phone.
  useEffect(() => {
    if (searchQuery === undefined) return;
    setTextQuery(searchQuery);
  }, [searchQuery]);

  // Debounced so typing does not refilter/repaginate on every keystroke.
  const debouncedTextQuery = useDebouncedValue(textQuery, 300);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    setPage(1);
  }, [debouncedTextQuery]);

  // Reverse modal state
  const [reverseTarget, setReverseTarget] = useState(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseError, setReverseError] = useState('');
  const [reversing, setReversing] = useState(false);

  const loadPayments = useCallback(() => {
    if (payments.length === 0) setLoading(true);
    setLoadError(false);
    setVisibleCount(PAGE_SIZE);
    setPage(1);
    apiFetch('/payments?limit=50', { withPaginationHeaders: true })
      .then((res) => {
        const rows = Array.isArray(res?.rows) ? res.rows : [];
        setPayments(rows);
        setHasServerMore(Boolean(res?.hasMore));
        setNextCursor(res?.nextCursor || null);
        setTabCache('payments:list', { rows, hasMore: Boolean(res?.hasMore), nextCursor: res?.nextCursor || null });
      })
      .catch(() => {
        setPayments([]);
        setHasServerMore(false);
        setNextCursor(null);
        setLoadError(true);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadPayments();
  }, [loadPayments, refreshKey, localRefresh]);

  const userRole = workspace?.user?.is_super_admin
    ? 'super_admin'
    : workspace?.user?.role || '';
  const canReverse =
    REVERSE_ROLES.has(userRole) &&
    can('payments', 'reverse') &&
    !isReadOnlyMode &&
    canPerformWrite(workspace?.user, activeManagedOrg);

  const canCreatePayment =
    can('payments', 'create') &&
    !isReadOnlyMode &&
    canPerformWrite(workspace?.user, activeManagedOrg);

  const modes = useMemo(() => {
    const set = new Set(payments.map((p) => p.payment_mode).filter(Boolean));
    return ['all', ...Array.from(set).sort()];
  }, [payments]);

  const filtered = useMemo(() => {
    const byMode = mode === 'all' ? payments : payments.filter((p) => p.payment_mode === mode);
    const q = debouncedTextQuery.trim().toLowerCase();
    if (!q) return byMode;
    return byMode.filter((p) =>
      `${p.receipt_number || ''} ${p.loan_number || ''} ${p.customer_name || ''} ${p.phone || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [payments, mode, debouncedTextQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice(0, visibleCount);

  const handlePageChange = (nextPage) => {
    setPage(nextPage);
    setVisibleCount(nextPage * PAGE_SIZE);
  };

  const handleLoadMore = async () => {
    if (loadingMore) return;
    if (visibleCount < filtered.length) {
      setLoadingMore(true);
      window.setTimeout(() => {
        setVisibleCount((count) => Math.min(count + PAGE_SIZE, filtered.length));
        setLoadingMore(false);
      }, 250);
      return;
    }
    if (!hasServerMore || !nextCursor) return;
    setLoadingMore(true);
    try {
      const res = await apiFetch(`/payments?limit=50&cursor=${encodeURIComponent(nextCursor)}`, { withPaginationHeaders: true });
      const moreRows = Array.isArray(res?.rows) ? res.rows : [];
      setPayments((prev) => [...prev, ...moreRows]);
      setVisibleCount((count) => count + PAGE_SIZE);
      setHasServerMore(Boolean(res?.hasMore));
      setNextCursor(res?.nextCursor || null);
    } finally {
      setLoadingMore(false);
    }
  };

  // Only completed payments count toward collected totals
  const completedPayments = useMemo(
    () => payments.filter((p) => p.status !== 'reversed'),
    [payments]
  );
  const totalCollected = completedPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalPrincipal = completedPayments.reduce(
    (s, p) => s + Number(p.allocation_principal ?? p.principal_component ?? 0),
    0
  );
  const totalInterest = completedPayments.reduce(
    (s, p) => s + Number(p.allocation_interest ?? p.interest_component ?? 0),
    0
  );

  const modeOptions = modes.map((m) => ({
    value: m,
    label: m === 'all' ? pt.allModes : formatPaymentMode(m, lang),
  }));

  async function handleDownloadPdf(p) {
    await generatePaymentReceiptPDF({
      payment: p,
      organizationName: p.organization_name || workspace?.organization?.name || t.common.defaultOrgName,
      loanNumber: p.loan_number,
      customerName: p.customer_name,
      customerTamilName: p.customer_tamil_name,
      customerPhone: p.phone,
      collectorName: p.collector_name || t.common.defaultCollector,
      remainingBalance: computeRemainingBalance(p),
    });
  }

  function openReverseModal(p) {
    setReverseTarget(p);
    setReverseReason('');
    setReverseError('');
  }

  async function handleConfirmReverse(e) {
    e.preventDefault();
    const trimmed = reverseReason.trim();
    if (trimmed.length < 5) {
      setReverseError(pt.reverseReasonError);
      return;
    }
    setReversing(true);
    setReverseError('');
    const rollbackPayments = payments;
    const optimisticId = reverseTarget.id;
    setPayments((prev) => prev.map((p) => (p.id === optimisticId ? { ...p, status: 'reversed' } : p)));
    try {
      await apiFetch(`/payments/${reverseTarget.id}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: trimmed }),
      });
      toast.success(t.status.reversed);
      setReverseTarget(null);
      if (onDataChanged) {
        onDataChanged();
      } else {
        setLocalRefresh((k) => k + 1);
      }
    } catch (err) {
      setPayments(rollbackPayments);
      toast.error(err.message || pt.errors.reverseFailed);
      setReverseError(err.message || pt.errors.reverseFailed);
    } finally {
      setReversing(false);
    }
  }

  const trimmedReverseLen = reverseReason.trim().length;
  const hasReverseReason = trimmedReverseLen !== 0;
  const reverseBeforeBal = reverseTarget ? computeRemainingBalance(reverseTarget) : 0;
  const reverseAfterBal = reverseTarget
    ? +(
        reverseBeforeBal +
        Number(reverseTarget.allocation_principal ?? reverseTarget.principal_component ?? 0) +
        Number(reverseTarget.allocation_interest ?? reverseTarget.interest_component ?? 0)
      ).toFixed(2)
    : 0;

  return (
    <div className="grid-12">
      <div className="col-12 page-head" style={{ marginBottom: 0 }}>
        <h1 className="tamil-text">{t.nav.payments}</h1>
      </div>
      {/* Collections search header: sticky pill bound to the same textQuery
          the global topbar search syncs into (single filter state). */}
      <ScreenHeader
        variant="search"
        className="col-12"
        value={textQuery}
        onChange={setTextQuery}
        placeholder={trText(lang, isSmallMobile ? 'ui.filter_payments_placeholder_mobile' : 'ui.filter_payments_placeholder')}
        searchLabel={trText(lang, 'ui.search')}
        clearLabel={trText(lang, 'ui.clear_search')}
      />
      {/* Summary tiles */}
      <div className="col-4 stat-tile">
        <span className="stat-tile-label">{pt.totalCollected}</span>
        <Money amount={loading || loadError ? null : totalCollected} tone="received" className="stat-tile-value" />
      </div>
      <div className="col-4 stat-tile">
        <span className="stat-tile-label">{pt.principalComponent}</span>
        <Money amount={loading || loadError ? null : totalPrincipal} tone="received" className="stat-tile-value" />
      </div>
      <div className="col-4 stat-tile">
        <span className="stat-tile-label">{pt.interestComponent}</span>
        <Money amount={loading || loadError ? null : totalInterest} tone="received" className="stat-tile-value" />
      </div>

      <Card className="shadow-none col-12 card card-flush">
        <div className="table-toolbar">
          {modeOptions.length > 1 && (
            <SegmentedControl
              options={modeOptions}
              value={mode}
              onChange={(v) => {
                setMode(v);
                setPage(1);
                setVisibleCount(PAGE_SIZE);
              }}
            />
          )}
          <div className="row row-gap-2 row-wrap" style={{ marginLeft: 'auto' }}>
            {!loadError && (
              <span className="pill-meta">
                {filtered.length} {pt.transactions}
              </span>
            )}
            {canCreatePayment && (
              <Button className="btn btn-primary desktop-only" onClick={() => onOpenRecordPayment()}>
                <Plus size={16} strokeWidth={2} />
                {t.actions.recordPayment}
              </Button>
            )}
          </div>
        </div>

        {loadError ? (
          <div className="alert alert-danger payments-error-banner" role="alert">
            <AlertTriangle size={18} />
            <span className="grow">{pt.errors.loadFailed}</span>
            <Button type="button" className="btn btn-secondary btn-sm" onClick={loadPayments}>
              <RefreshCw size={14} />
              {pt.errors.retry}
            </Button>
          </div>
        ) : (
        <>
        {/* Desktop Table */}
        <div className="table-wrap desktop-only">
          <table className="table">
            <thead>
              <tr>
                <th>{t.common.receiptNoCol}</th>
                <th>{t.common.loanNoCol}</th>
                <th>{pt.borrowerCol}</th>
                <th>{pt.dateCol}</th>
                <th>{pt.modeCol}</th>
                <th>{pt.statusCol}</th>
                <th className="num-right">{pt.principal}</th>
                <th className="num-right">{pt.interest}</th>
                <th className="num-right">{pt.totalPaidCol}</th>
                <th className="num-right">{pt.actionsCol}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 10 }).map((__, j) => (
                      <td key={j}><Skeleton height={16} /></td>
                    ))}
                  </tr>
                ))
              ) : paged.length === 0 ? (
                <tr>
                  <td colSpan={10}>
                    <EmptyState icon={Inbox} title={pt.noPayments} />
                  </td>
                </tr>
              ) : (
                paged.map((p) => {
                  const isReversed = p.status === 'reversed';
                  const tone = isReversed ? 'muted' : 'received';
                  const strikeStyle = isReversed ? { textDecoration: 'line-through' } : undefined;
                  return (
                    <React.Fragment key={p.id}>
                    <tr>
                      <td className="cell-strong table-nowrap">
                        <span className="row row-gap-2 table-nowrap">
                          <Receipt size={14} style={{ color: isReversed ? 'var(--text-muted)' : 'var(--primary)' }} />
                          {p.receipt_number}
                        </span>
                      </td>
                      <td className="font-medium table-nowrap">{p.loan_number}</td>
                      <td className="table-name-cell">
                        <div className="cell-strong" title={p.customer_name}>{p.customer_name}</div>
                        {p.customer_tamil_name && (
                          <div className="cell-sub tamil-text" title={p.customer_tamil_name}>{p.customer_tamil_name}</div>
                        )}
                      </td>
                      <td className="tabular table-nowrap">{String(p.payment_date).slice(0, 10)}</td>
                      <td className="table-meta-cell">
                        <Badge className="badge badge-soft">{formatPaymentMode(p.payment_mode, lang)}</Badge>
                        {p.reference_no && (
                          <div className="cell-sub mono" style={{ marginTop: 2 }} title={p.reference_no}>{p.reference_no}</div>
                        )}
                      </td>
                      <td className="table-nowrap">
                        {isReversed ? (
                          <Badge
                            className="badge badge-closed"
                            title={p.reversal_reason || ''}
                          >
                            {t.status.reversed}
                          </Badge>
                        ) : (
                          <Badge className="badge badge-paid">{t.status.completed}</Badge>
                        )}
                      </td>
                      <td className="num-right font-medium" style={strikeStyle}>
                        <Money amount={p.allocation_principal ?? p.principal_component} tone={tone} decimals />
                      </td>
                      <td className="num-right font-medium" style={strikeStyle}>
                        <Money amount={p.allocation_interest ?? p.interest_component} tone={tone} decimals />
                      </td>
                      <td className="num-right cell-strong" style={strikeStyle}>
                        <Money amount={p.amount} tone={tone} decimals />
                      </td>
                      <td className="num-right">
                        <div className="table-actions">
                          <AiAssistBadge
                            iconOnly
                            title={String(lang || '').startsWith('ta') ? 'ரசீதை எளிமையாக விளக்கு' : 'Explain receipt with AI'}
                            onClick={() => setExplainTarget({ receiptId: p.id, loanId: p.loan_id })}
                          />
                          <button
                            type="button"
                            className="action-icon-btn action-icon-btn--blue"
                            onClick={() => handleDownloadPdf(p)}
                            title={pt.downloadPdf}
                            data-tooltip={pt.downloadPdf}
                            aria-label={`${pt.downloadPdf} ${p.receipt_number}`}
                          >
                            <Download size={14} />
                          </button>
                          {!isReversed && canReverse && (
                            <button
                              type="button"
                              className="action-icon-btn action-icon-btn--danger-hover"
                              onClick={() => openReverseModal(p)}
                              title={pt.reverse}
                              data-tooltip={pt.reverse}
                              aria-label={`${pt.reverse} ${p.receipt_number}`}
                            >
                              <RotateCcw size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {isReversed && p.reversal_reason && (
                      <tr className="payment-note-row">
                        <td colSpan={10} className="payment-note-cell">
                          <div className="payment-note" title={p.reversal_reason}>{p.reversal_reason}</div>
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card List (360px friendly) */}
        <div className="card-list" aria-busy={loading || undefined}>
          {loading ? (
            <>
              <SkeletonLoadingLabel lang={lang} />
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="audit-mobile-card" aria-hidden="true">
                  <Skeleton height={48} />
                </div>
              ))}
            </>
          ) : paged.length === 0 ? (
            <EmptyState icon={Inbox} title={pt.noPayments} />
          ) : (
            paged.map((p) => {
              const isReversed = p.status === 'reversed';
              const tone = isReversed ? 'muted' : 'received';
              const strikeStyle = isReversed ? { textDecoration: 'line-through' } : undefined;
              return (
                <div key={p.id} className="audit-mobile-card">
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                    <span className="cell-strong">{p.receipt_number}</span>
                    {isReversed ? (
                      <Badge className="badge badge-closed" title={p.reversal_reason || ''}>
                        {t.status.reversed}
                      </Badge>
                    ) : (
                      <Badge className="badge badge-paid">{t.status.completed}</Badge>
                    )}
                  </div>
                  <div className="payment-card-info">
                    <div>
                      <div className="cell-strong">{p.customer_name}</div>
                      <div className="cell-sub">{p.loan_number} • {String(p.payment_date).slice(0, 10)} • {formatPaymentMode(p.payment_mode, lang)}</div>
                    </div>
                    <div className="payment-card-amount" style={strikeStyle}>
                      <Money amount={p.amount} tone={tone} decimals className="cell-strong" />
                    </div>
                  </div>
                  {isReversed && p.reversal_reason && (
                    <div className="cell-sub mb-2">
                      {pt.reversedReason}: {p.reversal_reason}
                    </div>
                  )}
                  <div className="row row-gap-2 justify-end">
                    <Button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleDownloadPdf(p)}
                    >
                      <Download size={14} />
                      {pt.pdfShort}
                    </Button>
                    {!isReversed && canReverse && (
                      <Button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openReverseModal(p)}
                      >
                        <RotateCcw size={14} />
                        {pt.reverse}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        </>
        )}

        {!loading && !loadError && filtered.length > 0 && (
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

      {/* Reverse Payment Confirmation Modal */}
      {reverseTarget && (
        <FpDialog open onOpenChange={(open) => { if (!open) { !reversing && setReverseTarget(null); } }} className="modal modal-sm">
          
            <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
              <Button
                type="button"
                className="btn btn-secondary btn-sm btn-icon"
                onClick={() => setReverseTarget(null)}
                disabled={reversing}
                aria-label={trText(lang, 'ui.back')}
              >
                <ArrowLeft size={16} />
              </Button>
              <div>
                <h2 className="modal-title">{pt.reverseTitle}</h2>
                <div className="modal-subtitle">
                  {reverseTarget.receipt_number} • {reverseTarget.loan_number}
                </div>
              </div>
            </div>

            <form onSubmit={handleConfirmReverse}>
              <div className="callout callout-neutral" style={{ marginBottom: 14 }}>
                <div className="form-label mb-2">{pt.balanceImpact}</div>
                <div className="split-row">
                  <div className="split-item">
                    <span className="split-label">{pt.balanceBefore}</span>
                    <Money amount={reverseBeforeBal} tone="outstanding" decimals className="split-value" />
                  </div>
                  <div className="split-item">
                    <span className="split-label">{pt.balanceAfter}</span>
                    <Money amount={reverseAfterBal} tone="overdue" decimals className="split-value" />
                  </div>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="rev-reason">{pt.reverseReasonLabel}</label>
                <textarea
                  id="rev-reason"
                  className="textarea"
                  rows={3}
                  value={reverseReason}
                  onChange={(e) => {
                    setReverseReason(e.target.value);
                    setReverseError('');
                  }}
                  placeholder={pt.reverseReasonPlaceholder}
                  required
                />
                {hasReverseReason && trimmedReverseLen < 5 && (
                  <div className="cell-sub" role="alert" style={{ color: 'var(--money-overdue)', marginTop: 4 }}>
                    {pt.reverseReasonError}
                  </div>
                )}
              </div>

              {reverseError && (
                <div className="alert alert-danger mb-3" role="alert">
                  <AlertCircle size={16} />
                  <span>{reverseError}</span>
                </div>
              )}

              <div className="modal-footer">
                <Button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setReverseTarget(null)}
                  disabled={reversing}
                >
                  {pt.cancel}
                </Button>
                <Button
                  type="submit"
                  className="btn btn-primary"
                  disabled={reversing || trimmedReverseLen < 5}
                >
                  {reversing ? pt.reversing : pt.confirmReverse}
                </Button>
              </div>
            </form>
          
        </FpDialog>
      )}
      {explainTarget && (
        <ReceiptExplainDrawer
          receiptId={explainTarget.receiptId}
          loanId={explainTarget.loanId}
          lang={lang}
          onClose={() => setExplainTarget(null)}
        />
      )}
    </div>
  );
}
