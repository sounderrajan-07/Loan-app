import React, { useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import { apiFetch } from '../api/client';
import { translations, trText } from '../i18n/translations';

const INITIAL_FORM = {
  full_name: '',
  tamil_name: '',
  phone: '',
  whatsapp_number: '',
  city: 'Chennai',
  address: '',
  kyc_type: 'Aadhaar',
  kyc_number: '',
  preferred_language: 'ta',
  notes: '',
};

function normalizeIndianPhone(raw) {
  let digits = String(raw || '').trim().replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

function validateCustomerName(raw) {
  const trimmed = String(raw || '').trim().replace(/\s+/g, ' ');
  if (trimmed.length < 3) return null;
  if (!/^[A-Za-z][A-Za-z\s.]{2,}$/.test(trimmed)) return null;
  return trimmed;
}

export default function AddCustomerModal({ lang, onClose, onCreated }) {
  const t = translations[lang];
  const [form, setForm] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const validName = validateCustomerName(form.full_name);
    if (!validName) {
      setError(
        trText(lang, 'ui.full_name_must_be_at_least_3_characters_letters')
      );
      return;
    }

    const normalizedPhone = normalizeIndianPhone(form.phone);
    if (!normalizedPhone) {
      setError(
        trText(lang, 'ui.enter_a_valid_10_digit_indian_mobile_number_star')
      );
      return;
    }

    let normalizedWhatsapp = '';
    if (form.whatsapp_number && form.whatsapp_number.trim() !== '') {
      normalizedWhatsapp = normalizeIndianPhone(form.whatsapp_number);
      if (!normalizedWhatsapp) {
        setError(
          trText(lang, 'ui.enter_a_valid_10_digit_indian_whatsapp_number_st')
        );
        return;
      }
    }

    setSaving(true);
    try {
      await apiFetch('/customers', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          full_name: validName,
          tamil_name: form.tamil_name.trim(),
          phone: normalizedPhone,
          whatsapp_number: normalizedWhatsapp || normalizedPhone,
        }),
      });
      onCreated?.();
      onClose();
    } catch (err) {
      setError(err.message || (trText(lang, 'ui.failed_to_save_customer')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">
              <UserPlus size={20} style={{ color: 'var(--primary)', verticalAlign: '-4px', marginRight: 6 }} />
              {t.actions.addCustomer}
            </h2>
          </div>
          <button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={onClose} aria-label={trText(lang, 'ui.close')}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          {error && (
            <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
              <span>{error}</span>
            </div>
          )}
          <div className="grid-12" style={{ gap: 12 }}>
            <div className="col-6 form-group">
              <label className="form-label" htmlFor="ac-full-name">{trText(lang, 'ui.full_name_english')}</label>
              <input
                id="ac-full-name"
                className="input"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              />
            </div>
            <div className="col-6 form-group">
              <label className="form-label tamil-text" htmlFor="ac-tamil-name">{trText(lang, 'ui.name_tamil_english')}</label>
              <input
                id="ac-tamil-name"
                className="input tamil-text"
                value={form.tamil_name}
                onChange={(e) => setForm({ ...form, tamil_name: e.target.value })}
              />
            </div>
            <div className="col-6 form-group">
              <label className="form-label" htmlFor="ac-phone">{trText(lang, 'ui.phone_number')}</label>
              <input
                id="ac-phone"
                className="input"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div className="col-6 form-group">
              <label className="form-label" htmlFor="ac-whatsapp">{trText(lang, 'ui.whatsapp_number')}</label>
              <input
                id="ac-whatsapp"
                className="input"
                value={form.whatsapp_number}
                onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })}
                placeholder={trText(lang, 'ui.same_as_phone_if_blank')}
              />
            </div>
            <div className="col-6 form-group">
              <label className="form-label" htmlFor="ac-city">{trText(lang, 'ui.city')}</label>
              <input
                id="ac-city"
                className="input"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              />
            </div>
            <div className="col-6 form-group">
              <label className="form-label" htmlFor="ac-pref-lang">{trText(lang, 'ui.preferred_language')}</label>
              <select
                id="ac-pref-lang"
                className="select"
                value={form.preferred_language}
                onChange={(e) => setForm({ ...form, preferred_language: e.target.value })}
              >
                <option value="ta">{trText(lang, 'ui.pref_lang_tamil')}</option>
                <option value="en">{trText(lang, 'ui.pref_lang_english')}</option>
                <option value="bilingual">{trText(lang, 'ui.pref_lang_bilingual')}</option>
              </select>
            </div>
            <div className="col-6 form-group">
              <label className="form-label" htmlFor="ac-kyc-type">{trText(lang, 'ui.kyc_type')}</label>
              <select
                id="ac-kyc-type"
                className="select"
                value={form.kyc_type}
                onChange={(e) => setForm({ ...form, kyc_type: e.target.value })}
              >
                <option value="Aadhaar">{trText(lang, 'ui.kyc_document_aadhaar')}</option>
                <option value="PAN">{trText(lang, 'ui.kyc_document_pan')}</option>
                <option value="Voter ID">{trText(lang, 'ui.kyc_document_voter')}</option>
              </select>
            </div>
            <div className="col-6 form-group">
              <label className="form-label" htmlFor="ac-kyc-number">{trText(lang, 'ui.kyc_number')}</label>
              <input
                id="ac-kyc-number"
                className="input"
                value={form.kyc_number}
                onChange={(e) => setForm({ ...form, kyc_number: e.target.value })}
              />
            </div>
            <div className="col-12 form-group">
              <label className="form-label" htmlFor="ac-address">{trText(lang, 'ui.address')}</label>
              <input
                id="ac-address"
                className="input"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
              {trText(lang, 'ui.cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? (trText(lang, 'ui.saving')) : trText(lang, 'ui.save_customer')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
