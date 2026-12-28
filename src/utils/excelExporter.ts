import * as XLSX from 'xlsx';

export interface ExcelReportMetadata {
  title?: string;
  schoolName?: string;
  academicYear?: string;
  printDate?: string;
}

export interface ExcelSheetDefinition {
  sheetName: string;
  data: any[];
  metadata?: ExcelReportMetadata;
  colWidths?: number[];
}

function sanitizeSheetName(name: string, usedNames: Set<string>): string {
  const cleaned = (name || 'Sheet')
    .replace(/[:\\/?*[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31) || 'Sheet';

  let candidate = cleaned;
  let counter = 1;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` (${counter++})`;
    candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function buildWorksheet(
  data: any[],
  metadata?: ExcelReportMetadata,
  colWidths?: number[]
): XLSX.WorkSheet {
  let worksheet: XLSX.WorkSheet;

  if (metadata && (metadata.title || metadata.schoolName)) {
    const headerRows: any[][] = [];
    if (metadata.title) headerRows.push([metadata.title.toUpperCase()]);
    if (metadata.schoolName) headerRows.push([`Nama Sekolah: ${metadata.schoolName}`]);
    if (metadata.academicYear) headerRows.push([`Tahun Pelajaran: ${metadata.academicYear}`]);
    if (metadata.printDate) headerRows.push([`Tanggal Cetak: ${metadata.printDate}`]);
    headerRows.push([]);

    worksheet = XLSX.utils.aoa_to_sheet(headerRows);
    XLSX.utils.sheet_add_json(worksheet, data, { origin: -1 });
  } else {
    worksheet = XLSX.utils.json_to_sheet(data);
  }

  if (colWidths && colWidths.length > 0) {
    worksheet['!cols'] = colWidths.map((wch) => ({ wch }));
  } else if (data.length > 0) {
    const keys = Object.keys(data[0]);
    worksheet['!cols'] = keys.map((key) => {
      const maxLen = data.reduce((max, row) => {
        const val = row[key] !== undefined && row[key] !== null ? String(row[key]) : '';
        return Math.max(max, val.length);
      }, key.length);
      return { wch: Math.min(42, Math.max(10, maxLen + 3)) };
    });
  }

  return worksheet;
}

export function exportToExcel(
  data: any[],
  filename: string,
  sheetName: string = 'Data SPMB',
  metadata?: ExcelReportMetadata
) {
  const usedNames = new Set<string>();
  const worksheet = buildWorksheet(data, metadata);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sanitizeSheetName(sheetName, usedNames));
  const cleanFilename = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(workbook, cleanFilename);
}

export function exportMultiSheetExcel(sheets: ExcelSheetDefinition[], filename: string) {
  const workbook = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  sheets.forEach((sheet) => {
    const ws = buildWorksheet(sheet.data, sheet.metadata, sheet.colWidths);
    XLSX.utils.book_append_sheet(workbook, ws, sanitizeSheetName(sheet.sheetName, usedNames));
  });

  const cleanFilename = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(workbook, cleanFilename);
}
