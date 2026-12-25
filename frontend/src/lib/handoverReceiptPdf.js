import { jsPDF } from 'jspdf';

function hasTamilChars(str) {
  return /[\u0B80-\u0BFF]/.test(String(str || ''));
}

function formatAmountRs(val) {
  if (val === null || val === undefined || val === '') return '—';
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val);
  return `Rs. ${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDateTime(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function downloadHandoverReceiptPdf({ request, customerName }) {
  if (!request?.id) {
    throw new Error('Request details are required to generate receipt PDF');
  }

  const { INTER_REGULAR_B64, NOTO_TAMIL_REGULAR_B64 } = await import('../assets/fonts/receiptFonts.js');

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.addFileToVFS('Inter-Regular.ttf', INTER_REGULAR_B64);
  doc.addFont('Inter-Regular.ttf', 'Inter', 'normal');
  doc.addFileToVFS('NotoSansTamil-Regular.ttf', NOTO_TAMIL_REGULAR_B64);
  doc.addFont('NotoSansTamil-Regular.ttf', 'NotoSansTamil', 'normal');

  const pageWidth = 210;
  const margin = 18;
  let y = 22;

  const setTextFont = (text, size = 10) => {
    doc.setFontSize(size);
    doc.setFont(hasTamilChars(text) ? 'NotoSansTamil' : 'Inter', 'normal');
  };

  doc.setDrawColor(0, 79, 203);
  doc.setLineWidth(0.8);
  doc.line(margin, y, pageWidth - margin, y);
  y += 9;

  doc.setTextColor(0, 79, 203);
  setTextFont('FinancePro', 16);
  doc.text('FinancePro', margin, y);

  doc.setTextColor(15, 23, 42);
  setTextFont('Disbursement Handover Receipt', 13);
  doc.text('Disbursement Handover Receipt', pageWidth - margin, y, { align: 'right' });
  y += 10;

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageWidth - margin, y);
  y += 10;

  const statusText =
    request.handover_status === 'confirmed'
      ? `Confirmed by Customer (${formatDateTime(request.customer_confirmed_at)})`
      : 'Pending Customer Confirmation';

  const rows = [
    ['Lender Name', request.lender_name || '—'],
    ['Customer Name', customerName || request.full_name || '—'],
    ['Request #', `#${request.id}`],
    ['Loan Type', `${request.loan_type || '—'} (${request.tenure_months || '—'} months)`],
    ['Requested Amount', formatAmountRs(request.requested_amount)],
    ['Actual Disbursed Amount', formatAmountRs(request.disbursed_amount)],
    ['Disbursement Mode', request.disbursement_mode ? String(request.disbursement_mode).toUpperCase() : '—'],
    ['UTR / Reference', request.utr_ref || '—'],
    ['Handover Note', request.handover_note || '—'],
    ['Disbursed Date / Time', formatDateTime(request.disbursed_at)],
    ['Confirmation Status', statusText],
  ];

  for (const [label, value] of rows) {
    doc.setTextColor(100, 116, 139);
    setTextFont(label, 9.5);
    doc.text(label, margin, y);

    doc.setTextColor(15, 23, 42);
    const strVal = String(value || '—');
    setTextFont(strVal, 10);
    const wrapped = doc.splitTextToSize(strVal, pageWidth - margin * 2 - 58);
    doc.text(wrapped, margin + 58, y);
    y += Math.max(8, wrapped.length * 5.5 + 2.5);
  }

  y += 4;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  doc.setTextColor(100, 116, 139);
  setTextFont('Generated electronically by FinancePro Customer Portal.', 8.5);
  doc.text('Generated electronically by FinancePro Customer Portal.', margin, y);

  doc.save(`handover-receipt-${request.id}.pdf`);
}
