import React, { useState, useEffect, useCallback } from 'react';
import {
  Inbox,
  CheckCircle2,
  XCircle,
  Phone,
  MapPin,
  Plus,
  X,
  ArrowLeft,
  Pencil,
  Lock,
  Image as ImageIcon,
  FileDown,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, fetchWithTimeout, buildApiUrl, getToken, getActiveManagedOrg, isAbortError } from '../api/client';
import { useWorkspace } from '../context/WorkspaceContext';
import { FpDialog } from './ui/fp-dialog';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { EmptyState, Skeleton } from './ui/primitives';
import { StatusBadge } from './ui/StatusBadge';
import { UnderlineTabs } from './ui/UnderlineTabs';
import { formatINR, trText, trFormat } from '../i18n/translations';
import { downloadHandoverReceiptPdf } from '../lib/handoverReceiptPdf';

const STATUS_TABS = [
  { id: 'pending', labelKey: 'ui.loan_requests_pending' },
  { id: 'approved', labelKey: 'ui.loan_requests_approved' },
  { id: 'rejected', labelKey: 'ui.loan_requests_rejected' },
];

const MAX_PROOF_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function LoanRequestsView({ lang = 'en', onCreateLoanFromRequest }) {
  const { can, organization } = useWorkspace();
  const canCreateLoan = can('loans', 'create');
  const [status, setStatus] = useState('pending');
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Reject modal
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectNote, setRejectNote] = useState('');
  const [rejectBusy, setRejectBusy] = useState(false);

  // Approve & Record Handover / Edit Proof modal
  const [handoverModal, setHandoverModal] = useState(null); // { mode: 'approve' | 'edit', req }
  const [disbursedAmount, setDisbursedAmount] = useState('');
  const [mode, setMode] = useState('upi');
  const [utrRef, setUtrRef] = useState('');
  const [handoverNote, setHandoverNote] = useState('');
  const [lenderNote, setLenderNote] = useState('');
  const [proofFile, setProofFile] = useState(null);
  const [proofLocalPreview, setProofLocalPreview] = useState('');
  const [handoverError, setHandoverError] = useState('');
  const [handoverBusy, setHandoverBusy] = useState(false);

  // View stored proof photo modal
  const [proofViewUrl, setProofViewUrl] = useState('');
  const [proofLoadingId, setProofLoadingId] = useState(null);

  useEffect(() => () => {
    if (proofLocalPreview) URL.revokeObjectURL(proofLocalPreview);
  }, [proofLocalPreview]);

  useEffect(() => () => {
    if (proofViewUrl) URL.revokeObjectURL(proofViewUrl);
  }, [proofViewUrl]);

  const fetchRequests = useCallback(async (currentStatus, signal) => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch(`/staff/loan-requests?status=${encodeURIComponent(currentStatus)}`, { signal });
      setRequests(Array.isArray(data?.requests) ? data.requests : []);
    } catch (err) {
      if (!isAbortError(err)) setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    fetchRequests(status, ac.signal);
    return () => ac.abort();
  }, [status, fetchRequests]);

  function openHandoverModal(modalMode, req) {
    if (proofLocalPreview) URL.revokeObjectURL(proofLocalPreview);
    setProofLocalPreview('');
    setProofFile(null);
    setHandoverError('');
    setHandoverModal({ mode: modalMode, req });
    if (modalMode === 'edit') {
      setDisbursedAmount(req.disbursed_amount != null ? String(req.disbursed_amount) : String(req.requested_amount));
      setMode(req.disbursement_mode === 'cash' ? 'cash' : 'upi');
      setUtrRef(req.utr_ref || '');
      setHandoverNote(req.handover_note || '');
      setLenderNote(req.lender_note || '');
    } else {
      setDisbursedAmount(String(req.requested_amount || ''));
      setMode('upi');
      setUtrRef('');
      setHandoverNote('');
      setLenderNote('');
    }
  }

  function closeHandoverModal() {
    if (handoverBusy) return;
    if (proofLocalPreview) URL.revokeObjectURL(proofLocalPreview);
    setProofLocalPreview('');
    setProofFile(null);
    setHandoverModal(null);
  }

  function handleProofFileChange(e) {
    const file = e.target.files?.[0];
    setHandoverError('');
    if (!file) {
      if (proofLocalPreview) URL.revokeObjectURL(proofLocalPreview);
      setProofLocalPreview('');
      setProofFile(null);
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setHandoverError(trText(lang, 'ui.loan_requests_proof_bad_type'));
      e.target.value = '';
      return;
    }
    if (file.size > MAX_PROOF_BYTES) {
      setHandoverError(trText(lang, 'ui.loan_requests_proof_too_large'));
      e.target.value = '';
      return;
    }
    if (proofLocalPreview) URL.revokeObjectURL(proofLocalPreview);
    setProofFile(file);
    setProofLocalPreview(URL.createObjectURL(file));
  }

  async function submitMultipart(url, method, formData) {
    const token = getToken();
    const managedOrg = getActiveManagedOrg();
    const headers = {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(managedOrg?.id ? { 'X-Organization-Id': String(managedOrg.id) } : {}),
    };
    const res = await fetchWithTimeout(buildApiUrl(url), {
      method,
      headers,
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'Request failed');
    }
    return data;
  }

  async function handleSubmitHandover(e) {
    e.preventDefault();
    if (!handoverModal) return;
    setHandoverError('');

    const amt = Number(disbursedAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setHandoverError(trText(lang, 'ui.loan_requests_actual_disbursed'));
      return;
    }
    if (mode === 'upi' && !utrRef.trim()) {
      setHandoverError(trText(lang, 'ui.loan_requests_utr_required'));
      return;
    }

    const fd = new FormData();
    fd.append('disbursed_amount', String(amt));
    fd.append('disbursement_mode', mode);
    if (utrRef.trim()) fd.append('utr_ref', utrRef.trim());
    if (handoverNote.trim()) fd.append('handover_note', handoverNote.trim());
    if (handoverModal.mode === 'approve' && lenderNote.trim()) fd.append('lender_note', lenderNote.trim());
    if (proofFile) fd.append('proof', proofFile);

    setHandoverBusy(true);
    try {
      const targetReq = handoverModal.req;
      if (handoverModal.mode === 'edit') {
        await submitMultipart(`/staff/loan-requests/${targetReq.id}/handover-proof`, 'PATCH', fd);
        toast.success(trText(lang, 'ui.loan_requests_proof_updated'));
        if (proofLocalPreview) URL.revokeObjectURL(proofLocalPreview);
        setProofLocalPreview('');
        setProofFile(null);
        setHandoverModal(null);
        await fetchRequests(status);
      } else {
        const res = await submitMultipart(`/staff/loan-requests/${targetReq.id}/approve`, 'POST', fd);
        toast.success(trText(lang, 'ui.loan_requests_approved_toast'));
        if (proofLocalPreview) URL.revokeObjectURL(proofLocalPreview);
        setProofLocalPreview('');
        setProofFile(null);
        setHandoverModal(null);

        if (canCreateLoan && onCreateLoanFromRequest && res?.converted_customer_id) {
          onCreateLoanFromRequest({
            customer_id: res.converted_customer_id,
            principal: amt,
            tenure_months: targetReq.tenure_months,
            loan_type: targetReq.loan_type,
            source_request_id: targetReq.id,
          });
        } else {
          await fetchRequests(status);
        }
      }
    } catch (err) {
      setHandoverError(err.message);
    } finally {
      setHandoverBusy(false);
    }
  }

  async function handleConfirmReject(e) {
    e.preventDefault();
    if (!rejectTarget) return;
    setRejectBusy(true);
    try {
      await apiFetch(`/staff/loan-requests/${rejectTarget.id}/reject`, {
        method: 'PATCH',
        body: JSON.stringify({ lender_note: rejectNote.trim() || undefined }),
      });
      toast.success(trText(lang, 'ui.loan_requests_rejected_toast'));
      setRejectTarget(null);
      setRejectNote('');
      await fetchRequests(status);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRejectBusy(false);
    }
  }

  async function handleViewProofPhoto(requestId) {
    setProofLoadingId(requestId);
    try {
      const token = getToken();
      const managedOrg = getActiveManagedOrg();
      const headers = {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(managedOrg?.id ? { 'X-Organization-Id': String(managedOrg.id) } : {}),
      };
      const res = await fetchWithTimeout(buildApiUrl(`/staff/loan-requests/${requestId}/proof`), { headers });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || 'Could not load proof photo');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (proofViewUrl) URL.revokeObjectURL(proofViewUrl);
      setProofViewUrl(url);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setProofLoadingId(null);
    }
  }

  function closeProofView() {
    if (proofViewUrl) URL.revokeObjectURL(proofViewUrl);
    setProofViewUrl('');
  }

  return (
    <div className="stack stack-gap-4 fp-anim-fade-up">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h1 className="tamil-text">{trText(lang, 'ui.loan_requests_title')}</h1>
      </div>

      <UnderlineTabs
        items={STATUS_TABS.map((t) => ({ id: t.id, label: trText(lang, t.labelKey) }))}
        value={status}
        onChange={setStatus}
        ariaLabel={trText(lang, 'ui.loan_requests_title')}
        lang={lang}
      />

      {error && <div className="alert alert-danger" role="alert">{error}</div>}

      {loading ? (
        <div className="stack stack-gap-3">
          <Skeleton height={120} radius={16} />
          <Skeleton height={120} radius={16} />
        </div>
      ) : requests.length === 0 ? (
        <Card className="shadow-none card">
          <EmptyState
            icon={Inbox}
            title={trFormat(lang, 'ui.loan_requests_empty', { status })}
            description={trText(lang, 'ui.loan_requests_empty_sub')}
          />
        </Card>
      ) : (
        <div className="stack stack-gap-3">
          {requests.map((r) => (
            <Card key={r.id} className="shadow-none card">
              <div className="row row-between row-wrap row-gap-2" style={{ alignItems: 'flex-start' }}>
                <div style={{ minWidth: 0 }}>
                  <div className="font-semibold text-lg tamil-text">{r.full_name}</div>
                  <div className="row row-wrap row-gap-3 text-sm muted" style={{ marginTop: 4 }}>
                    <span className="row row-gap-1 tabular">
                      <Phone size={13} aria-hidden="true" /> {r.phone}
                    </span>
                    {(r.customer_area || r.customer_city) && (
                      <span className="row row-gap-1 tamil-text">
                        <MapPin size={13} aria-hidden="true" /> {[r.customer_area, r.customer_city].filter(Boolean).join(', ')}
                      </span>
                    )}
                    <span className="tabular">{formatDateTime(r.created_at)}</span>
                  </div>
                </div>
                <StatusBadge
                  status={r.status}
                  variant="tag"
                  lang={lang}
                  label={
                    r.status === 'approved'
                      ? trText(lang, 'ui.loan_requests_approved')
                      : r.status === 'rejected'
                        ? trText(lang, 'ui.loan_requests_rejected')
                        : trText(lang, 'ui.loan_requests_pending')
                  }
                />
              </div>

              <div className="grid-12" style={{ gap: 10, marginTop: 12 }}>
                <div className="col-3">
                  <div className="text-xs muted">{trText(lang, 'ui.borrower_requested_amount')}</div>
                  <div className="font-semibold text-lg tabular">{formatINR(r.requested_amount)}</div>
                </div>
                <div className="col-3">
                  <div className="text-xs muted">{trText(lang, 'ui.borrower_tenure_months')}</div>
                  <div className="font-semibold tabular">{r.tenure_months}m</div>
                </div>
                <div className="col-3">
                  <div className="text-xs muted">{trText(lang, 'ui.borrower_loan_type')}</div>
                  <div className="font-semibold tamil-text">{r.loan_type}</div>
                </div>
                {(r.monthly_income != null || r.employment_type) && (
                  <div className="col-3">
                    <div className="text-xs muted">{trText(lang, 'ui.loan_requests_employment')}</div>
                    <div className="font-semibold text-sm tamil-text">
                      {[r.employment_type, r.monthly_income != null ? formatINR(r.monthly_income) : null].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                )}
              </div>

              {r.purpose && <p className="text-sm muted" style={{ marginTop: 8 }}>{r.purpose}</p>}
              {r.lender_note && (
                <div className="alert alert-info text-sm" style={{ marginTop: 10 }}>
                  {r.lender_note}
                </div>
              )}

              {r.status === 'pending' && (
                <div className="row row-gap-2 row-wrap" style={{ marginTop: 12 }}>
                  <Button
                    type="button"
                    className="btn btn-primary btn-sm tamil-text"
                    onClick={() => openHandoverModal('approve', r)}
                    style={{ borderRadius: 9999 }}
                  >
                    <CheckCircle2 size={15} aria-hidden="true" />
                    {trText(lang, 'ui.loan_requests_approve_handover')}
                  </Button>
                  <Button
                    type="button"
                    className="btn btn-secondary btn-sm tamil-text"
                    onClick={() => {
                      setRejectNote('');
                      setRejectTarget(r);
                    }}
                    style={{ borderRadius: 9999 }}
                  >
                    <XCircle size={15} aria-hidden="true" />
                    {trText(lang, 'ui.loan_requests_reject')}
                  </Button>
                </div>
              )}

              {r.status === 'approved' && (
                <div
                  style={{
                    marginTop: 12,
                    padding: 12,
                    borderRadius: 12,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="row row-between row-wrap row-gap-2" style={{ marginBottom: 8 }}>
                    <div className="grid-12" style={{ gap: 10, flex: '1 1 auto' }}>
                      <div className="col-4">
                        <div className="text-xs muted">{trText(lang, 'ui.loan_requests_requested_vs_disbursed')}</div>
                        <div className="font-semibold tabular">
                          {formatINR(r.requested_amount)} → {formatINR(r.disbursed_amount)}
                        </div>
                      </div>
                      <div className="col-4">
                        <div className="text-xs muted">{trText(lang, 'ui.borrower_disbursement_mode')}</div>
                        <div className="font-semibold" style={{ textTransform: 'uppercase' }}>{r.disbursement_mode || '—'}</div>
                      </div>
                      <div className="col-4">
                        <div className="text-xs muted">{trText(lang, 'ui.borrower_utr_ref')}</div>
                        <div className="font-semibold tabular">{r.utr_ref || '—'}</div>
                      </div>
                    </div>

                    <div className="row row-gap-2">
                      {r.handover_status === 'confirmed' ? (
                        <Badge className="badge badge-active">
                          <CheckCircle2 size={12} aria-hidden="true" /> {trText(lang, 'ui.loan_requests_confirmed_pill')}
                          {r.customer_confirmed_at ? ` · ${formatDateTime(r.customer_confirmed_at)}` : ''}
                        </Badge>
                      ) : (
                        <Badge className="badge badge-pending">
                          {trText(lang, 'ui.loan_requests_waiting_confirmation')}
                        </Badge>
                      )}
                    </div>
                  </div>

                  {r.handover_note && <div className="text-sm muted" style={{ marginBottom: 8 }}>{r.handover_note}</div>}

                  <div className="row row-gap-2 row-wrap" style={{ alignItems: 'center' }}>
                    {r.has_proof && (
                      <Button
                        type="button"
                        className="btn btn-secondary btn-sm tamil-text"
                        disabled={proofLoadingId === r.id}
                        onClick={() => handleViewProofPhoto(r.id)}
                        style={{ borderRadius: 9999 }}
                      >
                        <ImageIcon size={14} aria-hidden="true" />
                        {trText(lang, 'ui.borrower_view_proof_photo')}
                      </Button>
                    )}

                    <Button
                      type="button"
                      className="btn btn-secondary btn-sm tamil-text"
                      onClick={() => downloadHandoverReceiptPdf({ request: r, customerName: r.full_name, lenderName: organization?.name })}
                      style={{ borderRadius: 9999 }}
                    >
                      <FileDown size={14} aria-hidden="true" />
                      {trText(lang, 'ui.borrower_receipt_pdf')}
                    </Button>

                    {r.handover_status === 'pending_confirmation' && (
                      <Button
                        type="button"
                        className="btn btn-secondary btn-sm tamil-text"
                        onClick={() => openHandoverModal('edit', r)}
                        style={{ borderRadius: 9999 }}
                      >
                        <Pencil size={14} aria-hidden="true" />
                        {trText(lang, 'ui.loan_requests_edit_proof')}
                      </Button>
                    )}

                    {r.handover_status === 'confirmed' && (
                      <span className="pill-meta tamil-text">
                        <Lock size={12} aria-hidden="true" /> {trText(lang, 'ui.loan_requests_confirmed_locked')}
                      </span>
                    )}

                    {canCreateLoan && !r.converted_loan_id && r.converted_customer_id && onCreateLoanFromRequest && (
                      <Button
                        type="button"
                        className="btn btn-primary btn-sm tamil-text"
                        onClick={() =>
                          onCreateLoanFromRequest({
                            customer_id: r.converted_customer_id,
                            principal: r.disbursed_amount || r.requested_amount,
                            tenure_months: r.tenure_months,
                            loan_type: r.loan_type,
                            source_request_id: r.id,
                          })
                        }
                        style={{ borderRadius: 9999 }}
                      >
                        <Plus size={14} aria-hidden="true" />
                        {trText(lang, 'ui.loan_requests_create_loan')}
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Approve & Record Handover / Edit Proof Modal */}
      {handoverModal && (
        <FpDialog open={Boolean(handoverModal)} onOpenChange={(open) => { if (!open) closeHandoverModal(); }} className="modal modal-md">
          <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
            <button type="button" className="btn-icon" onClick={closeHandoverModal} aria-label={trText(lang, 'ui.back')}>
              <ArrowLeft size={18} />
            </button>
            <h2 className="modal-title tamil-text">
              {handoverModal.mode === 'edit'
                ? trText(lang, 'ui.loan_requests_edit_proof_title')
                : trText(lang, 'ui.loan_requests_approve_handover')}
            </h2>
          </div>
          <p className="text-sm muted" style={{ marginBottom: 12 }}>
            {handoverModal.req.full_name} · {formatINR(handoverModal.req.requested_amount)}
          </p>
          {handoverError && <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>{handoverError}</div>}

          <form onSubmit={handleSubmitHandover}>
            <div className="grid-12" style={{ gap: 12 }}>
              <div className="col-6 form-group">
                <label className="form-label tamil-text" htmlFor="ho-amount">{trText(lang, 'ui.loan_requests_actual_disbursed')}</label>
                <input
                  id="ho-amount"
                  type="number"
                  min={1}
                  step="any"
                  className="input tabular"
                  value={disbursedAmount}
                  onChange={(e) => setDisbursedAmount(e.target.value)}
                  style={{ fontSize: 16 }}
                  required
                />
              </div>

              <div className="col-6 form-group">
                <span className="form-label tamil-text">{trText(lang, 'ui.borrower_disbursement_mode')}</span>
                <div className="fp-pill-rail fp-pill-rail--sm" role="group" aria-label="Disbursement mode" style={{ marginTop: 4 }}>
                  <button type="button" className={`fp-pill-rail-item ${mode === 'upi' ? 'active' : ''}`} onClick={() => setMode('upi')}>UPI</button>
                  <button type="button" className={`fp-pill-rail-item ${mode === 'cash' ? 'active' : ''}`} onClick={() => setMode('cash')}>Cash</button>
                </div>
              </div>

              <div className="col-12 form-group">
                <label className="form-label tamil-text" htmlFor="ho-utr">
                  {trText(lang, 'ui.loan_requests_utr_label')}{mode === 'upi' ? ' *' : ''}
                </label>
                <input
                  id="ho-utr"
                  type="text"
                  className="input tabular"
                  value={utrRef}
                  onChange={(e) => setUtrRef(e.target.value)}
                  required={mode === 'upi'}
                  style={{ fontSize: 16 }}
                />
              </div>

              <div className="col-12 form-group">
                <label className="form-label tamil-text" htmlFor="ho-note">{trText(lang, 'ui.loan_requests_handover_note')}</label>
                <input
                  id="ho-note"
                  type="text"
                  className="input"
                  value={handoverNote}
                  onChange={(e) => setHandoverNote(e.target.value)}
                  placeholder={trText(lang, 'ui.loan_requests_handover_note_ph')}
                  style={{ fontSize: 16 }}
                />
              </div>

              {handoverModal.mode === 'approve' && (
                <div className="col-12 form-group">
                  <label className="form-label tamil-text" htmlFor="ho-lender-note">{trText(lang, 'ui.loan_requests_note_label')}</label>
                  <input
                    id="ho-lender-note"
                    type="text"
                    className="input"
                    value={lenderNote}
                    onChange={(e) => setLenderNote(e.target.value)}
                    placeholder={trText(lang, 'ui.loan_requests_note_placeholder')}
                    style={{ fontSize: 16 }}
                  />
                </div>
              )}

              <div className="col-12 form-group">
                <label className="form-label tamil-text" htmlFor="ho-proof">{trText(lang, 'ui.loan_requests_proof_photo')}</label>
                <input
                  id="ho-proof"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="input"
                  onChange={handleProofFileChange}
                  style={{ paddingBlock: 8 }}
                />
                {proofLocalPreview && (
                  <img
                    src={proofLocalPreview}
                    alt="Preview"
                    style={{ marginTop: 8, maxHeight: 140, borderRadius: 10, border: '1px solid var(--border)' }}
                  />
                )}
              </div>
            </div>

            <div className="row row-end row-gap-2" style={{ marginTop: 12 }}>
              <Button type="button" className="btn btn-secondary" onClick={closeHandoverModal} disabled={handoverBusy} style={{ borderRadius: 9999 }}>
                {trText(lang, 'ui.cancel')}
              </Button>
              <Button type="submit" className="btn btn-primary" disabled={handoverBusy} style={{ borderRadius: 9999 }}>
                {handoverModal.mode === 'edit'
                  ? trText(lang, 'ui.loan_requests_save_proof')
                  : trText(lang, 'ui.loan_requests_approve')}
              </Button>
            </div>
          </form>
        </FpDialog>
      )}

      {/* Reject Modal */}
      {rejectTarget && (
        <FpDialog open={Boolean(rejectTarget)} onOpenChange={(open) => { if (!open) setRejectTarget(null); }} className="modal modal-sm">
          <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
            <button type="button" className="btn-icon" onClick={() => setRejectTarget(null)} aria-label={trText(lang, 'ui.back')}>
              <ArrowLeft size={18} />
            </button>
            <h2 className="modal-title tamil-text">{trText(lang, 'ui.loan_requests_confirm_reject')}</h2>
          </div>
          <p className="text-sm muted" style={{ marginBottom: 12 }}>
            {rejectTarget.full_name} — {formatINR(rejectTarget.requested_amount)}
          </p>
          <form onSubmit={handleConfirmReject}>
            <div className="form-group">
              <label className="form-label tamil-text" htmlFor="lr-reject-note">{trText(lang, 'ui.loan_requests_note_label')}</label>
              <textarea
                id="lr-reject-note"
                className="input"
                rows={2}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder={trText(lang, 'ui.loan_requests_note_placeholder')}
                style={{ fontSize: 16, minHeight: 72 }}
              />
            </div>
            <div className="row row-end row-gap-2" style={{ marginTop: 12 }}>
              <Button type="button" className="btn btn-secondary" onClick={() => setRejectTarget(null)} style={{ borderRadius: 9999 }}>
                {trText(lang, 'ui.cancel')}
              </Button>
              <Button type="submit" className="btn btn-danger" disabled={rejectBusy} style={{ borderRadius: 9999 }}>
                {trText(lang, 'ui.loan_requests_reject')}
              </Button>
            </div>
          </form>
        </FpDialog>
      )}

      {/* View Proof Modal */}
      {proofViewUrl && (
        <FpDialog open={Boolean(proofViewUrl)} onOpenChange={(open) => { if (!open) closeProofView(); }} className="modal modal-md">
          <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
            <button type="button" className="btn-icon" onClick={closeProofView} aria-label={trText(lang, 'ui.back')}>
              <ArrowLeft size={18} />
            </button>
            <h2 className="modal-title tamil-text">{trText(lang, 'ui.borrower_proof_preview_title')}</h2>
          </div>
          <div style={{ textAlign: 'center' }}>
            <img src={proofViewUrl} alt={trText(lang, 'ui.borrower_proof_preview_title')} style={{ maxWidth: '100%', maxHeight: '65vh', borderRadius: 12 }} />
          </div>
        </FpDialog>
      )}
    </div>
  );
}
