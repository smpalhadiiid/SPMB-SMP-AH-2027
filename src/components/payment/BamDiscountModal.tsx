import React, { useEffect, useState } from 'react';
import { BamDiscountCategory, BamDiscountConfig, StudentData } from '../../types';
import {
  BAM_DISCOUNT_PRESETS,
  computeNetBamTotal,
  getBamDiscountDefaultAmount,
} from '../../utils/bamDiscount';
import { formatRupiah } from '../../utils/bamInstallmentHistory';
import { X, Tag, Check, Loader2, Users, GraduationCap, Edit3, Ban } from 'lucide-react';

interface BamDiscountModalProps {
  isOpen: boolean;
  student: StudentData | null;
  grossBam: number;
  paidAmount: number;
  currentDiscount?: BamDiscountConfig | null;
  onClose: () => void;
  onSave: (config: BamDiscountConfig | null) => Promise<void> | void;
}

const CATEGORY_ORDER: BamDiscountCategory[] = ['none', 'saudara', 'melanjutkan', 'lainnya'];

const CATEGORY_ICONS: Record<BamDiscountCategory, React.FC<{ className?: string }>> = {
  none: Ban,
  saudara: Users,
  melanjutkan: GraduationCap,
  lainnya: Edit3,
};

export const BamDiscountModal: React.FC<BamDiscountModalProps> = ({
  isOpen,
  student,
  grossBam,
  paidAmount,
  currentDiscount,
  onClose,
  onSave,
}) => {
  const [category, setCategory] = useState<BamDiscountCategory>('none');
  const [manualAmount, setManualAmount] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const cat = currentDiscount?.category || 'none';
      setCategory(cat);
      setManualAmount(
        cat === 'lainnya'
          ? String(currentDiscount?.amount || '')
          : String(getBamDiscountDefaultAmount(cat))
      );
      setNotes(currentDiscount?.notes || '');
      setErrorMsg('');
    }
  }, [isOpen, currentDiscount]);

  if (!isOpen || !student) return null;

  const effectiveAmount =
    category === 'none'
      ? 0
      : category === 'lainnya'
      ? Math.max(0, Number(manualAmount) || 0)
      : getBamDiscountDefaultAmount(category);

  const previewConfig: BamDiscountConfig | null =
    category === 'none'
      ? null
      : { category, amount: effectiveAmount, notes: notes.trim() || undefined };

  const { discountAmount, netBam } = computeNetBamTotal(grossBam, previewConfig);
  const newRemaining = Math.max(0, netBam - paidAmount);

  const handleSelectCategory = (cat: BamDiscountCategory) => {
    setCategory(cat);
    setErrorMsg('');
    if (cat === 'lainnya') {
      if (currentDiscount?.category === 'lainnya') {
        setManualAmount(String(currentDiscount.amount || ''));
      } else {
        setManualAmount('');
      }
    } else {
      setManualAmount(String(getBamDiscountDefaultAmount(cat)));
    }
  };

  const handleSubmit = async () => {
    setErrorMsg('');
    if (category === 'lainnya') {
      const parsed = Number(manualAmount);
      if (!parsed || isNaN(parsed) || parsed <= 0) {
        setErrorMsg('Masukkan nominal potongan manual lebih dari Rp 0 untuk kategori Lainnya.');
        return;
      }
      if (parsed > grossBam) {
        setErrorMsg(`Nominal potongan tidak boleh melebihi total BAM (${formatRupiah(grossBam)}).`);
        return;
      }
    }

    setIsSaving(true);
    try {
      await onSave(
        category === 'none'
          ? null
          : {
              category,
              amount: effectiveAmount,
              notes: notes.trim() || undefined,
            }
      );
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan potongan/diskon BAM.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
              <Tag className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Atur Potongan / Diskon BAM
              </h3>
              <p className="text-xs text-slate-500">
                {student.fullName} ({student.registrationNumber})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {errorMsg}
            </div>
          )}

          {/* Category Cards */}
          <div className="space-y-2">
            <label className="block font-bold text-slate-700">Pilih Kategori Potongan / Diskon</label>
            <div className="grid grid-cols-1 gap-2">
              {CATEGORY_ORDER.map((cat) => {
                const preset = BAM_DISCOUNT_PRESETS[cat];
                const Icon = CATEGORY_ICONS[cat];
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleSelectCategory(cat)}
                    className={`w-full p-3.5 rounded-xl border text-left flex items-start justify-between gap-3 transition-all cursor-pointer ${
                      active
                        ? cat === 'none'
                          ? 'bg-slate-100 border-slate-400 ring-1 ring-slate-300'
                          : 'bg-purple-50 border-purple-400 ring-1 ring-purple-300'
                        : 'bg-white border-slate-200 hover:border-purple-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          active
                            ? cat === 'none'
                              ? 'bg-slate-700 text-white'
                              : 'bg-purple-600 text-white'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-extrabold text-slate-900">{preset.label}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{preset.description}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`font-mono font-extrabold text-xs ${
                          cat === 'none' ? 'text-slate-500' : 'text-purple-700'
                        }`}
                      >
                        {cat === 'lainnya'
                          ? 'Input Manual'
                          : cat === 'none'
                          ? 'Rp 0'
                          : `− ${formatRupiah(preset.defaultAmount)}`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Manual Input for Kategori Lainnya */}
          {category === 'lainnya' && (
            <div className="p-4 rounded-xl bg-purple-50/60 border border-purple-200 space-y-2.5">
              <div>
                <label className="block font-bold text-purple-900 mb-1">
                  Nominal Potongan Manual (Rp) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={grossBam}
                  value={manualAmount}
                  onChange={(e) => setManualAmount(e.target.value)}
                  placeholder="Contoh: 500000"
                  className="w-full px-3 py-2.5 rounded-xl border border-purple-300 bg-white font-mono font-extrabold text-sm text-purple-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div>
                <label className="block font-bold text-purple-900 mb-1">
                  Keterangan / Alasan Potongan
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: Beasiswa prestasi, keringanan khusus, dll."
                  className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
            </div>
          )}

          {/* Optional notes for Saudara / Melanjutkan */}
          {(category === 'saudara' || category === 'melanjutkan') && (
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Catatan Tambahan (Opsional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  category === 'saudara'
                    ? 'Contoh: Nama kakak / kelas saudara di Al-Hadiid'
                    : 'Contoh: Asal unit SDIT Al-Hadiid'
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>
          )}

          {/* Live Calculation Summary */}
          <div className="p-4 rounded-xl bg-slate-900 text-white space-y-1.5">
            <div className="flex justify-between text-slate-300">
              <span>Total BAM Awal:</span>
              <span className="font-mono font-bold">{formatRupiah(grossBam)}</span>
            </div>
            <div className="flex justify-between text-purple-300">
              <span>Potongan / Diskon ({BAM_DISCOUNT_PRESETS[category].shortLabel}):</span>
              <span className="font-mono font-bold">
                {discountAmount > 0 ? `− ${formatRupiah(discountAmount)}` : 'Rp 0'}
              </span>
            </div>
            <div className="flex justify-between text-white font-extrabold text-sm border-t border-slate-700 pt-1.5">
              <span>Total Tagihan Bersih:</span>
              <span className="font-mono text-amber-300">{formatRupiah(netBam)}</span>
            </div>
            <div className="flex justify-between text-emerald-400 text-[11px] pt-1">
              <span>Sudah Terbayar (Terverifikasi):</span>
              <span className="font-mono font-bold">{formatRupiah(paidAmount)}</span>
            </div>
            <div className="flex justify-between text-rose-300 font-bold text-xs">
              <span>Sisa Tagihan Setelah Diskon:</span>
              <span className="font-mono">
                {newRemaining === 0 ? 'Rp 0 (Lunas)' : formatRupiah(newRemaining)}
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSubmit}
            className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>Simpan Potongan / Diskon</span>
          </button>
        </div>
      </div>
    </div>
  );
};
