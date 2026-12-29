import React, { useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import { BamDiscountConfig, BamPaymentRecord, SchoolInfo, StudentData } from '../../types';
import { getBamDiscountLabel } from '../../utils/bamDiscount';
import {
  BamInstallmentEntry,
  buildBamInstallmentSummary,
  formatIndonesianDate,
  formatRupiah,
} from '../../utils/bamInstallmentHistory';
import { exportToExcel } from '../../utils/excelExporter';
import {
  Search,
  FileSpreadsheet,
  Printer,
  Download,
  Eye,
  RotateCcw,
  X,
  FileText,
  CalendarDays,
  CheckCircle2,
  Clock,
  AlertCircle,
} from 'lucide-react';

export interface AdminBamRecapSourceRow {
  student: StudentData;
  registrationNumber: string;
  fullName: string;
  gender: 'Laki-laki' | 'Perempuan';
  grossBam?: number;
  discount?: BamDiscountConfig | null;
  discountAmount?: number;
  totalBam: number;
  amountPaid: number;
  remaining: number;
  status: 'Belum Bayar' | 'Diangsur' | 'Lunas';
  allPayments: BamPaymentRecord[];
  hasPendingVerification?: boolean;
  pendingAmount?: number;
}

interface AdminBamInstallmentRecapTableProps {
  rows: AdminBamRecapSourceRow[];
  schoolInfo: SchoolInfo;
  onSelectStudentDetail: (registrationNumber: string, studentId: string) => void;
}

interface ComputedRecapRow {
  source: AdminBamRecapSourceRow;
  verifiedInstallments: BamInstallmentEntry[];
  pendingCount: number;
  pendingTotal: number;
  totalVerifiedPaid: number;
  remaining: number;
  overallStatus: 'Lunas' | 'Diangsur' | 'Menunggu Verifikasi' | 'Belum Bayar';
}

type StatusFilterType = 'all' | 'has_payment' | 'Diangsur' | 'Lunas' | 'Belum Bayar';
type GenderFilterType = 'all' | 'Laki-laki' | 'Perempuan';
type SortMode = 'payment_first' | 'name_asc' | 'name_desc' | 'paid_desc';

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export const AdminBamInstallmentRecapTable: React.FC<AdminBamInstallmentRecapTableProps> = ({
  rows,
  schoolInfo,
  onSelectStudentDetail,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterType>('has_payment');
  const [genderFilter, setGenderFilter] = useState<GenderFilterType>('all');
  const [sortMode, setSortMode] = useState<SortMode>('payment_first');
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const computedRows: ComputedRecapRow[] = useMemo(() => {
    return rows.map((source) => {
      const summary = buildBamInstallmentSummary(source.allPayments || [], source.totalBam, source.student);
      const verifiedInstallments = summary.entries.filter((e) => e.status === 'verified');
      return {
        source,
        verifiedInstallments,
        pendingCount: summary.pendingCount,
        pendingTotal: summary.totalPendingAmount,
        totalVerifiedPaid: summary.totalVerifiedPaid,
        remaining: summary.remainingBalance,
        overallStatus: summary.overallStatus,
      };
    });
  }, [rows]);

  const counts = useMemo(() => {
    const withPay = computedRows.filter((r) => r.verifiedInstallments.length > 0 || r.pendingCount > 0).length;
    const lunas = computedRows.filter((r) => r.overallStatus === 'Lunas').length;
    const diangsur = computedRows.filter((r) => r.overallStatus === 'Diangsur').length;
    const belum = computedRows.filter((r) => r.verifiedInstallments.length === 0).length;
    return { total: computedRows.length, withPay, lunas, diangsur, belum };
  }, [computedRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = computedRows.filter((r) => {
      if (q) {
        const hay = `${r.source.fullName} ${r.source.registrationNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (genderFilter !== 'all' && r.source.gender !== genderFilter) return false;

      if (statusFilter === 'has_payment') {
        if (r.verifiedInstallments.length === 0 && r.pendingCount === 0) return false;
      } else if (statusFilter === 'Lunas') {
        if (r.overallStatus !== 'Lunas') return false;
      } else if (statusFilter === 'Diangsur') {
        if (r.overallStatus !== 'Diangsur') return false;
      } else if (statusFilter === 'Belum Bayar') {
        if (r.verifiedInstallments.length > 0) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortMode === 'name_asc') {
        return (a.source.fullName || '').localeCompare(b.source.fullName || '', 'id');
      }
      if (sortMode === 'name_desc') {
        return (b.source.fullName || '').localeCompare(a.source.fullName || '', 'id');
      }
      if (sortMode === 'paid_desc') {
        return b.totalVerifiedPaid - a.totalVerifiedPaid || (a.source.fullName || '').localeCompare(b.source.fullName || '', 'id');
      }
      // Default: students with installments first (more installments / higher paid), then alphabetical
      const rank = (x: ComputedRecapRow) => {
        if (x.verifiedInstallments.length > 0) return 0;
        if (x.pendingCount > 0) return 1;
        return 2;
      };
      const rDiff = rank(a) - rank(b);
      if (rDiff !== 0) return rDiff;
      if (a.totalVerifiedPaid !== b.totalVerifiedPaid) return b.totalVerifiedPaid - a.totalVerifiedPaid;
      return (a.source.fullName || '').localeCompare(b.source.fullName || '', 'id');
    });

    return list;
  }, [computedRows, searchQuery, statusFilter, genderFilter, sortMode]);

  // Dynamic installment columns: minimum 3 (Angsuran 1, 2, 3), expands automatically if any student has more
  const maxInstallmentCols = useMemo(() => {
    const maxFound = filteredRows.reduce((max, r) => Math.max(max, r.verifiedInstallments.length), 0);
    return Math.max(3, maxFound);
  }, [filteredRows]);

  const installmentColIndices = useMemo(
    () => Array.from({ length: maxInstallmentCols }, (_, i) => i),
    [maxInstallmentCols]
  );

  // Column totals for footer
  const columnTotals = useMemo(() => {
    const perInstallment = installmentColIndices.map((idx) =>
      filteredRows.reduce((sum, r) => sum + (r.verifiedInstallments[idx]?.amountPaid || 0), 0)
    );
    const totalPaid = filteredRows.reduce((sum, r) => sum + r.totalVerifiedPaid, 0);
    const totalRemaining = filteredRows.reduce((sum, r) => sum + r.remaining, 0);
    const totalTagihan = filteredRows.reduce((sum, r) => sum + r.source.totalBam, 0);
    return { perInstallment, totalPaid, totalRemaining, totalTagihan };
  }, [filteredRows, installmentColIndices]);

  const handleExportExcel = () => {
    const excelRows = filteredRows.map((r, idx) => {
      const base: Record<string, any> = {
        No: idx + 1,
        'No. Pendaftaran': r.source.registrationNumber,
        'Nama Calon Murid': r.source.fullName,
        'L/P': r.source.gender === 'Perempuan' ? 'Akhwat (P)' : 'Ikhwan (L)',
        'Total BAM Awal': r.source.grossBam ?? r.source.totalBam,
        'Kategori Potongan': r.source.discount ? getBamDiscountLabel(r.source.discount) : '-',
        'Nominal Potongan': r.source.discountAmount || 0,
        'Tagihan Bersih BAM': r.source.totalBam,
      };
      installmentColIndices.forEach((colIdx) => {
        const entry = r.verifiedInstallments[colIdx];
        const num = colIdx + 1;
        base[`Tgl Angsuran ${num}`] = entry ? formatIndonesianDate(entry.paymentDate) : '-';
        base[`Nominal Angsuran ${num}`] = entry ? entry.amountPaid : 0;
      });
      base['Total Dibayar'] = r.totalVerifiedPaid;
      base['Sisa Tagihan'] = r.remaining;
      base['Status'] = r.overallStatus;
      return base;
    });

    exportToExcel(
      excelRows,
      `Riwayat_Angsuran_BAM_Per_Calon_Murid_${new Date().toISOString().split('T')[0]}`,
      'Riwayat Angsuran BAM',
      {
        title: 'REKAPITULASI RIWAYAT ANGSURAN / CICILAN BAM PER CALON MURID',
        schoolName: schoolInfo?.name || 'SMP AL-HADIID CILEUNGSI',
        academicYear: schoolInfo?.academicYear || '2027/2028',
        printDate: new Date().toLocaleDateString('id-ID'),
      }
    );
  };

  const printableHtml = useMemo(() => {
    const printedAt = new Date().toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const thInstallments = installmentColIndices
      .map((i) => `<th>Angsuran ${i + 1}<br/><span style="font-weight:400;font-size:8px;">(Tanggal &amp; Nominal)</span></th>`)
      .join('');

    const tbodyRows =
      filteredRows.length === 0
        ? `<tr><td colspan="${6 + maxInstallmentCols}" style="text-align:center;padding:20px;color:#64748b;font-style:italic;">Tidak ada data calon murid sesuai filter.</td></tr>`
        : filteredRows
            .map((r, idx) => {
              const tdInst = installmentColIndices
                .map((colIdx) => {
                  const entry = r.verifiedInstallments[colIdx];
                  if (!entry) return `<td style="text-align:center;color:#94a3b8;">-</td>`;
                  return `
                    <td style="text-align:right;">
                      <div style="font-size:8.5px;color:#475569;">${escapeHtml(formatIndonesianDate(entry.paymentDate))}</div>
                      <div style="font-weight:700;font-family:monospace;color:#047857;">${escapeHtml(formatRupiah(entry.amountPaid))}</div>
                    </td>`;
                })
                .join('');

              const badgeStyle =
                r.overallStatus === 'Lunas'
                  ? 'background:#dcfce7;color:#166534;'
                  : r.overallStatus === 'Diangsur'
                  ? 'background:#fef3c7;color:#92400e;'
                  : 'background:#f1f5f9;color:#475569;';

              return `
                <tr>
                  <td style="text-align:center;">${idx + 1}</td>
                  <td>
                    <div style="font-weight:700;color:#0f172a;">${escapeHtml(r.source.fullName)}</div>
                    <div style="font-size:8.5px;color:#64748b;font-family:monospace;">${escapeHtml(r.source.registrationNumber)} • ${r.source.gender === 'Perempuan' ? 'Akhwat' : 'Ikhwan'}</div>
                    ${(r.source.discountAmount || 0) > 0 ? `<div style="font-size:8px;color:#6d28d9;font-weight:700;">Diskon ${escapeHtml(getBamDiscountLabel(r.source.discount))}: -${escapeHtml(formatRupiah(r.source.discountAmount || 0))}</div>` : ''}
                  </td>
                  ${tdInst}
                  <td style="text-align:right;font-family:monospace;font-weight:700;color:#047857;">${escapeHtml(formatRupiah(r.totalVerifiedPaid))}</td>
                  <td style="text-align:right;font-family:monospace;font-weight:700;color:${r.remaining === 0 ? '#047857' : '#be123c'};">${r.remaining === 0 ? 'Rp 0' : escapeHtml(formatRupiah(r.remaining))}</td>
                  <td style="text-align:center;"><span style="display:inline-block;padding:2px 6px;border-radius:999px;font-size:8.5px;font-weight:700;${badgeStyle}">${escapeHtml(r.overallStatus)}</span></td>
                </tr>`;
            })
            .join('');

    const totalInstCells = columnTotals.perInstallment
      .map((val) => `<td style="text-align:right;font-family:monospace;font-weight:800;">${val > 0 ? escapeHtml(formatRupiah(val)) : '-'}</td>`)
      .join('');

    return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Rekap Riwayat Angsuran BAM per Calon Murid</title>
  <style>
    @page { size: landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 10px; color: #0f172a; margin: 0; padding: 14px; }
    .kop { text-align: center; border-bottom: 3px double #065f46; padding-bottom: 8px; margin-bottom: 12px; }
    .kop h1 { margin: 0; font-size: 15px; color: #064e3b; }
    .kop p { margin: 2px 0 0; font-size: 9.5px; color: #475569; }
    .title { text-align: center; margin-bottom: 10px; }
    .title h2 { margin: 0; font-size: 12px; text-transform: uppercase; }
    .title span { font-size: 9px; color: #64748b; }
    table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 6px; vertical-align: middle; }
    th { background: #064e3b; color: #fff; font-size: 9px; text-transform: uppercase; }
    tr:nth-child(even) td { background: #f8fafc; }
    tfoot td { background: #e2e8f0 !important; font-weight: 800; }
  </style>
</head>
<body>
  <div class="kop">
    <h1>${escapeHtml(schoolInfo?.name || 'SMP AL-HADIID CILEUNGSI')}</h1>
    <p>${escapeHtml(schoolInfo?.address || '')}</p>
    <p>Panitia SPMB TP ${escapeHtml(schoolInfo?.academicYear || '2027/2028')}</p>
  </div>
  <div class="title">
    <h2>Rekapitulasi Riwayat Angsuran / Cicilan BAM per Calon Murid</h2>
    <span>Dicetak: ${escapeHtml(printedAt)} • Total ditampilkan: ${filteredRows.length} calon murid</span>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:28px;">No</th>
        <th style="text-align:left;min-width:150px;">Nama Calon Murid</th>
        ${thInstallments}
        <th style="text-align:right;width:90px;">Total Dibayar</th>
        <th style="text-align:right;width:90px;">Sisa Tagihan</th>
        <th style="width:72px;">Status</th>
      </tr>
    </thead>
    <tbody>${tbodyRows}</tbody>
    <tfoot>
      <tr>
        <td colspan="2" style="text-align:right;">TOTAL KESELURUHAN (${filteredRows.length} SISWA):</td>
        ${totalInstCells}
        <td style="text-align:right;font-family:monospace;color:#065f46;">${escapeHtml(formatRupiah(columnTotals.totalPaid))}</td>
        <td style="text-align:right;font-family:monospace;color:#be123c;">${escapeHtml(formatRupiah(columnTotals.totalRemaining))}</td>
        <td style="text-align:center;">-</td>
      </tr>
    </tfoot>
  </table>
</body>
</html>`;
  }, [filteredRows, installmentColIndices, maxInstallmentCols, columnTotals, schoolInfo]);

  const handleDownloadPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 10;
    const contentW = pageW - margin * 2;
    let y = 14;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(6, 78, 59);
    doc.text(schoolInfo?.name || 'SMP AL-HADIID CILEUNGSI', pageW / 2, y, { align: 'center' });
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `REKAPITULASI RIWAYAT ANGSURAN / CICILAN BAM PER CALON MURID • TP ${schoolInfo?.academicYear || '2027/2028'}`,
      pageW / 2,
      y,
      { align: 'center' }
    );
    y += 3;
    doc.setDrawColor(6, 95, 70);
    doc.setLineWidth(0.6);
    doc.line(margin, y, pageW - margin, y);
    y += 5;

    const noW = 9;
    const nameW = 54;
    const totalW = 28;
    const remW = 28;
    const statusW = 20;
    const instPoolW = Math.max(40, contentW - (noW + nameW + totalW + remW + statusW));
    const instW = instPoolW / maxInstallmentCols;

    const drawHeader = () => {
      doc.setFillColor(6, 78, 59);
      doc.rect(margin, y, contentW, 8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(255, 255, 255);
      let x = margin;
      doc.text('No', x + noW / 2, y + 5, { align: 'center' });
      x += noW;
      doc.text('Nama Calon Murid', x + 2, y + 5);
      x += nameW;
      installmentColIndices.forEach((i) => {
        doc.text(`Angsuran ${i + 1}`, x + instW / 2, y + 5, { align: 'center' });
        x += instW;
      });
      doc.text('Total Dibayar', x + totalW - 1.5, y + 5, { align: 'right' });
      x += totalW;
      doc.text('Sisa Tagihan', x + remW - 1.5, y + 5, { align: 'right' });
      x += remW;
      doc.text('Status', x + statusW / 2, y + 5, { align: 'center' });
      y += 8;
    };

    drawHeader();

    filteredRows.forEach((r, idx) => {
      const rowH = 10.5;
      if (y + rowH > 195) {
        doc.addPage();
        y = 14;
        drawHeader();
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentW, rowH, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, contentW, rowH, 'S');

      let x = margin;
      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(51, 65, 85);
      doc.text(String(idx + 1), x + noW / 2, y + 6, { align: 'center' });
      x += noW;

      doc.setTextColor(15, 23, 42);
      doc.text((r.source.fullName || '-').slice(0, 30), x + 1.5, y + 4.4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(100, 116, 139);
      doc.text(`${r.source.registrationNumber} • ${r.source.gender === 'Perempuan' ? 'Akhwat' : 'Ikhwan'}`, x + 1.5, y + 8);
      x += nameW;

      installmentColIndices.forEach((colIdx) => {
        const entry = r.verifiedInstallments[colIdx];
        if (!entry) {
          doc.setFontSize(6.5);
          doc.setTextColor(148, 163, 184);
          doc.text('-', x + instW / 2, y + 6, { align: 'center' });
        } else {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.8);
          doc.setTextColor(71, 85, 105);
          doc.text(formatIndonesianDate(entry.paymentDate), x + instW - 1.5, y + 4.2, { align: 'right' });
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.8);
          doc.setTextColor(4, 120, 87);
          doc.text(formatRupiah(entry.amountPaid), x + instW - 1.5, y + 8.2, { align: 'right' });
        }
        x += instW;
      });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(4, 120, 87);
      doc.text(formatRupiah(r.totalVerifiedPaid), x + totalW - 1.5, y + 6, { align: 'right' });
      x += totalW;

      doc.setTextColor(r.remaining === 0 ? 4 : 190, r.remaining === 0 ? 120 : 18, r.remaining === 0 ? 87 : 60);
      doc.text(r.remaining === 0 ? 'Rp 0' : formatRupiah(r.remaining), x + remW - 1.5, y + 6, { align: 'right' });
      x += remW;

      doc.setFontSize(6.2);
      doc.setTextColor(r.overallStatus === 'Lunas' ? 22 : r.overallStatus === 'Diangsur' ? 146 : 71, r.overallStatus === 'Lunas' ? 101 : r.overallStatus === 'Diangsur' ? 64 : 85, r.overallStatus === 'Lunas' ? 52 : r.overallStatus === 'Diangsur' ? 14 : 105);
      doc.text(r.overallStatus, x + statusW / 2, y + 6, { align: 'center' });

      y += rowH;
    });

    doc.save(`Riwayat_Angsuran_BAM_Admin_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  const handlePrintFromIframe = () => {
    try {
      const win = iframeRef.current?.contentWindow;
      if (win) {
        win.focus();
        win.print();
        return;
      }
    } catch {
      // fallback
    }
    handleDownloadPdf();
  };

  return (
    <div className="space-y-4">
      {/* Header & Summary KPI */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Riwayat Angsuran / Cicilan BAM per Calon Murid
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Menampilkan nama calon murid, tanggal &amp; nominal Angsuran 1, 2, 3 dan seterusnya secara otomatis.
                Kolom bertambah otomatis jika ada siswa dengan lebih dari 3 kali angsuran.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPrintPreviewOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Pratinjau &amp; Cetak</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
          </div>
        </div>

        {/* Summary Mini Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-bold uppercase text-slate-500">Siswa Tercatat Bayar</div>
            <div className="text-lg font-black text-slate-900 mt-0.5">{counts.withPay} / {counts.total}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="text-[10px] font-bold uppercase text-emerald-700">Total Angsuran Masuk</div>
            <div className="text-base sm:text-lg font-black font-mono text-emerald-800 mt-0.5">
              {formatRupiah(columnTotals.totalPaid)}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
            <div className="text-[10px] font-bold uppercase text-amber-800">Lunas / Diangsur</div>
            <div className="text-lg font-black text-amber-900 mt-0.5">
              {counts.lunas} <span className="text-xs font-semibold text-amber-700">Lunas</span> • {counts.diangsur} <span className="text-xs font-semibold text-amber-700">Cicilan</span>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200">
            <div className="text-[10px] font-bold uppercase text-rose-700">Sisa Tagihan (Tampil)</div>
            <div className="text-base sm:text-lg font-black font-mono text-rose-800 mt-0.5">
              {formatRupiah(columnTotals.totalRemaining)}
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-1">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama calon murid / no. pendaftaran..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilterType)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
            >
              <option value="has_payment">Ada Pembayaran / Pending ({counts.withPay})</option>
              <option value="all">Semua Calon Murid ({counts.total})</option>
              <option value="Diangsur">Status: Diangsur / Cicilan ({counts.diangsur})</option>
              <option value="Lunas">Status: Lunas ({counts.lunas})</option>
              <option value="Belum Bayar">Status: Belum Bayar ({counts.belum})</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value as GenderFilterType)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
            >
              <option value="all">Semua Gender</option>
              <option value="Laki-laki">Ikhwan (L)</option>
              <option value="Perempuan">Akhwat (P)</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
            >
              <option value="payment_first">Urut: Pembayaran Dulu</option>
              <option value="name_asc">Urut: Abjad A - Z</option>
              <option value="name_desc">Urut: Abjad Z - A</option>
              <option value="paid_desc">Urut: Nominal Terbesar</option>
            </select>
          </div>

          <div className="md:col-span-1">
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('has_payment');
                setGenderFilter('all');
                setSortMode('payment_first');
              }}
              title="Reset Filter"
              className="w-full py-2 px-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Matrix Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-900 text-white text-[10px] uppercase tracking-wide font-bold">
              <tr>
                <th className="px-3 py-3 text-center w-10 sticky left-0 bg-slate-900 z-10">No</th>
                <th className="px-3 py-3 min-w-[210px] sticky left-10 bg-slate-900 z-10 border-r border-slate-700">
                  Nama Calon Murid
                </th>
                {installmentColIndices.map((idx) => (
                  <th key={idx} className="px-3 py-3 text-right min-w-[135px] border-r border-slate-700/60">
                    <div>Angsuran {idx + 1}</div>
                    <div className="text-[9px] font-normal text-slate-300 normal-case">Tanggal &amp; Nominal</div>
                  </th>
                ))}
                <th className="px-3 py-3 text-right min-w-[125px] bg-emerald-950">Total Dibayar</th>
                <th className="px-3 py-3 text-right min-w-[125px] bg-rose-950">Sisa Tagihan</th>
                <th className="px-3 py-3 text-center min-w-[105px]">Status</th>
                <th className="px-3 py-3 text-center w-20">Detail</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6 + maxInstallmentCols} className="p-10 text-center">
                    <AlertCircle className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                    <div className="text-xs font-bold text-slate-700">
                      Tidak ada riwayat angsuran BAM yang cocok dengan filter saat ini.
                    </div>
                    <button
                      type="button"
                      onClick={() => setStatusFilter('all')}
                      className="mt-3 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer hover:bg-emerald-700"
                    >
                      Tampilkan Semua Calon Murid ({counts.total})
                    </button>
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => (
                  <tr key={row.source.student.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-3 py-3 text-center font-mono text-slate-500 font-semibold sticky left-0 bg-white">
                      {idx + 1}
                    </td>

                    <td className="px-3 py-3 sticky left-10 bg-white border-r border-slate-100">
                      <div className="font-bold text-slate-900 leading-snug">{row.source.fullName}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px]">
                        <span className="font-mono text-slate-500">{row.source.registrationNumber}</span>
                        <span
                          className={`px-1.5 py-0.2 rounded font-bold ${
                            row.source.gender === 'Perempuan'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-sky-50 text-sky-700'
                          }`}
                        >
                          {row.source.gender === 'Perempuan' ? 'Akhwat' : 'Ikhwan'}
                        </span>
                        {row.source.discount && (row.source.discountAmount || 0) > 0 && (
                          <span className="px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 font-bold">
                            Diskon {getBamDiscountLabel(row.source.discount)}: −{formatRupiah(row.source.discountAmount || 0)}
                          </span>
                        )}
                        {row.pendingCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 font-bold">
                            <Clock className="w-2.5 h-2.5" />
                            {row.pendingCount} Pending
                          </span>
                        )}
                      </div>
                    </td>

                    {installmentColIndices.map((colIdx) => {
                      const entry = row.verifiedInstallments[colIdx];
                      if (!entry) {
                        return (
                          <td key={colIdx} className="px-3 py-3 text-center text-slate-300 font-mono border-r border-slate-100/80">
                            -
                          </td>
                        );
                      }
                      return (
                        <td key={colIdx} className="px-3 py-3 text-right border-r border-slate-100/80 whitespace-nowrap">
                          <div className="text-[10px] font-medium text-slate-500">
                            {formatIndonesianDate(entry.paymentDate)}
                          </div>
                          <div className="font-mono font-extrabold text-emerald-700 text-xs mt-0.5">
                            {formatRupiah(entry.amountPaid)}
                          </div>
                        </td>
                      );
                    })}

                    <td className="px-3 py-3 text-right font-mono font-extrabold text-emerald-800 bg-emerald-50/40 whitespace-nowrap">
                      {formatRupiah(row.totalVerifiedPaid)}
                    </td>

                    <td className={`px-3 py-3 text-right font-mono font-extrabold whitespace-nowrap ${
                      row.remaining === 0 ? 'text-emerald-700 bg-emerald-50/40' : 'text-rose-700 bg-rose-50/30'
                    }`}>
                      {row.remaining === 0 ? 'Rp 0 (Lunas)' : formatRupiah(row.remaining)}
                    </td>

                    <td className="px-3 py-3 text-center">
                      {row.overallStatus === 'Lunas' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          Lunas
                        </span>
                      ) : row.overallStatus === 'Diangsur' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                          <Clock className="w-3 h-3" />
                          Diangsur
                        </span>
                      ) : row.overallStatus === 'Menunggu Verifikasi' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
                          Pending
                        </span>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                          Belum Bayar
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-3 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectStudentDetail(row.source.registrationNumber, row.source.student.id)
                        }
                        title="Lihat detail & kuitansi siswa"
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 border border-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Detail</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>

            {filteredRows.length > 0 && (
              <tfoot className="bg-slate-100 border-t-2 border-slate-300 text-xs font-extrabold text-slate-900">
                <tr>
                  <td colSpan={2} className="px-3 py-3 text-right sticky left-0 bg-slate-100 border-r border-slate-200">
                    TOTAL ({filteredRows.length} CALON MURID):
                  </td>
                  {columnTotals.perInstallment.map((val, idx) => (
                    <td key={idx} className="px-3 py-3 text-right font-mono text-emerald-800 border-r border-slate-200 whitespace-nowrap">
                      {val > 0 ? formatRupiah(val) : '-'}
                    </td>
                  ))}
                  <td className="px-3 py-3 text-right font-mono text-emerald-900 bg-emerald-100/80 whitespace-nowrap">
                    {formatRupiah(columnTotals.totalPaid)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-rose-800 bg-rose-100/70 whitespace-nowrap">
                    {formatRupiah(columnTotals.totalRemaining)}
                  </td>
                  <td colSpan={2} className="px-3 py-3 text-center text-[10px] text-slate-500">
                    Tagihan: {formatRupiah(columnTotals.totalTagihan)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Printable Preview Modal (iframe srcDoc so never blank) */}
      {printPreviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPrintPreviewOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-6xl w-full h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-700" />
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900">
                    Pratinjau Cetak Riwayat Angsuran / Cicilan BAM per Calon Murid
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Landscape A4 • {filteredRows.length} calon murid • {maxInstallmentCols} kolom angsuran
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintFromIframe}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(false)}
                  className="w-8 h-8 rounded-full hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                  aria-label="Tutup pratinjau"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-200 p-3 overflow-hidden">
              <iframe
                ref={iframeRef}
                title="Pratinjau Cetak Rekap Angsuran BAM Admin"
                srcDoc={printableHtml}
                className="w-full h-full bg-white rounded-xl border border-slate-300 shadow-inner"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
