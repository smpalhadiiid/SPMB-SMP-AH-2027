import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  MinusCircle,
  Search,
  X,
  RefreshCw,
  ClipboardList,
  BookOpen,
} from 'lucide-react';
import {
  CbtAnswerDetailItem,
  CbtAnswerStats,
  fetchStudentAnswerReviewSupabase,
} from '../../services/cbtSupabaseService';

interface CbtAnswerReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  pesertaId: string;
  ujianId?: string;
  namaPeserta: string;
  registrationNumber?: string;
  nilaiTotal?: number;
  nilaiDiagnostik?: number;
  nilaiTpu?: number;
  nilaiDiniyyah?: number;
  statusKelulusan?: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  diagnostik: 'Tes Diagnostik',
  pengetahuan_umum: 'Pengetahuan Umum (TPU)',
  diniyyah: 'Diniyyah & Agama',
};

export const CbtAnswerReviewModal: React.FC<CbtAnswerReviewModalProps> = ({
  isOpen,
  onClose,
  pesertaId,
  ujianId,
  namaPeserta,
  registrationNumber,
  nilaiTotal,
  nilaiDiagnostik,
  nilaiTpu,
  nilaiDiniyyah,
  statusKelulusan,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [stats, setStats] = useState<CbtAnswerStats | null>(null);
  const [items, setItems] = useState<CbtAnswerDetailItem[]>([]);
  const [filterStatus, setFilterStatus] = useState<'all' | 'benar' | 'salah' | 'kosong'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!isOpen || !pesertaId) return;
    let isMounted = true;
    setIsLoading(true);
    setFilterStatus('all');
    setSearchQuery('');

    fetchStudentAnswerReviewSupabase(pesertaId, ujianId)
      .then((res) => {
        if (!isMounted) return;
        setStats(res.stats);
        setItems(res.items);
      })
      .catch((err) => {
        console.warn('Gagal memuat rincian jawaban peserta:', err);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, pesertaId, ujianId]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const matchFilter = filterStatus === 'all' || item.status === filterStatus;
      const matchSearch =
        !q ||
        item.pertanyaan.toLowerCase().includes(q) ||
        (CATEGORY_LABELS[item.kategoriKode] || item.kategoriKode).toLowerCase().includes(q) ||
        String(item.nomor).includes(q);
      return matchFilter && matchSearch;
    });
  }, [items, filterStatus, searchQuery]);

  if (!isOpen) return null;

  const totalSoal = stats?.totalSoal ?? items.length;
  const jumlahBenar = stats?.jumlahBenar ?? 0;
  const jumlahSalah = stats?.jumlahSalah ?? 0;
  const belumDijawab = stats?.belumDijawab ?? 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-start justify-between gap-4 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <ClipboardList className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="font-semibold">Rincian Jawaban Benar &amp; Salah CBT</span>
              {registrationNumber && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-200">{registrationNumber}</span>
                </>
              )}
            </div>
            <h4 className="text-lg font-bold text-white truncate">{namaPeserta}</h4>
            {nilaiTotal !== undefined && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300 tabular-nums pt-0.5">
                <span className="font-bold text-white">Nilai Akhir: {nilaiTotal}</span>
                {nilaiDiagnostik !== undefined && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Diagnostik: {nilaiDiagnostik}</span>
                  </>
                )}
                {nilaiTpu !== undefined && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>TPU: {nilaiTpu}</span>
                  </>
                )}
                {nilaiDiniyyah !== undefined && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Diniyyah: {nilaiDiniyyah}</span>
                  </>
                )}
                {statusKelulusan && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        statusKelulusan === 'LULUS'
                          ? 'text-emerald-400 font-bold'
                          : 'text-amber-300 font-bold'
                      }
                    >
                      {statusKelulusan}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
            aria-label="Tutup rincian jawaban"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary Stats & Filters */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 space-y-3 shrink-0">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white p-3 rounded-xl border border-slate-200">
              <div className="text-[11px] font-semibold text-slate-500">Total Soal</div>
              <div className="text-xl font-black text-slate-900 tabular-nums mt-0.5">{totalSoal}</div>
            </div>
            <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200">
              <div className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Jawaban Benar</span>
              </div>
              <div className="text-xl font-black text-emerald-800 tabular-nums mt-0.5">{jumlahBenar}</div>
            </div>
            <div className="bg-rose-50 p-3 rounded-xl border border-rose-200">
              <div className="text-[11px] font-semibold text-rose-700 flex items-center gap-1">
                <XCircle className="w-3.5 h-3.5" />
                <span>Jawaban Salah</span>
              </div>
              <div className="text-xl font-black text-rose-800 tabular-nums mt-0.5">{jumlahSalah}</div>
            </div>
            <div className="bg-slate-100 p-3 rounded-xl border border-slate-200">
              <div className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                <MinusCircle className="w-3.5 h-3.5" />
                <span>Tidak Dijawab</span>
              </div>
              <div className="text-xl font-black text-slate-700 tabular-nums mt-0.5">{belumDijawab}</div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto">
              {(
                [
                  { id: 'all', label: `Semua (${totalSoal})` },
                  { id: 'benar', label: `Benar (${jumlahBenar})` },
                  { id: 'salah', label: `Salah (${jumlahSalah})` },
                  { id: 'kosong', label: `Kosong (${belumDijawab})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterStatus(tab.id)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filterStatus === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Cari nomor atau isi soal..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Question List Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-white">
          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs">
              <RefreshCw className="w-6 h-6 animate-spin text-blue-600" />
              <span className="font-semibold">Memuat rincian jawaban dari database...</span>
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">Detail Jawaban Belum Tersedia</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Rekap nilai tersimpan, namun rincian per butir jawaban belum tercatat di tabel jawaban peserta untuk akun ini.
              </p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Tidak ada soal yang sesuai dengan filter atau kata kunci pencarian.
            </div>
          ) : (
            filteredItems.map((item) => {
              const options = [
                { letter: 'A', text: item.pilihanA },
                { letter: 'B', text: item.pilihanB },
                { letter: 'C', text: item.pilihanC },
                { letter: 'D', text: item.pilihanD },
              ];

              return (
                <div
                  key={item.soalId}
                  className={`p-4 rounded-2xl border space-y-3 ${
                    item.status === 'benar'
                      ? 'border-emerald-200 bg-emerald-50/30'
                      : item.status === 'salah'
                      ? 'border-rose-200 bg-rose-50/30'
                      : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <span className="font-black text-slate-900 tabular-nums">Soal No. {item.nomor}</span>
                      <span aria-hidden="true">·</span>
                      <span>{CATEGORY_LABELS[item.kategoriKode] || item.kategoriKode}</span>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      {item.status === 'benar' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>Benar</span>
                        </span>
                      ) : item.status === 'salah' ? (
                        <span className="inline-flex items-center gap-1 text-rose-700">
                          <XCircle className="w-4 h-4 text-rose-600" />
                          <span>Salah</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <MinusCircle className="w-4 h-4 text-slate-400" />
                          <span>Tidak Dijawab</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm font-semibold text-slate-900 leading-relaxed">
                    {item.pertanyaan}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {options.map((opt) => {
                      const isCorrectKey = opt.letter === item.kunciJawaban;
                      const isStudentChoice = opt.letter === item.jawabanPeserta;

                      let boxClass = 'bg-white border-slate-200 text-slate-700';
                      let tagText: string | null = null;
                      let tagClass = '';

                      if (isCorrectKey && isStudentChoice) {
                        boxClass = 'bg-emerald-100/80 border-emerald-400 text-emerald-950 font-semibold';
                        tagText = 'Jawaban Benar (Dipilih)';
                        tagClass = 'text-emerald-700';
                      } else if (isCorrectKey) {
                        boxClass = 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold';
                        tagText = 'Kunci Jawaban Benar';
                        tagClass = 'text-emerald-700';
                      } else if (isStudentChoice) {
                        boxClass = 'bg-rose-100/80 border-rose-400 text-rose-950 font-semibold';
                        tagText = 'Jawaban Salah (Dipilih)';
                        tagClass = 'text-rose-700';
                      }

                      return (
                        <div
                          key={opt.letter}
                          className={`p-2.5 rounded-xl border text-xs flex items-start gap-2.5 ${boxClass}`}
                        >
                          <span className="w-6 h-6 rounded-lg bg-white/80 border border-slate-300/70 flex items-center justify-center font-bold text-[11px] shrink-0 text-slate-800">
                            {opt.letter}
                          </span>
                          <div className="flex-1 min-w-0 space-y-0.5">
                            <div className="leading-snug">{opt.text}</div>
                            {tagText && (
                              <div className={`text-[10px] font-bold ${tagClass}`}>
                                {tagText}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500 tabular-nums">
            {totalSoal > 0
              ? `Menampilkan ${filteredItems.length} dari ${totalSoal} soal`
              : 'Rekap Jawaban CBT'}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
