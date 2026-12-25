import React, { useEffect, useMemo, useState, useCallback } from 'react';
import Swal from 'sweetalert2';
import {
  Users,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Download,
  Search,
  Sparkles,
  School,
  CreditCard,
  Award,
  X,
  ArrowRight,
  SlidersHorizontal,
} from 'lucide-react';
import { StudentData, ClassQuota, BamPaymentRecord } from '../types';
import { exportToExcel } from '../utils/excelExporter';
import {
  BamEligibilityRule,
  PlacementStrategy,
  AutoPlacementResult,
  fetchNormalizedBamPayments,
  fetchPlacementExamContext,
  getStudentPlacementProfile,
  computeAutoPlacementPlan,
  normalizeClassName,
  getDynamicQuotaFilledCount,
  recalculateQuotaFilledCounts,
} from '../utils/classPlacement';

interface ClassPlacementSectionProps {
  students: StudentData[];
  classQuotas: ClassQuota[];
  onUpdateStudents: (updated: StudentData[]) => Promise<void> | void;
  onUpdateQuotas: (updated: ClassQuota[]) => Promise<void> | void;
}

const formatRupiah = (val: number) =>
  `Rp ${Math.max(0, Math.round(val || 0)).toLocaleString('id-ID')}`;

export const ClassPlacementSection: React.FC<ClassPlacementSectionProps> = ({
  students,
  classQuotas,
  onUpdateStudents,
  onUpdateQuotas,
}) => {
  const [bamPayments, setBamPayments] = useState<BamPaymentRecord[]>([]);
  const [cbtScoreMap, setCbtScoreMap] = useState<
    Record<string, { finalScore: number; diagnosticScore?: number; generalScore?: number; religiousScore?: number }>
  >({});
  const [activePassingGrade, setActivePassingGrade] = useState<number>(70);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Aturan Plotting Otomatis
  const [bamRule, setBamRule] = useState<BamEligibilityRule>('lunas_or_diangsur');
  const [minScore, setMinScore] = useState<number>(0);
  const [strategy, setStrategy] = useState<PlacementStrategy>('merata');
  const [separateGender, setSeparateGender] = useState<boolean>(false);
  const [onlyUnassigned, setOnlyUnassigned] = useState<boolean>(true);
  const [previewPlan, setPreviewPlan] = useState<AutoPlacementResult | null>(null);

  // Filter & Sort Tabel
  const [searchQuery, setSearchQuery] = useState('');
  const [eligibilityFilter, setEligibilityFilter] = useState<'all' | 'eligible' | 'ineligible'>('all');
  const [bamStatusFilter, setBamStatusFilter] = useState<'all' | 'Lunas' | 'Diangsur' | 'Belum Bayar'>('all');
  const [classFilter, setClassFilter] = useState<'all' | 'assigned' | 'unassigned'>('all');
  const [sortBy, setSortBy] = useState<'priority' | 'score_desc' | 'bam_desc' | 'name_asc'>('priority');

  const loadContextData = useCallback(async () => {
    setIsLoadingData(true);
    try {
      const [payments, examCtx] = await Promise.all([
        fetchNormalizedBamPayments(),
        fetchPlacementExamContext(),
      ]);
      setBamPayments(payments);
      setCbtScoreMap(examCtx.scoreByStudentId);
      setActivePassingGrade(examCtx.passingGrade);
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    loadContextData();
    const handleBamUpdate = () => {
      fetchNormalizedBamPayments().then(setBamPayments).catch(() => {});
    };
    window.addEventListener('spmb_bam_payments_updated', handleBamUpdate);
    return () => {
      window.removeEventListener('spmb_bam_payments_updated', handleBamUpdate);
    };
  }, [loadContextData]);

  // Sort rombel rapi berdasarkan nama
  const orderedQuotas = useMemo(() => {
    return [...classQuotas]
      .map((q) => ({ ...q, className: normalizeClassName(q.className) }))
      .sort((a, b) => a.className.localeCompare(b.className, 'id', { numeric: true }));
  }, [classQuotas]);

  // Kapasitas aktual tiap rombel
  const quotaCounts = useMemo(() => {
    const map: Record<string, number> = {};
    orderedQuotas.forEach((q) => {
      map[q.id] = getDynamicQuotaFilledCount(students, q);
    });
    return map;
  }, [orderedQuotas, students]);

  // Profil penempatan per siswa (Nilai Tes + Data Pembayaran BAM)
  const profiles = useMemo(() => {
    return students.map((student) =>
      getStudentPlacementProfile(student, bamPayments, {
        minScore,
        bamRule,
        cbtScoreOverride: cbtScoreMap[student.id],
      })
    );
  }, [students, bamPayments, minScore, bamRule, cbtScoreMap]);

  // KPI Ringkasan
  const stats = useMemo(() => {
    const total = profiles.length;
    const withScore = profiles.filter((p) => p.hasTestScore).length;
    const withBam = profiles.filter((p) => p.hasVerifiedBam).length;
    const bamLunas = profiles.filter((p) => p.bamStatus === 'Lunas').length;
    const bamDiangsur = profiles.filter((p) => p.bamStatus === 'Diangsur').length;
    const eligible = profiles.filter((p) => p.isEligible).length;
    const assigned = profiles.filter(
      (p) => Boolean(p.student.assignedClassId || normalizeClassName(p.student.assignedClassName))
    ).length;
    const totalCapacity = orderedQuotas.reduce((acc, q) => acc + q.capacity, 0);
    const remainingSeats = Math.max(0, totalCapacity - assigned);
    return {
      total,
      withScore,
      withBam,
      bamLunas,
      bamDiangsur,
      eligible,
      assigned,
      totalCapacity,
      remainingSeats,
    };
  }, [profiles, orderedQuotas]);

  // Filter & Urutkan daftar untuk tabel
  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = profiles.filter((p) => {
      if (q) {
        const match =
          p.student.fullName?.toLowerCase().includes(q) ||
          p.student.registrationNumber?.toLowerCase().includes(q) ||
          p.student.previousSchoolName?.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (eligibilityFilter === 'eligible' && !p.isEligible) return false;
      if (eligibilityFilter === 'ineligible' && p.isEligible) return false;
      if (bamStatusFilter !== 'all' && p.bamStatus !== bamStatusFilter) return false;
      const isAssigned = Boolean(
        p.student.assignedClassId || normalizeClassName(p.student.assignedClassName)
      );
      if (classFilter === 'assigned' && !isAssigned) return false;
      if (classFilter === 'unassigned' && isAssigned) return false;
      return true;
    });

    const bamRank = (s: 'Belum Bayar' | 'Diangsur' | 'Lunas') =>
      s === 'Lunas' ? 2 : s === 'Diangsur' ? 1 : 0;

    return [...list].sort((a, b) => {
      if (sortBy === 'score_desc') {
        return (b.finalScore ?? -1) - (a.finalScore ?? -1);
      }
      if (sortBy === 'bam_desc') {
        const r = bamRank(b.bamStatus) - bamRank(a.bamStatus);
        if (r !== 0) return r;
        return b.amountPaid - a.amountPaid;
      }
      if (sortBy === 'name_asc') {
        return (a.student.fullName || '').localeCompare(b.student.fullName || '', 'id');
      }
      // priority: layak dulu, lalu nilai tertinggi, lalu status BAM & nominal dibayar
      if (a.isEligible !== b.isEligible) return a.isEligible ? -1 : 1;
      const scoreDiff = (b.finalScore ?? -1) - (a.finalScore ?? -1);
      if (scoreDiff !== 0) return scoreDiff;
      const bamDiff = bamRank(b.bamStatus) - bamRank(a.bamStatus);
      if (bamDiff !== 0) return bamDiff;
      return b.amountPaid - a.amountPaid;
    });
  }, [profiles, searchQuery, eligibilityFilter, bamStatusFilter, classFilter, sortBy]);

  // Pratinjau Plotting Otomatis
  const handlePreviewAutoPlacement = () => {
    if (orderedQuotas.length === 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Belum Ada Rombel Kelas',
        text: 'Tambahkan data kuota kelas terlebih dahulu pada menu Pengaturan Kuota Kelas.',
      });
      return;
    }

    const plan = computeAutoPlacementPlan(profiles, orderedQuotas, {
      bamRule,
      minScore,
      strategy,
      separateGender,
      onlyUnassigned,
    });

    if (plan.proposals.length === 0) {
      const reasons: string[] = [];
      if (plan.skippedAlreadyAssigned > 0) reasons.push(`${plan.skippedAlreadyAssigned} sudah punya kelas`);
      if (plan.skippedNoScore > 0) reasons.push(`${plan.skippedNoScore} belum ada nilai tes`);
      if (plan.skippedLowScore > 0) reasons.push(`${plan.skippedLowScore} nilai di bawah ${minScore}`);
      if (plan.skippedBam > 0) reasons.push(`${plan.skippedBam} belum memenuhi syarat BAM`);
      if (plan.skippedNoCapacity > 0) reasons.push(`${plan.skippedNoCapacity} kuota penuh`);

      Swal.fire({
        icon: 'info',
        title: 'Tidak Ada Calon Murid yang Siap Diplot',
        text:
          reasons.length > 0
            ? `Ringkasan dilewati: ${reasons.join(', ')}. Sesuaikan filter syarat BAM atau nilai minimal jika diperlukan.`
            : 'Pastikan data nilai tes dan pembayaran BAM sudah tersedia.',
      });
      return;
    }

    setPreviewPlan(plan);
  };

  // Terapkan hasil Plotting Otomatis
  const handleApplyAutoPlacement = async () => {
    if (!previewPlan || previewPlan.proposals.length === 0) return;

    setIsSaving(true);
    try {
      const proposalMap = new Map(previewPlan.proposals.map((p) => [p.studentId, p]));
      const updatedStudents = students.map((s) => {
        const prop = proposalMap.get(s.id);
        if (!prop) return s;
        return {
          ...s,
          assignedClassId: prop.proposedQuotaId,
          assignedClassName: prop.proposedClassName,
          assignedHomeroomTeacher: prop.proposedHomeroomTeacher,
          firstDayDate: s.firstDayDate || '2027-07-12',
          mplsInfo: s.mplsInfo || 'Hadir Pukul 07:00 WIB memakai seragam SD asal.',
          status: 'class_assigned' as const,
        };
      });

      const updatedQuotas = recalculateQuotaFilledCounts(updatedStudents, classQuotas);
      await onUpdateStudents(updatedStudents);
      await onUpdateQuotas(updatedQuotas);

      const count = previewPlan.proposals.length;
      setPreviewPlan(null);
      Swal.fire({
        icon: 'success',
        title: 'Penempatan Kelas Berhasil Disimpan',
        text: `${count} calon murid berhasil ditempatkan berdasarkan perolehan nilai tes dan data pembayaran BAM.`,
        timer: 2600,
        showConfirmButton: false,
      });
    } catch (err: any) {
      Swal.fire({
        icon: 'error',
        title: 'Gagal Menyimpan Penempatan',
        text: err?.message || 'Terjadi kesalahan saat menyimpan ke database.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Penempatan Manual per siswa
  const handleManualAssign = async (studentId: string, quotaId: string) => {
    const profile = profiles.find((p) => p.student.id === studentId);
    if (!profile) return;

    // Kosongkan penempatan kelas (kembalikan ke belum ditempatkan)
    if (!quotaId) {
      setIsSaving(true);
      try {
        const updatedStudents = students.map((s) => {
          if (s.id !== studentId) return s;
          return {
            ...s,
            assignedClassId: '',
            assignedClassName: '',
            assignedHomeroomTeacher: '',
            status: s.status === 'class_assigned' ? ('re_registered' as const) : s.status,
          };
        });
        const updatedQuotas = recalculateQuotaFilledCounts(updatedStudents, classQuotas);
        await onUpdateStudents(updatedStudents);
        await onUpdateQuotas(updatedQuotas);
      } finally {
        setIsSaving(false);
      }
      return;
    }

    const targetQuota = orderedQuotas.find((q) => q.id === quotaId);
    if (!targetQuota) return;

    // Hitung kapasitas aktual selain siswa ini
    const currentAssignedCount = students.filter(
      (s) => s.id !== studentId && (s.assignedClassId === targetQuota.id || normalizeClassName(s.assignedClassName) === targetQuota.className)
    ).length;

    if (currentAssignedCount >= targetQuota.capacity) {
      Swal.fire({
        icon: 'warning',
        title: `Kuota Kelas ${targetQuota.className} Penuh`,
        text: `Kelas ${targetQuota.className} sudah terisi ${currentAssignedCount}/${targetQuota.capacity} murid.`,
      });
      return;
    }

    // Peringatan jika belum memenuhi syarat Nilai Tes atau Pembayaran BAM
    if (!profile.isEligible) {
      const confirm = await Swal.fire({
        icon: 'warning',
        title: 'Syarat Penempatan Belum Lengkap',
        html: `
          <div style="text-align:left;font-size:13px;line-height:1.5;">
            <p><strong>${profile.student.fullName}</strong> belum memenuhi kriteria penempatan otomatis:</p>
            <ul style="margin:8px 0 8px 18px;list-style:disc;color:#b45309;">
              ${profile.ineligibilityReasons.map((r) => `<li>${r}</li>`).join('')}
            </ul>
            <p>Tetap tempatkan secara manual ke kelas <strong>${targetQuota.className}</strong>?</p>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'Ya, Tetap Tempatkan',
        cancelButtonText: 'Batal',
        confirmButtonColor: '#059669',
      });
      if (!confirm.isConfirmed) return;
    }

    setIsSaving(true);
    try {
      const updatedStudents = students.map((s) => {
        if (s.id !== studentId) return s;
        return {
          ...s,
          assignedClassId: targetQuota.id,
          assignedClassName: targetQuota.className,
          assignedHomeroomTeacher: targetQuota.homeroomTeacher,
          firstDayDate: s.firstDayDate || '2027-07-12',
          mplsInfo: s.mplsInfo || 'Hadir Pukul 07:00 WIB memakai seragam SD asal.',
          status: 'class_assigned' as const,
        };
      });
      const updatedQuotas = recalculateQuotaFilledCounts(updatedStudents, classQuotas);
      await onUpdateStudents(updatedStudents);
      await onUpdateQuotas(updatedQuotas);
    } finally {
      setIsSaving(false);
    }
  };

  // Ekspor Excel lengkap dengan Nilai Tes & Data Pembayaran BAM
  const handleExportExcel = () => {
    const rows = filteredProfiles.map((p, idx) => ({
      No: idx + 1,
      No_Registrasi: p.student.registrationNumber,
      Nama_Lengkap: p.student.fullName,
      Gender: p.genderLabel,
      Asal_Sekolah: p.student.previousSchoolName || '-',
      Nilai_Diagnostik: p.diagnosticScore ?? '-',
      Nilai_TPU: p.generalScore ?? '-',
      Nilai_Diniyyah: p.religiousScore ?? '-',
      Nilai_Akhir_Tes: p.finalScore ?? '-',
      Total_Tagihan_BAM: p.totalBam,
      BAM_Dibayar_Terverifikasi: p.amountPaid,
      Sisa_BAM: p.remaining,
      Status_BAM: p.bamStatus,
      Kelayakan_Plotting: p.isEligible ? 'Memenuhi Syarat' : p.ineligibilityReasons.join('; '),
      Kelas_Penempatan: normalizeClassName(p.student.assignedClassName) || 'Belum Ditempatkan',
      Wali_Kelas: p.student.assignedHomeroomTeacher || '-',
    }));
    exportToExcel(rows, `Penempatan_Kelas_Nilai_BAM_${Date.now()}`, 'Penempatan Kelas');
  };

  // Ringkasan jumlah proposal per rombel untuk modal preview
  const previewSummaryByClass = useMemo(() => {
    if (!previewPlan) return [];
    const counts: Record<string, { className: string; added: number; current: number; capacity: number; avgScore: number; totalScore: number; scored: number }> = {};
    orderedQuotas.forEach((q) => {
      counts[q.id] = {
        className: q.className,
        added: 0,
        current: onlyUnassigned ? (quotaCounts[q.id] || 0) : 0,
        capacity: q.capacity,
        avgScore: 0,
        totalScore: 0,
        scored: 0,
      };
    });
    previewPlan.proposals.forEach((prop) => {
      const entry = counts[prop.proposedQuotaId];
      if (!entry) return;
      entry.added += 1;
      if (prop.finalScore !== null) {
        entry.totalScore += prop.finalScore;
        entry.scored += 1;
      }
    });
    return Object.values(counts)
      .filter((c) => c.added > 0 || c.current > 0)
      .map((c) => ({ ...c, avgScore: c.scored > 0 ? c.totalScore / c.scored : 0 }));
  }, [previewPlan, orderedQuotas, quotaCounts, onlyUnassigned]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-slate-900 text-white p-6 rounded-2xl border border-slate-800 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs uppercase tracking-wider mb-1">
            <School className="w-4 h-4" />
            <span>Plotting Rombongan Belajar Berbasis Nilai &amp; BAM</span>
          </div>
          <h3 className="text-xl font-black text-white">
            Penempatan Kelas Murid Baru
          </h3>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl">
            Penempatan kelas mengacu pada <b>Perolehan Nilai Tes</b> dan <b>Data Pembayaran BAM terverifikasi</b>. Pastikan kedua data sudah sinkron sebelum menjalankan plotting rombel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadContextData}
            disabled={isLoadingData}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingData ? 'animate-spin' : ''}`} />
            <span>Segarkan Nilai &amp; BAM</span>
          </button>
          <button
            onClick={handleExportExcel}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor Excel</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Sudah Ada Nilai Tes</span>
            <Award className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {stats.withScore} <span className="text-xs font-semibold text-slate-400">/ {stats.total}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Passing grade aktif: <strong className="text-indigo-700">{activePassingGrade}</strong>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Data BAM Terverifikasi</span>
            <CreditCard className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1">
            {stats.withBam} <span className="text-xs font-semibold text-slate-400">Murid</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Lunas: <strong className="text-emerald-700">{stats.bamLunas}</strong> • Diangsur: <strong className="text-amber-700">{stats.bamDiangsur}</strong>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Memenuhi Syarat Plot</span>
            <CheckCircle2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-blue-700 mt-1">
            {stats.eligible} <span className="text-xs font-semibold text-slate-400">Murid</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Sesuai aturan Nilai &amp; BAM aktif
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Terisi / Sisa Bangku</span>
            <Users className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {stats.assigned} <span className="text-xs font-semibold text-slate-400">/ {stats.totalCapacity}</span>
          </div>
          <div className="text-[11px] text-amber-700 font-semibold mt-0.5">
            Tersisa {stats.remainingSeats} bangku di {orderedQuotas.length} rombel
          </div>
        </div>
      </div>

      {/* Ringkasan Kapasitas Rombel */}
      {orderedQuotas.length > 0 && (
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-xs font-bold text-slate-700 mb-3">
            Okupansi Rombel Aktual (Berdasarkan Data Murid Terdaftar)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            {orderedQuotas.map((q) => {
              const filled = quotaCounts[q.id] || 0;
              const pct = q.capacity > 0 ? Math.min(100, (filled / q.capacity) * 100) : 0;
              const isFull = filled >= q.capacity;
              return (
                <div
                  key={q.id}
                  className={`p-2.5 rounded-lg border text-xs ${
                    isFull ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold text-slate-800">
                    <span>{q.className}</span>
                    <span className={isFull ? 'text-rose-700' : 'text-emerald-700'}>
                      {filled}/{q.capacity}
                    </span>
                  </div>
                  <div className="w-full bg-slate-200 h-1.5 rounded-full mt-1.5 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isFull ? 'bg-rose-500' : 'bg-emerald-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Panel Plotting Otomatis */}
      <div className="bg-emerald-50/70 p-5 rounded-2xl border border-emerald-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-black text-emerald-950 flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-emerald-700" />
              <span>Aturan &amp; Plotting Otomatis (Nilai Tes + Pembayaran BAM)</span>
            </h4>
            <p className="text-[11px] text-emerald-800 mt-0.5">
              Mengurutkan calon murid dari nilai tes tertinggi dan memprioritaskan status BAM Lunas dibandingkan Diangsur saat nilai sama.
            </p>
          </div>
          <button
            onClick={handlePreviewAutoPlacement}
            disabled={isSaving || isLoadingData}
            className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs rounded-xl shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            <span>Pratinjau Plotting Otomatis</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="bg-white p-3 rounded-xl border border-emerald-200/80 space-y-1">
            <label className="font-bold text-slate-700 block">Syarat Pembayaran BAM</label>
            <select
              value={bamRule}
              onChange={(e) => setBamRule(e.target.value as BamEligibilityRule)}
              className="w-full p-2 border border-slate-300 rounded-lg bg-slate-50 font-semibold text-slate-800"
            >
              <option value="lunas_or_diangsur">Lunas &amp; Diangsur (Terverifikasi)</option>
              <option value="lunas_only">Khusus BAM Lunas</option>
              <option value="all_students">Semua Siswa (Hanya Nilai Tes)</option>
            </select>
          </div>

          <div className="bg-white p-3 rounded-xl border border-emerald-200/80 space-y-1">
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-700">Nilai Tes Minimal</label>
              <button
                type="button"
                onClick={() => setMinScore(activePassingGrade)}
                className="text-[10px] font-bold text-indigo-700 hover:underline cursor-pointer"
              >
                Pakai PG ({activePassingGrade})
              </button>
            </div>
            <input
              type="number"
              min={0}
              max={100}
              value={minScore}
              onChange={(e) => setMinScore(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
              className="w-full p-2 border border-slate-300 rounded-lg bg-slate-50 font-bold text-slate-900"
            />
          </div>

          <div className="bg-white p-3 rounded-xl border border-emerald-200/80 space-y-1">
            <label className="font-bold text-slate-700 block">Strategi Distribusi Rombel</label>
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as PlacementStrategy)}
              className="w-full p-2 border border-slate-300 rounded-lg bg-slate-50 font-semibold text-slate-800"
            >
              <option value="merata">Merata Akademik (Snake Draft)</option>
              <option value="peringkat">Peringkat Nilai (Top → 7 A, 7 B...)</option>
            </select>
          </div>

          <div className="bg-white p-3 rounded-xl border border-emerald-200/80 flex flex-col justify-center gap-2">
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={onlyUnassigned}
                onChange={(e) => setOnlyUnassigned(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>Hanya yang belum punya kelas</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={separateGender}
                onChange={(e) => setSeparateGender(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>Pisahkan rombel Ikhwan &amp; Akhwat</span>
            </label>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 text-xs">
        <div className="relative w-full xl:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, no. reg, asal sekolah..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={eligibilityFilter}
            onChange={(e) => setEligibilityFilter(e.target.value as any)}
            className="p-2 bg-slate-50 border border-slate-200 rounded-lg font-bold text-slate-700 cursor-pointer"
          >
            <option value="all">Semua Kelayakan ({profiles.length})</option>
            <option value="eligible">Siap Diplot: Nilai + BAM ({stats.eligible})</option>
            <option value="ineligible">Belum Lengkap ({profiles.length - stats.eligible})</option>
          </select>

          <select
            value={bamStatusFilter}
            onChange={(e) => setBamStatusFilter(e.target.value as any)}
            className="p-2 bg-slate-50 border border-slate-200 rounded-lg font-bold text-slate-700 cursor-pointer"
          >
            <option value="all">Semua Status BAM</option>
            <option value="Lunas">BAM Lunas</option>
            <option value="Diangsur">BAM Diangsur</option>
            <option value="Belum Bayar">Belum Bayar BAM</option>
          </select>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value as any)}
            className="p-2 bg-slate-50 border border-slate-200 rounded-lg font-bold text-slate-700 cursor-pointer"
          >
            <option value="all">Semua Status Kelas</option>
            <option value="assigned">Sudah Ditempatkan</option>
            <option value="unassigned">Belum Ditempatkan</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="p-2 bg-slate-50 border border-slate-200 rounded-lg font-bold text-slate-700 cursor-pointer"
          >
            <option value="priority">Urut: Prioritas Syarat &amp; Nilai</option>
            <option value="score_desc">Urut: Nilai Tes Tertinggi</option>
            <option value="bam_desc">Urut: Pembayaran BAM Tertinggi</option>
            <option value="name_asc">Urut: Nama A-Z</option>
          </select>
        </div>
      </div>

      {/* Main Placement Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 font-bold text-slate-700 uppercase text-[10px]">
                <th className="p-3 text-center w-12">No</th>
                <th className="p-3 min-w-[200px]">No. Reg &amp; Calon Murid</th>
                <th className="p-3 min-w-[140px]">Perolehan Nilai Tes</th>
                <th className="p-3 min-w-[180px]">Data Pembayaran BAM</th>
                <th className="p-3 min-w-[150px]">Syarat Plotting</th>
                <th className="p-3">Kelas Saat Ini</th>
                <th className="p-3 min-w-[180px]">Pilih / Ubah Kelas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredProfiles.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400 font-medium">
                    Tidak ada data calon murid yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                filteredProfiles.map((p, idx) => {
                  const s = p.student;
                  const currentClass = normalizeClassName(s.assignedClassName);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-3 text-center font-mono font-bold text-slate-500">{idx + 1}</td>
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{s.fullName}</div>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px]">
                          <span className="font-mono font-bold text-emerald-800">{s.registrationNumber}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                              p.genderLabel === 'Laki-laki'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-pink-100 text-pink-800'
                            }`}
                          >
                            {p.genderLabel === 'Laki-laki' ? 'L' : 'P'}
                          </span>
                        </div>
                        {s.previousSchoolName && (
                          <div className="text-[10px] text-slate-500 mt-0.5">{s.previousSchoolName}</div>
                        )}
                      </td>

                      {/* Nilai Tes */}
                      <td className="p-3">
                        {p.hasTestScore && p.finalScore !== null ? (
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-black text-indigo-800">
                                {Number(p.finalScore).toFixed(2).replace(/\.00$/, '')}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  p.finalScore >= activePassingGrade
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {p.finalScore >= activePassingGrade ? 'Lulus' : 'Di Bawah PG'}
                              </span>
                            </div>
                            {(p.diagnosticScore !== null || p.generalScore !== null || p.religiousScore !== null) && (
                              <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                                D:{p.diagnosticScore ?? '-'} • U:{p.generalScore ?? '-'} • A:{p.religiousScore ?? '-'}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] font-semibold text-slate-400">Belum ada nilai</span>
                        )}
                      </td>

                      {/* Data Pembayaran BAM */}
                      <td className="p-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[10px] border ${
                              p.bamStatus === 'Lunas'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : p.bamStatus === 'Diangsur'
                                ? 'bg-amber-100 text-amber-800 border-amber-300'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {p.bamStatus}
                          </span>
                          {p.hasPendingBam && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[10px]">
                              Pending
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-700 font-semibold mt-1">
                          Dibayar: <span className="text-emerald-700">{formatRupiah(p.amountPaid)}</span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Sisa: {formatRupiah(p.remaining)} / {formatRupiah(p.totalBam)}
                        </div>
                      </td>

                      {/* Kelayakan */}
                      <td className="p-3">
                        {p.isEligible ? (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[10px]">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Memenuhi Syarat</span>
                          </span>
                        ) : (
                          <div className="space-y-1">
                            {p.ineligibilityReasons.map((reason, rIdx) => (
                              <div
                                key={rIdx}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-[10px] mr-1"
                              >
                                <AlertCircle className="w-3 h-3 shrink-0" />
                                <span>{reason}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>

                      {/* Kelas Saat Ini */}
                      <td className="p-3">
                        {currentClass ? (
                          <div>
                            <div className="font-black text-blue-700">{currentClass}</div>
                            {s.assignedHomeroomTeacher && (
                              <div className="text-[10px] text-slate-500">{s.assignedHomeroomTeacher}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 font-semibold">Belum</span>
                        )}
                      </td>

                      {/* Pilih Kelas */}
                      <td className="p-3">
                        <select
                          value={s.assignedClassId || ''}
                          disabled={isSaving}
                          onChange={(e) => handleManualAssign(s.id, e.target.value)}
                          className="w-full p-1.5 border border-slate-300 rounded-lg text-xs bg-white font-semibold text-slate-800 cursor-pointer disabled:opacity-60"
                        >
                          <option value="">-- Belum Ditempatkan --</option>
                          {orderedQuotas.map((q) => {
                            const used = quotaCounts[q.id] || 0;
                            const seatsLeft = Math.max(0, q.capacity - used);
                            return (
                              <option key={q.id} value={q.id}>
                                {q.className} (Sisa: {seatsLeft}/{q.capacity})
                              </option>
                            );
                          })}
                        </select>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Pratinjau Plotting Otomatis */}
      {previewPlan && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black">Pratinjau Plotting Kelas Otomatis</h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  {previewPlan.proposals.length} calon murid siap ditempatkan berdasarkan nilai tes &amp; data pembayaran BAM.
                </p>
              </div>
              <button
                onClick={() => setPreviewPlan(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {/* Ringkasan dilewati */}
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 font-bold">
                  Akan Ditempatkan: {previewPlan.proposals.length}
                </span>
                {previewPlan.skippedAlreadyAssigned > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                    Sudah Punya Kelas: {previewPlan.skippedAlreadyAssigned}
                  </span>
                )}
                {previewPlan.skippedNoScore > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-semibold">
                    Belum Ada Nilai: {previewPlan.skippedNoScore}
                  </span>
                )}
                {previewPlan.skippedLowScore > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-900 font-semibold">
                    Nilai &lt; {minScore}: {previewPlan.skippedLowScore}
                  </span>
                )}
                {previewPlan.skippedBam > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-semibold">
                    Belum Syarat BAM: {previewPlan.skippedBam}
                  </span>
                )}
                {previewPlan.skippedNoCapacity > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-900 font-semibold">
                    Kuota Penuh: {previewPlan.skippedNoCapacity}
                  </span>
                )}
              </div>

              {/* Ringkasan Per Rombel */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {previewSummaryByClass.map((c) => (
                  <div key={c.className} className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs">
                    <div className="font-black text-slate-900">{c.className}</div>
                    <div className="text-emerald-700 font-bold mt-0.5">+{c.added} murid baru</div>
                    <div className="text-slate-500 text-[11px]">
                      Total: {c.current + c.added}/{c.capacity} • Rata-rata nilai: {c.avgScore.toFixed(1)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Tabel Proposal */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 font-bold text-slate-700 text-[10px] uppercase">
                      <th className="p-2.5 text-center w-10">No</th>
                      <th className="p-2.5">No. Reg &amp; Nama</th>
                      <th className="p-2.5">Gender</th>
                      <th className="p-2.5">Nilai Tes</th>
                      <th className="p-2.5">Pembayaran BAM</th>
                      <th className="p-2.5">Rekomendasi Kelas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {previewPlan.proposals.map((prop, i) => (
                      <tr key={prop.studentId} className="hover:bg-slate-50">
                        <td className="p-2.5 text-center font-mono text-slate-500">{i + 1}</td>
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900">{prop.fullName}</div>
                          <div className="font-mono text-[10px] text-emerald-700">{prop.registrationNumber}</div>
                        </td>
                        <td className="p-2.5">{prop.gender}</td>
                        <td className="p-2.5 font-black text-indigo-800">
                          {prop.finalScore !== null ? prop.finalScore.toFixed(2).replace(/\.00$/, '') : '-'}
                        </td>
                        <td className="p-2.5">
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                              prop.bamStatus === 'Lunas'
                                ? 'bg-emerald-100 text-emerald-800'
                                : prop.bamStatus === 'Diangsur'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {prop.bamStatus}
                          </span>
                          <div className="text-[10px] text-slate-600 mt-0.5">
                            {formatRupiah(prop.amountPaid)}
                          </div>
                        </td>
                        <td className="p-2.5 font-bold text-blue-700">
                          <div className="flex items-center gap-1.5">
                            {prop.currentClassName && (
                              <>
                                <span className="text-slate-400 font-normal">{prop.currentClassName}</span>
                                <ArrowRight className="w-3 h-3 text-slate-400" />
                              </>
                            )}
                            <span>{prop.proposedClassName}</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                onClick={() => setPreviewPlan(null)}
                disabled={isSaving}
                className="px-4 py-2 bg-white border border-slate-300 text-slate-700 font-bold text-xs rounded-xl hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={handleApplyAutoPlacement}
                disabled={isSaving}
                className="px-5 py-2 bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs rounded-xl shadow-sm cursor-pointer disabled:opacity-60"
              >
                {isSaving ? 'Menyimpan...' : `Terapkan ${previewPlan.proposals.length} Penempatan`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
