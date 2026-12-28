import React, { useState, useEffect } from 'react';
import { FpDialog } from './ui/fp-dialog';
import { ArrowLeft, FileSpreadsheet } from './icons';
import { apiFetch, fetchAllPages } from '../api/client';
import { formatINR, trText } from '../i18n/translations';

export default function CreateLoanModal({ onClose, onCreated, lang = 'en', initialCustomerId = null, prefill = null }) {
  const effectiveCustomerId = prefill?.customer_id ?? initialCustomerId;
  const [customers, setCustomers] = useState([]);
  const [customerId, setCustomerId] = useState(effectiveCustomerId ? String(effectiveCustomerId) : '');
  const [loanType, setLoanType] = useState(prefill?.loan_type || 'Business Working Capital');
  const [principal, setPrincipal] = useState(prefill?.principal ?? 200000);
  const [rate, setRate] = useState(18);
  const [ratePeriod, setRatePeriod] = useState('annual');
  const [interestType, setInterestType] = useState('reducing');
  const [tenure, setTenure] = useState(prefill?.tenure_months ?? 12);
  const [disbursementDate, setDisbursementDate] = useState(new Date().toISOString().slice(0, 10));
  const [collateral, setCollateral] = useState('');
  const [preview, setPreview] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchAllPages('/customers').then((rows) => {
      setCustomers(rows);
      if (effectiveCustomerId && rows.some((r) => String(r.id) === String(effectiveCustomerId))) {
        setCustomerId(String(effectiveCustomerId));
      } else if (rows[0]) {
        setCustomerId(String(rows[0].id));
      }
    });
  }, [effectiveCustomerId]);

  const selectedCustomer = customers.find((c) => String(c.id) === String(customerId));
  const selectedCustomerLabel = selectedCustomer ? `${selectedCustomer.full_name} (${selectedCustomer.phone})` : undefined;

  useEffect(() => {
    if (!principal || !tenure) return;
    apiFetch('/loans/preview', {
      method: 'POST',
      body: JSON.stringify({
        principal_amount: Number(principal),
        interest_rate: Number(rate),
        rate_period: ratePeriod,
        interest_type: interestType,
        tenure_months: Number(tenure),
        disbursement_date: disbursementDate,
      }),
    })
      .then(setPreview)
      .catch(() => {});
  }, [principal, rate, ratePeriod, interestType, tenure, disbursementDate]);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await apiFetch('/loans', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: Number(customerId),
          loan_type: loanType,
          principal_amount: Number(principal),
          interest_rate: Number(rate),
          rate_period: ratePeriod,
          interest_type: interestType,
          tenure_months: Number(tenure),
          disbursement_date: disbursementDate,
          collateral_note: collateral,
        }),
      });
      const newLoanId = created?.loan?.id || created?.id;
      if (prefill?.source_request_id && newLoanId) {
        await apiFetch(`/staff/loan-requests/${prefill.source_request_id}/link-loan`, {
          method: 'PATCH',
          body: JSON.stringify({ loan_id: newLoanId }),
        });
      }
      onCreated();
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FpDialog open onOpenChange={(open) => { if (!open && !submitting) { onClose(); } }} className="modal modal-lg">
      
        <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
          <button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => { if (!submitting) onClose(); }} disabled={submitting} aria-label={trText(lang, 'ui.back')}><ArrowLeft size={16} aria-hidden="true" /></button>
          <div>
            <h2 className="modal-title">
              <FileSpreadsheet size={20} style={{ color: 'var(--primary)' }} />
              {trText(lang, 'ui.create_new_loan')}
            </h2>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="grid-12 gap-3">
            <div className="col-6 form-group">
              <label className="form-label" htmlFor="cl-customer">{trText(lang, 'ui.borrower_required')}</label>
              <select id="cl-customer" className="select" title={selectedCustomerLabel} value={customerId} onChange={(e) => setCustomerId(e.target.value)} required>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.phone})
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 form-group">
              <label className="form-label" htmlFor="cl-loan-type">{trText(lang, 'ui.loan_type')}</label>
              <input id="cl-loan-type" className="input" value={loanType} onChange={(e) => setLoanType(e.target.value)} />
            </div>

            <div className="col-4 form-group">
              <label className="form-label" htmlFor="cl-principal">{trText(lang, 'ui.principal_amount')} *</label>
              <input id="cl-principal" type="number" className="input tabular" value={principal} onChange={(e) => setPrincipal(e.target.value)} required min={1000} />
            </div>
            <div className="col-4 form-group">
              <label className="form-label" htmlFor="cl-rate">{trText(lang, 'ui.interest_rate')}</label>
              <input id="cl-rate" type="number" step="0.1" className="input tabular" value={rate} onChange={(e) => setRate(e.target.value)} required />
            </div>
            <div className="col-4 form-group">
              <label className="form-label" htmlFor="cl-rate-period">{trText(lang, 'ui.rate_period')}</label>
              <select id="cl-rate-period" className="select" value={ratePeriod} onChange={(e) => setRatePeriod(e.target.value)}>
                <option value="annual">{trText(lang, 'ui.per_annum')}</option>
                <option value="monthly">{trText(lang, 'ui.rate_period_monthly')}</option>
              </select>
            </div>

            <div className="col-4 form-group">
              <label className="form-label" htmlFor="cl-method">{trText(lang, 'ui.interest_method')}</label>
              <select id="cl-method" className="select" value={interestType} onChange={(e) => setInterestType(e.target.value)}>
                <option value="reducing">{trText(lang, 'ui.reducing_balance')}</option>
                <option value="flat">{trText(lang, 'ui.flat_rate')}</option>
              </select>
            </div>
            <div className="col-4 form-group">
              <label className="form-label" htmlFor="cl-tenure">{trText(lang, 'ui.tenure_months')} *</label>
              <input id="cl-tenure" type="number" className="input tabular" value={tenure} onChange={(e) => setTenure(e.target.value)} required min={1} max={120} />
            </div>
            <div className="col-4 form-group">
              <label className="form-label" htmlFor="cl-disb-date">{trText(lang, 'ui.disbursement_date')}</label>
              <input id="cl-disb-date" type="date" className="input" value={disbursementDate} onChange={(e) => setDisbursementDate(e.target.value)} />
            </div>

            <div className="col-12 form-group">
              <label className="form-label" htmlFor="cl-collateral">{trText(lang, 'ui.collateral_security_note')}</label>
              <input id="cl-collateral" className="input" value={collateral} onChange={(e) => setCollateral(e.target.value)} placeholder={trText(lang, 'ui.collateral_placeholder')} />
            </div>
          </div>

          {preview && (
            <div className="callout mb-4">
              <div className="split-row">
                <div className="split-item">
                  <span className="split-label">{trText(lang, 'ui.calculated_emi')}</span>
                  <span className="split-value tabular text-primary-accent text-lg">{formatINR(preview.emi_amount)}{trText(lang, 'ui.per_month')}</span>
                </div>
                <div className="split-item">
                  <span className="split-label">{trText(lang, 'ui.total_interest')}</span>
                  <span className="split-value tabular text-warning">{formatINR(preview.total_interest)}</span>
                </div>
                <div className="split-item">
                  <span className="split-label">{trText(lang, 'ui.total_payable')}</span>
                  <span className="split-value tabular">{formatINR(preview.total_payable)}</span>
                </div>
              </div>
            </div>
          )}

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={() => { if (!submitting) onClose(); }} disabled={submitting}>{trText(lang, 'ui.cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? trText(lang, 'ui.creating_loan') : trText(lang, 'ui.disburse_generate_schedule')}
            </button>
          </div>
        </form>
      
    </FpDialog>
  );
}
