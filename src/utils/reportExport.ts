/**
 * Real .xlsx export + clean A4 print for org reports (محمد 2026-12-26:
 * «يعرف يطبع يعرف يصدر ايكسيل»).
 *
 * The xlsx writer is a small dependency-free OOXML builder: stored
 * (uncompressed) ZIP entries with CRC32, inline strings, numeric
 * cells, bold header style, column widths and right-to-left sheets —
 * opens in Excel/LibreOffice/Google Sheets with Arabic intact.
 */

export interface ReportSheet {
  name: string;
  headers: string[];
  rows: (string | number)[][];
  widths?: number[];
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = -1;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]) & 0xff];
  }
  return (crc ^ -1) >>> 0;
}

function zipStored(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const crc = crc32(file.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint32(14, crc, true);
    local.setUint32(18, file.data.length, true);
    local.setUint32(22, file.data.length, true);
    local.setUint16(26, nameBytes.length, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, file.data);

    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x02014b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 20, true);
    header.setUint16(8, 0x0800, true);
    header.setUint32(16, crc, true);
    header.setUint32(20, file.data.length, true);
    header.setUint32(24, file.data.length, true);
    header.setUint16(28, nameBytes.length, true);
    header.setUint32(42, offset, true);
    central.push(new Uint8Array(header.buffer), nameBytes);
    offset += 30 + nameBytes.length + file.data.length;
  }
  const centralSize = central.reduce((sum, c) => sum + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((sum, c) => sum + c.length, 0));
  let pos = 0;
  for (const chunk of all) { out.set(chunk, pos); pos += chunk.length; }
  return out;
}

const xmlEscape = (value: string) =>
  value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function columnName(index: number): string {
  let name = '';
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function sheetXml(sheet: ReportSheet): string {
  const widths = sheet.widths ?? sheet.headers.map(() => 18);
  const cols = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');
  const renderRow = (cells: (string | number)[], rowIndex: number, header: boolean) =>
    `<row r="${rowIndex + 1}">` +
    cells.map((cell, colIndex) => {
      const ref = `${columnName(colIndex)}${rowIndex + 1}`;
      const style = header ? ' s="1"' : '';
      if (typeof cell === 'number' && Number.isFinite(cell)) {
        return `<c r="${ref}"${style}><v>${cell}</v></c>`;
      }
      return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xmlEscape(String(cell ?? ''))}</t></is></c>`;
    }).join('') +
    '</row>';
  const rows = [
    renderRow(sheet.headers, 0, true),
    ...sheet.rows.map((row, i) => renderRow(row, i + 1, false)),
  ].join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews><cols>${cols}</cols><sheetData>${rows}</sheetData></worksheet>`;
}

/** Build a real multi-sheet .xlsx (bytes) from report sheets. */
export function buildXlsx(sheets: ReportSheet[]): Uint8Array {
  const encoder = new TextEncoder();
  const usedNames = new Set<string>();
  const safeSheets = sheets.map((sheet, i) => {
    let name = (sheet.name || `Sheet${i + 1}`).slice(0, 31).replace(/[\\/?*[\]:]/g, ' ');
    if (usedNames.has(name)) name = `${name.slice(0, 27)} ${i + 1}`;
    usedNames.add(name);
    return { ...sheet, name };
  });
  const contentTypes =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    safeSheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
    '</Types>';
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const workbook =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>` +
    safeSheets.map((sheet, i) => `<sheet name="${xmlEscape(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
    '</sheets></workbook>';
  const workbookRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    safeSheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
    `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF171512"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  return zipStored([
    { name: '[Content_Types].xml', data: encoder.encode(contentTypes) },
    { name: '_rels/.rels', data: encoder.encode(rootRels) },
    { name: 'xl/workbook.xml', data: encoder.encode(workbook) },
    { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRels) },
    { name: 'xl/styles.xml', data: encoder.encode(styles) },
    ...safeSheets.map((sheet, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: encoder.encode(sheetXml(sheet)),
    })),
  ]);
}

export function downloadXlsx(filename: string, sheets: ReportSheet[]): void {
  const bytes = buildXlsx(sheets);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ------------------------------------------------------------- printing

export interface PrintReportInput {
  orgName: string;
  periodLabel: string;
  rangeLabel: string;
  generatedAtLabel: string;
  summary: { label: string; value: string; change?: string }[];
  series: { label: string; orders: number; revenue: number }[];
  seriesTitle: string;
  tables: { title: string; headers: string[]; rows: (string | number)[][] }[];
  emptyNote?: string;
}

const htmlEscape = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Clean A4 print document with the org identity, summary cards, a
 * bar chart of the series and tables. Pure string builder for tests. */
export function buildReportPrintHtml(input: PrintReportInput): string {
  const maxRevenue = Math.max(1, ...input.series.map((p) => p.revenue));
  const bars = input.series
    .map((point) => {
      const height = Math.max(2, Math.round((point.revenue / maxRevenue) * 120));
      return `<div class="bar-wrap"><div class="bar" style="height:${height}px" title="${htmlEscape(point.label)}"></div><span>${htmlEscape(point.label.slice(5))}</span></div>`;
    })
    .join('');
  const summary = input.summary
    .map(
      (item) =>
        `<div class="card"><div class="card-label">${htmlEscape(item.label)}</div><div class="card-value">${htmlEscape(item.value)}</div>${item.change ? `<div class="card-change">${htmlEscape(item.change)}</div>` : ''}</div>`
    )
    .join('');
  const tables = input.tables
    .filter((table) => table.rows.length > 0)
    .map(
      (table) => `<h2>${htmlEscape(table.title)}</h2><table><thead><tr>${table.headers
        .map((h) => `<th>${htmlEscape(h)}</th>`)
        .join('')}</tr></thead><tbody>${table.rows
        .map((row) => `<tr>${row.map((cell) => `<td>${htmlEscape(String(cell))}</td>`).join('')}</tr>`)
        .join('')}</tbody></table>`
    )
    .join('');
  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تقرير ${htmlEscape(input.orgName)}</title>
<style>
@page { size: A4; margin: 14mm; }
body { font-family: "Segoe UI", Tahoma, Arial, sans-serif; color: #171512; margin: 0; }
header { border-bottom: 3px solid #C9A227; padding-bottom: 10px; margin-bottom: 16px; }
h1 { margin: 0; font-size: 22px; }
.sub { color: #666; font-size: 12px; margin-top: 4px; }
.cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
.card { border: 1px solid #E5D9B8; border-radius: 10px; padding: 10px; background: #FAF7F0; }
.card-label { font-size: 11px; color: #8A6508; font-weight: 700; }
.card-value { font-size: 18px; font-weight: 800; margin-top: 2px; }
.card-change { font-size: 11px; color: #555; }
h2 { font-size: 15px; margin: 18px 0 8px; }
.chart { display: flex; align-items: flex-end; gap: 3px; height: 150px; border-bottom: 1px solid #ddd; padding-bottom: 4px; overflow: hidden; }
.bar-wrap { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 3px; min-width: 0; }
.bar { width: 100%; max-width: 26px; background: #C9A227; border-radius: 3px 3px 0 0; }
.bar-wrap span { font-size: 8px; color: #777; white-space: nowrap; }
table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 10px; }
th { background: #171512; color: #fff; padding: 7px; text-align: right; }
td { border-bottom: 1px solid #eee; padding: 6px 7px; }
footer { margin-top: 22px; font-size: 11px; color: #888; border-top: 1px solid #eee; padding-top: 8px; }
</style></head><body>
<header><h1>${htmlEscape(input.orgName)} — تقرير ${htmlEscape(input.periodLabel)}</h1>
<div class="sub">${htmlEscape(input.rangeLabel)} · أُنشئ ${htmlEscape(input.generatedAtLabel)} · مدعوم بموقعي الإلكتروني</div></header>
<div class="cards">${summary}</div>
${input.emptyNote ? `<p>${htmlEscape(input.emptyNote)}</p>` : ''}
<h2>${htmlEscape(input.seriesTitle)}</h2>
<div class="chart">${bars}</div>
${tables}
<footer>الأرقام من طلبات المؤسسة الحقيقية في موقعي الإلكتروني، والطلبات الملغية لا تدخل في المبيعات.</footer>
</body></html>`;
}

/** Open the print document in a new window and start printing. */
export function printReport(input: PrintReportInput): boolean {
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) return false;
  win.document.open();
  win.document.write(buildReportPrintHtml(input));
  win.document.close();
  win.opener = null;
  win.focus();
  setTimeout(() => win.print(), 350);
  return true;
}
