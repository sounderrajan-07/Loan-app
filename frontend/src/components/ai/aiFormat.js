/**
 * Shared formatting and sanitization helpers for all FinancePro AI UI surfaces.
 * Ensures consistent 2-decimal INR currency formatting (e.g. ₹1,323.70) and
 * zero accidental raw markdown (**, *, ###, backticks, | pipes, inline "- **").
 */

export function formatINR(value) {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return '₹0.00';
  return '₹' + num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function cleanAiText(raw, { preserveNewlines = true } = {}) {
  if (raw === null || raw === undefined) return '';
  let text = String(raw).replace(/\r\n/g, '\n').trim();
  if (!text) return '';

  // Remove markdown table separator lines like |---|---|
  text = text.replace(/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/gm, '');

  // Break inline bullet artifacts into readable lines
  text = text.replace(/:\s+[-•*]\s+(?=\*\*|[A-Za-z0-9₹])/g, ':\n');
  text = text.replace(/\s+[-•*]\s+(?=\*\*)/g, '\n');

  // Remove heading prefixes (### Heading -> Heading)
  text = text.replace(/^\s*#{1,6}\s+/gm, '');

  // Strip leading bullet markers (- , * , • ) so no raw "- " appears
  text = text.replace(/^\s*[-•*]\s+/gm, '');

  // Strip paired emphasis/code markers and stray asterisks/backticks
  text = text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/\*{1,3}/g, '')
    .replace(/`+/g, '');

  // Replace table / inline pipes with clean comma separators
  text = text
    .replace(/^\s*\|\s*/gm, '')
    .replace(/\s*\|\s*$/gm, '')
    .replace(/\s*\|\s*/g, ', ');

  // Normalize single-decimal Rupee amounts (e.g. ₹1,323.7 -> ₹1,323.70)
  text = text.replace(/(₹[\d,]+\.\d)(?!\d)/g, '$10');

  if (preserveNewlines) {
    text = text
      .split('\n')
      .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } else {
    text = text.replace(/\s*\n+\s*/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
  }

  return text;
}
