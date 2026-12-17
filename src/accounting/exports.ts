import JSZip from 'jszip';
import { jsPDF } from 'jspdf';

export interface ExportTable {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: (string | number)[][];
  numericColumns?: number[];
}

function xmlEscape(val: string | number): string {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Prevents Excel CSV/XLSX formula injection (=, +, -, @, tab, CR) on text cells.
 */
function safeSpreadsheetText(val: string): string {
  if (/^[=+\-@\t\r]/.test(val)) {
    return `'${val}`;
  }
  return val;
}

/**
 * Transliterates Uzbek special apostrophes cleanly for standard PDF fonts while keeping readability.
 */
function pdfSafe(text: string): string {
  return text
    .replace(/[‘’ʻʼ`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/[^\x20-\x7E\u0400-\u04FF]/g, ' ');
}

export function buildPdfBytes(table: ExportTable, companyName: string, inn: string): Uint8Array {
  const doc = new jsPDF({
    orientation: table.headers.length > 5 ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 14;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(pdfSafe(table.title), 14, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(80, 90, 105);
  doc.text(pdfSafe(`${companyName} (STIR: ${inn})`), 14, y);
  if (table.subtitle) {
    y += 4.5;
    doc.text(pdfSafe(table.subtitle), 14, y);
  }
  y += 6;

  const usable = pageWidth - 28;
  const colW = usable / table.headers.length;

  const drawHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, usable, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    table.headers.forEach((h, idx) => {
      const isNum = table.numericColumns?.includes(idx);
      const x = isNum ? 14 + (idx + 1) * colW - 2 : 14 + idx * colW + 2;
      doc.text(pdfSafe(h).slice(0, 28), x, y + 4.8, { align: isNum ? 'right' : 'left' });
    });
    y += 7;
  };

  drawHeader();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);

  const pageHeight = doc.internal.pageSize.getHeight();
  for (let r = 0; r < table.rows.length; r++) {
    if (y > pageHeight - 16) {
      doc.addPage();
      y = 14;
      drawHeader();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
    }
    if (r % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(14, y, usable, 6.2, 'F');
    }
    doc.setTextColor(30, 41, 59);
    table.rows[r].forEach((cell, idx) => {
      const isNum = table.numericColumns?.includes(idx);
      const x = isNum ? 14 + (idx + 1) * colW - 2 : 14 + idx * colW + 2;
      const text = pdfSafe(String(cell));
      const maxLen = Math.max(10, Math.floor(colW / 1.8));
      doc.text(text.length > maxLen ? `${text.slice(0, maxLen - 2)}..` : text, x, y + 4.3, {
        align: isNum ? 'right' : 'left',
      });
    });
    y += 6.2;
  }

  return new Uint8Array(doc.output('arraybuffer'));
}

export async function buildDocxBytes(
  table: ExportTable,
  companyName: string,
  inn: string,
): Promise<Uint8Array> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );

  const makeRow = (cells: (string | number)[], header = false) =>
    `<w:tr>${cells
      .map(
        (c) => `<w:tc><w:tcPr>${
          header ? '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>' : ''
        }</w:tcPr><w:p><w:r>${
          header ? '<w:rPr><w:b/></w:rPr>' : ''
        }<w:t xml:space="preserve">${xmlEscape(c)}</w:t></w:r></w:p></w:tc>`,
      )
      .join('')}</w:tr>`;

  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:rPr><w:b/><w:sz w:val="30"/></w:rPr><w:t>${xmlEscape(table.title)}</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:t>${xmlEscape(`${companyName} · STIR: ${inn}`)}</w:t></w:r></w:p>
    ${
      table.subtitle
        ? `<w:p><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t>${xmlEscape(table.subtitle)}</w:t></w:r></w:p>`
        : ''
    }
    <w:tbl>
      <w:tblPr>
        <w:tblBorders>
          <w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
        </w:tblBorders>
      </w:tblPr>
      ${makeRow(table.headers, true)}
      ${table.rows.map((r) => makeRow(r, false)).join('')}
    </w:tbl>
    <w:sectPr/>
  </w:body>
</w:document>`;

  zip.file('word/document.xml', docXml);
  return zip.generateAsync({ type: 'uint8array' });
}

function colLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export async function buildXlsxBytes(
  table: ExportTable,
  companyName: string,
  inn: string,
): Promise<Uint8Array> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`,
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`,
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Hisobot" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
  );

  const allRows: (string | number)[][] = [
    [table.title],
    [`${companyName} (STIR: ${inn})`, table.subtitle ?? ''],
    [],
    table.headers,
    ...table.rows,
  ];

  const rowsXml = allRows
    .map((row, rIdx) => {
      const rowNum = rIdx + 1;
      const cellsXml = row
        .map((cell, cIdx) => {
          const ref = `${colLetter(cIdx)}${rowNum}`;
          if (typeof cell === 'number' && Number.isFinite(cell)) {
            return `<c r="${ref}"><v>${cell}</v></c>`;
          }
          const raw = String(cell);
          // Preserve leading-zero codes (like 010, 0100) and >15 digit precision as inline string
          const isNumericCol = rIdx >= 4 && table.numericColumns?.includes(cIdx);
          if (isNumericCol && /^-?\d+(\.\d{1,2})?$/.test(raw.replace(/\s+/g, '')) && raw.replace(/\D/g, '').length <= 15) {
            return `<c r="${ref}"><v>${raw.replace(/\s+/g, '')}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(safeSpreadsheetText(raw))}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowsXml}</sheetData>
</worksheet>`,
  );

  return zip.generateAsync({ type: 'uint8array' });
}

export function triggerDownload(bytes: Uint8Array, filename: string, mime: string): void {
  const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
