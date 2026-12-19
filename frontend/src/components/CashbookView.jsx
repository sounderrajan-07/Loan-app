import React, { useState, useEffect, useCallback } from 'react';
import { FpDialog } from './ui/fp-dialog';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Wallet, Plus, Check, X, Inbox, AlertCircle } from './icons';
import { apiFetch } from '../api/client';
import { translations } from '../i18n/translations';
import { useWorkspace, canPerformWrite } from '../context/WorkspaceContext';
import { EmptyState, Skeleton, Money } from './ui/primitives';

const VERIFY_ROLES = new Set(['business_owner', 'branch_manager', 'super_admin', 'platform_super_admin']);

export default function CashbookView({ lang, refreshKey, onDataChanged, openHandoverTrigger = 0 }) {
  const { workspace, activeManagedOrg, isReadOnlyMode, can } = useWorkspace();
  const t = translations[lang] || translations.en;
  const ct = t.cashbook;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [agentId, setAgentId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Handover modal state
  const [showModal, setShowModal] = useState(false);
  const [hoAgentId, setHoAgentId] = useState('');
  const [hoAmount, setHoAmount] = useState('');
  const [hoNote, setHoNote] = useState('');
  const [hoError, setHoError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [verifyingId, setVerifyingId] = useState(null);

  const userRole = workspace?.user?.is_super_admin
    ? 'super_admin'
    : workspace?.user?.role || '';
  const isSelfOnly = userRole === 'collection_agent';
  const canWrite = !isReadOnlyMode && canPerformWrite(workspace?.user, activeManagedOrg);
  const canSubmitHandover = can('payments', 'create') && canWrite;
  const canVerifyHandover = VERIFY_ROLES.has(userRole) && can('payments', 'reverse') && canWrite;

  const loadCashbook = useCallback(() => {
    setLoading(true);
    setError('');
    const qs = new URLSearchParams();
    if (agentId) qs.set('agent_id', agentId);
    if (fromDate) qs.set('from_date', fromDate);
    if (toDate) qs.set('to_date', toDate);
    apiFetch(`/cashbook?${qs.toString()}`)
      .then((res) => {
        setData(res);
        if (!hoAgentId && workspace?.user?.id) {
          setHoAgentId(String(workspace.user.id));
        }
      })
      .catch((err) => setError(err.message || ct.errors.loadFailed))
      .finally(() => setLoading(false));
  }, [agentId, fromDate, toDate, workspace?.user?.id]);

  useEffect(() => {
    loadCashbook();
  }, [loadCashbook, refreshKey]);

  useEffect(() => {
    if (openHandoverTrigger > 0 && canSubmitHandover) {
      setHoError('');
      setHoAgentId(String(agentId || workspace?.user?.id || ''));
      setShowModal(true);
    }
  }, [openHandoverTrigger, canSubmitHandover, agentId, workspace?.user?.id]);

  async function handleSubmitHandover(e) {
    e.preventDefault();
    setHoError('');
    const numAmt = Number(hoAmount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setHoError(ct.errors.invalidAmount);
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/cashbook/handovers', {
        method: 'POST',
        body: JSON.stringify({
          agent_id: isSelfOnly ? workspace?.user?.id : Number(hoAgentId || workspace?.user?.id),
          amount: numAmt,
          reference_note: hoNote,
        }),
      });
      setShowModal(false);
      setHoAmount('');
      setHoNote('');
      loadCashbook();
      onDataChanged?.();
    } catch (err) {
      setHoError(err.message || ct.errors.submitFailed);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerify(id, status) {
    setVerifyingId(id);
    setError('');
    try {
      await apiFetch(`/cashbook/handovers/${id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      loadCashbook();
      onDataChanged?.();
    } catch (err) {
      setError(err.message || ct.errors.updateFailed);
    } finally {
      setVerifyingId(null);
    }
  }

  const summary = data?.summary || {
    cash_collected: 0,
    cash_handed_over: 0,
    pending_handover: 0,
    cash_in_hand: 0,
  };
  const agents = data?.agents || [];
  const handovers = data?.handovers || [];
  const cashPayments = data?.cash_payments || [];

  return (
    <div className="grid-12">
      {/* KPI Cards */}
      <div className="col-4 stat-tile">
        <span className="stat-tile-label">{ct.cashCollected}</span>
        <Money amount={summary.cash_collected} tone="received" decimals className="stat-tile-value" />
      </div>
      <div className="col-4 stat-tile">
        <span className="stat-tile-label">{ct.handedOver}</span>
        <Money amount={summary.cash_handed_over} tone="outstanding" decimals className="stat-tile-value" />
      </div>
      <div className="col-4 stat-tile">
        <span className="stat-tile-label">{ct.cashInHand}</span>
        <Money
          amount={summary.cash_in_hand}
          tone={summary.cash_in_hand > 0 ? 'overdue' : 'muted'}
          decimals
          className="stat-tile-value"
        />
      </div>

      {/* Filters & Submit Handover */}
      <Card className="shadow-none col-12 card">
        <div className="row row-gap-2 row-wrap" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div className="row row-gap-2 row-wrap">
            {!isSelfOnly && (
              <div className="form-group" style={{ marginBottom: 0, minWidth: 180 }}>
                <label className="form-label" htmlFor="cb-agent">{ct.agent}</label>
                <select
                  id="cb-agent"
                  className="select"
                  value={agentId}
                  onChange={(e) => setAgentId(e.target.value)}
                >
                  <option value="">{ct.allAgents}</option>
                  {agents.map((a) => (
                    <option key={a.agent_id} value={a.agent_id}>
                      {a.agent_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="cb-from">{ct.fromDate}</label>
              <input
                id="cb-from"
                type="date"
                className="input"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="cb-to">{ct.toDate}</label>
              <input
                id="cb-to"
                type="date"
                className="input"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
          </div>

          {canSubmitHandover && (
            <Button
              type="button"
              className="btn btn-primary desktop-only"
              onClick={() => {
                setHoError('');
                setHoAgentId(String(agentId || workspace?.user?.id || ''));
                setShowModal(true);
              }}
            >
              <Plus size={16} />
              {ct.submitHandover}
            </Button>
          )}
        </div>
        {error && (
          <div className="alert alert-danger" role="alert" style={{ marginTop: 12 }}>
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}
      </Card>

      {/* Handovers Table */}
      <Card className="shadow-none col-12 card card-flush">
        <div className="table-toolbar">
          <div className="row row-gap-2">
            <Wallet size={16} style={{ color: 'var(--primary)' }} />
            <span className="cell-strong">{ct.handoversTitle}</span>
          </div>
          <span className="pill-meta">{handovers.length}</span>
        </div>

        <div className="table-wrap desktop-only">
          <table className="table">
            <thead>
              <tr>
                <th>{ct.agent}</th>
                <th>{t.payments.dateCol}</th>
                <th>{ct.refNoteLabel}</th>
                <th>{t.payments.statusCol}</th>
                <th>{ct.verifiedBy}</th>
                <th className="num-right">{t.payments.totalPaidCol}</th>
                {canVerifyHandover && <th className="num-right">{t.payments.actionsCol}</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: canVerifyHandover ? 7 : 6 }).map((__, j) => (
                      <td key={j}><Skeleton height={16} /></td>
                    ))}
                  </tr>
                ))
              ) : handovers.length === 0 ? (
                <tr>
                  <td colSpan={canVerifyHandover ? 7 : 6}>
                    <EmptyState icon={Inbox} title={ct.noHandovers} />
                  </td>
                </tr>
              ) : (
                handovers.map((h) => (
                  <tr key={h.id}>
                    <td className="cell-strong table-name-cell" title={h.agent_name}>{h.agent_name}</td>
                    <td className="tabular table-nowrap">{String(h.handover_date).slice(0, 10)}</td>
                    <td className="cell-sub">{h.reference_note || t.common.emptyCell}</td>
                    <td className="table-nowrap">
                      <span
                        className={`badge ${
                          h.status === 'verified'
                            ? 'badge-paid'
                            : h.status === 'rejected'
                              ? 'badge-overdue'
                              : 'badge-pending'
                        }`}
                      >
                        {ct[h.status] || h.status}
                      </span>
                    </td>
                    <td className="cell-sub table-nowrap">{h.received_by_name || t.common.emptyCell}</td>
                    <td className="num-right cell-strong">
                      <Money amount={h.amount} tone={h.status === 'verified' ? 'outstanding' : 'muted'} decimals />
                    </td>
                    {canVerifyHandover && (
                      <td className="num-right">
                        {h.status === 'pending' && (
                          <div className="table-actions">
                            <Button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={verifyingId === h.id}
                              onClick={() => handleVerify(h.id, 'verified')}
                            >
                              <Check size={14} />
                              {ct.verify}
                            </Button>
                            <Button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={verifyingId === h.id}
                              onClick={() => handleVerify(h.id, 'rejected')}
                            >
                              <X size={14} />
                              {ct.reject}
                            </Button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Handover Cards */}
        <div className="mobile-only" style={{ padding: 12 }}>
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="audit-mobile-card" style={{ marginBottom: 10 }}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                  <Skeleton width="45%" height={14} />
                  <Skeleton width={56} height={18} radius={8} />
                </div>
                <Skeleton width="70%" height={12} />
              </div>
            ))
          ) : handovers.length === 0 ? (
            <EmptyState icon={Inbox} title={ct.noHandovers} />
          ) : (
            handovers.map((h) => (
              <div key={h.id} className="audit-mobile-card" style={{ marginBottom: 10 }}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                  <span className="cell-strong">{h.agent_name}</span>
                  <span
                    className={`badge ${
                      h.status === 'verified'
                        ? 'badge-paid'
                        : h.status === 'rejected'
                          ? 'badge-overdue'
                          : 'badge-pending'
                    }`}
                  >
                    {ct[h.status] || h.status}
                  </span>
                </div>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                  <span className="cell-sub">{String(h.handover_date).slice(0, 10)}</span>
                  <Money amount={h.amount} tone="outstanding" decimals className="cell-strong" />
                </div>
                {h.reference_note && <div className="cell-sub" style={{ marginBottom: 8 }}>{h.reference_note}</div>}
                {canVerifyHandover && h.status === 'pending' && (
                  <div className="row row-gap-2" style={{ justifyContent: 'flex-end' }}>
                    <Button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={verifyingId === h.id}
                      onClick={() => handleVerify(h.id, 'verified')}
                    >
                      <Check size={14} /> {ct.verify}
                    </Button>
                    <Button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={verifyingId === h.id}
                      onClick={() => handleVerify(h.id, 'rejected')}
                    >
                      <X size={14} /> {ct.reject}
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Cash Payments Ledger */}
      <Card className="shadow-none col-12 card card-flush">
        <div className="table-toolbar">
          <span className="cell-strong">{ct.cashPaymentsTitle}</span>
          <span className="pill-meta">{cashPayments.length}</span>
        </div>

        <div className="table-wrap desktop-only">
          <table className="table">
            <thead>
              <tr>
                <th>{t.common.receiptNoCol}</th>
                <th>{t.common.loanNoCol}</th>
                <th>{t.payments.borrowerCol}</th>
                <th>{ct.agent}</th>
                <th>{t.payments.dateCol}</th>
                <th className="num-right">{t.payments.totalPaidCol}</th>
              </tr>
            </thead>
            <tbody>
              {cashPayments.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState icon={Inbox} title={ct.noCashPayments} />
                  </td>
                </tr>
              ) : (
                cashPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="cell-strong">{p.receipt_number}</td>
                    <td>{p.loan_number}</td>
                    <td>
                      <div className="cell-strong">{p.customer_name}</div>
                      {p.customer_tamil_name && <div className="cell-sub tamil-text">{p.customer_tamil_name}</div>}
                    </td>
                    <td>{p.agent_name || t.common.emptyCell}</td>
                    <td className="tabular">{String(p.payment_date).slice(0, 10)}</td>
                    <td className="num-right cell-strong">
                      <Money amount={p.amount} tone="received" decimals />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mobile-only" style={{ padding: 12 }}>
          {cashPayments.length === 0 ? (
            <EmptyState icon={Inbox} title={ct.noCashPayments} />
          ) : (
            cashPayments.map((p) => (
              <div key={p.id} className="audit-mobile-card" style={{ marginBottom: 10 }}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                  <span className="cell-strong">{p.receipt_number}</span>
                  <Money amount={p.amount} tone="received" decimals className="cell-strong" />
                </div>
                <div className="cell-sub">
                  {p.customer_name} • {p.loan_number} • {String(p.payment_date).slice(0, 10)}
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Submit Handover Modal */}
      {showModal && (
        <FpDialog open onOpenChange={(open) => { if (!open) { !submitting && setShowModal(false); } }} className="modal modal-sm">
          
            <div className="modal-header">
              <h2 className="modal-title">{ct.submitHandover}</h2>
              <Button
                type="button"
                className="btn btn-secondary btn-sm btn-icon"
                onClick={() => setShowModal(false)}
                disabled={submitting}
                aria-label={t.payments.cancel}
              >
                <X size={16} />
              </Button>
            </div>
            <form onSubmit={handleSubmitHandover}>
              {!isSelfOnly && (
                <div className="form-group">
                  <label className="form-label" htmlFor="ho-agent">{ct.agent}</label>
                  <select
                    id="ho-agent"
                    className="select"
                    value={hoAgentId}
                    onChange={(e) => setHoAgentId(e.target.value)}
                  >
                    {agents.map((a) => (
                      <option key={a.agent_id} value={a.agent_id}>
                        {a.agent_name} ({ct.inHandHint}{Number(a.cash_in_hand || 0).toLocaleString('en-IN')})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="form-group">
                <label className="form-label" htmlFor="ho-amount">{ct.amountLabel}</label>
                <input
                  id="ho-amount"
                  type="number"
                  step="0.01"
                  min={0.01}
                  className="input tabular"
                  value={hoAmount}
                  onChange={(e) => setHoAmount(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="ho-note">{ct.refNoteLabel}</label>
                <input
                  id="ho-note"
                  className="input"
                  value={hoNote}
                  onChange={(e) => setHoNote(e.target.value)}
                  placeholder={ct.refNotePlaceholder}
                />
              </div>

              {hoError && (
                <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
                  <AlertCircle size={16} />
                  <span>{hoError}</span>
                </div>
              )}

              <div className="modal-footer">
                <Button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowModal(false)}
                  disabled={submitting}
                >
                  {t.payments.cancel}
                </Button>
                <Button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? ct.submitting : ct.confirmSubmit}
                </Button>
              </div>
            </form>
          
        </FpDialog>
      )}
    </div>
  );
}
