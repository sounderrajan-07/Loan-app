import React, { useEffect, useRef, useState } from 'react';
import { cn } from 'cn';
import { Calendar } from '../icons';
import { trText } from '../../i18n/translations';

function isoToDisplay(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return '';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function digitsToDisplay(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function displayToIso(text) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(text || '').trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return null;
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/**
 * Shared date field with explicit dd/mm/yyyy order in every locale.
 * Stores and emits ISO yyyy-mm-dd values so API/filter behavior is unchanged,
 * while the visible input and placeholder always use Indian day-first order.
 */
export function DateField({
  id,
  value = '',
  onChange,
  lang = 'en',
  className = '',
  placeholder = 'dd/mm/yyyy',
  ...props
}) {
  const [text, setText] = useState(() => isoToDisplay(value));
  const nativeRef = useRef(null);

  useEffect(() => {
    setText(isoToDisplay(value));
  }, [value]);

  function commit(nextText = text) {
    const trimmed = String(nextText || '').trim();
    if (!trimmed) {
      if (value) onChange?.('');
      setText('');
      return;
    }
    const iso = displayToIso(trimmed);
    if (iso) {
      if (iso !== value) onChange?.(iso);
      setText(isoToDisplay(iso));
      return;
    }
    setText(isoToDisplay(value));
  }

  function openCalendar() {
    const el = nativeRef.current;
    if (!el) return;
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
        return;
      } catch {
        // fall through to focus/click
      }
    }
    el.focus();
    el.click();
  }

  const pickerLabel = trText(lang, 'ui.open_calendar');

  return (
    <div className={cn('date-field', className)}>
      <input
        id={id}
        type="text"
        autoComplete="off"
        className="input date-field-input"
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(digitsToDisplay(e.target.value))}
        onBlur={() => commit()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
        {...props}
      />
      <button
        type="button"
        className="date-field-btn"
        aria-label={pickerLabel}
        title={pickerLabel}
        onClick={openCalendar}
      >
        <Calendar size={15} />
      </button>
      <input
        ref={nativeRef}
        type="date"
        className="date-field-native"
        tabIndex={-1}
        aria-hidden="true"
        value={value || ''}
        onChange={(e) => {
          const next = e.target.value || '';
          onChange?.(next);
          setText(isoToDisplay(next));
        }}
      />
    </div>
  );
}
