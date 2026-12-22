import React, { useState, useEffect, useMemo } from 'react';
import { Card } from './ui/card';
import { Calculator, TrendingUp, Clock } from './icons';
import { apiFetch } from '../api/client';
import { formatINR, trText } from '../i18n/translations';
import { SegmentedControl } from './ui/primitives';
import { DonutChart } from './ui/charts';
import { useWorkspace } from '../context/WorkspaceContext';

export default function CalculatorView({ lang }) {
  const { isReadOnlyMode } = useWorkspace();
  const [principal, setPrincipal] = useState(300000);
  const [rate, setRate] = useState(18);
  const [ratePeriod, setRatePeriod] = useState('annual');
  const [interestType, setInterestType] = useState('reducing');
  const [tenure, setTenure] = useState(12);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (isReadOnlyMode) {
      setResult(null);
      return undefined;
    }
    const timer = setTimeout(() => {
      apiFetch('/loans/preview', {
        method: 'POST',
        body: JSON.stringify({
          principal_amount: Number(principal),
          interest_rate: Number(rate),
          rate_period: ratePeriod,
          interest_type: interestType,
          tenure_months: Number(tenure),
        }),
      })
        .then(setResult)
        .catch(() => {});
    }, 150);
    return () => clearTimeout(timer);
  }, [principal, rate, ratePeriod, interestType, tenure, isReadOnlyMode]);

  const donut = useMemo(() => {
    if (!result) return [];
    return [
      { label: trText(lang, 'ui.principal'), value: Number(principal), color: 'var(--primary)' },
      { label: trText(lang, 'ui.interest'), value: Number(result.total_interest), color: 'var(--warning)' },
    ];
  }, [result, principal, lang]);

  return (
    <div className="grid-12">
      <div className="col-12 page-head" style={{ marginBottom: 0 }}>
        <h1 className="tamil-text">{trText(lang, 'nav.calculator')}</h1>
      </div>
      {isReadOnlyMode && (
        <div className="col-12 alert alert-info" role="status">
          {trText(lang, 'ui.calculator_read_only_notice')}
        </div>
      )}
      <Card className="shadow-none col-5 card">
        <div className="card-header">
          <h3 className="card-title">
            <Calculator size={18} style={{ color: 'var(--primary)' }} />
            {trText(lang, 'ui.loan_parameters')}
          </h3>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="calc-principal">{trText(lang, 'ui.principal_amount')}</label>
          <input id="calc-principal" type="number" className="input tabular" value={principal} onChange={(e) => setPrincipal(e.target.value)} min={1000} step={5000} />
        </div>

        <div className="grid-12 gap-3">
          <div className="col-6 form-group">
            <label className="form-label" htmlFor="calc-rate">{trText(lang, 'ui.interest_rate')}</label>
            <input id="calc-rate" type="number" step="0.1" className="input tabular" value={rate} onChange={(e) => setRate(e.target.value)} />
          </div>
          <div className="col-6 form-group">
            <label className="form-label" htmlFor="calc-rate-period">{trText(lang, 'ui.rate_period')}</label>
            <select id="calc-rate-period" className="select" value={ratePeriod} onChange={(e) => setRatePeriod(e.target.value)}>
              <option value="annual">{trText(lang, 'ui.rate_period_annual')}</option>
              <option value="monthly">{trText(lang, 'ui.rate_period_monthly')}</option>
            </select>
          </div>
          <div className="col-6 form-group">
            <label className="form-label" htmlFor="calc-interest-type">{trText(lang, 'ui.calculation_method')}</label>
            <select id="calc-interest-type" className="select" value={interestType} onChange={(e) => setInterestType(e.target.value)}>
              <option value="reducing">{trText(lang, 'ui.reducing_balance')}</option>
              <option value="flat">{trText(lang, 'ui.flat_rate')}</option>
            </select>
          </div>
          <div className="col-6 form-group">
            <label className="form-label" htmlFor="calc-tenure">{trText(lang, 'ui.tenure_months')}</label>
            <input id="calc-tenure" type="number" className="input tabular" value={tenure} onChange={(e) => setTenure(e.target.value)} min={1} max={120} />
          </div>
        </div>

        {result && (
          <div className="callout mt-4">
            <div className="split-label">{trText(lang, 'ui.monthly_emi')}</div>
            <div className="tabular text-4xl font-bold text-primary-accent" style={{ margin: '4px 0 12px' }}>
              {formatINR(result.emi_amount)}
            </div>
            <div className="split-row">
              <div className="split-item">
                <span className="split-label">{trText(lang, 'ui.principal')}</span>
                <span className="split-value tabular">{formatINR(principal)}</span>
              </div>
              <div className="split-item">
                <span className="split-label">{trText(lang, 'ui.total_interest')}</span>
                <span className="split-value tabular text-warning">{formatINR(result.total_interest)}</span>
              </div>
              <div className="split-item">
                <span className="split-label">{trText(lang, 'ui.total_payable')}</span>
                <span className="split-value tabular">{formatINR(result.total_payable)}</span>
              </div>
            </div>
          </div>
        )}
      </Card>

      <div className="col-7 stack stack-gap-4">
        {result && (
          <Card className="shadow-none card">
            <div className="card-header no-border mb-2">
              <h3 className="card-title">
                <TrendingUp size={18} style={{ color: 'var(--primary)' }} />
                {trText(lang, 'ui.principal_vs_interest_split')}
              </h3>
            </div>
            <DonutChart
              data={donut}
              centerValue={formatINR(result.total_payable)}
              centerLabel={trText(lang, 'ui.total')}
              lang={lang}
              ariaLabel={trText(lang, 'ui.calculator_chart_split')}
            />
          </Card>
        )}

        <Card className="shadow-none card card-flush">
          <div className="card-header" style={{ margin: 0, padding: 'var(--space-5) var(--space-5) var(--space-3)' }}>
            <h3 className="card-title">
              <Clock size={18} style={{ color: 'var(--primary)' }} />
              {trText(lang, 'ui.month_by_month_amortization_schedule')}
            </h3>
          </div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={trText(lang, 'ui.table_scroll_region')} style={{ maxHeight: 360, overflowY: 'auto' }}>
            <table className="table calc-sched-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{trText(lang, 'ui.due_date')}</th>
                  <th className="num-right">{trText(lang, 'ui.principal')}</th>
                  <th className="num-right">{trText(lang, 'ui.interest')}</th>
                  <th className="num-right calc-col-total">{trText(lang, 'ui.total_emi')}</th>
                </tr>
              </thead>
              <tbody>
                {(result?.schedule || []).map((row) => (
                  <tr key={row.installment_no}>
                    <td className="tabular">{row.installment_no}</td>
                    <td className="tabular">{row.due_date}</td>
                    <td className="num-right tabular text-primary-accent font-semibold">{formatINR(row.principal_due)}</td>
                    <td className="num-right tabular text-warning font-semibold">{formatINR(row.interest_due)}</td>
                    <td className="num-right tabular cell-strong calc-col-total">{formatINR(row.total_due)}</td>
                  </tr>
                ))}
                {(!result || !result.schedule || result.schedule.length === 0) && (
                  <tr>
                    <td colSpan={5} className="muted text-center p-6">
                      {trText(lang, 'ui.enter_values_to_see_the_schedule')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
