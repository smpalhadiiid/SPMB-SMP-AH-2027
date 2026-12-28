// =====================================================================
// src/utils/classRecapPdf.ts
// Generator Dokumen PDF & HTML Pratinjau Cetak Resmi Rekap Per Kelas
// & Daftar Calon Murid Urut Abjad (A-Z / Z-A)
// SMPS Al-Hadiid Cileungsi
// =====================================================================

import { jsPDF } from 'jspdf';
import { SchoolInfo } from '../types';
import { getKepalaSekolahName } from './storage';
import {
  PDF_THEME,
  drawOfficialHeader,
  applyOfficialFooters,
  formatDateIndonesian,
  formatRupiah,
  drawSectionTitle,
  drawOfficialSignature,
  OFFICIAL_SMP_LOGO_SVG,
} from './pdf';

export interface ClassRecapStudentRow {
  studentId?: string;
  no: number;
  registrationNumber: string;
  fullName: string;
  gender: 'Laki-laki' | 'Perempuan';
  className: string;
  previousSchoolName: string;
  finalScore: number | null;
  bamStatus: 'Belum Bayar' | 'Diangsur' | 'Lunas';
  amountPaid: number;
  remaining: number;
  parentPhone: string;
}

export interface ClassRecapGroup {
  quotaId: string;
  className: string;
  academicYear: string;
  homeroomTeacher: string;
  capacity: number;
  filled: number;
  remainingSeats: number;
  maleCount: number;
  femaleCount: number;
  avgScore: number | null;
  bamLunasCount: number;
  bamDiangsurCount: number;
  bamUnpaidCount: number;
  students: ClassRecapStudentRow[];
}

export interface BuildClassRecapPdfOptions {
  schoolInfo?: SchoolInfo;
  groups: ClassRecapGroup[];
  allRows?: ClassRecapStudentRow[];
  mode: 'per_class' | 'alphabetical_all' | 'single_class';
  sortDirection: 'asc' | 'desc';
  titleOverride?: string;
}

interface TableColumn {
  label: string;
  width: number;
  align?: 'left' | 'center' | 'right';
}

const cleanPdfText = (val: unknown): string => {
  if (val === undefined || val === null) return '-';
  return String(val)
    .replace(/\u00a0/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .trim() || '-';
};

const safeFormatRupiah = (amount?: number | string): string =>
  formatRupiah(amount).replace(/\u00a0/g, ' ');

const escapeHtml = (val: unknown): string =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatScore = (score: number | null): string =>
  score !== null && !Number.isNaN(score) ? score.toFixed(2).replace(/\.00$/, '') : '-';

function drawTableHeader(
  doc: jsPDF,
  columns: TableColumn[],
  startX: number,
  y: number,
  rowHeight = 7
): number {
  let x = startX;
  const [pr, pg, pb] = PDF_THEME.colors.primaryDark;
  doc.setLineWidth(0.2);

  columns.forEach((col) => {
    doc.setFillColor(pr, pg, pb);
    doc.setDrawColor(pr, pg, pb);
    doc.rect(x, y, col.width, rowHeight, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(255, 255, 255);
    const tx =
      col.align === 'center'
        ? x + col.width / 2
        : col.align === 'right'
        ? x + col.width - 2
        : x + 2;
    doc.text(cleanPdfText(col.label), tx, y + rowHeight / 2 + 1.1, {
      align: col.align || 'left',
    });
    x += col.width;
  });

  // Reset teks kembali ke gelap agar tidak bocor ke elemen berikutnya
  doc.setTextColor(
    PDF_THEME.colors.textDark[0],
    PDF_THEME.colors.textDark[1],
    PDF_THEME.colors.textDark[2]
  );
  return y + rowHeight;
}

function drawTableRow(
  doc: jsPDF,
  columns: TableColumn[],
  values: string[],
  startX: number,
  y: number,
  rowHeight = 6,
  isZebra = false,
  isBold = false,
  customBg?: [number, number, number]
): number {
  let x = startX;
  const bg = customBg || (isZebra ? PDF_THEME.colors.bgZebra : PDF_THEME.colors.white);
  const [br, bgc, bb] = PDF_THEME.colors.borderLight;
  const [tr, tg, tb] = PDF_THEME.colors.textDark;

  doc.setLineWidth(0.18);

  columns.forEach((col, i) => {
    doc.setFillColor(bg[0], bg[1], bg[2]);
    doc.setDrawColor(br, bgc, bb);
    doc.rect(x, y, col.width, rowHeight, 'FD');

    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(tr, tg, tb);

    const raw = cleanPdfText(values[i]);
    const maxW = Math.max(4, col.width - 3.5);
    const lines = doc.splitTextToSize(raw, maxW);
    const display = lines[0] || '-';

    const tx =
      col.align === 'center'
        ? x + col.width / 2
        : col.align === 'right'
        ? x + col.width - 2
        : x + 2;
    doc.text(display, tx, y + rowHeight / 2 + 1, {
      align: col.align || 'left',
    });
    x += col.width;
  });

  return y + rowHeight;
}

function drawSignatures(doc: jsPDF, y: number, schoolInfo?: SchoolInfo): number {
  const layout = PDF_THEME.layout.landscape;
  const maxY = layout.height - layout.marginBottom - 10;
  let curY = y;
  if (curY + 34 > maxY) {
    doc.addPage('a4', 'landscape');
    curY = drawOfficialHeader(doc, {
      schoolInfo,
      orientation: 'landscape',
      compact: true,
    });
  }

  const todayStr = formatDateIndonesian(new Date().toISOString());
  const kepsekName = getKepalaSekolahName(schoolInfo) || 'Kepala Sekolah';

  drawOfficialSignature(doc, {
    x: layout.marginLeft + 10,
    y: curY + 5,
    title: 'Mengetahui,',
    subtitle: `Kepala ${schoolInfo?.name || 'SMPS Al-Hadiid Cileungsi'}`,
    personName: kepsekName,
    signatureWidth: 65,
    isRightAligned: true,
  });

  drawOfficialSignature(doc, {
    x: layout.marginLeft + layout.contentWidth - 75,
    y: curY + 5,
    dateCity: `Cileungsi, ${todayStr}`,
    title: 'Panitia SPMB / Superadmin,',
    subtitle: `Tahun Pelajaran ${schoolInfo?.academicYear || '2027/2028'}`,
    personName: 'Panitia SPMB',
    signatureWidth: 65,
    isRightAligned: true,
  });

  return curY + 34;
}

export function buildClassRecapPDF(options: BuildClassRecapPdfOptions): jsPDF {
  const { schoolInfo, groups, allRows = [], mode, sortDirection, titleOverride } = options;
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const layout = PDF_THEME.layout.landscape;
  const startX = layout.marginLeft;
  const contentWidth = layout.contentWidth; // 267mm
  const maxBodyY = layout.height - layout.marginBottom - 10;
  const academicYear = schoolInfo?.academicYear || '2027/2028';
  const sortLabel = sortDirection === 'asc' ? 'Urut Abjad (A - Z)' : 'Urut Abjad (Z - A)';

  // -------------------------------------------------------------------
  // MODE 1: DAFTAR GABUNGAN SELURUH MURID TERPLOTTING URUT ABJAD
  // -------------------------------------------------------------------
  if (mode === 'alphabetical_all') {
    let curY = drawOfficialHeader(doc, {
      schoolInfo,
      documentTitle: titleOverride || 'DAFTAR REKAP CALON MURID SUDAH DIPLOTTING KELAS',
      documentSubtitle: `TAHUN PELAJARAN ${academicYear} • ${sortLabel}`,
      documentNumber: `Total Calon Murid Terplotting: ${allRows.length} Murid`,
      orientation: 'landscape',
    });

    const columns: TableColumn[] = [
      { label: 'No', width: 10, align: 'center' },
      { label: 'No. Reg', width: 28, align: 'center' },
      { label: 'Nama Lengkap Calon Murid', width: 56, align: 'left' },
      { label: 'L/P', width: 12, align: 'center' },
      { label: 'Kelas', width: 20, align: 'center' },
      { label: 'Asal Sekolah', width: 42, align: 'left' },
      { label: 'Nilai', width: 16, align: 'center' },
      { label: 'Status BAM', width: 24, align: 'center' },
      { label: 'BAM Dibayar', width: 29, align: 'right' },
      { label: 'No. WA Wali', width: 30, align: 'center' },
    ];

    curY = drawTableHeader(doc, columns, startX, curY, 7);

    if (allRows.length === 0) {
      curY = drawTableRow(
        doc,
        [{ label: 'Info', width: contentWidth, align: 'center' }],
        ['Belum ada calon murid yang sudah diplotting kelasnya sesuai filter saat ini.'],
        startX,
        curY,
        8,
        false,
        false
      );
    } else {
      allRows.forEach((row, idx) => {
        if (curY + 6 > maxBodyY) {
          doc.addPage('a4', 'landscape');
          curY = drawOfficialHeader(doc, {
            schoolInfo,
            documentTitle: 'DAFTAR REKAP CALON MURID SUDAH DIPLOTTING KELAS (LANJUTAN)',
            documentSubtitle: `TAHUN PELAJARAN ${academicYear} • ${sortLabel}`,
            orientation: 'landscape',
            compact: true,
          });
          curY = drawTableHeader(doc, columns, startX, curY, 7);
        }

        curY = drawTableRow(
          doc,
          columns,
          [
            String(idx + 1),
            row.registrationNumber || '-',
            row.fullName || '-',
            row.gender === 'Laki-laki' ? 'L' : 'P',
            row.className || '-',
            row.previousSchoolName || '-',
            formatScore(row.finalScore),
            row.bamStatus,
            safeFormatRupiah(row.amountPaid),
            row.parentPhone || '-',
          ],
          startX,
          curY,
          6,
          idx % 2 === 1
        );
      });
    }

    drawSignatures(doc, curY + 4, schoolInfo);
    applyOfficialFooters(doc, { schoolInfo, orientation: 'landscape' });
    return doc;
  }

  // -------------------------------------------------------------------
  // MODE 2: REKAP PER KELAS (RINGKASAN + DETAIL TIAP KELAS URUT ABJAD)
  // -------------------------------------------------------------------
  const totalCapacity = groups.reduce((a, g) => a + g.capacity, 0);
  const totalFilled = groups.reduce((a, g) => a + g.filled, 0);
  const totalRemaining = Math.max(0, totalCapacity - totalFilled);
  const totalMale = groups.reduce((a, g) => a + g.maleCount, 0);
  const totalFemale = groups.reduce((a, g) => a + g.femaleCount, 0);
  const totalLunas = groups.reduce((a, g) => a + g.bamLunasCount, 0);
  const totalDiangsur = groups.reduce((a, g) => a + g.bamDiangsurCount, 0);
  const totalUnpaid = groups.reduce((a, g) => a + g.bamUnpaidCount, 0);

  let curY = drawOfficialHeader(doc, {
    schoolInfo,
    documentTitle:
      titleOverride ||
      (mode === 'single_class' && groups[0]
        ? `REKAP & DAFTAR CALON MURID KELAS ${groups[0].className}`
        : 'LAPORAN REKAP PER KELAS CALON MURID BARU'),
    documentSubtitle: `TAHUN PELAJARAN ${academicYear} • ${sortLabel}`,
    documentNumber:
      mode === 'single_class' && groups[0]
        ? `Wali Kelas: ${groups[0].homeroomTeacher || 'Belum Ditentukan'} • Terisi: ${groups[0].filled}/${groups[0].capacity} Murid`
        : `Total Rombel: ${groups.length} Kelas • Total Murid Terplotting: ${totalFilled} dari ${totalCapacity} Kursi`,
    orientation: 'landscape',
  });

  if (mode === 'per_class') {
    curY = drawSectionTitle(doc, 'A. RINGKASAN REKAPITULASI PER KELAS', curY, startX, contentWidth);

    const summaryCols: TableColumn[] = [
      { label: 'No', width: 10, align: 'center' },
      { label: 'Rombel', width: 24, align: 'center' },
      { label: 'Wali Kelas', width: 52, align: 'left' },
      { label: 'Kuota', width: 18, align: 'center' },
      { label: 'Terisi', width: 18, align: 'center' },
      { label: 'Sisa', width: 18, align: 'center' },
      { label: 'L', width: 15, align: 'center' },
      { label: 'P', width: 15, align: 'center' },
      { label: 'Rata Nilai', width: 25, align: 'center' },
      { label: 'BAM Lunas', width: 24, align: 'center' },
      { label: 'Diangsur', width: 24, align: 'center' },
      { label: 'Belum BAM', width: 24, align: 'center' },
    ];

    curY = drawTableHeader(doc, summaryCols, startX, curY, 7);

    if (groups.length === 0) {
      curY = drawTableRow(
        doc,
        [{ label: 'Info', width: contentWidth, align: 'center' }],
        ['Belum ada data kelas yang sesuai filter saat ini.'],
        startX,
        curY,
        7,
        false,
        false
      );
    } else {
      groups.forEach((g, idx) => {
        if (curY + 6 > maxBodyY) {
          doc.addPage('a4', 'landscape');
          curY = drawOfficialHeader(doc, {
            schoolInfo,
            documentTitle: 'RINGKASAN REKAPITULASI PER KELAS (LANJUTAN)',
            orientation: 'landscape',
            compact: true,
          });
          curY = drawTableHeader(doc, summaryCols, startX, curY, 7);
        }

        curY = drawTableRow(
          doc,
          summaryCols,
          [
            String(idx + 1),
            g.className,
            g.homeroomTeacher || 'Belum Ditentukan',
            String(g.capacity),
            String(g.filled),
            String(g.remainingSeats),
            String(g.maleCount),
            String(g.femaleCount),
            formatScore(g.avgScore),
            String(g.bamLunasCount),
            String(g.bamDiangsurCount),
            String(g.bamUnpaidCount),
          ],
          startX,
          curY,
          6,
          idx % 2 === 1
        );
      });

      const scoredValues = groups
        .flatMap((g) => g.students)
        .map((s) => s.finalScore)
        .filter((v): v is number => v !== null);
      const overallAvg =
        scoredValues.length > 0
          ? formatScore(scoredValues.reduce((a, b) => a + b, 0) / scoredValues.length)
          : '-';

      curY = drawTableRow(
        doc,
        summaryCols,
        [
          '',
          'TOTAL',
          `${groups.length} Rombel Kelas`,
          String(totalCapacity),
          String(totalFilled),
          String(totalRemaining),
          String(totalMale),
          String(totalFemale),
          overallAvg,
          String(totalLunas),
          String(totalDiangsur),
          String(totalUnpaid),
        ],
        startX,
        curY,
        6.5,
        false,
        true,
        PDF_THEME.colors.primaryLight
      );
    }

    curY += 6;
  }

  const rosterCols: TableColumn[] = [
    { label: 'No', width: 10, align: 'center' },
    { label: 'No. Reg', width: 28, align: 'center' },
    { label: 'Nama Lengkap Calon Murid', width: 60, align: 'left' },
    { label: 'L/P', width: 12, align: 'center' },
    { label: 'Asal Sekolah', width: 46, align: 'left' },
    { label: 'Nilai Tes', width: 18, align: 'center' },
    { label: 'Status BAM', width: 24, align: 'center' },
    { label: 'BAM Dibayar', width: 34, align: 'right' },
    { label: 'No. WA Wali', width: 35, align: 'center' },
  ];

  groups.forEach((g, gIdx) => {
    if (mode === 'per_class') {
      doc.addPage('a4', 'landscape');
      curY = drawOfficialHeader(doc, {
        schoolInfo,
        documentTitle: `DAFTAR CALON MURID KELAS ${g.className}`,
        documentSubtitle: `WALI KELAS: ${g.homeroomTeacher || 'BELUM DITENTUKAN'} • ${sortLabel}`,
        documentNumber: `Terisi: ${g.filled}/${g.capacity} Murid (L: ${g.maleCount} | P: ${g.femaleCount}) • BAM Lunas: ${g.bamLunasCount} | Diangsur: ${g.bamDiangsurCount}`,
        orientation: 'landscape',
        compact: true,
      });
    } else if (gIdx > 0) {
      curY += 6;
    }

    curY = drawSectionTitle(
      doc,
      `DAFTAR MURID KELAS ${g.className} (${g.students.length} MURID - ${sortLabel})`,
      curY,
      startX,
      contentWidth
    );
    curY = drawTableHeader(doc, rosterCols, startX, curY, 7);

    if (g.students.length === 0) {
      curY = drawTableRow(
        doc,
        [{ label: 'Info', width: contentWidth, align: 'center' }],
        [`Belum ada calon murid yang diplotting pada kelas ${g.className}.`],
        startX,
        curY,
        7,
        false,
        false
      );
    } else {
      g.students.forEach((row, idx) => {
        if (curY + 6 > maxBodyY) {
          doc.addPage('a4', 'landscape');
          curY = drawOfficialHeader(doc, {
            schoolInfo,
            documentTitle: `DAFTAR CALON MURID KELAS ${g.className} (LANJUTAN)`,
            documentSubtitle: `TAHUN PELAJARAN ${academicYear} • ${sortLabel}`,
            orientation: 'landscape',
            compact: true,
          });
          curY = drawTableHeader(doc, rosterCols, startX, curY, 7);
        }

        curY = drawTableRow(
          doc,
          rosterCols,
          [
            String(idx + 1),
            row.registrationNumber || '-',
            row.fullName || '-',
            row.gender === 'Laki-laki' ? 'L' : 'P',
            row.previousSchoolName || '-',
            formatScore(row.finalScore),
            row.bamStatus,
            safeFormatRupiah(row.amountPaid),
            row.parentPhone || '-',
          ],
          startX,
          curY,
          6,
          idx % 2 === 1
        );
      });
    }

    if (mode === 'single_class' || mode === 'per_class' || gIdx === groups.length - 1) {
      drawSignatures(doc, curY + 4, schoolInfo);
    }
  });

  if (groups.length === 0) {
    drawSignatures(doc, curY + 4, schoolInfo);
  }

  applyOfficialFooters(doc, { schoolInfo, orientation: 'landscape' });
  return doc;
}

export function downloadClassRecapPDF(options: BuildClassRecapPdfOptions, filename: string) {
  const doc = buildClassRecapPDF(options);
  const cleanFilename = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  try {
    const blob = doc.output('blob');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = cleanFilename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 1500);
  } catch {
    doc.save(cleanFilename);
  }
}

/**
 * Menghasilkan HTML dokumen A4 Landscape yang siap dicetak & ditampilkan langsung
 * di modal pratinjau tanpa bergantung pada plugin PDF iframe (selalu muncul di semua browser).
 */
export function buildClassRecapPrintableHtml(options: BuildClassRecapPdfOptions): string {
  const { schoolInfo, groups, allRows = [], mode, sortDirection, titleOverride } = options;
  const schoolName = schoolInfo?.name || 'SMPS Al-Hadiid Cileungsi';
  const npsn = schoolInfo?.npsn || '20254651';
  const accreditation = schoolInfo?.accreditation || 'A (Sangat Baik / Unggulan)';
  const address = schoolInfo?.address || 'Jl. Melati 1 Perumahan Cileungsi Indah, Cileungsi, Kab. Bogor 16820';
  const phone = schoolInfo?.phone || '021-82493659';
  const email = schoolInfo?.email || 'smpalhadiid@gmail.com';
  const academicYear = schoolInfo?.academicYear || '2027/2028';
  const sortLabel = sortDirection === 'asc' ? 'Urut Abjad (A – Z)' : 'Urut Abjad (Z – A)';
  const todayStr = formatDateIndonesian(new Date().toISOString());
  const kepsekName = getKepalaSekolahName(schoolInfo) || 'Kepala Sekolah';

  const logoHtml = schoolInfo?.logoUrl
    ? `<img src="${escapeHtml(schoolInfo.logoUrl)}" alt="Logo" class="logo" />`
    : `<div class="logo-svg">${OFFICIAL_SMP_LOGO_SVG}</div>`;

  const renderKop = (title: string, subtitle: string, meta?: string) => `
    <div class="kop">
      <div class="kop-logo">${logoHtml}</div>
      <div class="kop-text">
        <div class="kop-org">PANITIA SISTEM PENERIMAAN MURID BARU (SPMB)</div>
        <div class="kop-school">${escapeHtml(schoolName.toUpperCase())}</div>
        <div class="kop-acc">NPSN: ${escapeHtml(npsn)} &bull; TERAKREDITASI &ldquo;${escapeHtml(accreditation)}&rdquo;</div>
        <div class="kop-addr">${escapeHtml(address)} &bull; Telp: ${escapeHtml(phone)} &bull; Email: ${escapeHtml(email)}</div>
      </div>
    </div>
    <div class="kop-line-thick"></div>
    <div class="kop-line-thin"></div>
    <div class="doc-header">
      <div class="doc-title">${escapeHtml(title.toUpperCase())}</div>
      <div class="doc-subtitle">${escapeHtml(subtitle)}</div>
      ${meta ? `<div class="doc-meta">${escapeHtml(meta)}</div>` : ''}
    </div>
  `;

  const renderSignatures = () => `
    <div class="signatures">
      <div class="sig-box">
        <div>Mengetahui,</div>
        <div>Kepala ${escapeHtml(schoolName)}</div>
        <div class="sig-space"></div>
        <div class="sig-name">( ${escapeHtml(kepsekName.toUpperCase())} )</div>
      </div>
      <div class="sig-box">
        <div>Cileungsi, ${escapeHtml(todayStr)}</div>
        <div>Panitia SPMB / Superadmin,</div>
        <div class="sig-space"></div>
        <div class="sig-name">( PANITIA SPMB )</div>
      </div>
    </div>
  `;

  const renderBadge = (status: string) => {
    const cls =
      status === 'Lunas'
        ? 'badge-lunas'
        : status === 'Diangsur'
        ? 'badge-diangsur'
        : 'badge-belum';
    return `<span class="badge ${cls}">${escapeHtml(status)}</span>`;
  };

  let bodyHtml = '';

  if (mode === 'alphabetical_all') {
    const rowsHtml =
      allRows.length === 0
        ? `<tr><td colspan="10" class="empty">Belum ada calon murid yang sudah diplotting kelasnya sesuai filter saat ini.</td></tr>`
        : allRows
            .map(
              (r, idx) => `
          <tr>
            <td class="c">${idx + 1}</td>
            <td class="c mono">${escapeHtml(r.registrationNumber)}</td>
            <td class="bold">${escapeHtml(r.fullName)}</td>
            <td class="c">${r.gender === 'Laki-laki' ? 'L' : 'P'}</td>
            <td class="c bold">${escapeHtml(r.className)}</td>
            <td>${escapeHtml(r.previousSchoolName)}</td>
            <td class="c bold">${escapeHtml(formatScore(r.finalScore))}</td>
            <td class="c">${renderBadge(r.bamStatus)}</td>
            <td class="r">${escapeHtml(safeFormatRupiah(r.amountPaid))}</td>
            <td class="c mono">${escapeHtml(r.parentPhone)}</td>
          </tr>`
            )
            .join('');

    bodyHtml = `
      <section class="page">
        ${renderKop(
          titleOverride || 'DAFTAR REKAP CALON MURID SUDAH DIPLOTTING KELAS',
          `TAHUN PELAJARAN ${academicYear} • ${sortLabel}`,
          `Total Calon Murid Terplotting: ${allRows.length} Murid`
        )}
        <table>
          <thead>
            <tr>
              <th style="width:32px">No</th>
              <th style="width:92px">No. Reg</th>
              <th>Nama Lengkap Calon Murid</th>
              <th style="width:36px">L/P</th>
              <th style="width:56px">Kelas</th>
              <th>Asal Sekolah</th>
              <th style="width:50px">Nilai</th>
              <th style="width:76px">Status BAM</th>
              <th style="width:94px">BAM Dibayar</th>
              <th style="width:94px">No. WA Wali</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        ${renderSignatures()}
      </section>
    `;
  } else {
    const totalCapacity = groups.reduce((a, g) => a + g.capacity, 0);
    const totalFilled = groups.reduce((a, g) => a + g.filled, 0);
    const totalRemaining = Math.max(0, totalCapacity - totalFilled);
    const totalMale = groups.reduce((a, g) => a + g.maleCount, 0);
    const totalFemale = groups.reduce((a, g) => a + g.femaleCount, 0);
    const totalLunas = groups.reduce((a, g) => a + g.bamLunasCount, 0);
    const totalDiangsur = groups.reduce((a, g) => a + g.bamDiangsurCount, 0);
    const totalUnpaid = groups.reduce((a, g) => a + g.bamUnpaidCount, 0);
    const scoredAll = groups
      .flatMap((g) => g.students)
      .map((s) => s.finalScore)
      .filter((v): v is number => v !== null);
    const avgAll =
      scoredAll.length > 0
        ? formatScore(scoredAll.reduce((a, b) => a + b, 0) / scoredAll.length)
        : '-';

    if (mode === 'per_class') {
      const summaryRowsHtml =
        groups.length === 0
          ? `<tr><td colspan="12" class="empty">Belum ada data kelas yang sesuai filter saat ini.</td></tr>`
          : groups
              .map(
                (g, idx) => `
            <tr>
              <td class="c">${idx + 1}</td>
              <td class="c bold">${escapeHtml(g.className)}</td>
              <td>${escapeHtml(g.homeroomTeacher || 'Belum Ditentukan')}</td>
              <td class="c">${g.capacity}</td>
              <td class="c bold">${g.filled}</td>
              <td class="c">${g.remainingSeats}</td>
              <td class="c">${g.maleCount}</td>
              <td class="c">${g.femaleCount}</td>
              <td class="c">${escapeHtml(formatScore(g.avgScore))}</td>
              <td class="c">${g.bamLunasCount}</td>
              <td class="c">${g.bamDiangsurCount}</td>
              <td class="c">${g.bamUnpaidCount}</td>
            </tr>`
              )
              .join('') +
            `
            <tr class="total-row">
              <td></td>
              <td class="c">TOTAL</td>
              <td>${groups.length} Rombel Kelas</td>
              <td class="c">${totalCapacity}</td>
              <td class="c">${totalFilled}</td>
              <td class="c">${totalRemaining}</td>
              <td class="c">${totalMale}</td>
              <td class="c">${totalFemale}</td>
              <td class="c">${escapeHtml(avgAll)}</td>
              <td class="c">${totalLunas}</td>
              <td class="c">${totalDiangsur}</td>
              <td class="c">${totalUnpaid}</td>
            </tr>`;

      bodyHtml += `
        <section class="page">
          ${renderKop(
            titleOverride || 'LAPORAN REKAP PER KELAS CALON MURID BARU',
            `TAHUN PELAJARAN ${academicYear} • ${sortLabel}`,
            `Total Rombel: ${groups.length} Kelas • Total Murid Terplotting: ${totalFilled} dari ${totalCapacity} Kursi`
          )}
          <div class="section-title">A. RINGKASAN REKAPITULASI PER KELAS</div>
          <table>
            <thead>
              <tr>
                <th style="width:32px">No</th>
                <th style="width:62px">Rombel</th>
                <th>Wali Kelas</th>
                <th style="width:48px">Kuota</th>
                <th style="width:48px">Terisi</th>
                <th style="width:44px">Sisa</th>
                <th style="width:36px">L</th>
                <th style="width:36px">P</th>
                <th style="width:64px">Rata Nilai</th>
                <th style="width:68px">BAM Lunas</th>
                <th style="width:62px">Diangsur</th>
                <th style="width:64px">Belum BAM</th>
              </tr>
            </thead>
            <tbody>${summaryRowsHtml}</tbody>
          </table>
          ${groups.length === 0 ? renderSignatures() : ''}
        </section>
      `;
    }

    groups.forEach((g) => {
      const studentRowsHtml =
        g.students.length === 0
          ? `<tr><td colspan="9" class="empty">Belum ada calon murid yang diplotting pada kelas ${escapeHtml(g.className)}.</td></tr>`
          : g.students
              .map(
                (r, idx) => `
            <tr>
              <td class="c">${idx + 1}</td>
              <td class="c mono">${escapeHtml(r.registrationNumber)}</td>
              <td class="bold">${escapeHtml(r.fullName)}</td>
              <td class="c">${r.gender === 'Laki-laki' ? 'L' : 'P'}</td>
              <td>${escapeHtml(r.previousSchoolName)}</td>
              <td class="c bold">${escapeHtml(formatScore(r.finalScore))}</td>
              <td class="c">${renderBadge(r.bamStatus)}</td>
              <td class="r">${escapeHtml(safeFormatRupiah(r.amountPaid))}</td>
              <td class="c mono">${escapeHtml(r.parentPhone)}</td>
            </tr>`
              )
              .join('');

      bodyHtml += `
        <section class="page ${mode === 'per_class' ? 'page-break' : ''}">
          ${renderKop(
            `DAFTAR CALON MURID KELAS ${g.className}`,
            `WALI KELAS: ${g.homeroomTeacher || 'BELUM DITENTUKAN'} • ${sortLabel}`,
            `Terisi: ${g.filled}/${g.capacity} Murid (L: ${g.maleCount} | P: ${g.femaleCount}) • BAM Lunas: ${g.bamLunasCount} | Diangsur: ${g.bamDiangsurCount}`
          )}
          <div class="section-title">DAFTAR MURID KELAS ${escapeHtml(g.className)} (${g.students.length} MURID &bull; ${escapeHtml(sortLabel)})</div>
          <table>
            <thead>
              <tr>
                <th style="width:32px">No</th>
                <th style="width:94px">No. Reg</th>
                <th>Nama Lengkap Calon Murid</th>
                <th style="width:36px">L/P</th>
                <th>Asal Sekolah</th>
                <th style="width:54px">Nilai Tes</th>
                <th style="width:76px">Status BAM</th>
                <th style="width:100px">BAM Dibayar</th>
                <th style="width:100px">No. WA Wali</th>
              </tr>
            </thead>
            <tbody>${studentRowsHtml}</tbody>
          </table>
          ${renderSignatures()}
        </section>
      `;
    });
  }

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Rekap Per Kelas SPMB - ${escapeHtml(schoolName)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; background: #fff; font-size: 11px; }
    .page { padding: 4px 2px; }
    .page-break { page-break-before: always; break-before: page; margin-top: 24px; border-top: 2px dashed #cbd5e1; padding-top: 16px; }
    @media print {
      .page-break { margin-top: 0; border-top: none; padding-top: 0; }
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
    .kop { display: flex; align-items: center; gap: 14px; margin-bottom: 6px; }
    .kop-logo { width: 54px; height: 64px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
    .kop-logo img, .logo-svg { width: 50px; height: 60px; object-fit: contain; }
    .kop-text { flex: 1; text-align: center; padding-right: 40px; }
    .kop-org { font-size: 10px; font-weight: 700; color: #475569; letter-spacing: 0.4px; }
    .kop-school { font-size: 17px; font-weight: 800; color: #0d4e49; margin: 2px 0; }
    .kop-acc { font-size: 9.5px; font-weight: 700; color: #b45309; }
    .kop-addr { font-size: 9px; color: #334155; margin-top: 2px; }
    .kop-line-thick { height: 2.5px; background: #0d4e49; margin-bottom: 1.5px; }
    .kop-line-thin { height: 1px; background: #d97706; margin-bottom: 10px; }
    .doc-header { text-align: center; margin-bottom: 12px; }
    .doc-title { font-size: 14px; font-weight: 800; color: #0f172a; }
    .doc-subtitle { font-size: 10.5px; font-weight: 700; color: #475569; margin-top: 2px; }
    .doc-meta { font-size: 9.5px; color: #64748b; margin-top: 2px; }
    .section-title { background: #ecfdf5; border: 1px solid #0f766e; border-left: 4px solid #0f766e; color: #0d4e49; font-weight: 800; font-size: 10.5px; padding: 5px 10px; margin-bottom: 6px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 10px; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th { background: #0d4e49; color: #fff; font-weight: 700; padding: 6px 6px; border: 1px solid #0d4e49; text-align: center; font-size: 9.5px; text-transform: uppercase; }
    td { padding: 5px 6px; border: 1px solid #cbd5e1; vertical-align: middle; }
    tbody tr:nth-child(even) { background: #f8fafc; }
    .total-row td { background: #ecfdf5 !important; font-weight: 800; color: #0d4e49; border-top: 2px solid #0f766e; }
    .c { text-align: center; }
    .r { text-align: right; }
    .bold { font-weight: 700; }
    .mono { font-family: "Courier New", monospace; }
    .empty { text-align: center; padding: 14px; color: #64748b; font-style: italic; }
    .badge { display: inline-block; padding: 1px 6px; border-radius: 4px; font-size: 9px; font-weight: 700; }
    .badge-lunas { background: #d1fae5; color: #065f46; border: 1px solid #6ee7b7; }
    .badge-diangsur { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
    .badge-belum { background: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; }
    .signatures { display: flex; justify-content: space-between; margin-top: 18px; padding: 0 28px; page-break-inside: avoid; font-size: 10px; }
    .sig-box { text-align: center; width: 220px; }
    .sig-space { height: 52px; }
    .sig-name { font-weight: 800; text-decoration: underline; }
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;
}
