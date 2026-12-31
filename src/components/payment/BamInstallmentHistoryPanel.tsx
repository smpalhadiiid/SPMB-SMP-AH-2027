import React, { useMemo, useRef, useState } from 'react';
import { BamDiscountConfig, BamPaymentRecord, SchoolInfo, StudentData } from '../../types';
import { getBamDiscountLabel } from '../../utils/bamDiscount';
import {
  BamInstallmentEntry,
  buildBamHistoryPrintableHtml,
  buildBamInstallmentSummary,
  downloadBamHistoryPdf,
  formatIndonesianDate,
  formatRupiah,
} from '../../utils/bamInstallmentHistory';
import { generatePaymentReceiptPDF } from '../../utils/pdfGenerator';
import {
  CheckCircle2,
  Clock,
  XCircle,
  Download,
  Printer,
  Eye,
  CreditCard,
  List,
  GitCommitVertical,
  AlertCircle,
  X,
  FileText,
  Wallet,
  Pencil,
} from 'lucide-react';

interface BamInstallmentHistoryPanelProps {
  records: BamPaymentRecord[];
  totalBamCost: number;
  grossBamCost?: number;
  discount?: BamDiscountConfig | null;
  student: Partial<StudentData>;
  schoolInfo: SchoolInfo;
  title?: string;
  compact?: boolean;
  onPreviewProof?: (entry: BamInstallmentEntry) => void;
  onEditEntry?: (entry: BamInstallmentEntry) => void;
}

type StatusFilter = 'all' | 'verified' | 'pending' | 'rejected';

export const BamInstallmentHistoryPanel: React.FC<BamInstallmentHistoryPanelProps> = ({
  records,
  totalBamCost,
  grossBamCost,
  discount,
  student,
  schoolInfo,
  title = 'Riwayat Angsuran / Cicilan Pembayaran BAM',
  compact = false,
  onPreviewProof,
  onEditEntry,
}) => {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [viewMode, setViewMode] = useState<'table' | 'timeline'>('table');
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const summary = useMemo(
    () => buildBamInstallmentSummary(records, totalBamCost, student),
    [records, totalBamCost, student]
  );

  const filteredEntries = useMemo(() => {
    if (filter === 'all') return summary.entries;
    return summary.entries.filter((e) => e.status === filter);
  }, [summary.entries, filter]);

  const printableHtml = useMemo(
    () => buildBamHistoryPrintableHtml(summary, student, schoolInfo),
    [summary, student, schoolInfo]
  );

  const handlePrintFromIframe = () => {
    try {
      const win = iframeRef.current?.contentWindow;
      if (win) {
        win.focus();
        win.print();
        return;
      }
    } catch {
      // Fallback below
    }
    downloadBamHistoryPdf(summary, student, schoolInfo);
  };

  const handleDownloadSingleReceipt = (entry: BamInstallmentEntry) => {
    generatePaymentReceiptPDF(
      {
        id: entry.transactionNumber || entry.id,
        amount: entry.amountPaid,
        payment_type: 'daftar_ulang',
        payment_date: entry.paymentDate || new Date().toISOString(),
        payment_method: entry.paymentMethod || 'Transfer Bank Syariah Indonesia (BSI)',
        status: 'verified',
        verified_by: entry.verifiedBy || 'Panitia Keuangan SPMB',
      },
      student as StudentData,
      schoolInfo
    );
  };

  const renderStatusBadge = (entry: BamInstallmentEntry) => {
    if (entry.status === 'verified') {
      return (
        <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] px-2 py-0.5 rounded-full font-bold whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3" />
          <span>{entry.isSettledByThisPayment ? 'Lunas' : 'Terverifikasi'}</span>
        </span>
      );
    }
    if (entry.status === 'pending') {
      return (
        <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-900 border border-amber-200 text-[10px] px-2 py-0.5 rounded-full font-bold whitespace-nowrap">
          <Clock className="w-3 h-3" />
          <span>Menunggu</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 bg-rose-100 text-rose-800 border border-rose-200 text-[10px] px-2 py-0.5 rounded-full font-bold whitespace-nowrap">
        <XCircle className="w-3 h-3" />
        <span>Ditolak</span>
      </span>
    );
  };

  const progressBarColor =
    summary.progressPercent >= 100
      ? 'bg-emerald-600'
      : summary.progressPercent >= 50
      ? 'bg-amber-500'
      : summary.progressPercent > 0
      ? 'bg-sky-500'
      : 'bg-slate-300';

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Header */}
      <div className={`px-4 ${compact ? 'py-3' : 'sm:px-5 py-4'} border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-extrabold text-slate-900">{title}</h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Urutan kronologis setiap pembayaran beserta akumulasi terbayar &amp; sisa tagihan.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPrintPreviewOpen(true)}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>Pratinjau &amp; Cetak</span>
          </button>
          <button
            type="button"
            onClick={() => downloadBamHistoryPdf(summary, student, schoolInfo)}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Rekap PDF</span>
          </button>
        </div>
      </div>

      {/* Progress & Metrics */}
      <div className={`p-4 ${compact ? 'space-y-3' : 'sm:p-5 space-y-4'} border-b border-slate-100`}>
        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700">
              Progres Pelunasan BAM ({summary.overallStatus})
            </span>
            <span className={`font-black font-mono ${summary.progressPercent >= 100 ? 'text-emerald-700' : 'text-slate-900'}`}>
              {summary.progressPercent}%
            </span>
          </div>
          <div className="w-full h-3 rounded-full bg-slate-100 border border-slate-200 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${progressBarColor}`}
              style={{ width: `${summary.progressPercent}%` }}
            />
          </div>
        </div>

        {/* Summary Mini Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-bold uppercase text-slate-500">
              {discount && discount.category !== 'none' && discount.amount > 0 ? 'Tagihan Bersih' : 'Total Kewajiban'}
            </div>
            <div className="text-xs sm:text-sm font-black font-mono text-slate-900 mt-0.5">
              {formatRupiah(summary.totalBamCost)}
            </div>
            {discount && discount.category !== 'none' && discount.amount > 0 && (
              <div className="text-[10px] font-semibold text-purple-700 mt-0.5 leading-tight">
                {grossBamCost ? `${formatRupiah(grossBamCost)} − ` : 'Diskon '}
                {formatRupiah(discount.amount)} ({getBamDiscountLabel(discount)})
              </div>
            )}
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <div className="text-[10px] font-bold uppercase text-emerald-700">
              Terverifikasi ({summary.verifiedCount}x)
            </div>
            <div className="text-xs sm:text-sm font-black font-mono text-emerald-800 mt-0.5">
              {formatRupiah(summary.totalVerifiedPaid)}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
            <div className="text-[10px] font-bold uppercase text-amber-800">
              Menunggu ({summary.pendingCount}x)
            </div>
            <div className="text-xs sm:text-sm font-black font-mono text-amber-900 mt-0.5">
              {formatRupiah(summary.totalPendingAmount)}
            </div>
          </div>
          <div className={`p-3 rounded-xl border ${summary.remainingBalance === 0 ? 'bg-emerald-50 border-emerald-300' : 'bg-rose-50/70 border-rose-200'}`}>
            <div className={`text-[10px] font-bold uppercase ${summary.remainingBalance === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              Sisa Tagihan
            </div>
            <div className={`text-xs sm:text-sm font-black font-mono mt-0.5 ${summary.remainingBalance === 0 ? 'text-emerald-800' : 'text-rose-800'}`}>
              {summary.remainingBalance === 0 ? 'Rp 0 (Lunas)' : formatRupiah(summary.remainingBalance)}
            </div>
          </div>
        </div>
      </div>

      {/* Filter & View Switcher Toolbar */}
      <div className="px-4 py-3 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all' as StatusFilter, label: `Semua (${summary.entries.length})` },
            { id: 'verified' as StatusFilter, label: `Terverifikasi (${summary.verifiedCount})` },
            { id: 'pending' as StatusFilter, label: `Menunggu (${summary.pendingCount})` },
            { id: 'rejected' as StatusFilter, label: `Ditolak (${summary.rejectedCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                filter === tab.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              viewMode === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>Tabel</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('timeline')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              viewMode === 'timeline' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <GitCommitVertical className="w-3.5 h-3.5" />
            <span>Timeline</span>
          </button>
        </div>
      </div>

      {/* Body: Empty State / Table / Timeline */}
      {filteredEntries.length === 0 ? (
        <div className="p-8 text-center space-y-2">
          <CreditCard className="w-9 h-9 text-slate-300 mx-auto" />
          <div className="text-xs font-bold text-slate-700">
            {summary.entries.length === 0
              ? 'Belum ada riwayat angsuran / pembayaran BAM.'
              : 'Tidak ada transaksi untuk filter status yang dipilih.'}
          </div>
          <p className="text-[11px] text-slate-500 max-w-md mx-auto">
            {summary.entries.length === 0
              ? 'Setiap pembayaran (DP, cicilan bertahap, atau pelunasan) yang dicatat admin maupun diunggah calon murid akan muncul secara berurutan di sini.'
              : 'Ubah filter ke "Semua" untuk melihat seluruh catatan transaksi.'}
          </p>
        </div>
      ) : viewMode === 'table' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] font-bold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">Tahap &amp; Transaksi</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Tanggal</th>
                <th className="px-3 py-2.5 text-right whitespace-nowrap">Nominal Bayar</th>
                <th className="px-3 py-2.5 text-right whitespace-nowrap">Akumulasi</th>
                <th className="px-3 py-2.5 text-right whitespace-nowrap">Sisa Saldo</th>
                <th className="px-3 py-2.5">Metode &amp; Catatan</th>
                <th className="px-3 py-2.5 text-center">Status</th>
                <th className="px-3 py-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredEntries.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="px-3 py-3">
                    <div className="font-bold text-slate-900">{entry.installmentLabel}</div>
                    <div className="font-mono text-[10px] text-slate-500 mt-0.5">{entry.transactionNumber}</div>
                  </td>
                  <td className="px-3 py-3 text-slate-700 text-[11px] whitespace-nowrap">
                    {formatIndonesianDate(entry.paymentDate)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                    {formatRupiah(entry.amountPaid)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">
                    {entry.status === 'verified' ? formatRupiah(entry.cumulativePaid) : '-'}
                  </td>
                  <td className={`px-3 py-3 text-right font-mono font-bold whitespace-nowrap ${
                    entry.status !== 'verified'
                      ? 'text-slate-400'
                      : entry.remainingBalance === 0
                      ? 'text-emerald-700'
                      : 'text-rose-600'
                  }`}>
                    {entry.status === 'verified'
                      ? (entry.remainingBalance === 0 ? 'Rp 0 (Lunas)' : formatRupiah(entry.remainingBalance))
                      : '-'}
                  </td>
                  <td className="px-3 py-3 text-[11px] max-w-[210px]">
                    <div className="font-medium text-slate-700">{entry.paymentMethod}</div>
                    {entry.notes && (
                      <div className="text-slate-500 text-[10px] truncate" title={entry.notes}>
                        {entry.notes}
                      </div>
                    )}
                    {entry.status === 'rejected' && entry.rejectionReason && (
                      <div className="mt-1 text-[10px] text-rose-700 font-semibold flex items-start gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
                        <span>{entry.rejectionReason}</span>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 text-center">
                    {renderStatusBadge(entry)}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-center gap-1.5">
                      {entry.proofUrl && onPreviewProof && (
                        <button
                          type="button"
                          onClick={() => onPreviewProof(entry)}
                          title="Lihat bukti transfer"
                          className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 cursor-pointer transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onEditEntry && (
                        <button
                          type="button"
                          onClick={() => onEditEntry(entry)}
                          title="Edit transaksi pembayaran ini"
                          className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      )}
                      {entry.status === 'verified' && (
                        <button
                          type="button"
                          onClick={() => handleDownloadSingleReceipt(entry)}
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 border border-slate-200 text-slate-700 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Download className="w-3 h-3" />
                          <span>Kuitansi</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="p-4 sm:p-5 space-y-4">
          {filteredEntries.map((entry, idx) => {
            const dotClass =
              entry.status === 'verified'
                ? 'bg-emerald-600 ring-emerald-100'
                : entry.status === 'pending'
                ? 'bg-amber-500 ring-amber-100'
                : 'bg-rose-500 ring-rose-100';

            return (
              <div key={entry.id} className="relative flex gap-3.5">
                {/* Vertical connector line */}
                {idx < filteredEntries.length - 1 && (
                  <div className="absolute left-[11px] top-6 -bottom-4 w-0.5 bg-slate-200" />
                )}
                <div className={`w-6 h-6 rounded-full ring-4 ${dotClass} text-white flex items-center justify-center shrink-0 mt-0.5 z-10 text-[10px] font-black`}>
                  {entry.status === 'verified' ? (entry.sequenceNumber || '✓') : entry.status === 'pending' ? '!' : '×'}
                </div>

                <div className="flex-1 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-extrabold text-slate-900">{entry.installmentLabel}</span>
                        {renderStatusBadge(entry)}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {formatIndonesianDate(entry.paymentDate)} • <span className="font-mono">{entry.transactionNumber}</span> • {entry.paymentMethod}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-black font-mono text-emerald-700">
                        {formatRupiah(entry.amountPaid)}
                      </div>
                    </div>
                  </div>

                  {entry.status === 'verified' && (
                    <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-slate-200/80">
                      <div>
                        <span className="text-slate-500">Akumulasi Terbayar: </span>
                        <span className="font-mono font-bold text-slate-900">{formatRupiah(entry.cumulativePaid)}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500">Sisa Saldo: </span>
                        <span className={`font-mono font-bold ${entry.remainingBalance === 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {entry.remainingBalance === 0 ? 'Rp 0 (Lunas)' : formatRupiah(entry.remainingBalance)}
                        </span>
                      </div>
                    </div>
                  )}

                  {entry.notes && (
                    <div className="text-[11px] text-slate-600 bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
                      <span className="font-semibold text-slate-700">Catatan:</span> {entry.notes}
                    </div>
                  )}

                  {entry.status === 'rejected' && entry.rejectionReason && (
                    <div className="text-[11px] text-rose-800 bg-rose-50 rounded-lg border border-rose-200 px-2.5 py-1.5 font-medium">
                      <span className="font-bold">Alasan Penolakan:</span> {entry.rejectionReason}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {entry.proofUrl && onPreviewProof && (
                      <button
                        type="button"
                        onClick={() => onPreviewProof(entry)}
                        className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Lihat Bukti</span>
                      </button>
                    )}
                    {onEditEntry && (
                      <button
                        type="button"
                        onClick={() => onEditEntry(entry)}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    )}
                    {entry.status === 'verified' && (
                      <button
                        type="button"
                        onClick={() => handleDownloadSingleReceipt(entry)}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Kuitansi PDF</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Printable Preview Modal (iframe srcDoc so preview is never blank) */}
      {printPreviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPrintPreviewOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full h-[88vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-700" />
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900">
                    Pratinjau Rekap Riwayat Angsuran BAM
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {student.fullName || 'Calon Murid'} ({student.registrationNumber || '-'})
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
                  onClick={() => downloadBamHistoryPdf(summary, student, schoolInfo)}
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
                title="Pratinjau Cetak Riwayat Angsuran BAM"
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
