import { jsPDF } from 'jspdf';

const ONES = [
  '', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function twoDigitsToWords(n) {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]}-${ONES[o]}` : TENS[t];
}

function threeDigitsToWords(n) {
  if (n === 0) return '';
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const parts = [];
  if (h > 0) parts.push(`${ONES[h]} hundred`);
  if (rem > 0) parts.push(twoDigitsToWords(rem));
  return parts.join(' ');
}

function integerToIndianWords(num) {
  if (num === 0) return 'zero';
  const parts = [];
  const crore = Math.floor(num / 10000000);
  let rem = num % 10000000;
  if (crore > 0) parts.push(`${integerToIndianWords(crore)} crore`);
  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} lakh`);
  const thousand = Math.floor(rem / 1000);
  rem %= 1000;
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} thousand`);
  if (rem > 0) parts.push(threeDigitsToWords(rem));
  return parts.join(' ');
}

export function amountToIndianWords(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num < 0) return '';
  const totalPaise = Math.round(num * 100);
  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;

  if (rupees === 0 && paise === 0) return 'Zero rupees only';
  const segments = [];
  if (rupees > 0) {
    segments.push(`${integerToIndianWords(rupees)} ${rupees === 1 ? 'rupee' : 'rupees'}`);
  }
  if (paise > 0) {
    segments.push(`${twoDigitsToWords(paise)} ${paise === 1 ? 'paisa' : 'paise'}`);
  }
  const joined = segments.join(' and ');
  return joined.charAt(0).toUpperCase() + joined.slice(1) + ' only';
}

function hasTamilChars(str) {
  return /[\u0B80-\u0BFF]/.test(String(str || ''));
}

function formatINR(val) {
  if (val === null || val === undefined || val === '') return '—';
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val);
  return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDateTime(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  const datePart = d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = d
    .toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
    .toUpperCase();
  return `${datePart}, ${timePart}`;
}

function formatHandoverRef(request) {
  const dateSrc = request.disbursed_at || request.created_at;
  const d = dateSrc ? new Date(dateSrc) : new Date();
  const year = Number.isNaN(d.getTime()) ? new Date().getFullYear() : d.getFullYear();
  const padded = String(request.id).padStart(4, '0');
  return `HR-${year}-${padded}`;
}

function drawCornerFlourish(doc, cx, cy, sx, sy) {
  doc.setDrawColor(184, 134, 11);
  doc.setLineWidth(0.55);
  // Crisp corner bracket arc matching payment receipt SVG corners
  const x0 = cx + sx * 0.6;
  const y0 = cy + sy * 10.0;
  const x1 = cx + sx * 0.6;
  const y1 = cy + sy * 3.8;
  const c1x = cx + sx * 0.6;
  const c1y = cy + sy * 1.9;
  const c2x = cx + sx * 1.9;
  const c2y = cy + sy * 0.6;
  const x2 = cx + sx * 3.8;
  const y2 = cy + sy * 0.6;
  const x3 = cx + sx * 10.0;
  const y3 = cy + sy * 0.6;

  doc.line(x0, y0, x1, y1);
  doc.lines(
    [[c1x - x1, c1y - y1, c2x - x1, c2y - y1, x2 - x1, y2 - y1]],
    x1,
    y1
  );
  doc.line(x2, y2, x3, y3);
  doc.setFillColor(184, 134, 11);
  doc.circle(cx + sx * 3.8, cy + sy * 3.8, 0.85, 'F');
}

export async function buildHandoverReceiptDoc({ request, customerName, lenderName = null }) {
  if (!request?.id) {
    throw new Error('Request details are required to generate receipt PDF');
  }

  const { INTER_REGULAR_B64, NOTO_TAMIL_REGULAR_B64 } = await import('../assets/fonts/receiptFonts.js');

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.addFileToVFS('Inter-Regular.ttf', INTER_REGULAR_B64);
  doc.addFont('Inter-Regular.ttf', 'Inter', 'normal');
  doc.addFileToVFS('NotoSansTamil-Regular.ttf', NOTO_TAMIL_REGULAR_B64);
  doc.addFont('NotoSansTamil-Regular.ttf', 'NotoSansTamil', 'normal');

  const pageW = 210;
  const pageH = 297;
  const left = 15;
  const right = pageW - left;
  const contentW = right - left;

  // Color palette matching FP-2026-0015-1.pdf (Payment Receipt)
  const C = {
    paper: [247, 244, 236],      // #f7f4ec
    cardBg: [241, 243, 234],     // soft warm tint for hero card
    surface: [255, 255, 255],    // crisp card surface
    summaryBg: [236, 234, 226],  // #eceae2
    ink: [34, 40, 49],           // #222831
    slate: [15, 23, 42],         // #0f172a
    muted: [100, 116, 139],      // #64748b
    label: [123, 130, 139],      // #7b828b
    hairline: [226, 232, 240],   // #e2e8f0
    rule: [216, 213, 202],       // #d8d5ca
    rowRule: [236, 234, 223],    // #eceadf
    gold: [184, 134, 11],        // #b8860b
    goldSoft: [219, 198, 136],   // subtle inner gold
    blue: [36, 86, 196],         // #2456c4
    emerald: [29, 122, 69],      // #1d7a45
    emeraldBg: [220, 252, 231],  // #dcfce7
    amber: [180, 83, 9],         // #b45309
    amberBorder: [217, 119, 6],  // #d97706
    amberBg: [254, 243, 199],    // #fef3c7
    monoBg: [236, 234, 226],     // #eceae2
  };

  // Typography helpers (faux bold via fillThenStroke matches Inter 700/800 cleanly)
  const setRgbText = (rgb) => doc.setTextColor(rgb[0], rgb[1], rgb[2]);
  const setRgbDraw = (rgb) => doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
  const setRgbFill = (rgb) => doc.setFillColor(rgb[0], rgb[1], rgb[2]);

  const drawText = (text, x, y, {
    size = 10,
    color = C.ink,
    bold = false,
    boldWeight = 0.022,
    mono = false,
    align = 'left',
    charSpace = 0,
  } = {}) => {
    const str = String(text ?? '');
    doc.setFontSize(size);
    if (mono && !hasTamilChars(str)) {
      doc.setFont('courier', bold ? 'bold' : 'normal');
    } else {
      doc.setFont(hasTamilChars(str) ? 'NotoSansTamil' : 'Inter', 'normal');
    }
    setRgbText(color);
    const opts = { align };
    if (charSpace) opts.charSpace = charSpace;
    if (bold && !(mono && !hasTamilChars(str)) && !hasTamilChars(str)) {
      setRgbDraw(color);
      doc.setLineWidth(size * boldWeight);
      opts.renderingMode = 'fillThenStroke';
    } else {
      opts.renderingMode = 'fill';
    }
    doc.text(str, x, y, opts);
    if (opts.renderingMode === 'fillThenStroke') {
      doc.setLineWidth(0.2);
    }
  };

  const getTextWidth = (text, size = 10, { mono = false, bold = false, charSpace = 0 } = {}) => {
    const str = String(text ?? '');
    doc.setFontSize(size);
    if (mono && !hasTamilChars(str)) {
      doc.setFont('courier', bold ? 'bold' : 'normal');
    } else {
      doc.setFont(hasTamilChars(str) ? 'NotoSansTamil' : 'Inter', 'normal');
    }
    if (charSpace) {
      return doc.getTextWidth(str) + Math.max(0, str.length - 1) * charSpace;
    }
    return doc.getTextWidth(str);
  };

  // --- Background & Gold Certificate Frame ---
  setRgbFill(C.paper);
  doc.rect(0, 0, pageW, pageH, 'F');

  setRgbDraw(C.gold);
  doc.setLineWidth(1.05);
  doc.rect(4.2, 4.2, pageW - 8.4, pageH - 8.4, 'S');

  setRgbDraw(C.goldSoft);
  doc.setLineWidth(0.32);
  doc.rect(6.8, 6.8, pageW - 13.6, pageH - 13.6, 'S');

  drawCornerFlourish(doc, 2.2, 2.2, 1, 1);
  drawCornerFlourish(doc, pageW - 2.2, 2.2, -1, 1);
  drawCornerFlourish(doc, 2.2, pageH - 2.2, 1, -1);
  drawCornerFlourish(doc, pageW - 2.2, pageH - 2.2, -1, -1);

  // --- Derive Receipt Data ---
  const orgName = (lenderName || request.lender_name || 'FinancePro').trim();
  const refCode = formatHandoverRef(request);
  const dateStr = formatDateTime(request.disbursed_at || request.created_at);
  const isConfirmed = request.handover_status === 'confirmed';
  const statusLabel = isConfirmed ? 'Confirmed by Customer' : 'Pending Customer Confirmation';
  const disbursedNum = Number(request.disbursed_amount);
  const requestedNum = Number(request.requested_amount);
  const hasDisbursed = Number.isFinite(disbursedNum) && disbursedNum >= 0;
  const hasRequested = Number.isFinite(requestedNum) && requestedNum >= 0;
  const diffNum = hasDisbursed && hasRequested ? disbursedNum - requestedNum : 0;
  const pctDisbursed = hasRequested && requestedNum > 0 && hasDisbursed
    ? Math.max(0, Math.round((disbursedNum / requestedNum) * 1000) / 10)
    : hasDisbursed ? 100 : 0;
  const barFillRatio = Math.min(1, Math.max(0, pctDisbursed / 100));
  const modeLabel = request.disbursement_mode ? String(request.disbursement_mode).toUpperCase() : '—';
  const words = hasDisbursed ? amountToIndianWords(disbursedNum) : '—';
  const resolvedCustomer = customerName || request.full_name || '—';
  const loanTypeStr = `${request.loan_type || '—'} (${request.tenure_months || '—'} months)`;
  const utrStr = request.utr_ref ? String(request.utr_ref).trim() : '—';
  const noteStr = request.handover_note && String(request.handover_note).trim()
    ? String(request.handover_note).trim()
    : '—';

  // --- Header ---
  let y = 21;
  const maxBrandW = contentW * 0.52;
  doc.setFontSize(17.5);
  doc.setFont(hasTamilChars(orgName) ? 'NotoSansTamil' : 'Inter', 'normal');
  const brandLines = doc.splitTextToSize(orgName, maxBrandW);
  brandLines.slice(0, 2).forEach((line, idx) => {
    drawText(line, left, y + idx * 7.2, { size: 17.5, color: C.ink, bold: true, boldWeight: 0.025 });
  });
  const brandSubY = y + Math.max(1, brandLines.slice(0, 2).length) * 6.8 + 0.2;
  if (request.customer_city || request.customer_area) {
    const loc = [request.customer_area, request.customer_city].filter(Boolean).join(', ');
    drawText(loc, left, brandSubY, { size: 8.5, color: C.muted });
  }

  // Right document block: subtle badge + Ref ID + Date/Time
  const badgeText = 'DISBURSEMENT HANDOVER RECEIPT';
  const badgeFontSize = 6.9;
  const badgeCharSpace = 0.2;
  const badgeTextW = getTextWidth(badgeText, badgeFontSize, { charSpace: badgeCharSpace });
  const badgeW = badgeTextW + 10;
  const badgeH = 5.6;
  setRgbFill([232, 240, 254]);
  setRgbDraw([191, 219, 254]);
  doc.setLineWidth(0.28);
  doc.roundedRect(right - badgeW, y - 5.2, badgeW, badgeH, 1.8, 1.8, 'FD');
  drawText(badgeText, right - badgeW + 5, y - 1.5, {
    size: badgeFontSize,
    color: C.blue,
    bold: true,
    boldWeight: 0.018,
    align: 'left',
    charSpace: badgeCharSpace,
  });

  drawText(`${refCode}  ·  #${request.id}`, right, y + 6.4, {
    size: 13.5,
    color: C.ink,
    bold: true,
    boldWeight: 0.024,
    align: 'right',
  });
  drawText(dateStr, right, y + 11.4, {
    size: 8.8,
    color: C.label,
    align: 'right',
  });

  y = Math.max(brandSubY + 5, y + 15.5);

  // Subtle hairline below header
  setRgbDraw(C.rule);
  doc.setLineWidth(0.32);
  doc.line(left, y, right, y);
  y += 6;

  // --- Prominent Hero Amount Card ---
  const heroH = 34;
  setRgbFill(C.cardBg);
  setRgbDraw(C.rule);
  doc.setLineWidth(0.35);
  doc.roundedRect(left, y, contentW, heroH, 3.6, 3.6, 'FD');

  // Subtle emerald / amber accent stripe inside left edge
  setRgbFill(isConfirmed ? C.emerald : C.amberBorder);
  doc.roundedRect(left, y + 4.5, 1.4, heroH - 9, 0.7, 0.7, 'F');

  const heroLeftX = left + 7.5;
  drawText('ACTUAL DISBURSED AMOUNT', heroLeftX, y + 8.5, {
    size: 7.4,
    color: C.label,
    bold: true,
    boldWeight: 0.02,
    charSpace: 0.35,
  });
  drawText(formatINR(request.disbursed_amount), heroLeftX, y + 20.8, {
    size: 26,
    color: isConfirmed ? C.emerald : C.slate,
    bold: true,
    boldWeight: 0.025,
  });
  doc.setFontSize(9);
  doc.setFont('Inter', 'normal');
  const wordLines = doc.splitTextToSize(words, 96);
  wordLines.slice(0, 2).forEach((wl, idx) => {
    drawText(wl, heroLeftX, y + 27.6 + idx * 4.2, { size: 9, color: C.muted });
  });

  // Right status pill + mode caption
  const pillFontSize = 8;
  const pillTextW = getTextWidth(statusLabel, pillFontSize);
  const pillW = Math.min(76, pillTextW + 13);
  const pillH = 8.4;
  const pillX = right - 7 - pillW;
  const pillY = y + 9.5;

  setRgbFill(isConfirmed ? C.emeraldBg : C.amberBg);
  setRgbDraw(isConfirmed ? C.emerald : C.amberBorder);
  doc.setLineWidth(0.45);
  doc.roundedRect(pillX, pillY, pillW, pillH, 2.4, 2.4, 'FD');

  // Tiny status dot inside pill
  setRgbFill(isConfirmed ? C.emerald : C.amberBorder);
  doc.circle(pillX + 4.6, pillY + pillH / 2, 1.15, 'F');

  drawText(statusLabel, pillX + 8, pillY + 5.2, {
    size: pillFontSize,
    color: isConfirmed ? C.emerald : C.amber,
    bold: true,
    boldWeight: 0.018,
    align: 'left',
  });

  drawText(
    isConfirmed && request.customer_confirmed_at
      ? `Confirmed ${formatDateTime(request.customer_confirmed_at)}`
      : `via ${modeLabel}`,
    right - 7,
    pillY + pillH + 5.4,
    { size: 8.5, color: C.muted, align: 'right' }
  );

  y += heroH + 8;

  // --- Clean 2-Column Metadata Grid ---
  const colGap = 12;
  const colW = (contentW - colGap) / 2;
  const col1X = left;
  const col2X = left + colW + colGap;

  const gridRows = [
    {
      left: { label: 'DISBURSED TO', value: resolvedCustomer, sub: request.phone || null },
      right: { label: 'LOAN TYPE', value: loanTypeStr },
    },
    {
      left: { label: 'DISBURSEMENT MODE', value: modeLabel },
      right: { label: 'UTR / REFERENCE', value: utrStr, mono: true },
    },
    {
      left: { label: 'REQUEST #', value: `#${request.id}` },
      right: { label: 'REQUESTED AMOUNT', value: formatINR(request.requested_amount) },
    },
  ];

  const drawGridCell = (cell, x, topY, maxW) => {
    drawText(cell.label, x, topY, {
      size: 7.2,
      color: C.label,
      bold: true,
      boldWeight: 0.022,
      charSpace: 0.45,
    });

    if (cell.mono && cell.value !== '—') {
      const chipText = cell.value;
      const chipFontSize = 9.2;
      doc.setFont('courier', 'bold');
      doc.setFontSize(chipFontSize);
      const chipLines = doc.splitTextToSize(chipText, maxW - 5);
      const lineStr = chipLines[0] || chipText;
      const chipW = Math.min(maxW, Math.max(24, doc.getTextWidth(lineStr) + 6));
      const chipH = chipLines.length > 1 ? chipLines.length * 4.6 + 3 : 7.2;
      setRgbFill(C.monoBg);
      setRgbDraw(C.hairline);
      doc.setLineWidth(0.28);
      doc.roundedRect(x, topY + 2.2, chipW, chipH, 1.5, 1.5, 'FD');
      chipLines.forEach((cl, idx) => {
        drawText(cl, x + 3, topY + 7 + idx * 4.6, {
          size: chipFontSize,
          color: C.slate,
          bold: true,
          mono: true,
        });
      });
      return topY + 2.2 + chipH;
    }

    doc.setFontSize(10.5);
    doc.setFont(hasTamilChars(cell.value) ? 'NotoSansTamil' : 'Inter', 'normal');
    const lines = doc.splitTextToSize(String(cell.value || '—'), maxW);
    lines.slice(0, 2).forEach((ln, idx) => {
      drawText(ln, x, topY + 6.4 + idx * 5, {
        size: 10.5,
        color: C.ink,
        bold: true,
        boldWeight: 0.022,
      });
    });
    let bottomY = topY + 6.4 + (Math.min(2, lines.length) - 1) * 5;
    if (cell.sub) {
      bottomY += 4.6;
      drawText(cell.sub, x, bottomY, { size: 8.6, color: C.muted });
    }
    return bottomY;
  };

  gridRows.forEach((row, idx) => {
    const b1 = drawGridCell(row.left, col1X, y, colW);
    const b2 = drawGridCell(row.right, col2X, y, colW);
    const rowBottom = Math.max(b1, b2) + 3.8;
    if (idx < gridRows.length - 1) {
      setRgbDraw(C.hairline);
      doc.setLineWidth(0.25);
      doc.line(left, rowBottom, right, rowBottom);
    }
    y = rowBottom + 4.8;
  });

  y += 1.5;

  // --- Highlighted Breakdown Card ("Requested vs Actual Disbursed") ---
  drawText('Disbursement summary', left, y, {
    size: 11.8,
    color: C.ink,
    bold: true,
    boldWeight: 0.024,
  });
  y += 2.8;
  setRgbDraw(C.rule);
  doc.setLineWidth(0.32);
  doc.line(left, y, right, y);
  y += 6.2;

  // Visual progress pill bar + percentage pill
  const pctBadgeText = `${Number.isInteger(pctDisbursed) ? pctDisbursed : pctDisbursed.toFixed(1)}% disbursed`;
  const pctBadgeW = getTextWidth(pctBadgeText, 7.6) + 8;
  drawText('Disbursement ratio', left, y + 3.2, { size: 8.8, color: C.muted, bold: true, boldWeight: 0.014 });

  setRgbFill(isConfirmed ? C.emeraldBg : [232, 240, 254]);
  setRgbDraw(isConfirmed ? C.emerald : C.blue);
  doc.setLineWidth(0.25);
  doc.roundedRect(right - pctBadgeW, y - 0.8, pctBadgeW, 5.4, 2.7, 2.7, 'FD');
  drawText(pctBadgeText, right - pctBadgeW / 2, y + 2.9, {
    size: 7.6,
    color: isConfirmed ? C.emerald : C.blue,
    bold: true,
    boldWeight: 0.018,
    align: 'center',
  });
  y += 6.4;

  const barH = 3.8;
  setRgbFill(C.hairline);
  doc.roundedRect(left, y, contentW, barH, 1.9, 1.9, 'F');
  if (barFillRatio > 0) {
    setRgbFill(isConfirmed ? C.emerald : C.blue);
    doc.roundedRect(left, y, Math.max(barH, contentW * barFillRatio), barH, 1.9, 1.9, 'F');
  }
  y += barH + 7.5;

  // Comparison rows
  const drawCompareRow = (label, value, { valueColor = C.ink, divider = true } = {}) => {
    drawText(label, left, y, { size: 9.6, color: C.muted });
    drawText(value, right, y, { size: 10, color: valueColor, bold: true, boldWeight: 0.02, align: 'right' });
    y += 3.5;
    if (divider) {
      setRgbDraw(C.rowRule);
      doc.setLineWidth(0.25);
      doc.line(left, y, right, y);
    }
    y += 5.5;
  };

  drawCompareRow('Requested Amount', formatINR(request.requested_amount));
  drawCompareRow('Actual Disbursed Amount', formatINR(request.disbursed_amount), {
    valueColor: isConfirmed ? C.emerald : C.slate,
  });
  drawCompareRow(
    diffNum === 0 ? 'Variance (Requested vs Disbursed)' : diffNum < 0 ? 'Shortfall vs Requested' : 'Excess vs Requested',
    formatINR(Math.abs(diffNum)),
    { valueColor: diffNum === 0 ? C.muted : C.amber, divider: false }
  );

  // Total hairline bar matching FP-2026-0015-1.pdf
  setRgbDraw(C.ink);
  doc.setLineWidth(0.5);
  doc.line(left, y - 2.6, right, y - 2.6);
  y += 3.2;

  drawText('Total disbursed', left, y, { size: 11, color: C.ink, bold: true, boldWeight: 0.024 });
  drawText(formatINR(request.disbursed_amount), right, y, {
    size: 11,
    color: C.ink,
    bold: true,
    boldWeight: 0.024,
    align: 'right',
  });
  y += 6.5;

  // Highlighted Handover Note Card
  drawText('HANDOVER NOTE', left, y + 3, {
    size: 7.2,
    color: C.label,
    bold: true,
    boldWeight: 0.02,
    charSpace: 0.35,
  });
  y += 5.2;

  doc.setFontSize(9.6);
  doc.setFont(hasTamilChars(noteStr) ? 'NotoSansTamil' : 'Inter', 'normal');
  const noteLines = doc.splitTextToSize(noteStr, contentW - 12);
  const noteBoxH = Math.max(13.5, noteLines.length * 5 + 8);

  setRgbFill(C.surface);
  setRgbDraw(C.hairline);
  doc.setLineWidth(0.32);
  doc.roundedRect(left, y, contentW, noteBoxH, 2.8, 2.8, 'FD');

  noteLines.forEach((nl, idx) => {
    drawText(nl, left + 6, y + 6.8 + idx * 5, {
      size: 9.6,
      color: noteStr === '—' ? C.muted : C.ink,
    });
  });
  y += noteBoxH + 6.5;

  // Confirmation Summary Strip (matching FP-2026-0015-1.pdf balance card)
  const stripH = 13;
  setRgbFill(C.summaryBg);
  doc.roundedRect(left, y, contentW, stripH, 2.8, 2.8, 'F');
  drawText(
    isConfirmed ? 'Customer confirmation completed' : 'Awaiting customer confirmation in Borrower Portal',
    left + 6,
    y + 7.8,
    { size: 9.2, color: C.muted, bold: true, boldWeight: 0.012 }
  );
  drawText(formatINR(request.disbursed_amount), right - 6, y + 8.1, {
    size: 12.6,
    color: isConfirmed ? C.emerald : C.blue,
    bold: true,
    boldWeight: 0.024,
    align: 'right',
  });

  // --- Footer (matching FP-2026-0015-1.pdf) ---
  const fineY = pageH - 18.5;
  const fineRuleY = fineY - 5.2;
  const signLabelY = fineRuleY - 6;
  const signLineY = signLabelY - 4.2;
  const signW = 54;

  setRgbDraw([154, 160, 168]);
  doc.setLineWidth(0.3);
  doc.line(right - signW, signLineY, right, signLineY);
  drawText('Authorised signatory', right - signW / 2, signLabelY, {
    size: 8.5,
    color: C.label,
    align: 'center',
  });

  setRgbDraw(C.rule);
  doc.setLineWidth(0.3);
  doc.line(left, fineRuleY, right, fineRuleY);

  drawText('Computer-generated disbursement receipt; valid upon customer confirmation.', left, fineY, {
    size: 7.4,
    color: C.label,
  });
  drawText('Powered by Atriowings Technologies', right, fineY, {
    size: 7.4,
    color: C.label,
    align: 'right',
  });

  return doc;
}

export async function downloadHandoverReceiptPdf({ request, customerName, lenderName = null }) {
  const doc = await buildHandoverReceiptDoc({ request, customerName, lenderName });
  doc.save(`handover-receipt-${request.id}.pdf`);
}
