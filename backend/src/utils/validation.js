/**
 * Shared input validation helpers for API query parameters and request bodies.
 * These helpers only validate client input; they never mutate business state.
 */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const POSITIVE_INT_RE = /^[1-9]\d*$/;

export const SUPPORTED_PAYMENT_MODES = ['cash', 'upi', 'neft', 'imps', 'cheque', 'bank', 'rtgs'];
export const REPORT_MODE_FILTERS = ['all', ...SUPPORTED_PAYMENT_MODES];
export const MAX_AMOUNT = 1000000000000; // 1 trillion
export const MAX_DB_INT = 2147483647;

export function isValidIsoDateString(value) {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Validate a date query parameter.
 * Returns { value: string|null } when absent, or { error } when invalid.
 */
export function validateDateQuery(raw, field, { required = false } = {}) {
  if (raw === undefined) {
    if (required) return { error: `${field} is required` };
    return { value: null };
  }
  if (typeof raw !== 'string') return { error: `${field} must be a single date string` };
  const trimmed = raw.trim();
  if (trimmed === '') return { error: `${field} cannot be empty` };
  if (!isValidIsoDateString(trimmed)) {
    return { error: `${field} must be a valid date in YYYY-MM-DD format` };
  }
  return { value: trimmed };
}

/**
 * Validate an optional positive integer identifier (query string or body value).
 */
export function validatePositiveInt(raw, field, { required = false, max = MAX_DB_INT } = {}) {
  if (raw === undefined || raw === null) {
    if (required) return { error: `${field} is required` };
    if (raw === null) return { error: `${field} cannot be null` };
    return { value: null };
  }
  let str;
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw)) return { error: `${field} must be a positive integer` };
    str = String(raw);
  } else if (typeof raw === 'string') {
    str = raw.trim();
    if (str === '') return { error: `${field} cannot be empty` };
  } else {
    return { error: `${field} must be a positive integer` };
  }
  if (!POSITIVE_INT_RE.test(str)) return { error: `${field} must be a positive integer` };
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num > max) {
    return { error: `${field} is out of range` };
  }
  return { value: num };
}

export function validateDateRange(fromDate, toDate) {
  if (fromDate && toDate && fromDate > toDate) {
    return { error: 'from_date must be on or before to_date', field: 'from_date' };
  }
  return null;
}

/**
 * Validate a payment/report mode filter (case-insensitive, preserving existing tolerance).
 */
export function validateModeQuery(raw, allowedModes = REPORT_MODE_FILTERS) {
  if (raw === undefined) return { value: null };
  if (typeof raw !== 'string') return { error: 'mode must be a single string value' };
  const trimmed = raw.trim();
  if (trimmed === '') return { error: 'mode cannot be empty' };
  const norm = trimmed.toLowerCase();
  if (!allowedModes.includes(norm)) {
    return { error: `Unsupported mode. Allowed values: ${allowedModes.join(', ')}` };
  }
  return { value: norm };
}

/**
 * Validate payment mode supplied in a payment creation body.
 */
export function validatePaymentMode(raw, { required = false } = {}) {
  if (raw === undefined) {
    if (required) return { error: 'payment_mode is required' };
    return { value: 'UPI' };
  }
  if (typeof raw !== 'string') return { error: 'payment_mode must be a string' };
  const trimmed = raw.trim();
  if (trimmed === '') return { error: 'payment_mode cannot be empty' };
  if (!SUPPORTED_PAYMENT_MODES.includes(trimmed.toLowerCase())) {
    return { error: `Unsupported payment_mode. Allowed values: ${SUPPORTED_PAYMENT_MODES.join(', ')}` };
  }
  return { value: trimmed };
}

/**
 * Validate a positive monetary amount with at most 2 decimal places.
 */
export function validatePaymentAmount(raw, field = 'amount') {
  if (raw === undefined || raw === null) return { error: `${field} is required` };
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed === '') return { error: `${field} cannot be empty` };
    if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
      return { error: `${field} must be a valid number` };
    }
    raw = trimmed;
  } else if (typeof raw !== 'number') {
    return { error: `${field} must be a valid number` };
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) return { error: `${field} must be a finite number` };
  if (num <= 0) return { error: `${field} must be greater than zero` };
  if (num > MAX_AMOUNT) return { error: `${field} exceeds the maximum allowed value` };
  if (Math.abs(num * 100 - Math.round(num * 100)) > 1e-6) {
    return { error: `${field} supports at most 2 decimal places` };
  }
  return { value: Math.round(num * 100) / 100 };
}

/**
 * Validate optional payment_date / handover_date fields (ISO YYYY-MM-DD).
 */
export function validateBodyDate(raw, field, { required = false } = {}) {
  if (raw === undefined) {
    if (required) return { error: `${field} is required` };
    return { value: null };
  }
  if (typeof raw !== 'string') return { error: `${field} must be a date string in YYYY-MM-DD format` };
  const trimmed = raw.trim();
  if (!isValidIsoDateString(trimmed)) {
    return { error: `${field} must be a valid date in YYYY-MM-DD format` };
  }
  return { value: trimmed };
}

/**
 * Reject unexpected query parameters for endpoints with a strict filter contract.
 */
export function validateQueryKeys(query, allowedKeys) {
  const errors = {};
  for (const key of Object.keys(query || {})) {
    if (!allowedKeys.includes(key)) {
      errors[key] = 'Unsupported query parameter';
    }
  }
  return Object.keys(errors).length ? errors : null;
}

export function sendValidationError(res, errors, message = 'Invalid request parameters') {
  return res.status(400).json({ success: false, error: message, errors });
}
