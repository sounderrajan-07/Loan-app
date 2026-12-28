import React, { useState } from 'react';
import { FpDialog } from './ui/fp-dialog';
import { ArrowLeft, AlertTriangle } from './icons';
import { translations } from '../i18n/translations';

export default function ReasonModal({
  lang = 'en',
  title,
  subtitle,
  description,
  confirmLabel,
  confirmTone = 'btn-danger',
  busy = false,
  error = '',
  onClose,
  onConfirm,
}) {
  const t = translations[lang] || translations.en;
  const presets = t.modals.reason.presets;
  const otherPreset = presets[presets.length - 1];
  const [reason, setReason] = useState('');
  const trimmed = reason.trim();
  const isValid = trimmed.length >= 5;

  function handleSubmit(e) {
    e.preventDefault();
    if (!isValid || busy) return;
    onConfirm(trimmed);
  }

  return (
    <FpDialog
      open
      onOpenChange={(open) => { if (!open && !busy) { onClose(); } }}
      className="modal modal-confirm"
      overlayClassName="modal-backdrop modal-backdrop-confirm"
      style={{ maxWidth: 460 }}
    >
      
        <div className="modal-header" style={{ justifyContent: 'flex-start', gap: 12 }}>
          <button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => { if (!busy) onClose(); }} disabled={busy} aria-label="Back">
            <ArrowLeft size={16} />
          </button>
          <div>
            <h2 className="modal-title tamil-text">{title}</h2>
            {subtitle && <div className="modal-subtitle">{subtitle}</div>}
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          {description && (
            <p className="text-sm muted tamil-text mb-3">
              {description}
            </p>
          )}

          {error && (
            <div className="alert alert-danger mb-3" role="alert">
              <AlertTriangle size={16} />
              <span>{error}</span>
            </div>
          )}

          <div className="row row-wrap" style={{ gap: 8, marginBottom: 10 }}>
            {presets.map((preset) => (
              <button
                key={preset}
                type="button"
                className="chip"
                style={{
                  cursor: 'pointer',
                  border: reason === preset ? '1px solid var(--primary)' : '1px solid var(--border)',
                }}
                onClick={() => setReason(preset === otherPreset ? '' : preset)}
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="form-group" style={{ marginBottom: 14 }}>
            <label className="form-label tamil-text" htmlFor="reason-modal-input">
              {t.modals.reason.label}
            </label>
            <input
              id="reason-modal-input"
              className="input"
              required
              minLength={5}
              placeholder={t.modals.reason.placeholder}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
              {t.payments.cancel}
            </button>
            <button type="submit" className={`btn ${confirmTone}`} disabled={!isValid || busy}>
              {confirmLabel}
            </button>
          </div>
        </form>
      
    </FpDialog>
  );
}
