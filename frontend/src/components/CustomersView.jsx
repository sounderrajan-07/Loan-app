import React, { useState, useEffect } from 'react';
import { Search, UserPlus, ShieldCheck, ShieldAlert, Phone, MapPin, X } from 'lucide-react';
import { apiFetch } from '../api/client';
import { formatINR, translations } from '../i18n/translations';

export default function CustomersView({ lang, refreshKey, onCustomerCreated }) {
  const t = translations[lang];
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState({
    full_name: '',
    tamil_name: '',
    phone: '',
    whatsapp_number: '',
    city: 'Chennai',
    address: '',
    kyc_type: 'Aadhaar',
    kyc_number: '',
    kyc_verified: true,
    preferred_language: 'ta',
    notes: '',
  });

  useEffect(() => {
    loadCustomers();
  }, [refreshKey]);

  async function loadCustomers(q = search) {
    const data = await apiFetch(`/customers${q ? `?search=${encodeURIComponent(q)}` : ''}`);
    setCustomers(data);
  }

  async function handleCreate(e) {
    e.preventDefault();
    await apiFetch('/customers', {
      method: 'POST',
      body: JSON.stringify(form),
    });
    setShowAdd(false);
    setForm({
      full_name: '',
      tamil_name: '',
      phone: '',
      whatsapp_number: '',
      city: 'Chennai',
      address: '',
      kyc_type: 'Aadhaar',
      kyc_number: '',
      kyc_verified: true,
      preferred_language: 'ta',
      notes: '',
    });
    loadCustomers();
    if (onCustomerCreated) onCustomerCreated();
  }

  async function openDetail(id) {
    const data = await apiFetch(`/customers/${id}`);
    setDetail(data);
  }

  return (
    <div className="grid-12">
      <div className="col-12" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>{t.nav.customers}</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
            {lang === 'ta'
              ? 'வாடிக்கையாளர் சுயவிவரம், KYC நிலை மற்றும் நம்பகத்தன்மை மதிப்பெண்.'
              : 'Borrower directory, KYC verification, trust scores & 360° ledger.'}
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowAdd(true)}>
          <UserPlus size={16} />
          {t.actions.addCustomer}
        </button>
      </div>

      <div className="col-12 card">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadCustomers(search);
          }}
          style={{ display: 'flex', gap: 10, maxWidth: 460 }}
        >
          <div style={{ position: 'relative', flex: 1 }}>
            <Search size={16} style={{ position: 'absolute', left: 12, top: 14, color: 'var(--on-surface-muted)' }} />
            <input
              className="input"
              style={{ paddingLeft: 36 }}
              placeholder="Search name, Tamil name, city, phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button className="btn btn-secondary" type="submit">Search</button>
        </form>
      </div>

      {customers.map((c) => (
        <div key={c.id} className="col-4 card card-interactive" onClick={() => openDetail(c.id)}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{c.full_name}</div>
              {c.tamil_name && (
                <div className="muted tamil-text" style={{ fontSize: 13 }}>{c.tamil_name}</div>
              )}
            </div>
            <span className={`badge ${c.kyc_verified ? 'badge-paid' : 'badge-warning'}`}>
              {c.kyc_verified ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />}
              {c.kyc_verified ? 'KYC Verified' : 'Pending KYC'}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 14, fontSize: 12, color: 'var(--on-surface-muted)', marginBottom: 14 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <Phone size={12} /> {c.phone}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <MapPin size={12} /> {c.city}
            </span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 12, borderTop: '1px solid var(--border)' }}>
            <div>
              <div className="split-label">Principal Out.</div>
              <div className="tabular" style={{ fontWeight: 700, color: 'var(--primary)' }}>
                {formatINR(c.principal_outstanding)}
              </div>
            </div>
            <div>
              <div className="split-label">Interest Out.</div>
              <div className="tabular" style={{ fontWeight: 700, color: 'var(--warning)' }}>
                {formatINR(c.interest_outstanding)}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="split-label">Trust Score</div>
              <div className="tabular" style={{ fontWeight: 700, color: c.trust_score >= 80 ? 'var(--success)' : 'var(--warning)' }}>
                {c.trust_score}/100
              </div>
            </div>
          </div>
        </div>
      ))}

      {/* Add Customer Modal */}
      {showAdd && (
        <div className="modal-backdrop" onClick={() => setShowAdd(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>{t.actions.addCustomer}</h2>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowAdd(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="grid-12" style={{ gap: 12 }}>
                <div className="col-6 form-group">
                  <label className="form-label">Full Name (English) *</label>
                  <input className="input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label tamil-text">பெயர் (Tamil Name)</label>
                  <input className="input tamil-text" value={form.tamil_name} onChange={(e) => setForm({ ...form, tamil_name: e.target.value })} />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label">Phone Number *</label>
                  <input className="input" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label">WhatsApp Number</label>
                  <input className="input" value={form.whatsapp_number} onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })} placeholder="Same as phone if blank" />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label">City</label>
                  <input className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label">Preferred Language</label>
                  <select className="select" value={form.preferred_language} onChange={(e) => setForm({ ...form, preferred_language: e.target.value })}>
                    <option value="ta">Tamil (தமிழ்)</option>
                    <option value="en">English</option>
                    <option value="bilingual">Bilingual (EN + TA)</option>
                  </select>
                </div>
                <div className="col-6 form-group">
                  <label className="form-label">KYC Type</label>
                  <select className="select" value={form.kyc_type} onChange={(e) => setForm({ ...form, kyc_type: e.target.value })}>
                    <option value="Aadhaar">Aadhaar</option>
                    <option value="PAN">PAN</option>
                    <option value="Voter ID">Voter ID</option>
                  </select>
                </div>
                <div className="col-6 form-group">
                  <label className="form-label">KYC Number</label>
                  <input className="input" value={form.kyc_number} onChange={(e) => setForm({ ...form, kyc_number: e.target.value })} />
                </div>
                <div className="col-12 form-group">
                  <label className="form-label">Address</label>
                  <input className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Customer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer 360 Ledger Modal */}
      {detail && (
        <div className="modal-backdrop" onClick={() => setDetail(null)}>
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 20 }}>{detail.customer.full_name}</h2>
                <div className="muted tamil-text" style={{ fontSize: 13 }}>
                  {detail.customer.tamil_name} • {detail.customer.customer_code} • {detail.customer.phone}
                </div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => setDetail(null)}><X size={16} /></button>
            </div>

            <h3 style={{ fontSize: 15, margin: '12px 0 8px' }}>Loans ({detail.loans.length})</h3>
            <div className="table-wrap" style={{ marginBottom: 18 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Loan #</th>
                    <th>Principal</th>
                    <th>Principal Paid</th>
                    <th>Interest Paid</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.loans.map((l) => (
                    <tr key={l.id}>
                      <td style={{ fontWeight: 600 }}>{l.loan_number}</td>
                      <td className="tabular">{formatINR(l.principal_amount)}</td>
                      <td className="tabular">{formatINR(l.principal_paid)}</td>
                      <td className="tabular">{formatINR(l.interest_paid)}</td>
                      <td><span className={`badge badge-${l.status}`}>{l.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h3 style={{ fontSize: 15, margin: '12px 0 8px' }}>Communication History ({detail.communications.length})</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {detail.communications.map((cm) => (
                <div key={cm.id} style={{ padding: 10, borderRadius: 'var(--radius)', background: 'var(--surface-subtle)', fontSize: 13 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, marginBottom: 4 }}>
                    <span>{cm.channel} ({cm.outcome})</span>
                    <span className="muted" style={{ fontSize: 11 }}>{String(cm.created_at).slice(0, 10)}</span>
                  </div>
                  <div className="tamil-text">{cm.message_text}</div>
                </div>
              ))}
              {detail.communications.length === 0 && <div className="muted" style={{ fontSize: 13 }}>No communications logged yet.</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
