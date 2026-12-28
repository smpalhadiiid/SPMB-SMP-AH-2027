import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { StudentData } from '../types';
import {
  DuplicateDetectionResult,
  getStudentCompletenessBadges,
} from '../utils/duplicateStudents';

interface DuplicateStudentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  duplicateResult: DuplicateDetectionResult;
  isDeleting: boolean;
  onDeleteStudents: (targets: StudentData[]) => Promise<void>;
}

const badgeClasses = (tone: 'emerald' | 'blue' | 'amber' | 'slate') => {
  if (tone === 'emerald') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (tone === 'blue') return 'bg-blue-100 text-blue-800 border-blue-200';
  if (tone === 'amber') return 'bg-amber-100 text-amber-800 border-amber-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
};

export const DuplicateStudentsModal: React.FC<DuplicateStudentsModalProps> = ({
  isOpen,
  onClose,
  duplicateResult,
  isDeleting,
  onDeleteStudents,
}) => {
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return duplicateResult.groups;
    return duplicateResult.groups.filter((g) => {
      if (g.title.toLowerCase().includes(q)) return true;
      if (g.reasons.some((r) => r.toLowerCase().includes(q))) return true;
      return g.students.some(
        (s) =>
          (s.registrationNumber || '').toLowerCase().includes(q) ||
          (s.userEmail || '').toLowerCase().includes(q) ||
          (s.nisn || '').toLowerCase().includes(q)
      );
    });
  }, [duplicateResult.groups, search]);

  if (!isOpen) return null;

  const allDuplicateStudents = duplicateResult.groups.flatMap((g) => g.students);
  const selectedStudents = allDuplicateStudents.filter((s) => selectedIds.includes(s.id));

  const recommendedDeletableIds = duplicateResult.groups.flatMap((g) =>
    g.students.filter((s) => s.id !== g.recommendedKeepId).map((s) => s.id)
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectRecommendedDuplicates = () => {
    setSelectedIds(recommendedDeletableIds);
  };

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  const handleDeleteSelected = async () => {
    if (selectedStudents.length === 0) return;
    await onDeleteStudents(selectedStudents);
    setSelectedIds([]);
  };

  const handleDeleteOne = async (student: StudentData) => {
    await onDeleteStudents([student]);
    setSelectedIds((prev) => prev.filter((id) => id !== student.id));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider mb-1">
              <AlertTriangle className="w-4 h-4" />
              <span>Khusus Superadmin — Pembersihan Data Ganda</span>
            </div>
            <h3 className="text-lg font-black">Kelola &amp; Hapus Data Ganda Calon Murid</h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Ditemukan <b>{duplicateResult.groups.length} kelompok</b> data ganda ({duplicateResult.duplicateStudentIds.size} baris total). Sistem menandai data paling lengkap sebagai <b>Disarankan Disimpan</b>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, no. reg, NISN, email..."
              className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={recommendedDeletableIds.length === 0 || isDeleting}
              onClick={handleSelectRecommendedDuplicates}
              className="px-3 py-2 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Pilih Semua Duplikat ({recommendedDeletableIds.length})</span>
            </button>
            {selectedIds.length > 0 && (
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleClearSelection}
                className="px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg font-semibold cursor-pointer"
              >
                Batal Pilih
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4 bg-slate-100/60">
          {filteredGroups.length === 0 ? (
            <div className="bg-white rounded-xl border border-emerald-200 p-8 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <div className="font-bold text-slate-800 text-sm">
                {duplicateResult.groups.length === 0
                  ? 'Tidak ada data ganda yang terdeteksi!'
                  : 'Tidak ada kelompok data ganda yang cocok dengan pencarian.'}
              </div>
            </div>
          ) : (
            filteredGroups.map((group) => {
              const allInGroupSelected = group.students.every((s) => selectedIds.includes(s.id));
              return (
                <div
                  key={group.key}
                  className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
                >
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-black text-slate-900 text-sm">{group.title}</span>
                      <span className="text-[11px] font-bold text-slate-500">
                        ({group.students.length} data)
                      </span>
                      {group.reasons.map((reason) => (
                        <span
                          key={reason}
                          className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-bold"
                        >
                          {reason}
                        </span>
                      ))}
                    </div>
                    {allInGroupSelected && (
                      <span className="text-[11px] font-bold text-rose-700">
                        ⚠ Semua salinan di kelompok ini dipilih untuk dihapus!
                      </span>
                    )}
                  </div>

                  <div className="divide-y divide-slate-200">
                    {group.students.map((s) => {
                      const isRecommended = s.id === group.recommendedKeepId;
                      const isChecked = selectedIds.includes(s.id);
                      const badges = getStudentCompletenessBadges(s);
                      return (
                        <div
                          key={s.id}
                          className={`p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs transition-colors ${
                            isChecked
                              ? 'bg-rose-50/70'
                              : isRecommended
                              ? 'bg-emerald-50/40'
                              : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={isDeleting}
                              onChange={() => toggleSelect(s.id)}
                              className="mt-1 w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                            />
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-900">{s.fullName}</span>
                                <span className="font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded text-[10px]">
                                  {s.registrationNumber}
                                </span>
                                {isRecommended && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Disarankan Disimpan</span>
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                                <span>JK: <b>{s.gender}</b></span>
                                <span>Asal: <b>{s.previousSchoolName || '-'}</b></span>
                                <span>NISN: <b className="font-mono">{s.nisn || '-'}</b></span>
                                <span>Email: <b>{s.userEmail || '-'}</b></span>
                                <span>HP: <b className="font-mono">{s.phone || '-'}</b></span>
                              </div>
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {badges.map((b, bIdx) => (
                                  <span
                                    key={bIdx}
                                    className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${badgeClasses(b.tone)}`}
                                  >
                                    {b.label}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2 shrink-0 pl-7 md:pl-0">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleDeleteOne(s)}
                              className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Hapus</span>
                            </button>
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
        <div className="px-6 py-3.5 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            Terpilih untuk dihapus: <strong className="text-rose-700">{selectedStudents.length} calon murid</strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isDeleting}
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              disabled={selectedStudents.length === 0 || isDeleting}
              onClick={handleDeleteSelected}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Trash2 className="w-4 h-4" />
              <span>
                {isDeleting
                  ? 'Menghapus...'
                  : `Hapus Duplikat Terpilih (${selectedStudents.length})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
