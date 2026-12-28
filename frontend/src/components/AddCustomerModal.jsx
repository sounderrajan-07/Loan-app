import React, { useState } from 'react';
import { FpDialog } from './ui/fp-dialog';
import { UserPlus, ArrowLeft } from './icons';
import { apiFetch } from '../api/client';
import { translations, trText } from '../i18n/translations';
import OcrUploadButton from './ai/OcrUploadButton';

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
  const [duplicates, setDuplicates] = useState([]);
  const [confirmedDuplicate, setConfirmedDuplicate] = useState(false);

  async function checkDuplicatePhone(rawPhone) {
    const normalized = normalizeIndianPhone(rawPhone);
    if (!normalized) {
      setDuplicates([]);
      setConfirmedDuplicate(false);
      return [];
    }
    try {
      const res = await apiFetch(`/customers/check-duplicate?phone=${encodeURIComponent(normalized)}`);
      const list = Array.isArray(res?.duplicates) ? res.duplicates : [];
      setDuplicates(list);
      return list;
    } catch {
      return [];
    }
  }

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
      if (!confirmedDuplicate) {
        const found = await checkDuplicatePhone(normalizedPhone);
        if (found.length > 0) {
          setSaving(false);
          return;
        }
      }

      const created = await apiFetch('/customers', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          full_name: validName,
          tamil_name: form.tamil_name.trim(),
          phone: normalizedPhone,
          whatsapp_number: normalizedWhatsapp || normalizedPhone,
        }),
      });
      if (created?.duplicate_warning && !confirmedDuplicate) {
        setDuplicates([created.duplicate_warning]);
      }
      onCreated?.(created);
      onClose();
    } catch (err) {
      setError(err.message || (trText(lang, 'ui.failed_to_save_customer')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <FpDialog open onOpenChange={(open) => { if (!open && !saving) { onClose(); } }} className="modal modal-lg">
      
        <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
          <button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => { if (!saving) onClose(); }} disabled={saving} aria-label={trText(lang, 'ui.back')}>
            <ArrowLeft size={16} aria-hidden="true" />
          </button>
          <div>
            <h2 className="modal-title">
              <UserPlus size={20} style={{ color: 'var(--primary)' }} />
              {t.actions.addCustomer}
            </h2>
          </div>
        </div>
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 12 }}>
            <OcrUploadButton
              docType="kyc"
              lang={lang}
              onExtracted={(draft) => {
                setForm((prev) => ({
                  ...prev,
                  full_name: draft.fullName || prev.full_name,
                  kyc_type: draft.kycType || prev.kyc_type,
                  kyc_number: draft.kycNumber || prev.kyc_number,
                  address: draft.address || prev.address,
                  city: draft.city || prev.city,
                  phone: draft.phone || prev.phone,
                }));
              }}
            />
          </div>
          {error && (
            <div className="alert alert-danger mb-3" role="alert">
              <span>{error}</span>
            </div>
          )}
          {duplicates.length > 0 && (
            <div className="alert alert-warning mb-3 flex-col gap-[6px]" role="alert">
              <strong>
                {lang === 'ta'
                  ? 'இந்த மொபைல் எண்ணுடன் ஏற்கனவே வாடிக்கையாளர் உள்ளார்:'
                  : 'Possible duplicate customer found with this phone number:'}
              </strong>
              <ul style={{ margin: '0 0 0 18px', padding: 0, fontSize: 13 }}>
                {duplicates.slice(0, 3).map((d) => (
                  <li key={d.id || d.customer_code}>
                    {d.full_name} ({d.customer_code || d.phone})
                  </li>
                ))}
              </ul>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer', marginTop: 2 }}>
                <input
                  type="checkbox"
                  checked={confirmedDuplicate}
                  onChange={(e) => setConfirmedDuplicate(e.target.checked)}
                />
                <span>
                  {lang === 'ta'
                    ? 'இது நகல் என்பதை அறிந்தும் தொடர விரும்புகிறேன்'
                    : 'I understand this may be a duplicate and want to save anyway'}
                </span>
              </label>
            </div>
          )}
          <div className="grid-12 gap-3">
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
                onChange={(e) => {
                  setForm({ ...form, phone: e.target.value });
                  if (duplicates.length > 0) setDuplicates([]);
                  if (confirmedDuplicate) setConfirmedDuplicate(false);
                }}
                onBlur={(e) => checkDuplicatePhone(e.target.value)}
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
      
    </FpDialog>
  );
}
