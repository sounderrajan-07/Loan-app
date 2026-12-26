import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Card } from './ui/card';
import { Calculator, TrendingUp, Clock } from './icons';
import { apiFetch } from '../api/client';
import { formatINR, trText } from '../i18n/translations';
import { SegmentedControl } from './ui/primitives';
import { DonutChart } from './ui/charts';
import { useWorkspace } from '../context/WorkspaceContext';
import AiEmiAdvisorBox from './ai/AiEmiAdvisorBox';

const EMPTY_RESULT = { principal: 0, emi_amount: 0, total_interest: 0, total_payable: 0, schedule: [] };

function parseInput(value) {
  if (value === '' || value === null || value === undefined) return NaN;
  return Number(value);
}

export default function CalculatorView({ lang }) {
  const { isReadOnlyMode } = useWorkspace();
  const [principal, setPrincipal] = useState(300000);
  const [rate, setRate] = useState(18);
  const [ratePeriod, setRatePeriod] = useState('annual');
  const [interestType, setInterestType] = useState('reducing');
  const [tenure, setTenure] = useState(12);
  const [result, setResult] = useState(null);
  const [resultKey, setResultKey] = useState(null);
  const requestRef = useRef(0);

  const principalNum = parseInput(principal);
  const rateNum = parseInput(rate);
  const tenureNum = parseInput(tenure);
  const isInvalidInput =
    !Number.isFinite(principalNum) || principalNum <= 0 ||
    !Number.isFinite(tenureNum) || tenureNum <= 0 ||
    !Number.isFinite(rateNum) || rateNum < 0;
  const inputKey = JSON.stringify([principalNum, rateNum, ratePeriod, interestType, tenureNum]);

  useEffect(() => {
    if (isReadOnlyMode) {
      setResult(null);
      setResultKey(null);
      return undefined;
    }
    const controller = new AbortController();
    const requestId = ++requestRef.current;
    if (isInvalidInput) {
      // Clear immediately — never preserve the last valid calculation.
      setResult(EMPTY_RESULT);
      setResultKey(null);
      return () => controller.abort();
    }
    const timer = setTimeout(() => {
      apiFetch('/loans/preview', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          principal_amount: principalNum,
          interest_rate: rateNum,
          rate_period: ratePeriod,
          interest_type: interestType,
          tenure_months: tenureNum,
        }),
      })
        .then((data) => {
          if (controller.signal.aborted || requestRef.current !== requestId) return;
          setResult(data);
          setResultKey(inputKey);
        })
        .catch(() => {
          if (controller.signal.aborted || requestRef.current !== requestId) return;
          setResult(EMPTY_RESULT);
          setResultKey(null);
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [principal, rate, ratePeriod, interestType, tenure, isReadOnlyMode]);

  // Displayed result is either the synchronous empty state (invalid input) or a
  // fetched result whose inputs still match — never a stale prior calculation.
  const displayResult = isReadOnlyMode
    ? null
    : isInvalidInput
      ? EMPTY_RESULT
      : result && resultKey === inputKey
        ? result
        : null;

  const donut = useMemo(() => {
    if (!displayResult) return [];
    const totalPayable = Number(displayResult.total_payable || 0);
    if (!(totalPayable > 0)) {
      return [
        { label: trText(lang, 'ui.principal'), value: 0, color: 'var(--primary)' },
        { label: trText(lang, 'ui.interest'), value: 0, color: 'var(--warning)' },
      ];
    }
    const interest = Number(displayResult.total_interest || 0);
    const principalFromResult = displayResult.principal !== undefined && displayResult.principal !== null
      ? Number(displayResult.principal)
      : Math.max(0, totalPayable - interest);
    return [
      { label: trText(lang, 'ui.principal'), value: principalFromResult, color: 'var(--primary)' },
      { label: trText(lang, 'ui.interest'), value: interest, color: 'var(--warning)' },
    ];
  }, [displayResult, lang]);

  return (
    <div className="grid-12">
      <div className="col-12 page-head" style={{ marginBottom: 0 }}>
        <h1 className="tamil-text">{trText(lang, 'nav.calculator')}</h1>
      </div>
      <div className="col-12">
        <AiEmiAdvisorBox
          lang={lang}
          onApplyOption={(extracted, opt) => {
            if (extracted?.principal) setPrincipal(extracted.principal);
            if (extracted?.annualRate !== undefined) setRate(extracted.annualRate);
            if (extracted?.interestMethod) setInterestType(extracted.interestMethod);
            if (opt?.tenureMonths) setTenure(opt.tenureMonths);
          }}
        />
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
          <div className="col-12 form-group">
            <span className="form-label" id="calc-rate-period-label">{trText(lang, 'ui.rate_period')}</span>
            <SegmentedControl
              options={[
                { value: 'annual', label: trText(lang, 'ui.rate_period_annual') },
                { value: 'monthly', label: trText(lang, 'ui.rate_period_monthly') },
              ]}
              value={ratePeriod}
              onChange={setRatePeriod}
            />
          </div>
          <div className="col-12 form-group">
            <span className="form-label" id="calc-interest-type-label">{trText(lang, 'ui.calculation_method')}</span>
            <SegmentedControl
              options={[
                { value: 'reducing', label: trText(lang, 'ui.reducing_balance') },
                { value: 'flat', label: trText(lang, 'ui.flat_rate') },
              ]}
              value={interestType}
              onChange={setInterestType}
            />
          </div>
          <div className="col-6 form-group">
            <label className="form-label" htmlFor="calc-tenure">{trText(lang, 'ui.tenure_months')}</label>
            <input id="calc-tenure" type="number" className="input tabular" value={tenure} onChange={(e) => setTenure(e.target.value)} min={1} max={120} />
          </div>
        </div>

        {displayResult && (
          <div className="callout mt-4">
            <div className="split-label">{trText(lang, 'ui.monthly_emi')}</div>
            <div className="tabular text-4xl font-bold text-primary-accent" style={{ margin: '4px 0 12px' }}>
              {formatINR(displayResult.emi_amount)}
            </div>
            <div className="split-row">
              <div className="split-item">
                <span className="split-label">{trText(lang, 'ui.principal')}</span>
                <span className="split-value tabular">{formatINR(displayResult.principal ?? Math.max(0, Number(displayResult.total_payable || 0) - Number(displayResult.total_interest || 0)))}</span>
              </div>
              <div className="split-item">
                <span className="split-label">{trText(lang, 'ui.total_interest')}</span>
                <span className="split-value tabular text-warning">{formatINR(displayResult.total_interest)}</span>
              </div>
              <div className="split-item">
                <span className="split-label">{trText(lang, 'ui.total_payable')}</span>
                <span className="split-value tabular">{formatINR(displayResult.total_payable)}</span>
              </div>
            </div>
          </div>
        )}
      </Card>

      <div className="col-7 stack stack-gap-4">
        {displayResult && (
          <Card className="shadow-none card">
            <div className="card-header no-border mb-2">
              <h3 className="card-title">
                <TrendingUp size={18} style={{ color: 'var(--primary)' }} />
                {trText(lang, 'ui.principal_vs_interest_split')}
              </h3>
            </div>
            <DonutChart
              data={donut}
              centerValue={formatINR(displayResult.total_payable)}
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
                {(displayResult?.schedule || []).map((row) => (
                  <tr key={row.installment_no}>
                    <td className="tabular">{row.installment_no}</td>
                    <td className="tabular">{row.due_date}</td>
                    <td className="num-right tabular text-primary-accent font-semibold">{formatINR(row.principal_due)}</td>
                    <td className="num-right tabular text-warning font-semibold">{formatINR(row.interest_due)}</td>
                    <td className="num-right tabular cell-strong calc-col-total">{formatINR(row.total_due)}</td>
                  </tr>
                ))}
                {(!displayResult || !displayResult.schedule || displayResult.schedule.length === 0) && (
                  <tr>
                    <td colSpan={5} className="muted text-center p-6">
                      {isInvalidInput && !isReadOnlyMode
                        ? trText(lang, 'ui.enter_loan_amount_to_see_schedule')
                        : trText(lang, 'ui.enter_values_to_see_the_schedule')}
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
