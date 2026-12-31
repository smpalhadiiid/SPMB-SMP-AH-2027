import React, { useEffect, useMemo, useState } from 'react';
import { BamDiscountConfig, BamPaymentRecord, StudentData } from '../../types';
import {
  calculateBamRemaining,
  getBamPaymentStatus,
} from '../../utils/bamPricing';
import { getBamDiscountLabel } from '../../utils/bamDiscount';
import { formatIndonesianDate, formatRupiah } from '../../utils/bamInstallmentHistory';
import {
  X,
  Pencil,
  Save,
  Trash2,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Clock,
  XCircle,
  Plus,
  AlertTriangle,
} from 'lucide-react';

export interface EditBamPaymentPayload {
  paymentId: string;
  isLegacyStudentField: boolean;
  amount: number;
  paymentDate: string;
  paymentMethod: string;
  status: 'verified' | 'pending' | 'rejected';
  notes: string;
  rejectionReason?: string;
}

interface EditBamPaymentModalProps {
  isOpen: boolean;
  student: StudentData | null;
  grossBam: number;
  discount?: BamDiscountConfig | null;
  totalBam: number;
  currentTotalPaid: number;
  records: BamPaymentRecord[];
  initialRecordId?: string | null;
  onClose: () => void;
  onSave: (payload: EditBamPaymentPayload) => Promise<void>;
  onDelete: (paymentId: string, isLegacyStudentField: boolean) => Promise<void>;
  onOpenNewPayment?: () => void;
}

const DEFAULT_METHODS = [
  'Transfer Bank BSI',
  'Transfer Bank Mandiri',
  'Tunai di Kasir Sekolah',
];

function getRecordStatus(p: BamPaymentRecord): 'verified' | 'pending' | 'rejected' {
  if (p.status === 'rejected' || p.verificationStatus === 'rejected') return 'rejected';
  if (p.status === 'pending' || p.verificationStatus === 'pending') return 'pending';
  return 'verified';
}

function getDateInputValue(raw?: string): string {
  if (!raw) return new Date().toISOString().split('T')[0];
  const match = String(raw).match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(raw);
  if (!isNaN(parsed.getTime())) return parsed.toISOString().split('T')[0];
  return new Date().toISOString().split('T')[0];
}

export const EditBamPaymentModal: React.FC<EditBamPaymentModalProps> = ({
  isOpen,
  student,
  grossBam,
  discount,
  totalBam,
  currentTotalPaid,
  records,
  initialRecordId,
  onClose,
  onSave,
  onDelete,
  onOpenNewPayment,
}) => {
  const sortedRecords = useMemo(() => {
    return [...records].sort((a, b) => {
      const da = a.paymentDate || a.createdAt || '';
      const db = b.paymentDate || b.createdAt || '';
      return da.localeCompare(db);
    });
  }, [records]);

  const hasLegacyOnly =
    sortedRecords.length === 0 &&
    Boolean(student?.initialPaymentAmount && Number(student.initialPaymentAmount) > 0);

  const [selectedId, setSelectedId] = useState<string>('');
  const [amountStr, setAmountStr] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>('Transfer Bank BSI');
  const [status, setStatus] = useState<'verified' | 'pending' | 'rejected'>('verified');
  const [notes, setNotes] = useState<string>('');
  const [rejectionReason, setRejectionReason] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadRecordIntoForm = (rec: BamPaymentRecord) => {
    setSelectedId(rec.id);
    setAmountStr(String(Number(rec.amountPaid) || 0));
    setPaymentDate(getDateInputValue(rec.paymentDate || rec.createdAt));
    setPaymentMethod(rec.paymentMethod || 'Transfer Bank BSI');
    setStatus(getRecordStatus(rec));
    setNotes(rec.notes || '');
    setRejectionReason(rec.rejectionReason || '');
    setErrorMsg('');
    setConfirmDelete(false);
  };

  useEffect(() => {
    if (!isOpen || !student) return;
    setErrorMsg('');
    setConfirmDelete(false);

    if (sortedRecords.length > 0) {
      const preferred =
        (initialRecordId && sortedRecords.find((r) => r.id === initialRecordId)) ||
        [...sortedRecords].reverse().find((r) => getRecordStatus(r) === 'verified') ||
        sortedRecords[sortedRecords.length - 1];
      if (preferred) loadRecordIntoForm(preferred);
      return;
    }

    if (hasLegacyOnly) {
      setSelectedId('__legacy__');
      setAmountStr(String(Number(student.initialPaymentAmount) || 0));
      setPaymentDate(getDateInputValue(student.initialPaymentDate));
      setPaymentMethod('Transfer Bank BSI');
      const st =
        student.initialPaymentStatus === 'pending' || student.initialPaymentStatus === 'rejected'
          ? student.initialPaymentStatus
          : 'verified';
      setStatus(st);
      setNotes(student.initialPaymentNotes || '');
      setRejectionReason('');
    } else {
      setSelectedId('');
    }
  }, [isOpen, student, sortedRecords, initialRecordId, hasLegacyOnly]);

  if (!isOpen || !student) return null;

  const isLegacyMode = hasLegacyOnly && selectedId === '__legacy__';
  const parsedAmount = Math.max(0, Math.round(Number(amountStr.replace(/[^\d]/g, '')) || 0));

  const methodOptions = DEFAULT_METHODS.includes(paymentMethod)
    ? DEFAULT_METHODS
    : [paymentMethod, ...DEFAULT_METHODS];

  // Live preview of totals after edit
  const previewTotalPaid = (() => {
    if (isLegacyMode) {
      return status === 'verified' ? parsedAmount : 0;
    }
    const othersSum = sortedRecords
      .filter((r) => r.id !== selectedId && getRecordStatus(r) === 'verified')
      .reduce((acc, r) => acc + (Number(r.amountPaid) || 0), 0);
    return othersSum + (status === 'verified' ? parsedAmount : 0);
  })();

  const previewRemaining = calculateBamRemaining(totalBam, previewTotalPaid);
  const previewStatus = getBamPaymentStatus(totalBam, previewTotalPaid);
  const discountAmount = Math.max(0, grossBam - totalBam);

  const handleSave = async () => {
    if (!selectedId) return;
    if (parsedAmount <= 0) {
      setErrorMsg('Nominal pembayaran harus lebih dari Rp 0.');
      return;
    }
    if (!paymentDate) {
      setErrorMsg('Tanggal pembayaran wajib diisi.');
      return;
    }
    if (status === 'rejected' && !rejectionReason.trim()) {
      setErrorMsg('Alasan penolakan wajib diisi jika status diubah menjadi Ditolak.');
      return;
    }

    setErrorMsg('');
    setIsSaving(true);
    try {
      await onSave({
        paymentId: selectedId,
        isLegacyStudentField: isLegacyMode,
        amount: parsedAmount,
        paymentDate,
        paymentMethod,
        status,
        notes: notes.trim(),
        rejectionReason: status === 'rejected' ? rejectionReason.trim() : undefined,
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan perubahan pembayaran.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    setErrorMsg('');
    setIsSaving(true);
    try {
      await onDelete(selectedId, isLegacyMode);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menghapus data pembayaran.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4 border border-slate-200 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Pencil className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-slate-900 text-base">
                Edit Pembayaran BAM
              </h3>
              <p className="text-xs text-slate-500 font-semibold">
                {student.fullName} ({student.registrationNumber})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            aria-label="Tutup modal edit"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Empty State */}
        {!hasLegacyOnly && sortedRecords.length === 0 ? (
          <div className="py-8 text-center space-y-3">
            <AlertCircle className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-700">
              Belum ada data pembayaran BAM untuk diedit.
            </div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Calon murid ini belum memiliki riwayat pembayaran. Silakan tambahkan pembayaran baru terlebih dahulu.
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              {onOpenNewPayment && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenNewPayment();
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Input Pembayaran Baru</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Select Transaction if multiple */}
            {sortedRecords.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wide text-slate-600 block">
                  Pilih Transaksi Pembayaran yang Akan Diedit ({sortedRecords.length} transaksi)
                </label>
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {sortedRecords.map((rec, idx) => {
                    const recStatus = getRecordStatus(rec);
                    const active = rec.id === selectedId;
                    return (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() => loadRecordIntoForm(rec)}
                        className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition-all flex items-center justify-between gap-2 cursor-pointer ${
                          active
                            ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-200'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            <span>Angsuran #{idx + 1}</span>
                            <span className="text-[10px] font-mono text-slate-400 truncate">
                              {rec.transactionNumber || rec.id.slice(0, 8)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatIndonesianDate(rec.paymentDate || rec.createdAt)} •{' '}
                            {rec.paymentMethod || 'Transfer Bank'}
                          </div>
                        </div>
                        <div className="text-right shrink-0 space-y-0.5">
                          <div className="font-mono font-extrabold text-emerald-700">
                            {formatRupiah(Number(rec.amountPaid) || 0)}
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              recStatus === 'verified'
                                ? 'bg-emerald-100 text-emerald-800'
                                : recStatus === 'pending'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {recStatus === 'verified' && <CheckCircle2 className="w-2.5 h-2.5" />}
                            {recStatus === 'pending' && <Clock className="w-2.5 h-2.5" />}
                            {recStatus === 'rejected' && <XCircle className="w-2.5 h-2.5" />}
                            <span>
                              {recStatus === 'verified'
                                ? 'Terverifikasi'
                                : recStatus === 'pending'
                                ? 'Pending'
                                : 'Ditolak'}
                            </span>
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {isLegacyMode && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Data pembayaran ini tersimpan langsung pada profil siswa (belum ada baris transaksi terpisah). Perubahan akan langsung memperbarui nominal pembayaran siswa.
                </span>
              </div>
            )}

            {/* Edit Form */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Nominal Pembayaran (Rp) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-extrabold font-mono text-emerald-700 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Tanggal Pembayaran <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Metode Pembayaran</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                >
                  {methodOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Status Verifikasi</label>
                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as 'verified' | 'pending' | 'rejected')
                  }
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                >
                  <option value="verified">Terverifikasi (Masuk Hitungan)</option>
                  <option value="pending">Menunggu Verifikasi (Pending)</option>
                  <option value="rejected">Ditolak</option>
                </select>
              </div>
            </div>

            {status === 'rejected' && (
              <div className="text-xs">
                <label className="font-bold text-rose-700 block mb-1">
                  Alasan Penolakan <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Contoh: Salah input / nominal tidak sesuai mutasi rekening"
                  className="w-full p-2.5 border border-rose-300 rounded-xl bg-rose-50/40 font-medium focus:outline-none focus:ring-2 focus:ring-rose-400"
                />
              </div>
            )}

            <div className="text-xs">
              <label className="font-bold text-slate-700 block mb-1">Catatan / Keterangan</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan perbaikan atau keterangan angsuran..."
                className="w-full p-2.5 border border-slate-300 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            {/* Live Recalculation Summary */}
            <div className="p-3.5 bg-slate-900 text-white rounded-xl text-xs space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Simulasi Perhitungan Setelah Disimpan
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-purple-300">
                  <span>Potongan ({getBamDiscountLabel(discount)}):</span>
                  <span className="font-mono">-{formatRupiah(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-300">
                <span>{discountAmount > 0 ? 'Tagihan Bersih BAM:' : 'Total Tagihan BAM:'}</span>
                <span className="font-mono font-bold text-white">{formatRupiah(totalBam)}</span>
              </div>
              <div className="flex justify-between text-emerald-400">
                <span>Total Terbayar (Sebelumnya {formatRupiah(currentTotalPaid)}):</span>
                <span className="font-mono font-bold">{formatRupiah(previewTotalPaid)}</span>
              </div>
              <div className="flex justify-between items-center pt-1.5 border-t border-slate-700 font-extrabold">
                <span className="text-slate-200">Sisa / Status Baru:</span>
                <span className="font-mono text-amber-300">
                  {previewRemaining === 0 ? 'Rp 0' : formatRupiah(previewRemaining)} •{' '}
                  {previewStatus}
                </span>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Inline Delete Confirmation */}
            {confirmDelete && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 space-y-2 text-xs">
                <div className="flex items-start gap-2 text-rose-900 font-bold">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>
                    Hapus transaksi pembayaran ini? Total terbayar dan status BAM siswa akan dihitung ulang otomatis.
                  </span>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    disabled={isSaving}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={isSaving}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>Ya, Hapus Transaksi</span>
                  </button>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                disabled={isSaving || confirmDelete}
                className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Transaksi</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>{isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
