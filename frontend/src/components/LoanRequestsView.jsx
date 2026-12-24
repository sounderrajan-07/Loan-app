import React, { useState, useEffect, useCallback } from 'react';
import { Inbox, CheckCircle2, XCircle, Phone, MapPin, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, isAbortError } from '../api/client';
import { FpDialog } from './ui/fp-dialog';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { EmptyState, Skeleton } from './ui/primitives';
import { formatINR, trText, trFormat } from '../i18n/translations';

const STATUS_TABS = [
  { id: 'pending', labelKey: 'ui.loan_requests_pending' },
  { id: 'approved', labelKey: 'ui.loan_requests_approved' },
  { id: 'rejected', labelKey: 'ui.loan_requests_rejected' },
];

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function LoanRequestsView({ lang = 'en', onCreateLoanForCustomer, onOpenCustomers }) {
  const [status, setStatus] = useState('pending');
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [decisionTarget, setDecisionTarget] = useState(null); // { req, decision: 'approved'|'rejected' }
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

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

  async function handleConfirmDecision(e) {
    e.preventDefault();
    if (!decisionTarget) return;
    setSubmitting(true);
    try {
      const { req, decision } = decisionTarget;
      const res = await apiFetch(`/staff/loan-requests/${req.id}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({
          decision,
          lender_note: note.trim() || undefined,
        }),
      });
      setDecisionTarget(null);
      setNote('');
      if (decision === 'approved') {
        const custId = res?.converted_customer_id;
        toast.success(trText(lang, 'ui.loan_requests_approved_toast'), {
          action: custId && onCreateLoanForCustomer
            ? {
                label: trText(lang, 'ui.loan_requests_create_loan'),
                onClick: () => onCreateLoanForCustomer(custId),
              }
            : undefined,
        });
      } else {
        toast.success(trText(lang, 'ui.loan_requests_rejected_toast'));
      }
      await fetchRequests(status);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="stack stack-gap-4">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h1 className="tamil-text">{trText(lang, 'ui.loan_requests_title')}</h1>
      </div>

      <div className="fp-pill-rail" role="tablist" aria-label={trText(lang, 'ui.loan_requests_title')}>
        {STATUS_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={status === t.id}
            className={`fp-pill-rail-item tamil-text ${status === t.id ? 'active' : ''}`}
            onClick={() => setStatus(t.id)}
          >
            {trText(lang, t.labelKey)}
          </button>
        ))}
      </div>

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
                    <span className="tabular">{formatDate(r.created_at)}</span>
                  </div>
                </div>
                <Badge className={`badge badge-dot ${r.status === 'approved' ? 'badge-active' : r.status === 'rejected' ? 'badge-overdue' : 'badge-pending'}`}>
                  {r.status}
                </Badge>
              </div>

              <div className="row row-wrap row-gap-4" style={{ marginTop: 12 }}>
                <div>
                  <div className="text-xs muted">{trText(lang, 'ui.borrower_requested_amount')}</div>
                  <div className="font-semibold text-lg tabular">{formatINR(r.requested_amount)}</div>
                </div>
                <div>
                  <div className="text-xs muted">{trText(lang, 'ui.borrower_tenure_months')}</div>
                  <div className="font-semibold tabular">{r.tenure_months}</div>
                </div>
                <div>
                  <div className="text-xs muted">{trText(lang, 'ui.borrower_loan_type')}</div>
                  <div className="font-semibold tamil-text">{r.loan_type}</div>
                </div>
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
                    onClick={() => {
                      setNote('');
                      setDecisionTarget({ req: r, decision: 'approved' });
                    }}
                    style={{ borderRadius: 9999 }}
                  >
                    <CheckCircle2 size={15} aria-hidden="true" />
                    {trText(lang, 'ui.loan_requests_approve')}
                  </Button>
                  <Button
                    type="button"
                    className="btn btn-secondary btn-sm tamil-text"
                    onClick={() => {
                      setNote('');
                      setDecisionTarget({ req: r, decision: 'rejected' });
                    }}
                    style={{ borderRadius: 9999 }}
                  >
                    <XCircle size={15} aria-hidden="true" />
                    {trText(lang, 'ui.loan_requests_reject')}
                  </Button>
                </div>
              )}

              {r.status === 'approved' && r.converted_customer_id && (
                <div className="row row-gap-2 row-wrap" style={{ marginTop: 12 }}>
                  <Button
                    type="button"
                    className="btn btn-primary btn-sm tamil-text"
                    onClick={() => {
                      if (onCreateLoanForCustomer) onCreateLoanForCustomer(r.converted_customer_id);
                      else onOpenCustomers?.();
                    }}
                    style={{ borderRadius: 9999 }}
                  >
                    <Plus size={15} aria-hidden="true" />
                    {trText(lang, 'ui.loan_requests_create_loan')}
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {decisionTarget && (
        <FpDialog open={Boolean(decisionTarget)} onOpenChange={(open) => { if (!open) setDecisionTarget(null); }} className="modal modal-sm">
          <div className="modal-header">
            <h2 className="modal-title tamil-text">
              {decisionTarget.decision === 'approved'
                ? trText(lang, 'ui.loan_requests_confirm_approve')
                : trText(lang, 'ui.loan_requests_confirm_reject')}
            </h2>
            <button type="button" className="btn-icon" onClick={() => setDecisionTarget(null)} aria-label="Close">
              <X size={18} />
            </button>
          </div>
          <p className="text-sm muted" style={{ marginBottom: 12 }}>
            {decisionTarget.req.full_name} — {formatINR(decisionTarget.req.requested_amount)}
          </p>
          <form onSubmit={handleConfirmDecision}>
            <div className="form-group">
              <label className="form-label tamil-text" htmlFor="lr-note">{trText(lang, 'ui.loan_requests_note_label')}</label>
              <textarea
                id="lr-note"
                className="input"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={trText(lang, 'ui.loan_requests_note_placeholder')}
                style={{ fontSize: 16, minHeight: 72 }}
              />
            </div>
            <div className="row row-end row-gap-2" style={{ marginTop: 12 }}>
              <Button type="button" className="btn btn-secondary" onClick={() => setDecisionTarget(null)} style={{ borderRadius: 9999 }}>
                {trText(lang, 'ui.cancel')}
              </Button>
              <Button
                type="submit"
                className={decisionTarget.decision === 'approved' ? 'btn btn-primary' : 'btn btn-danger'}
                disabled={submitting}
                style={{ borderRadius: 9999 }}
              >
                {decisionTarget.decision === 'approved'
                  ? trText(lang, 'ui.loan_requests_approve')
                  : trText(lang, 'ui.loan_requests_reject')}
              </Button>
            </div>
          </form>
        </FpDialog>
      )}
    </div>
  );
}
