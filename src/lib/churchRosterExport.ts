export interface ChurchRosterExportRow {
  fullName: string;
  age: string;
  gender: string;
  gradeLevel: string;
}

export interface ChurchRosterExportOptions {
  churchName: string;
  eventTitle?: string;
  churchCode?: string;
  campers: ChurchRosterExportRow[];
}

const GRADE_LABEL: Record<string, string> = {
  elementary: 'Elementary',
  'junior high': 'Junior High',
  'senior high': 'Senior High',
  college: 'College',
  working: 'Working / Professional'
};

export const formatGradeLevel = (raw: string | undefined): string => {
  const clean = (raw || '').trim();
  if (!clean) return '—';
  const mapped = GRADE_LABEL[clean.toLowerCase()];
  if (mapped) return mapped;
  return clean.replace(/\b\w/g, c => c.toUpperCase());
};

export const formatGender = (raw: string | undefined): string => {
  const clean = (raw || '').trim().toLowerCase();
  if (!clean) return '—';
  if (clean === 'm' || clean === 'male') return 'Male';
  if (clean === 'f' || clean === 'female') return 'Female';
  return clean.replace(/\b\w/g, c => c.toUpperCase());
};

const sanitizeFilename = (value: string): string => {
  const cleaned = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'church-roster';
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatTimestamp = (): string => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
};

// ═══════════════════════════════════════════════════════════════
// 1. PRINT (Clean vector HTML table via hidden iframe)
// ═══════════════════════════════════════════════════════════════

export const printChurchRoster = (options: ChurchRosterExportOptions): void => {
  if (!options.campers || options.campers.length === 0) {
    alert('There are no campers in this church roster to print.');
    return;
  }

  const church = options.churchName.trim() || 'Church Delegation';
  const eventTitle = options.eventTitle?.trim() || 'Event Registration';
  const churchCode = options.churchCode?.trim() || '';
  const printedAt = formatTimestamp();

  const rowsHtml = options.campers
    .map((camper, idx) => {
      const name = escapeHtml((camper.fullName || '—').trim() || '—');
      const age = escapeHtml((camper.age || '—').trim() || '—');
      const gender = escapeHtml(formatGender(camper.gender));
      const level = escapeHtml(formatGradeLevel(camper.gradeLevel));

      return `
        <tr>
          <td class="col-num">${idx + 1}</td>
          <td class="col-name">${name}</td>
          <td class="col-age">${age}</td>
          <td class="col-gender">${gender}</td>
          <td class="col-level">${level}</td>
        </tr>
      `;
    })
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(church)} - Camper Roster</title>
  <style>
    @page {
      size: letter portrait;
      margin: 14mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .header {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 10px;
      margin-bottom: 14px;
    }
    .event-title {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #b45309;
      margin: 0 0 4px 0;
    }
    .church-name {
      font-size: 20px;
      font-weight: 800;
      margin: 0 0 6px 0;
      color: #0f172a;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      font-size: 11px;
      color: #475569;
    }
    .meta strong {
      color: #0f172a;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    thead {
      display: table-header-group;
    }
    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    th {
      background: #0f172a;
      color: #ffffff;
      text-align: left;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      padding: 8px 10px;
      border: 1px solid #0f172a;
    }
    td {
      padding: 7px 10px;
      border: 1px solid #cbd5e1;
      vertical-align: top;
    }
    tbody tr:nth-child(even) {
      background: #f8fafc;
    }
    .col-num {
      width: 38px;
      text-align: center;
      color: #64748b;
      font-variant-numeric: tabular-nums;
    }
    .col-name {
      font-weight: 600;
      color: #0f172a;
    }
    .col-age, th.col-age {
      width: 56px;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .col-gender, th.col-gender {
      width: 84px;
      text-align: center;
    }
    .col-level {
      width: 150px;
    }
  </style>
</head>
<body>
  <div class="header">
    <p class="event-title">${escapeHtml(eventTitle)}</p>
    <h1 class="church-name">${escapeHtml(church)}</h1>
    <div class="meta">
      ${churchCode ? `<span>Code: <strong>${escapeHtml(churchCode)}</strong></span>` : ''}
      <span>Total Campers: <strong>${options.campers.length}</strong></span>
      <span>Printed: <strong>${escapeHtml(printedAt)}</strong></span>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th class="col-num">#</th>
        <th>Name</th>
        <th class="col-age">Age</th>
        <th class="col-gender">Gender</th>
        <th>Level</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentWindow?.document;
  if (!iframeDoc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    alert('Unable to open print preview in this browser.');
    return;
  }

  const prevTitle = document.title;
  document.title = `${church} - Camper Roster`;

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.title = prevTitle;
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(cleanup, 1500);
    }
  };

  window.setTimeout(triggerPrint, 120);
};

// ═══════════════════════════════════════════════════════════════
// 2. DOWNLOAD PDF (Self-contained multi-page PDF 1.4 generator)
// ═══════════════════════════════════════════════════════════════

// Map Unicode code points outside ASCII 0x20..0x7E to WinAnsi byte codes
const UNICODE_TO_WINANSI: Record<number, number> = {
  0x20ac: 0x80, // €
  0x201a: 0x82, // ‚
  0x0192: 0x83, // ƒ
  0x201e: 0x84, // „
  0x2026: 0x85, // …
  0x2020: 0x86, // †
  0x2021: 0x87, // ‡
  0x02c6: 0x88, // ˆ
  0x2030: 0x89, // ‰
  0x0160: 0x8a, // Š
  0x2039: 0x8b, // ‹
  0x0152: 0x8c, // Œ
  0x017d: 0x8e, // Ž
  0x2018: 0x91, // ‘
  0x2019: 0x92, // ’
  0x201c: 0x93, // “
  0x201d: 0x94, // ”
  0x2022: 0x95, // •
  0x2013: 0x96, // –
  0x2014: 0x97, // —
  0x02dc: 0x98, // ˜
  0x2122: 0x99, // ™
  0x0161: 0x9a, // š
  0x203a: 0x9b, // ›
  0x0153: 0x9c, // œ
  0x017e: 0x9e, // ž
  0x0178: 0x9f  // Ÿ
};

const toWinAnsiBytes = (text: string): number[] => {
  const bytes: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 32;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) {
      bytes.push(code);
    } else if (UNICODE_TO_WINANSI[code] !== undefined) {
      bytes.push(UNICODE_TO_WINANSI[code]);
    } else {
      // Fall back to ASCII decomposition if accented, otherwise '?'
      const decomposed = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
      const fallbackCode = decomposed.codePointAt(0);
      if (fallbackCode && fallbackCode >= 0x20 && fallbackCode <= 0x7e) {
        bytes.push(fallbackCode);
      } else {
        bytes.push(0x3f); // '?'
      }
    }
  }
  return bytes;
};

const pdfLiteral = (text: string): string => {
  const bytes = toWinAnsiBytes(text);
  let out = '(';
  for (const b of bytes) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) {
      out += '\\' + String.fromCharCode(b);
    } else if (b >= 0x20 && b <= 0x7e) {
      out += String.fromCharCode(b);
    } else {
      out += '\\' + b.toString(8).padStart(3, '0');
    }
  }
  out += ')';
  return out;
};

const asciiBytes = (str: string): Uint8Array => {
  const arr = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    arr[i] = str.charCodeAt(i) & 0xff;
  }
  return arr;
};

// Approximate character width factor for Helvetica at `fontSize`
const estimateTextWidth = (text: string, fontSize: number, bold = false): number => {
  let units = 0;
  for (const ch of text) {
    if ('ilIj.,:;\'!| '.includes(ch)) units += 0.28;
    else if ('ftJr1()-/'.includes(ch)) units += 0.36;
    else if ('mwMW@%'.includes(ch)) units += 0.84;
    else if (ch >= 'A' && ch <= 'Z') units += 0.66;
    else units += 0.54;
  }
  return units * fontSize * (bold ? 1.05 : 1.0);
};

const wrapText = (
  text: string,
  maxWidth: number,
  fontSize: number,
  bold = false
): string[] => {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return ['—'];

  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  const pushWord = (word: string) => {
    // Hard-break single oversized tokens
    if (estimateTextWidth(word, fontSize, bold) <= maxWidth) {
      lines.push(word);
      return;
    }
    let slice = '';
    for (const ch of word) {
      if (estimateTextWidth(slice + ch, fontSize, bold) > maxWidth && slice) {
        lines.push(slice);
        slice = ch;
      } else {
        slice += ch;
      }
    }
    if (slice) lines.push(slice);
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (estimateTextWidth(candidate, fontSize, bold) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (estimateTextWidth(word, fontSize, bold) <= maxWidth) {
        current = word;
      } else {
        pushWord(word);
        current = '';
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['—'];
};

export const buildChurchRosterPdfBytes = (
  options: ChurchRosterExportOptions
): Uint8Array<ArrayBuffer> => {
  const pageWidth = 612;
  const pageHeight = 792;
  const marginX = 40;
  const topY = 752;
  const bottomY = 52;
  const tableWidth = pageWidth - marginX * 2; // 532 pt

  // Columns: #, Name, Age, Gender, Level (total = 532)
  const cols = [
    { key: 'num', label: '#', width: 34, align: 'center' as const },
    { key: 'name', label: 'NAME', width: 220, align: 'left' as const },
    { key: 'age', label: 'AGE', width: 50, align: 'center' as const },
    { key: 'gender', label: 'GENDER', width: 84, align: 'center' as const },
    { key: 'level', label: 'LEVEL', width: 144, align: 'left' as const }
  ];

  const colX: number[] = [];
  let cx = marginX;
  for (const col of cols) {
    colX.push(cx);
    cx += col.width;
  }

  const church = options.churchName.trim() || 'Church Delegation';
  const eventTitle = (options.eventTitle?.trim() || 'Event Registration').toUpperCase();
  const churchCode = options.churchCode?.trim() || '';
  const exportedAt = formatTimestamp();

  const pageStreams: string[] = [];
  let cmds: string[] = [];
  let y = topY;

  const drawText = (
    x: number,
    baselineY: number,
    text: string,
    font: 'F1' | 'F2',
    size: number,
    rgb: [number, number, number]
  ) => {
    cmds.push(
      `BT /${font} ${size} Tf ${rgb[0]} ${rgb[1]} ${rgb[2]} rg 1 0 0 1 ${x.toFixed(
        2
      )} ${baselineY.toFixed(2)} Tm ${pdfLiteral(text)} Tj ET`
    );
  };

  const drawRect = (
    x: number,
    rectBottomY: number,
    w: number,
    h: number,
    fillRgb?: [number, number, number],
    strokeRgb?: [number, number, number],
    lineWidth = 0.6
  ) => {
    if (fillRgb && strokeRgb) {
      cmds.push(
        `${lineWidth} w ${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg ${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG ${x.toFixed(
          2
        )} ${rectBottomY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re B`
      );
    } else if (fillRgb) {
      cmds.push(
        `${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg ${x.toFixed(2)} ${rectBottomY.toFixed(
          2
        )} ${w.toFixed(2)} ${h.toFixed(2)} re f`
      );
    } else if (strokeRgb) {
      cmds.push(
        `${lineWidth} w ${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG ${x.toFixed(
          2
        )} ${rectBottomY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`
      );
    }
  };

  const drawLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    rgb: [number, number, number],
    lineWidth = 0.6
  ) => {
    cmds.push(
      `${lineWidth} w ${rgb[0]} ${rgb[1]} ${rgb[2]} RG ${x1.toFixed(2)} ${y1.toFixed(
        2
      )} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`
    );
  };

  const drawTableHeader = () => {
    const headerH = 22;
    const rectBottom = y - headerH;
    drawRect(marginX, rectBottom, tableWidth, headerH, [0.06, 0.09, 0.16], [0.06, 0.09, 0.16], 0.8);

    cols.forEach((col, i) => {
      const textW = estimateTextWidth(col.label, 8.5, true);
      const tx =
        col.align === 'center'
          ? colX[i] + (col.width - textW) / 2
          : colX[i] + 7;
      drawText(tx, y - 14.5, col.label, 'F2', 8.5, [1, 1, 1]);
    });

    y -= headerH;
  };

  const startPage = (isFirst: boolean) => {
    if (cmds.length > 0) {
      pageStreams.push(cmds.join('\n'));
    }
    cmds = [];
    y = topY;

    if (isFirst) {
      drawText(marginX, y - 9, eventTitle, 'F2', 8.5, [0.71, 0.33, 0.04]);
      y -= 18;

      const titleLines = wrapText(church, tableWidth, 16, true);
      for (const line of titleLines) {
        drawText(marginX, y - 13, line, 'F2', 16, [0.06, 0.09, 0.16]);
        y -= 20;
      }

      const metaParts = [
        churchCode ? `Code: ${churchCode}` : null,
        `Total Campers: ${options.campers.length}`,
        `Exported: ${exportedAt}`
      ].filter(Boolean);
      drawText(marginX, y - 8, metaParts.join('   |   '), 'F1', 9, [0.39, 0.45, 0.55]);
      y -= 16;

      drawLine(marginX, y, marginX + tableWidth, y, [0.06, 0.09, 0.16], 1.5);
      y -= 12;
    } else {
      drawText(marginX, y - 9, `${church} — Camper Roster (cont.)`, 'F2', 9.5, [0.39, 0.45, 0.55]);
      y -= 18;
    }

    drawTableHeader();
  };

  startPage(true);

  options.campers.forEach((camper, index) => {
    const numStr = String(index + 1);
    const nameLines = wrapText((camper.fullName || '—').trim() || '—', cols[1].width - 14, 9.5, true);
    const ageStr = (camper.age || '—').trim() || '—';
    const genderStr = formatGender(camper.gender);
    const levelLines = wrapText(formatGradeLevel(camper.gradeLevel), cols[4].width - 14, 9, false);

    const lineCount = Math.max(nameLines.length, levelLines.length, 1);
    const rowHeight = Math.max(21, lineCount * 12 + 8);

    if (y - rowHeight < bottomY) {
      startPage(false);
    }

    const rowBottom = y - rowHeight;
    const fill: [number, number, number] | undefined =
      index % 2 === 1 ? [0.97, 0.98, 0.99] : undefined;
    drawRect(marginX, rowBottom, tableWidth, rowHeight, fill, [0.8, 0.84, 0.88], 0.5);

    // Vertical column dividers
    for (let i = 1; i < colX.length; i++) {
      drawLine(colX[i], y, colX[i], rowBottom, [0.85, 0.88, 0.92], 0.45);
    }

    // # (centered)
    const numW = estimateTextWidth(numStr, 9, false);
    drawText(colX[0] + (cols[0].width - numW) / 2, y - 13.5, numStr, 'F1', 9, [0.4, 0.45, 0.55]);

    // Name (wrapped)
    nameLines.forEach((line, li) => {
      drawText(colX[1] + 7, y - 13.5 - li * 12, line, 'F2', 9.5, [0.06, 0.09, 0.16]);
    });

    // Age (centered)
    const ageW = estimateTextWidth(ageStr, 9, false);
    drawText(colX[2] + (cols[2].width - ageW) / 2, y - 13.5, ageStr, 'F1', 9, [0.2, 0.25, 0.33]);

    // Gender (centered)
    const genderW = estimateTextWidth(genderStr, 9, false);
    drawText(
      colX[3] + (cols[3].width - genderW) / 2,
      y - 13.5,
      genderStr,
      'F1',
      9,
      [0.2, 0.25, 0.33]
    );

    // Level (wrapped)
    levelLines.forEach((line, li) => {
      drawText(colX[4] + 7, y - 13.5 - li * 12, line, 'F1', 9, [0.2, 0.25, 0.33]);
    });

    y = rowBottom;
  });

  if (cmds.length > 0) {
    pageStreams.push(cmds.join('\n'));
  }

  // Add page footer to every page now that totalPages is known
  const totalPages = pageStreams.length;
  const finalizedStreams = pageStreams.map((streamBody, idx) => {
    const pageLabel = `Page ${idx + 1} of ${totalPages}`;
    const pageW = estimateTextWidth(pageLabel, 8, false);
    const footer = [
      `0.45 w 0.85 0.88 0.92 RG ${marginX} 38 m ${marginX + tableWidth} 38 l S`,
      `BT /F1 8 Tf 0.45 0.50 0.58 rg 1 0 0 1 ${marginX} 26 Tm ${pdfLiteral(church)} Tj ET`,
      `BT /F1 8 Tf 0.45 0.50 0.58 rg 1 0 0 1 ${(marginX + tableWidth - pageW).toFixed(
        2
      )} 26 Tm ${pdfLiteral(pageLabel)} Tj ET`
    ].join('\n');
    return `${streamBody}\n${footer}\n`;
  });

  // Assemble PDF 1.4 objects with exact byte offsets
  const objects: string[] = [];
  // 1: Catalog
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  const firstPageObjId = 5;
  const pageObjIds: number[] = [];
  for (let i = 0; i < totalPages; i++) {
    pageObjIds.push(firstPageObjId + i * 2);
  }

  // 2: Pages
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map(id => `${id} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`
  );
  // 3: Helvetica Regular
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n'
  );
  // 4: Helvetica Bold
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n'
  );

  // 5+: Page & Content stream pairs
  finalizedStreams.forEach((streamStr, i) => {
    const pageId = firstPageObjId + i * 2;
    const contentId = pageId + 1;
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${streamStr.length} >>\nstream\n${streamStr}endstream\nendobj\n`
    );
  });

  const chunks: Uint8Array[] = [];
  const header = asciiBytes('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  chunks.push(header);
  let offset = header.length;

  const offsets: number[] = [0];
  for (const objStr of objects) {
    offsets.push(offset);
    const bytes = asciiBytes(objStr);
    chunks.push(bytes);
    offset += bytes.length;
  }

  const xrefStart = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(asciiBytes(xref));

  const totalBytes = chunks.reduce((sum, c) => sum + c.length, 0);
  const pdf = new Uint8Array(new ArrayBuffer(totalBytes));
  let pos = 0;
  for (const chunk of chunks) {
    pdf.set(chunk, pos);
    pos += chunk.length;
  }
  return pdf;
};

export const downloadChurchRosterPdf = (options: ChurchRosterExportOptions): void => {
  if (!options.campers || options.campers.length === 0) {
    alert('There are no campers in this church roster to download.');
    return;
  }

  const pdfBytes = buildChurchRosterPdfBytes(options);
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `${sanitizeFilename(options.churchName)}-camper-roster.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};
