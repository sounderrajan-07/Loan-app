import React, { useState, useEffect, useRef, useCallback } from 'react';
import { FpDialog } from './ui/fp-dialog';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { ArrowLeft, CheckCircle2, Copy, Check, IndianRupee, Download, AlertCircle } from './icons';
import { apiFetch, fetchAllPages } from '../api/client';
import { translations } from '../i18n/translations';
import { useWorkspace } from '../context/WorkspaceContext';
import { Money, MorphSubmitButton } from './ui/primitives';
import { toast } from 'sonner';
import { useReducedMotion } from '@/lib/motion';
import { generatePaymentReceiptPDF } from '../utils/pdfReceipt';
import OcrUploadButton from './ai/OcrUploadButton';
import VoiceInputBar from './VoiceInput';
import VoiceLogButton from './ai/VoiceLogButton';

function newUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export default function RecordPaymentModal({ preselectedLoanId, onClose, onRecorded, lang = 'en' }) {
  const { workspace } = useWorkspace();
  const t = translations[lang] || translations.en;
  const pt = t.payments;

  const [loans, setLoans] = useState([]);
  const [loanId, setLoanId] = useState(preselectedLoanId ? String(preselectedLoanId) : '');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('UPI');
  const [refNo, setRefNo] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  const [idempotencyKey, setIdempotencyKey] = useState(() => newUuid());
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState('idle');
  const reducedMotion = useReducedMotion();
  const [receipt, setReceipt] = useState(null);
  const [copied, setCopied] = useState(false);
  const [pdfDownloading, setPdfDownloading] = useState(false);

  const previewReqSeq = useRef(0);
  const selectedLoanOption = loans.find((l) => String(l.id) === String(loanId));
  const selectedLoanLabel = selectedLoanOption
    ? `${selectedLoanOption.loan_number} — ${selectedLoanOption.customer_name} (${pt.outstandingHint}${Number(selectedLoanOption.total_outstanding || 0).toLocaleString('en-IN')})`
    : undefined;

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  useEffect(() => {
    fetchAllPages('/loans').then((rows) => {
      const openLoans = rows.filter((l) => l.status !== 'closed');
      setLoans(openLoans);
      const initial = preselectedLoanId
        ? openLoans.find((l) => String(l.id) === String(preselectedLoanId))
        : openLoans[0];
      if (initial) {
        setLoanId(String(initial.id));
        setAmount(String(Math.round(Number(initial.emi_amount))));
      }
    });
  }, [preselectedLoanId]);

  // 300ms debounced allocation preview with AbortController
  useEffect(() => {
    if (receipt) return undefined;
    const numericAmount = Number(amount);
    if (!loanId || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      setPreview(null);
      setPreviewError('');
      setPreviewLoading(false);
      return undefined;
    }

    const seq = ++previewReqSeq.current;
    const controller = new AbortController();
    setPreviewLoading(true);
    setPreviewError('');

    const timer = setTimeout(async () => {
      try {
        const data = await apiFetch('/payments/preview', {
          method: 'POST',
          signal: controller.signal,
          body: JSON.stringify({
            loan_id: Number(loanId),
            amount: numericAmount,
            payment_date: payDate,
          }),
        });
        if (seq === previewReqSeq.current) {
          setPreview(data);
          setPreviewError('');
        }
      } catch (err) {
        if (err.name === 'AbortError') return;
        if (seq === previewReqSeq.current) {
          setPreview(null);
          setPreviewError(err.message || pt.errors.previewFailed);
        }
      } finally {
        if (seq === previewReqSeq.current) {
          setPreviewLoading(false);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loanId, amount, payDate, receipt]);

  function handleLoanChange(id) {
    setLoanId(id);
    setIdempotencyKey(newUuid());
    setSubmitError('');
    const found = loans.find((l) => String(l.id) === String(id));
    if (found) setAmount(String(Math.round(Number(found.emi_amount))));
  }

  function handleAmountChange(val) {
    setAmount(val);
    setIdempotencyKey(newUuid());
    setSubmitError('');
  }

  function handleModeChange(val) {
    setMode(val);
    setIdempotencyKey(newUuid());
    setSubmitError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting || previewError) return;
    setSubmitError('');
    setSubmitting(true);
    setSubmitStatus('loading');
    try {
      const res = await apiFetch('/payments', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          idempotency_key: idempotencyKey,
          loan_id: Number(loanId),
          amount: Number(amount),
          payment_mode: mode,
          reference_no: refNo,
          payment_date: payDate,
          notes,
        }),
      });
      setSubmitStatus('success');
      toast.success(pt.recordedSuccess);
      if (!reducedMotion) await new Promise((r) => setTimeout(r, 420));
      setReceipt(res);
      setIdempotencyKey(newUuid());
      onRecorded();
    } catch (err) {
      // Keep the same idempotencyKey so retries on network/timeout errors are safe
      setSubmitStatus('idle');
      toast.error(err.message || pt.errors.recordFailed);
      setSubmitError(err.message || pt.errors.recordFailed);
    } finally {
      setSubmitting(false);
    }
  }

  const selectedLoan = loans.find((l) => String(l.id) === String(loanId));

  const handleDownloadPDF = useCallback(async () => {
    if (!receipt?.payment) return;
    setPdfDownloading(true);
    try {
      await generatePaymentReceiptPDF({
        payment: receipt.payment,
        organizationName: workspace?.organization?.name || t.common.defaultOrgName,
        loanNumber: selectedLoan?.loan_number || `#${receipt.payment.loan_id}`,
        customerName: selectedLoan?.customer_name || '',
        customerTamilName: selectedLoan?.customer_tamil_name || '',
        customerPhone: selectedLoan?.phone || '',
        collectorName: workspace?.user?.name || t.common.defaultCollector,
        remainingBalance: receipt.new_balance ?? 0,
      });
    } finally {
      setPdfDownloading(false);
    }
  }, [receipt, selectedLoan, workspace]);

  return (
    <FpDialog open onOpenChange={(open) => { if (!open) { !submitting && onClose(); } }} className="modal">
      
        <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
          <Button
            type="button"
            className="btn btn-secondary btn-sm btn-icon"
            onClick={onClose}
            disabled={submitting}
            aria-label={trText(lang, 'ui.back')}
          >
            <ArrowLeft size={16} />
          </Button>
          <div>
            <h2 className="modal-title">
              <IndianRupee size={20} style={{ color: 'var(--primary)' }} />
              {receipt ? pt.receiptTitle : pt.recordTitle}
            </h2>
          </div>
        </div>

        {!receipt ? (
          <form onSubmit={handleSubmit}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 10, marginBottom: 14 }}>
              <OcrUploadButton
                docType="receipt"
                lang={lang}
                onExtracted={(draft) => {
                  if (draft.amount) handleAmountChange(String(draft.amount));
                  if (draft.paymentMode) handleModeChange(draft.paymentMode);
                  if (draft.referenceNo) setRefNo(draft.referenceNo);
                  if (draft.paymentDate) setPayDate(draft.paymentDate);
                  if (draft.senderName && !notes) setNotes(`Sender: ${draft.senderName}`);
                }}
              />
              <VoiceLogButton
                lang={lang}
                onParsed={(draft) => {
                  if (draft.amount) handleAmountChange(String(draft.amount));
                  if (draft.paymentMode) handleModeChange(draft.paymentMode);
                  if (draft.referenceNo) setRefNo(draft.referenceNo);
                  if (draft.paymentDate) setPayDate(draft.paymentDate);
                  if (draft.notes) setNotes(draft.notes);
                  if (draft.loanNumber || draft.customerName) {
                    const match = loans.find((l) =>
                      (draft.loanNumber && String(l.loan_number).toLowerCase().includes(String(draft.loanNumber).toLowerCase())) ||
                      (draft.customerName && String(l.customer_name).toLowerCase().includes(String(draft.customerName).toLowerCase()))
                    );
                    if (match) setLoanId(String(match.id));
                  }
                }}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="rp-loan">{pt.selectLoan}</label>
              <select
                id="rp-loan"
                className="select"
                title={selectedLoanLabel}
                value={loanId}
                onChange={(e) => handleLoanChange(e.target.value)}
                required
              >
                {loans.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.loan_number} — {l.customer_name} ({pt.outstandingHint}{Number(l.total_outstanding || 0).toLocaleString('en-IN')})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid-12 gap-3">
              <div className="col-6 form-group">
                <label className="form-label" htmlFor="rp-amount">{pt.amountLabel}</label>
                <input
                  id="rp-amount"
                  type="number"
                  step="0.01"
                  className="input tabular"
                  value={amount}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  required
                  min={0.01}
                />
              </div>
              <div className="col-6 form-group">
                <label className="form-label" htmlFor="rp-mode">{pt.modeLabel}</label>
                <select
                  id="rp-mode"
                  className="select"
                  value={mode}
                  onChange={(e) => handleModeChange(e.target.value)}
                >
                  <option value="UPI">{pt.modes.upi}</option>
                  <option value="Cash">{pt.modes.cash}</option>
                  <option value="NEFT">{pt.modes.neft}</option>
                  <option value="Cheque">{pt.modes.cheque}</option>
                </select>
              </div>
              <div className="col-6 form-group">
                <label className="form-label" htmlFor="rp-date">{pt.dateLabel}</label>
                <input
                  id="rp-date"
                  type="date"
                  className="input"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                />
              </div>
              <div className="col-6 form-group">
                <label className="form-label" htmlFor="rp-ref">{pt.refLabel}</label>
                <input
                  id="rp-ref"
                  className="input"
                  value={refNo}
                  onChange={(e) => setRefNo(e.target.value)}
                  placeholder={pt.refPlaceholder}
                />
              </div>
              <div className="col-12 form-group">
                <label className="form-label" htmlFor="rp-notes">{pt.notesLabel}</label>
                <input
                  id="rp-notes"
                  className="input"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={pt.notesPlaceholder}
                />
                <VoiceInputBar
                  lang={lang}
                  mode="confirm"
                  compact
                  disabled={submitting}
                  className="mt-2"
                  onConfirm={(text) =>
                    setNotes((prev) => (prev ? `${prev.trim()} ${text}` : text))
                  }
                />
              </div>
            </div>

            {/* Live Allocation Preview Card */}
            {(previewLoading || preview || previewError) && (
              <div className="callout callout-neutral mt-2 mb-3">
                <div className="row justify-between mb-2">
                  <span className="form-label" style={{ margin: 0 }}>{pt.previewTitle}</span>
                  {preview?.will_close && (
                    <Badge className="badge badge-paid">{pt.willClose}</Badge>
                  )}
                </div>

                {previewLoading ? (
                  <div className="cell-sub">{pt.previewLoading}</div>
                ) : previewError ? (
                  <div className="row row-gap-2" role="alert" style={{ color: 'var(--money-overdue)', fontSize: 'var(--fs-sm)' }}>
                    <AlertCircle size={15} />
                    <span>{previewError}</span>
                  </div>
                ) : preview ? (
                  <div className="split-row">
                    <div className="split-item">
                      <span className="split-label">{pt.penalty}</span>
                      <Money amount={preview.penalty} tone={preview.penalty > 0 ? 'overdue' : 'muted'} decimals className="split-value" />
                    </div>
                    <div className="split-item">
                      <span className="split-label">{pt.interest}</span>
                      <Money amount={preview.interest} tone="received" decimals className="split-value" />
                    </div>
                    <div className="split-item">
                      <span className="split-label">{pt.principal}</span>
                      <Money amount={preview.principal} tone="received" decimals className="split-value" />
                    </div>
                    <div className="split-item">
                      <span className="split-label">{pt.newBalance}</span>
                      <Money
                        amount={preview.remaining_balance}
                        tone={preview.will_close ? 'muted' : 'outstanding'}
                        decimals
                        className="split-value"
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {submitError && (
              <div className="alert alert-danger mb-3" role="alert">
                <AlertCircle size={18} />
                <span>{submitError}</span>
              </div>
            )}

            <div className="modal-footer">
              <Button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
                {pt.cancel}
              </Button>
              <MorphSubmitButton
                status={submitStatus}
                idleLabel={pt.submit}
                loadingLabel={pt.recording}
                successLabel={pt.recordedSuccess}
                disabled={submitting || previewLoading || Boolean(previewError) || !loanId || Number(amount) <= 0}
              />
            </div>
          </form>
        ) : (
          <div>
            <div className="alert alert-success mb-4">
              <CheckCircle2 size={20} />
              <div>
                <strong>{pt.recordedSuccess}</strong>{' '}
                {pt.receiptNo} <strong>{receipt.receipt_number || receipt.payment.receipt_number}</strong>
              </div>
            </div>

            <div className="callout callout-neutral mb-4">
              <div className="split-row">
                <div className="split-item">
                  <span className="split-label">{pt.penalty}</span>
                  <Money amount={receipt.allocation?.penalty ?? receipt.payment.allocation_penalty ?? 0} tone="muted" decimals className="split-value" />
                </div>
                <div className="split-item">
                  <span className="split-label">{pt.interest}</span>
                  <Money amount={receipt.allocation?.interest ?? receipt.payment.interest_component} tone="received" decimals className="split-value" />
                </div>
                <div className="split-item">
                  <span className="split-label">{pt.principal}</span>
                  <Money amount={receipt.allocation?.principal ?? receipt.payment.principal_component} tone="received" decimals className="split-value" />
                </div>
                <div className="split-item">
                  <span className="split-label">{pt.newBalance}</span>
                  <Money amount={receipt.new_balance ?? 0} tone={receipt.new_balance === 0 ? 'muted' : 'outstanding'} decimals className="split-value" />
                </div>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="rp-bilingual-receipt">
                {pt.bilingualReceiptLabel}
              </label>
              <textarea id="rp-bilingual-receipt" className="textarea tamil-text" readOnly rows={4} value={receipt.bilingual_receipt} />
            </div>

            <div className="modal-footer">
              <Button
                type="button"
                className="btn btn-secondary"
                onClick={handleDownloadPDF}
                disabled={pdfDownloading}
              >
                <Download size={16} />
                {pt.downloadPdf}
              </Button>
              <Button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  navigator.clipboard.writeText(receipt.bilingual_receipt);
                  setCopied(true);
                }}
              >
                {copied ? <Check size={16} style={{ color: 'var(--success)' }} /> : <Copy size={16} />}
                {copied ? pt.copiedReceipt : pt.copyReceipt}
              </Button>
              <Button type="button" className="btn btn-primary" onClick={onClose}>{pt.done}</Button>
            </div>
          </div>
        )}
      
    </FpDialog>
  );
}
