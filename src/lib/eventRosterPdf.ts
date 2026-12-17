import { CamperItem } from '../types';

// ═══════════════════════════════════════════════════════════════
// Event-wide roster PDF (dependency-free, same look as the per-church PDF)
// ═══════════════════════════════════════════════════════════════
type PdfRgb = [number, number, number];

const PDF_W = 612;
const PDF_H = 792;
const PDF_M = 40;
const PDF_ROW_H = 18;
const PDF_BOTTOM = 56;

// Helvetica + WinAnsi only: keep Latin-1 (ñ, é, …), swap fancy punctuation, '?' for the rest
const pdfSafe = (input: unknown): string => {
  const map: Record<string, string> = {
    '\u2018': "'",
    '\u2019': "'",
    '\u201C': '"',
    '\u201D': '"',
    '\u2013': '-',
    '\u2014': '-',
    '\u2026': '...',
    '\u00A0': ' '
  };
  let out = '';
  for (const ch of Array.from(String(input ?? ''))) {
    const code = ch.codePointAt(0) as number;
    if (map[ch] !== undefined) out += map[ch];
    else if (code >= 32 && code <= 126) out += ch;
    else if (code >= 160 && code <= 255) out += ch;
    else if (code === 9 || code === 10 || code === 13) out += ' ';
    else out += '?';
  }
  return out;
};

const pdfEsc = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

const pdfTitleCase = (s: string) =>
  s.replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

const pdfCharW = (size: number, bold: boolean) => size * (bold ? 0.56 : 0.52);

const pdfFit = (s: string, size: number, maxW: number, bold = false) => {
  const cw = pdfCharW(size, bold);
  if (s.length * cw <= maxW) return s;
  return s.slice(0, Math.max(1, Math.floor(maxW / cw) - 3)) + '...';
};

export interface RosterPdfChurch {
  name: string;
  eventName?: string;
  code: string;
  status: string;
  batches: number;
  campers: CamperItem[];
}

export const buildEventRosterPdf = (opts: {
  eventTitle: string;
  filtered: boolean;
  churches: RosterPdfChurch[];
}): Uint8Array => {
  const INK: PdfRgb = [0.06, 0.09, 0.16];
  const MUTED: PdfRgb = [0.39, 0.45, 0.55];
  const BODY: PdfRgb = [0.2, 0.25, 0.33];
  const AMBER: PdfRgb = [0.71, 0.33, 0.04];
  const LINE: PdfRgb = [0.88, 0.9, 0.93];
  const WHITE: PdfRgb = [1, 1, 1];

  const X_NUM = 46;
  const X_NAME = 72;
  const X_AGE = 340;
  const X_GENDER = 392;
  const X_LEVEL = 462;

  const pages: string[][] = [];
  let ops: string[] = [];
  let y = 0;

  const col = (c: PdfRgb) => c.map(n => n.toFixed(2)).join(' ');
  const text = (
    x: number,
    yy: number,
    s: string,
    size: number,
    bold: boolean,
    color: PdfRgb
  ) =>
    ops.push(
      `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${col(color)} rg 1 0 0 1 ${x.toFixed(2)} ${yy.toFixed(2)} Tm (${pdfEsc(pdfSafe(s))}) Tj ET`
    );
  const fillRect = (x: number, yy: number, w: number, h: number, color: PdfRgb) =>
    ops.push(`${col(color)} rg ${x.toFixed(2)} ${yy.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  const hline = (x1: number, x2: number, yy: number, w: number, color: PdfRgb) =>
    ops.push(`${w} w ${col(color)} RG ${x1.toFixed(2)} ${yy.toFixed(2)} m ${x2.toFixed(2)} ${yy.toFixed(2)} l S`);

  const newPage = () => {
    ops = [];
    pages.push(ops);
    y = PDF_H - PDF_M;
  };

  const tableHeader = () => {
    fillRect(PDF_M, y - 20, PDF_W - 2 * PDF_M, 20, INK);
    const ty = y - 13;
    text(X_NUM, ty, '#', 7.5, true, WHITE);
    text(X_NAME, ty, 'NAME', 7.5, true, WHITE);
    text(X_AGE, ty, 'AGE', 7.5, true, WHITE);
    text(X_GENDER, ty, 'GENDER', 7.5, true, WHITE);
    text(X_LEVEL, ty, 'LEVEL', 7.5, true, WHITE);
    y -= 20;
  };

  const row = (n: number, c: CamperItem) => {
    const ty = y - 12;
    text(X_NUM, ty, String(n), 8, false, MUTED);
    text(X_NAME, ty, pdfFit(c.fullName || 'Unnamed', 9, 260, true), 9, true, INK);
    text(X_AGE, ty, String(c.age ?? ''), 9, false, BODY);
    text(X_GENDER, ty, pdfTitleCase(String(c.gender ?? '')), 9, false, BODY);
    text(X_LEVEL, ty, pdfFit(pdfTitleCase(String(c.gradeLevel ?? '')), 9, 105), 9, false, BODY);
    hline(PDF_M, PDF_W - PDF_M, y - PDF_ROW_H, 0.4, LINE);
    y -= PDF_ROW_H;
  };

  // ── Cover block ──
  const total = opts.churches.reduce((acc, c) => acc + c.campers.length, 0);
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  newPage();
  y -= 9;
  text(PDF_M, y, opts.eventTitle.toUpperCase(), 8.5, true, AMBER);
  y -= 20;
  text(PDF_M, y, 'Camper Roster - All Churches', 16, true, INK);
  y -= 15;
  text(
    PDF_M,
    y,
    `${opts.churches.length} churches   |   ${total} campers   |   Exported: ${stamp}${opts.filtered ? '   |   Filtered view' : ''}`,
    9,
    false,
    MUTED
  );
  y -= 9;
  hline(PDF_M, PDF_W - PDF_M, y, 1.5, INK);
  y -= 24;

  // ── One section per church ──
  opts.churches.forEach(ch => {
    if (y - (36 + 20 + PDF_ROW_H * 3) < PDF_BOTTOM) newPage();

    text(PDF_M, y - 12, pdfFit(ch.name, 13, PDF_W - 2 * PDF_M, true), 13, true, INK);
    const meta = [
      ch.eventName ? `Event: ${ch.eventName}` : '',
      ch.code ? `Code: ${ch.code}` : '',
      ch.status ? `Status: ${pdfTitleCase(ch.status)}` : '',
      `Batches: ${ch.batches}`,
      `Campers: ${ch.campers.length}`
    ]
      .filter(Boolean)
      .join('   |   ');
    text(PDF_M, y - 26, meta, 8.5, false, MUTED);
    y -= 36;

    if (ch.campers.length === 0) {
      text(PDF_M, y - 10, 'No campers listed.', 9, false, MUTED);
      y -= 30;
      return;
    }

    tableHeader();
    ch.campers.forEach((c, i) => {
      if (y - PDF_ROW_H < PDF_BOTTOM) {
        newPage();
        text(PDF_M, y - 8, `${ch.name} (continued)`, 8.5, true, MUTED);
        y -= 16;
        tableHeader();
      }
      row(i + 1, c);
    });
    y -= 22;
  });

  // ── Footer on every page ──
  pages.forEach((p, i) => {
    ops = p;
    hline(PDF_M, PDF_W - PDF_M, 46, 0.5, LINE);
    text(PDF_M, 32, pdfFit(opts.eventTitle, 8, 380), 8, false, MUTED);
    const label = `Page ${i + 1} of ${pages.length}`;
    text(PDF_W - PDF_M - label.length * pdfCharW(8, false), 32, label, 8, false, MUTED);
  });

  // ── Assemble the PDF file ──
  const objs: string[] = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  pages.forEach((p, i) => {
    const pid = 5 + i * 2;
    const cid = pid + 1;
    const stream = p.join('\n');
    objs[pid] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_W} ${PDF_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cid} 0 R >>`;
    objs[cid] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < objs.length; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objs[id]}\nendobj\n`;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objs.length; id++) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
};

export const downloadPdfBytes = (bytes: Uint8Array, filename: string) => {
  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: 'application/pdf' })
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};