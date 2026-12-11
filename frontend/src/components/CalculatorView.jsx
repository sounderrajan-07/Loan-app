import React, { useState, useEffect } from 'react';
import { Calculator } from 'lucide-react';
import { apiFetch } from '../api/client';
import { formatINR } from '../i18n/translations';

export default function CalculatorView({ lang }) {
  const [principal, setPrincipal] = useState(300000);
  const [rate, setRate] = useState(18);
  const [ratePeriod, setRatePeriod] = useState('annual');
  const [interestType, setInterestType] = useState('reducing');
  const [tenure, setTenure] = useState(12);
  const [result, setResult] = useState(null);

  useEffect(() => {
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
  }, [principal, rate, ratePeriod, interestType, tenure]);

  return (
    <div className="grid-12">
      <div className="col-12">
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>
          {lang === 'ta' ? 'கடன் EMI & வட்டி கணிப்பான்' : 'Interactive EMI & Interest Simulator'}
        </h1>
        <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
          Compare Reducing Balance vs Flat Interest schedules before disbursing a loan.
        </p>
      </div>

      <div className="col-5 card">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calculator size={18} color="var(--primary)" /> Loan Parameters
          </h3>
        </div>

        <div className="form-group">
          <label className="form-label">Principal Amount (₹)</label>
          <input type="number" className="input tabular" value={principal} onChange={(e) => setPrincipal(e.target.value)} min={1000} step={5000} />
        </div>

        <div className="grid-12" style={{ gap: 12 }}>
          <div className="col-6 form-group">
            <label className="form-label">Interest Rate (%)</label>
            <input type="number" step="0.1" className="input tabular" value={rate} onChange={(e) => setRate(e.target.value)} />
          </div>
          <div className="col-6 form-group">
            <label className="form-label">Rate Period</label>
            <select className="select" value={ratePeriod} onChange={(e) => setRatePeriod(e.target.value)}>
              <option value="annual">% p.a. (Annual)</option>
              <option value="monthly">% / month (Monthly)</option>
            </select>
          </div>
          <div className="col-6 form-group">
            <label className="form-label">Calculation Method</label>
            <select className="select" value={interestType} onChange={(e) => setInterestType(e.target.value)}>
              <option value="reducing">Reducing Balance</option>
              <option value="flat">Flat Rate</option>
            </select>
          </div>
          <div className="col-6 form-group">
            <label className="form-label">Tenure (Months)</label>
            <input type="number" className="input tabular" value={tenure} onChange={(e) => setTenure(e.target.value)} min={1} max={120} />
          </div>
        </div>

        {result && (
          <div style={{ marginTop: 16, padding: 16, borderRadius: 'var(--radius)', background: 'var(--primary-tint)' }}>
            <div className="split-label" style={{ color: 'var(--on-primary-tint)' }}>Monthly EMI</div>
            <div className="tabular" style={{ fontSize: 30, fontWeight: 700, color: 'var(--primary)', margin: '4px 0 12px' }}>
              {formatINR(result.emi_amount)}
            </div>
            <div className="split-row">
              <div className="split-item">
                <span className="split-label">Principal</span>
                <span className="split-value tabular">{formatINR(principal)}</span>
              </div>
              <div className="split-item">
                <span className="split-label">Total Interest</span>
                <span className="split-value tabular" style={{ color: 'var(--warning)' }}>{formatINR(result.total_interest)}</span>
              </div>
              <div className="split-item">
                <span className="split-label">Total Payable</span>
                <span className="split-value tabular">{formatINR(result.total_payable)}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="col-7 card" style={{ padding: 0 }}>
        <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--border)' }}>
          <h3 className="card-title">Month-by-Month Amortization Schedule</h3>
        </div>
        <div className="table-wrap" style={{ maxHeight: 460, overflowY: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Due Date</th>
                <th>Principal</th>
                <th>Interest</th>
                <th>Total EMI</th>
              </tr>
            </thead>
            <tbody>
              {(result?.schedule || []).map((row) => (
                <tr key={row.installment_no}>
                  <td className="tabular">{row.installment_no}</td>
                  <td className="tabular">{row.due_date}</td>
                  <td className="tabular" style={{ color: 'var(--primary)', fontWeight: 600 }}>{formatINR(row.principal_due)}</td>
                  <td className="tabular" style={{ color: 'var(--warning)', fontWeight: 600 }}>{formatINR(row.interest_due)}</td>
                  <td className="tabular" style={{ fontWeight: 700 }}>{formatINR(row.total_due)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
