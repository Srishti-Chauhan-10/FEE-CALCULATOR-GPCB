/**
 * Zero-dependency client-side PDF generator for GPCB Consent Fee Summary.
 * Produces a clean single-page A4 PDF using standard PDF Type1 Helvetica fonts.
 */

import { FALLBACK_THEME, hexToPdfColor, mixHex } from './theme.js';

function toPdfAscii(text) {
  return String(text ?? '')
    .replaceAll('₹', 'Rs. ')
    .replaceAll('×', 'x')
    .replaceAll('≤', '<=')
    .replaceAll('≥', '>=')
    .replaceAll('•', '-')
    .replaceAll('—', '-')
    .replace(/[^\x20-\x7E]/g, '');
}

function escapePdfText(text) {
  return toPdfAscii(text)
    .replaceAll('\\', '\\\\')
    .replaceAll('(', '\\(')
    .replaceAll(')', '\\)');
}

function formatPdfCurrency(amount) {
  const rounded = Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
  const hasDecimals = Math.abs(rounded % 1) > 0;
  const formattedNumber = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rounded);
  return `Rs. ${formattedNumber}`;
}

function drawText(commands, { x, y, text, font = 'F1', size = 10, color = '0.094 0.133 0.114' }) {
  commands.push(`${color} rg`);
  commands.push(`BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${escapePdfText(text)}) Tj ET`);
}

function drawRect(commands, { x, y, w, h, fillColor, strokeColor, lineWidth = 1 }) {
  if (fillColor) {
    commands.push(`${fillColor} rg`);
  }
  if (strokeColor) {
    commands.push(`${strokeColor} RG ${lineWidth} w`);
  }
  const op = fillColor && strokeColor ? 'B' : fillColor ? 'f' : 'S';
  commands.push(`${x} ${y} ${w} ${h} re ${op}`);
}

function drawLine(commands, { x1, y1, x2, y2, color = '0.867 0.914 0.882', width = 0.8 }) {
  commands.push(`${color} RG ${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
}

/**
 * Generates raw PDF bytes (Uint8Array) for a calculated consent fee result.
 * @param {object} result - The `result` object returned by `/api/calculate-fee`
 * @returns {Uint8Array}
 */
export function buildSummaryPdfBytes(result, theme = FALLBACK_THEME) {
  const { inputs, slab, breakup, summary } = result;
  // Sector colours as PDF "r g b" strings
  const C = {
    deep: hexToPdfColor(theme.deep),
    primary: hexToPdfColor(theme.primary),
    accent: hexToPdfColor(theme.accent),
    tint: hexToPdfColor(theme.tint),
    band: hexToPdfColor(mixHex(theme.accent, '#ffffff', 0.7)),
    light: hexToPdfColor(mixHex(theme.secondary, '#ffffff', 0.35)),
    secondary: hexToPdfColor(theme.secondary),
  };
  const commands = [];
  const pageW = 595;
  const margin = 42;
  const contentW = pageW - margin * 2;

  // Header Banner
  drawRect(commands, {
    x: margin,
    y: 742,
    w: contentW,
    h: 64,
    fillColor: C.deep,
  });
  drawText(commands, {
    x: margin + 18,
    y: 781,
    text: 'GPCB MINI CONSENT FEE CALCULATOR',
    font: 'F2',
    size: 14,
    color: '1 1 1',
  });
  drawText(commands, {
    x: margin + 18,
    y: 760,
    text: 'Gujarat Pollution Control Board - Environmental Compliance Fee Summary',
    font: 'F1',
    size: 9.5,
    color: C.light,
  });

  const generatedDate = new Date().toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  drawText(commands, {
    x: margin + 350,
    y: 781,
    text: `Date: ${generatedDate}`,
    font: 'F1',
    size: 8.5,
    color: C.light,
  });

  // Section 1: Application Summary
  let y = 714;
  drawText(commands, {
    x: margin,
    y,
    text: 'APPLICATION & CONSENT PARAMETERS',
    font: 'F2',
    size: 10.5,
    color: C.deep,
  });
  y -= 8;
  drawLine(commands, { x1: margin, y1: y, x2: pageW - margin, y2: y, color: C.primary, width: 1.2 });

  const summaryRows = [
    ['Type of Activity', inputs.activityType],
    ['Consent Type', `${inputs.consentTypeLabel} (${inputs.consentTypeCode})`],
    ...(inputs.sector === 'mining'
      ? [
          ['Mineral', `${inputs.mineralLabel} (MF ${inputs.mineralFactor.toFixed(2)})`],
          ['Leasehold Area', `${inputs.areaLabel} (AF ${inputs.areaFactor.toFixed(2)})`],
          ['Consented Capacity (CC)', inputs.capacityLabel],
          ['Type of Mining', `${inputs.miningTypeLabel} (TMF ${inputs.miningTypeFactor.toFixed(2)})`],
        ]
      : [
          inputs.sector === 'coffee'
            ? ['Type of Pulping', `${inputs.pulpingTypeLabel} (PF ${inputs.pulpingFactor.toFixed(2)})`]
            : inputs.sector === 'aquaculture'
              ? ['Leasehold Area', `${inputs.areaLabel} (${slab.label})`]
              : ['Rating of D.G. Set', `${inputs.dgRatingKva} KVA (${slab.label})`],
        ]),
    ['Annual Consent Fee (CF)', formatPdfCurrency(breakup.annualConsentFee)],
    ...(inputs.yearsApplicable
      ? [['Number of Years Applied For', inputs.yearsLabel]]
      : []),
    ['Consent Required Under', inputs.selectedActsLabel],
    ['Calculation Formula', summary.consentCalculationText],
    ...(summary.annualFeeFormulaText ? [['Annual CF Formula', summary.annualFeeFormulaText]] : []),
  ];

  y -= 20;
  summaryRows.forEach(([label, value], index) => {
    if (index % 2 === 0) {
      drawRect(commands, {
        x: margin,
        y: y - 6,
        w: contentW,
        h: 22,
        fillColor: C.band,
      });
    }
    drawText(commands, {
      x: margin + 10,
      y,
      text: label,
      font: 'F2',
      size: 9.5,
      color: '0.29 0.361 0.325',
    });
    drawText(commands, {
      x: margin + 185,
      y,
      text: value,
      font: 'F1',
      size: 9.5,
      color: '0.094 0.133 0.114',
    });
    y -= 23;
  });

  // Section 2: Fee Breakup Table
  y -= 16;
  drawText(commands, {
    x: margin,
    y,
    text: 'FEE BREAKUP',
    font: 'F2',
    size: 10.5,
    color: C.deep,
  });
  y -= 8;
  drawLine(commands, { x1: margin, y1: y, x2: pageW - margin, y2: y, color: C.primary, width: 1.2 });

  // Table Header
  y -= 22;
  drawRect(commands, {
    x: margin,
    y: y - 6,
    w: contentW,
    h: 23,
    fillColor: C.accent,
  });
  drawText(commands, {
    x: margin + 10,
    y,
    text: 'FEE COMPONENT',
    font: 'F2',
    size: 9,
    color: C.deep,
  });
  drawText(commands, {
    x: margin + 375,
    y,
    text: 'AMOUNT (INR)',
    font: 'F2',
    size: 9,
    color: C.deep,
  });

  const breakupRows = [
    ['Annual Consent Fee (CF)', formatPdfCurrency(breakup.annualConsentFee)],
    ...(breakup.pulpingTypeLabel ? [['Type of Pulping', breakup.pulpingTypeLabel]] : []),
    ['Consent Type', breakup.consentTypeLabel],
  ];
  if (breakup.waterActSelected) {
    breakupRows.push(['Water Act Fee', formatPdfCurrency(breakup.waterActFee)]);
  }
  if (breakup.airActSelected) {
    breakupRows.push(['Air Act Fee', formatPdfCurrency(breakup.airActFee)]);
  }

  y -= 24;
  breakupRows.forEach(([comp, amt]) => {
    drawText(commands, {
      x: margin + 10,
      y,
      text: comp,
      font: 'F1',
      size: 9.5,
      color: '0.094 0.133 0.114',
    });
    drawText(commands, {
      x: margin + 375,
      y,
      text: amt,
      font: 'F2',
      size: 9.5,
      color: '0.094 0.133 0.114',
    });
    drawLine(commands, { x1: margin, y1: y - 7, x2: pageW - margin, y2: y - 7 });
    y -= 23;
  });

  // Subtotal Row
  drawRect(commands, {
    x: margin,
    y: y - 7,
    w: contentW,
    h: 25,
    fillColor: C.tint,
    strokeColor: C.primary,
    lineWidth: 1,
  });
  drawText(commands, {
    x: margin + 10,
    y,
    text: 'Subtotal',
    font: 'F2',
    size: 10.5,
    color: C.deep,
  });
  drawText(commands, {
    x: margin + 375,
    y,
    text: formatPdfCurrency(breakup.subtotal),
    font: 'F2',
    size: 10.5,
    color: C.deep,
  });

  // State Discount & Minimum Fee rows
  const discountRows = [
    ...(summary.minimumCpcbApplied && summary.minCpcbFee ? [['Minimum CPCB Fee (Applied)', formatPdfCurrency(summary.minCpcbFee)]] : []),
    ['State Discount', summary.stateDiscountLabel],
    ['Discounted Amount', formatPdfCurrency(summary.discountAmount)],
    ...(summary.minimumGpcbApplied && summary.minGpcbFee ? [['Minimum GPCB Fee (Applied)', formatPdfCurrency(summary.minGpcbFee)]] : []),
    ['Amount After State Discount (GPCB Fees)', formatPdfCurrency(summary.finalPayableFee)],
  ];
  y -= 26;
  discountRows.forEach(([comp, amt]) => {
    drawText(commands, { x: margin + 10, y, text: comp, font: 'F1', size: 9.5, color: '0.094 0.133 0.114' });
    drawText(commands, { x: margin + 375, y, text: amt, font: 'F2', size: 9.5, color: '0.094 0.133 0.114' });
    drawLine(commands, { x1: margin, y1: y - 7, x2: pageW - margin, y2: y - 7 });
    y -= 23;
  });

  // Final Payable Banner
  y -= 62;
  drawRect(commands, {
    x: margin,
    y,
    w: contentW,
    h: 72,
    fillColor: C.deep,
  });
  drawText(commands, {
    x: margin + 16,
    y: y + 56,
    text: 'FINAL PAYABLE CONSENT FEES AFTER STATE DISCOUNT',
    font: 'F2',
    size: 9.5,
    color: C.secondary,
  });
  // Wrap the formula so it never runs under the amount on the right (max ~70 chars / line)
  const formulaLines = [];
  let currentLine = '';
  String(summary.finalExplanation).split(' ').forEach((word) => {
    if (currentLine && `${currentLine} ${word}`.length > 62) {
      formulaLines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = currentLine ? `${currentLine} ${word}` : word;
    }
  });
  if (currentLine) formulaLines.push(currentLine);
  formulaLines.slice(0, 4).forEach((line, i) => {
    drawText(commands, {
      x: margin + 16,
      y: y + 38 - i * 10,
      text: line,
      font: 'F1',
      size: 8.5,
      color: '1 1 1',
    });
  });
  drawText(commands, {
    x: margin + 375,
    y: y + 30,
    text: formatPdfCurrency(summary.finalPayableFee),
    font: 'F2',
    size: 15,
    color: '1 1 1',
  });

  // Footer Disclaimer
  drawLine(commands, { x1: margin, y1: 68, x2: pageW - margin, y2: 68 });
  drawText(commands, {
    x: margin,
    y: 52,
    text: 'Environmental Compliance | GPCB Fee Estimation Tool',
    font: 'F2',
    size: 8.5,
    color: C.deep,
  });
  drawText(commands, {
    x: margin,
    y: 38,
    text: 'This calculator provides an estimated fee based on the supplied calculation rules. Final fees are subject to official GPCB verification.',
    font: 'F1',
    size: 8,
    color: '0.424 0.494 0.455',
  });

  const streamContent = commands.join('\n');
  const encoder = new TextEncoder();
  const streamByteLen = encoder.encode(streamContent).length;

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(pdf).length);
    pdf += obj;
  }

  const xrefOffset = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return encoder.encode(pdf);
}

/**
 * Triggers a direct browser download of the Consent Fee Summary PDF.
 * @param {object} result
 */
export function triggerSummaryDownload(result, theme) {
  const pdfBytes = buildSummaryPdfBytes(result, theme);
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);

  const consentCode = result?.inputs?.consentTypeCode || 'Consent';
  const rating = result?.inputs?.dgRatingKva || 'DG';
  const sizeTag =
    result?.inputs?.sector === 'mining'
      ? `Mining-${result.inputs.mineralId}`
      : result?.inputs?.sector === 'coffee'
      ? `Coffee-${result.inputs.pulpingTypeId}`
      : result?.inputs?.sector === 'aquaculture'
        ? `Aqua-${result.inputs.leaseholdAreaHectares}ha`
        : `${rating}KVA`;
  const filename = `GPCB-${consentCode}-${sizeTag}-Fee-Summary.pdf`;

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
