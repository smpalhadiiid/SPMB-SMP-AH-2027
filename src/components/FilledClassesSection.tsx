import React, { useEffect, useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import { StudentData, ClassQuota, BamPaymentRecord } from '../types';
import { exportToExcel } from '../utils/excelExporter';
import {
  fetchNormalizedBamPayments,
  fetchPlacementExamContext,
  getStudentPlacementProfile,
  normalizeClassName,
  isStudentInQuota,
  recalculateQuotaFilledCounts,
} from '../utils/classPlacement';
import {
  Users, School, Search, Download, Printer,
  UserX, GraduationCap,
} from 'lucide-react';

interface FilledClassesSectionProps {
  students: StudentData[];
  classQuotas: ClassQuota[];
  onUpdateStudents?: (updated: StudentData[]) => Promise<void> | void;
  onUpdateQuotas?: (updated: ClassQuota[]) => Promise<void> | void;
  isAdminMode?: boolean;
}

const formatRupiah = (val: number) =>
  `Rp ${Math.max(0, Math.round(val || 0)).toLocaleString('id-ID')}`;

export const FilledClassesSection: React.FC<FilledClassesSectionProps> = ({
  students,
  classQuotas,
  onUpdateStudents,
  onUpdateQuotas,
  isAdminMode = false,
}) => {
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [genderFilter, setGenderFilter] = useState<'all' | 'Laki-laki' | 'Perempuan'>('all');
  const [bamPayments, setBamPayments] = useState<BamPaymentRecord[]>([]);
  const [cbtScoreMap, setCbtScoreMap] = useState<
    Record<string, { finalScore: number; diagnosticScore?: number; generalScore?: number; religiousScore?: number }>
  >({});

  useEffect(() => {
    fetchNormalizedBamPayments().then(setBamPayments).catch(() => {});
    fetchPlacementExamContext()
      .then((ctx) => setCbtScoreMap(ctx.scoreByStudentId))
      .catch(() => {});
    const handleBamUpdate = () => {
      fetchNormalizedBamPayments().then(setBamPayments).catch(() => {});
    };
    window.addEventListener('spmb_bam_payments_updated', handleBamUpdate);
    return () => {
      window.removeEventListener('spmb_bam_payments_updated', handleBamUpdate);
    };
  }, []);

  const orderedQuotas = useMemo(() => {
    return [...classQuotas]
      .map((q) => ({ ...q, className: normalizeClassName(q.className) }))
      .sort((a, b) => a.className.localeCompare(b.className, 'id', { numeric: true }));
  }, [classQuotas]);

  const profileMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getStudentPlacementProfile>>();
    students.forEach((s) => {
      map.set(
        s.id,
        getStudentPlacementProfile(s, bamPayments, {
          cbtScoreOverride: cbtScoreMap[s.id],
        })
      );
    });
    return map;
  }, [students, bamPayments, cbtScoreMap]);

  // Stats Calculations
  const totalCapacity = orderedQuotas.reduce((acc, q) => acc + q.capacity, 0);

  // Students who have an assigned class
  const assignedStudents = students.filter(
    (s) => Boolean(s.assignedClassId || normalizeClassName(s.assignedClassName))
  );
  const unassignedStudents = students.filter(
    (s) => !s.assignedClassId && !normalizeClassName(s.assignedClassName)
  );

  const totalAssigned = assignedStudents.length;
  const totalRemainingQuota = Math.max(0, totalCapacity - totalAssigned);

  const assignedLaki = assignedStudents.filter((s) => s.gender === 'Laki-laki').length;
  const assignedPerempuan = assignedStudents.filter((s) => s.gender === 'Perempuan').length;

  // Filter students based on search, gender, and selected class
  const getStudentsForClass = (quota: ClassQuota) => {
    return students.filter((s) => {
      const matchClass = isStudentInQuota(s, quota);
      const matchSearch =
        s.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.registrationNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s.previousSchoolName && s.previousSchoolName.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchGender = genderFilter === 'all' || s.gender === genderFilter;
      return matchClass && matchSearch && matchGender;
    });
  };

  // Move or assign student to class with real dynamic capacity check
  const handleMoveClass = async (studentId: string, newClassId: string) => {
    if (!onUpdateStudents) return;

    if (!newClassId) {
      const updated = students.map((s) => {
        if (s.id === studentId) {
          return {
            ...s,
            assignedClassId: '',
            assignedClassName: '',
            assignedHomeroomTeacher: '',
            status: s.status === 'class_assigned' ? ('re_registered' as const) : s.status,
          };
        }
        return s;
      });
      await onUpdateStudents(updated);
      if (onUpdateQuotas) {
        await onUpdateQuotas(recalculateQuotaFilledCounts(updated, classQuotas));
      }
      return;
    }

    const targetQuota = orderedQuotas.find((q) => q.id === newClassId);
    if (!targetQuota) return;

    const currentCount = students.filter(
      (s) => s.id !== studentId && isStudentInQuota(s, targetQuota)
    ).length;
    if (currentCount >= targetQuota.capacity) {
      Swal.fire({
        icon: 'warning',
        title: `Kuota Kelas ${targetQuota.className} Penuh`,
        text: `Kelas ${targetQuota.className} sudah terisi ${currentCount}/${targetQuota.capacity} murid.`,
      });
      return;
    }

    const updated = students.map((s) => {
      if (s.id === studentId) {
        return {
          ...s,
          assignedClassId: targetQuota.id,
          assignedClassName: targetQuota.className,
          assignedHomeroomTeacher: targetQuota.homeroomTeacher,
          status: 'class_assigned' as const,
        };
      }
      return s;
    });

    await onUpdateStudents(updated);
    if (onUpdateQuotas) {
      await onUpdateQuotas(recalculateQuotaFilledCounts(updated, classQuotas));
    }
  };

  // Export Roster Excel with Nilai Tes & Pembayaran BAM
  const handleExportRoster = () => {
    const exportData = assignedStudents.map((s, idx) => {
      const profile = profileMap.get(s.id);
      return {
        'No. Urut': idx + 1,
        'No Registrasi': s.registrationNumber,
        'Nama Lengkap': s.fullName,
        'Jenis Kelamin': s.gender,
        'Kelas Terisi': normalizeClassName(s.assignedClassName) || '-',
        'Asal Sekolah': s.previousSchoolName || '-',
        'Nilai Akhir Tes': profile?.finalScore ?? '-',
        'Status BAM': profile?.bamStatus || 'Belum Bayar',
        'BAM Dibayar': profile?.amountPaid ?? 0,
        'Sisa BAM': profile?.remaining ?? 0,
        'HP Orang Tua': s.fatherPhone || s.motherPhone || s.phone || '-',
      };
    });

    exportToExcel(exportData, `Roster_Kelas_Terisi_SPMB_${Date.now()}`, 'Data Roster Kelas');
  };

  const handlePrintRoster = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-slate-900 text-white p-6 rounded-2xl border border-slate-800 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs uppercase tracking-wider mb-1">
            <School className="w-4 h-4" /> Laporan Rekapitulasi Rombongan Belajar
          </div>
          <h2 className="text-2xl font-black text-white">
            Data Kelas Terisi SPMB TP 2027/2028
          </h2>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl">
            Pemantauan penempatan kelas terisi lengkap dengan perolehan nilai tes, status pembayaran BAM, statistik gender per rombel, serta sisa daya tampung kelas 7.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportRoster}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Ekspor Excel Roster</span>
          </button>
          <button
            onClick={handlePrintRoster}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 shadow-md transition-all flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Roster</span>
          </button>
        </div>
      </div>

      {/* Summary Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] text-slate-500 font-semibold">Total Rombel Kelas 7</div>
          <div className="text-xl font-extrabold text-slate-900 mt-1">{orderedQuotas.length} Kelas</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Tahun Ajaran 2027/2028</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] text-slate-500 font-semibold">Total Kapasitas Daya Tampung</div>
          <div className="text-xl font-extrabold text-indigo-600 mt-1">{totalCapacity} Murid</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Maksimum Keseluruhan</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] text-slate-500 font-semibold">Siswa Terisi di Kelas</div>
          <div className="text-xl font-extrabold text-emerald-600 mt-1">{totalAssigned} Murid</div>
          <div className="text-[10px] text-emerald-600 font-bold mt-0.5">
            {totalCapacity > 0 ? ((totalAssigned / totalCapacity) * 100).toFixed(1) : 0}% Terisi
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] text-slate-500 font-semibold">Sisa Bangku Kosong</div>
          <div className="text-xl font-extrabold text-amber-600 mt-1">{totalRemainingQuota} Bangku</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Sisa Kuota Tersedia</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm col-span-2 md:col-span-1">
          <div className="text-[11px] text-slate-500 font-semibold">Siswa Belum Diplot Kelas</div>
          <div className="text-xl font-extrabold text-rose-600 mt-1">{unassignedStudents.length} Murid</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Memerlukan Plotting</div>
        </div>
      </div>

      {/* Rasio Gender Banner */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 text-blue-700 rounded-xl font-bold">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="font-extrabold text-slate-800 text-sm">Distribusi Gender Siswa Terisi Kelas</div>
            <div className="text-slate-500 text-[11px]">Rasio perbandingan jumlah putra (Ikhwan) dan putri (Akhwat)</div>
          </div>
        </div>

        <div className="flex items-center gap-4 bg-slate-50 px-4 py-2 rounded-xl border border-slate-200 font-bold">
          <div className="flex items-center gap-2 text-blue-700">
            <span className="w-3 h-3 rounded-full bg-blue-600 inline-block" />
            <span>Ikhwan (L): {assignedLaki} Murid</span>
          </div>
          <span className="text-slate-300">|</span>
          <div className="flex items-center gap-2 text-pink-700">
            <span className="w-3 h-3 rounded-full bg-pink-600 inline-block" />
            <span>Akhwat (P): {assignedPerempuan} Murid</span>
          </div>
        </div>
      </div>

      {/* Filter and Search Controls */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari nama, no. reg, atau asal sekolah..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Gender Filter */}
          <div className="flex items-center bg-slate-100 p-1 rounded-lg">
            <button
              onClick={() => setGenderFilter('all')}
              className={`px-2.5 py-1 rounded font-bold transition-all cursor-pointer ${
                genderFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Semua Gender
            </button>
            <button
              onClick={() => setGenderFilter('Laki-laki')}
              className={`px-2.5 py-1 rounded font-bold transition-all cursor-pointer ${
                genderFilter === 'Laki-laki' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600'
              }`}
            >
              Laki-laki
            </button>
            <button
              onClick={() => setGenderFilter('Perempuan')}
              className={`px-2.5 py-1 rounded font-bold transition-all cursor-pointer ${
                genderFilter === 'Perempuan' ? 'bg-pink-600 text-white shadow-xs' : 'text-slate-600'
              }`}
            >
              Perempuan
            </button>
          </div>

          {/* Class Filter */}
          <select
            value={selectedClassFilter}
            onChange={(e) => setSelectedClassFilter(e.target.value)}
            className="p-2 bg-slate-50 border border-slate-200 rounded-lg font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 cursor-pointer"
          >
            <option value="all">Semua Rombel Kelas ({totalAssigned} Siswa)</option>
            {orderedQuotas.map((q) => {
              const count = students.filter((s) => isStudentInQuota(s, q)).length;
              return (
                <option key={q.id} value={q.id}>
                  {q.className} ({count}/{q.capacity} Siswa)
                </option>
              );
            })}
            <option value="unassigned">Belum Memiliki Kelas ({unassignedStudents.length} Siswa)</option>
          </select>
        </div>
      </div>

      {/* Roster per Class Display */}
      <div className="space-y-6">
        {orderedQuotas
          .filter((q) => selectedClassFilter === 'all' || selectedClassFilter === q.id)
          .map((q) => {
            const classStudents = getStudentsForClass(q);
            const classLaki = classStudents.filter((s) => s.gender === 'Laki-laki').length;
            const classPerempuan = classStudents.filter((s) => s.gender === 'Perempuan').length;
            const totalInClass = students.filter((s) => isStudentInQuota(s, q)).length;
            const percentage = q.capacity > 0 ? Math.min(100, (totalInClass / q.capacity) * 100) : 0;

            return (
              <div key={q.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                {/* Class Card Header */}
                <div className="bg-slate-900 text-white p-5 border-b border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold text-[10px]">
                        {q.academicYear}
                      </span>
                      <span className="text-slate-400 text-xs font-semibold">
                        Wali Kelas: <strong className="text-slate-200">{q.homeroomTeacher || 'Belum Ditentukan'}</strong>
                      </span>
                    </div>
                    <h3 className="text-lg font-black text-white flex items-center gap-2">
                      <GraduationCap className="w-5 h-5 text-emerald-400" />
                      <span>{q.className}</span>
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <div className="bg-slate-950 px-3 py-2 rounded-xl border border-slate-800 text-right min-w-[140px]">
                      <div className="text-[10px] text-slate-400 font-bold uppercase">Kapasitas Terisi</div>
                      <div className="font-extrabold text-emerald-400 text-sm">
                        {totalInClass} / {q.capacity} Murid ({percentage.toFixed(0)}%)
                      </div>
                      <div className="w-full bg-slate-800 h-1.5 rounded-full mt-1 overflow-hidden">
                        <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${percentage}%` }} />
                      </div>
                    </div>

                    <div className="bg-slate-950 px-3 py-2 rounded-xl border border-slate-800 flex items-center gap-3">
                      <div>
                        <div className="text-[10px] text-slate-400 font-bold uppercase">Distribusi Gender</div>
                        <div className="font-bold text-slate-200 text-xs">
                          <span className="text-blue-400">{classLaki} Laki-laki</span> • <span className="text-pink-400">{classPerempuan} Perempuan</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Class Roster Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-slate-600 font-bold border-b border-slate-200 uppercase text-[10px]">
                        <th className="p-3 text-center w-12">No</th>
                        <th className="p-3">No. Reg SPMB</th>
                        <th className="p-3">Nama Lengkap Siswa</th>
                        <th className="p-3">L / P</th>
                        <th className="p-3">Asal Sekolah</th>
                        <th className="p-3">Nilai Tes</th>
                        <th className="p-3">Pembayaran BAM</th>
                        <th className="p-3">No. WA Wali</th>
                        {isAdminMode && <th className="p-3 text-center">Aksi Pindah Kelas</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-slate-700">
                      {classStudents.length === 0 ? (
                        <tr>
                          <td colSpan={isAdminMode ? 9 : 8} className="p-6 text-center text-slate-400 font-medium">
                            Belum ada murid yang terisi di rombel {q.className}.
                          </td>
                        </tr>
                      ) : (
                        classStudents.map((s, idx) => {
                          const profile = profileMap.get(s.id);
                          return (
                            <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                              <td className="p-3 text-center font-mono font-bold text-slate-600">{idx + 1}</td>
                              <td className="p-3 font-mono font-bold text-emerald-800">{s.registrationNumber}</td>
                              <td className="p-3 font-bold text-slate-900">{s.fullName}</td>
                              <td className="p-3">
                                <span
                                  className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                    s.gender === 'Laki-laki'
                                      ? 'bg-blue-100 text-blue-800'
                                      : 'bg-pink-100 text-pink-800'
                                  }`}
                                >
                                  {s.gender === 'Laki-laki' ? 'L' : 'P'}
                                </span>
                              </td>
                              <td className="p-3 text-slate-600 font-medium">{s.previousSchoolName || '-'}</td>
                              <td className="p-3">
                                {profile?.hasTestScore && profile.finalScore !== null ? (
                                  <span className="font-black text-indigo-800">
                                    {profile.finalScore.toFixed(2).replace(/\.00$/, '')}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 font-medium">Belum</span>
                                )}
                              </td>
                              <td className="p-3">
                                <span
                                  className={`px-2 py-0.5 rounded font-bold text-[10px] border ${
                                    profile?.bamStatus === 'Lunas'
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                      : profile?.bamStatus === 'Diangsur'
                                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                                      : 'bg-slate-100 text-slate-600 border-slate-200'
                                  }`}
                                >
                                  {profile?.bamStatus || 'Belum Bayar'}
                                </span>
                                {profile && profile.amountPaid > 0 && (
                                  <div className="text-[10px] text-slate-500 mt-0.5">
                                    {formatRupiah(profile.amountPaid)}
                                  </div>
                                )}
                              </td>
                              <td className="p-3 font-mono text-slate-600">{s.fatherPhone || s.motherPhone || s.phone || '-'}</td>
                              {isAdminMode && (
                                <td className="p-3 text-center">
                                  <select
                                    value={s.assignedClassId || ''}
                                    onChange={(e) => handleMoveClass(s.id, e.target.value)}
                                    className="p-1.5 border border-slate-300 rounded-lg text-xs bg-white font-semibold cursor-pointer"
                                  >
                                    {orderedQuotas.map((cq) => (
                                      <option key={cq.id} value={cq.id}>
                                        Pindah: {cq.className}
                                      </option>
                                    ))}
                                    <option value="">Keluarkan Dari Kelas</option>
                                  </select>
                                </td>
                              )}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}

        {/* Unassigned Students Section */}
        {(selectedClassFilter === 'all' || selectedClassFilter === 'unassigned') && (
          <div className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
            <div className="bg-amber-500 text-slate-950 p-5 border-b border-amber-600 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black flex items-center gap-2">
                  <UserX className="w-5 h-5 text-slate-900" />
                  <span>Daftar Siswa Belum Memiliki Kelas ({unassignedStudents.length} Murid)</span>
                </h3>
                <p className="text-xs text-slate-800 mt-0.5">
                  Siswa yang belum di-plotting ke rombongan belajar kelas 7 beserta nilai tes dan status pembayaran BAM.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-amber-100/60 text-slate-800 font-bold border-b border-amber-200 uppercase text-[10px]">
                    <th className="p-3 text-center w-12">No</th>
                    <th className="p-3">No. Reg SPMB</th>
                    <th className="p-3">Nama Lengkap Siswa</th>
                    <th className="p-3">Gender</th>
                    <th className="p-3">Asal Sekolah</th>
                    <th className="p-3">Nilai Tes</th>
                    <th className="p-3">Pembayaran BAM</th>
                    {isAdminMode && <th className="p-3 text-center">Plotting Ke Kelas</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-700">
                  {unassignedStudents.length === 0 ? (
                    <tr>
                      <td colSpan={isAdminMode ? 8 : 7} className="p-6 text-center text-slate-400 font-medium">
                        Seluruh siswa pendaftar telah memiliki alokasi kelas!
                      </td>
                    </tr>
                  ) : (
                    unassignedStudents.map((s, idx) => {
                      const profile = profileMap.get(s.id);
                      return (
                        <tr key={s.id} className="hover:bg-amber-50/50 transition-colors">
                          <td className="p-3 text-center font-mono font-bold text-slate-600">{idx + 1}</td>
                          <td className="p-3 font-mono font-bold text-amber-900">{s.registrationNumber}</td>
                          <td className="p-3 font-bold text-slate-900">{s.fullName}</td>
                          <td className="p-3">{s.gender}</td>
                          <td className="p-3 text-slate-600">{s.previousSchoolName || '-'}</td>
                          <td className="p-3">
                            {profile?.hasTestScore && profile.finalScore !== null ? (
                              <span className="font-black text-indigo-800">
                                {profile.finalScore.toFixed(2).replace(/\.00$/, '')}
                              </span>
                            ) : (
                              <span className="text-slate-400">Belum</span>
                            )}
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[10px] border ${
                                profile?.bamStatus === 'Lunas'
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                  : profile?.bamStatus === 'Diangsur'
                                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {profile?.bamStatus || 'Belum Bayar'}
                            </span>
                            {profile && profile.amountPaid > 0 && (
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                {formatRupiah(profile.amountPaid)}
                              </div>
                            )}
                          </td>
                          {isAdminMode && (
                            <td className="p-3 text-center">
                              <select
                                value=""
                                onChange={(e) => handleMoveClass(s.id, e.target.value)}
                                className="p-1.5 border border-amber-300 rounded-lg text-xs bg-amber-50 font-bold text-amber-900 cursor-pointer"
                              >
                                <option value="">-- Pilih Rombel --</option>
                                {orderedQuotas.map((cq) => (
                                  <option key={cq.id} value={cq.id}>
                                    Plot ke {cq.className}
                                  </option>
                                ))}
                              </select>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
