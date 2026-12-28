import React, { useEffect, useMemo, useRef, useState } from 'react';
import Swal from 'sweetalert2';
import { StudentData, ClassQuota, BamPaymentRecord, SchoolInfo } from '../types';
import { exportToExcel, exportMultiSheetExcel, ExcelSheetDefinition } from '../utils/excelExporter';
import {
  ClassRecapGroup,
  ClassRecapStudentRow,
  buildClassRecapPrintableHtml,
  downloadClassRecapPDF,
  BuildClassRecapPdfOptions,
} from '../utils/classRecapPdf';
import { getStoredSchoolInfo } from '../utils/storage';
import {
  fetchNormalizedBamPayments,
  fetchPlacementExamContext,
  getStudentPlacementProfile,
  normalizeClassName,
  isStudentInQuota,
  recalculateQuotaFilledCounts,
} from '../utils/classPlacement';
import {
  Users,
  School,
  Search,
  Download,
  Printer,
  UserX,
  GraduationCap,
  FileSpreadsheet,
  FileText,
  ArrowDownAZ,
  ArrowUpZA,
  ListOrdered,
  LayoutGrid,
  X,
} from 'lucide-react';

interface FilledClassesSectionProps {
  students: StudentData[];
  classQuotas: ClassQuota[];
  schoolInfo?: SchoolInfo;
  onUpdateStudents?: (updated: StudentData[]) => Promise<void> | void;
  onUpdateQuotas?: (updated: ClassQuota[]) => Promise<void> | void;
  isAdminMode?: boolean;
}

const formatRupiah = (val: number) =>
  `Rp ${Math.max(0, Math.round(val || 0)).toLocaleString('id-ID')}`;

const formatDateLabel = () =>
  new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

const fileSafe = (text: string) =>
  (text || 'Kelas').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');

export const FilledClassesSection: React.FC<FilledClassesSectionProps> = ({
  students,
  classQuotas,
  schoolInfo,
  onUpdateStudents,
  onUpdateQuotas,
  isAdminMode = false,
}) => {
  const effectiveSchoolInfo = useMemo(
    () => schoolInfo || getStoredSchoolInfo(),
    [schoolInfo]
  );

  const [viewMode, setViewMode] = useState<'per_class' | 'alphabetical_all' | 'unassigned'>('per_class');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [genderFilter, setGenderFilter] = useState<'all' | 'Laki-laki' | 'Perempuan'>('all');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [hideEmptyClasses, setHideEmptyClasses] = useState<boolean>(false);

  const [bamPayments, setBamPayments] = useState<BamPaymentRecord[]>([]);
  const [cbtScoreMap, setCbtScoreMap] = useState<
    Record<string, { finalScore: number; diagnosticScore?: number; generalScore?: number; religiousScore?: number }>
  >({});

  // Printable HTML Preview Modal State (always renders cleanly even in sandboxed iframes)
  const [pdfPreview, setPdfPreview] = useState<{
    html: string;
    title: string;
    filename: string;
    options: BuildClassRecapPdfOptions;
  } | null>(null);
  const pdfIframeRef = useRef<HTMLIFrameElement | null>(null);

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

  const compareByName = (a: StudentData, b: StudentData) => {
    const cmp = (a.fullName || '').trim().localeCompare((b.fullName || '').trim(), 'id', {
      sensitivity: 'base',
    });
    return sortDirection === 'asc' ? cmp : -cmp;
  };

  // Students who have an assigned class vs unassigned
  const assignedStudents = useMemo(
    () =>
      students
        .filter((s) => Boolean(s.assignedClassId || normalizeClassName(s.assignedClassName)))
        .sort(compareByName),
    [students, sortDirection]
  );

  const unassignedStudents = useMemo(
    () =>
      students
        .filter((s) => !s.assignedClassId && !normalizeClassName(s.assignedClassName))
        .sort(compareByName),
    [students, sortDirection]
  );

  const totalCapacity = orderedQuotas.reduce((acc, q) => acc + q.capacity, 0);
  const totalAssigned = assignedStudents.length;
  const totalRemainingQuota = Math.max(0, totalCapacity - totalAssigned);
  const assignedLaki = assignedStudents.filter((s) => s.gender === 'Laki-laki').length;
  const assignedPerempuan = assignedStudents.filter((s) => s.gender === 'Perempuan').length;

  const matchesFilters = (s: StudentData) => {
    const q = searchQuery.trim().toLowerCase();
    const matchSearch =
      !q ||
      (s.fullName || '').toLowerCase().includes(q) ||
      (s.registrationNumber || '').toLowerCase().includes(q) ||
      (s.previousSchoolName && s.previousSchoolName.toLowerCase().includes(q)) ||
      normalizeClassName(s.assignedClassName).toLowerCase().includes(q);
    const matchGender = genderFilter === 'all' || s.gender === genderFilter;
    return matchSearch && matchGender;
  };

  const toRecapRow = (s: StudentData, idx: number, fallbackClassName = '-'): ClassRecapStudentRow => {
    const profile = profileMap.get(s.id);
    return {
      studentId: s.id,
      no: idx + 1,
      registrationNumber: s.registrationNumber || '-',
      fullName: s.fullName || '-',
      gender: s.gender === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
      className: normalizeClassName(s.assignedClassName) || fallbackClassName,
      previousSchoolName: s.previousSchoolName || '-',
      finalScore: profile?.hasTestScore && profile.finalScore !== null ? profile.finalScore : null,
      bamStatus: profile?.bamStatus || 'Belum Bayar',
      amountPaid: profile?.amountPaid ?? 0,
      remaining: profile?.remaining ?? 0,
      parentPhone: s.fatherPhone || s.motherPhone || s.phone || '-',
    };
  };

  // Rekap per kelas (terfilter berdasarkan kelas, gender, pencarian, dan urut abjad)
  const classRecapGroups: ClassRecapGroup[] = useMemo(() => {
    return orderedQuotas
      .filter((q) => selectedClassFilter === 'all' || selectedClassFilter === q.id)
      .map((q) => {
        const allInClass = students
          .filter((s) => isStudentInQuota(s, q))
          .sort(compareByName);
        const filteredInClass = allInClass.filter(matchesFilters);

        const rows = filteredInClass.map((s, idx) => toRecapRow(s, idx, q.className));
        const scoredValues = allInClass
          .map((s) => profileMap.get(s.id))
          .filter((p): p is NonNullable<typeof p> => Boolean(p?.hasTestScore && p.finalScore !== null))
          .map((p) => p.finalScore as number);

        const avgScore =
          scoredValues.length > 0
            ? scoredValues.reduce((a, b) => a + b, 0) / scoredValues.length
            : null;

        let bamLunasCount = 0;
        let bamDiangsurCount = 0;
        let bamUnpaidCount = 0;
        allInClass.forEach((s) => {
          const status = profileMap.get(s.id)?.bamStatus || 'Belum Bayar';
          if (status === 'Lunas') bamLunasCount++;
          else if (status === 'Diangsur') bamDiangsurCount++;
          else bamUnpaidCount++;
        });

        return {
          quotaId: q.id,
          className: q.className,
          academicYear: q.academicYear,
          homeroomTeacher: q.homeroomTeacher || 'Belum Ditentukan',
          capacity: q.capacity,
          filled: allInClass.length,
          remainingSeats: Math.max(0, q.capacity - allInClass.length),
          maleCount: allInClass.filter((s) => s.gender === 'Laki-laki').length,
          femaleCount: allInClass.filter((s) => s.gender === 'Perempuan').length,
          avgScore,
          bamLunasCount,
          bamDiangsurCount,
          bamUnpaidCount,
          students: rows,
        };
      })
      .filter((g) => !hideEmptyClasses || g.filled > 0);
  }, [
    orderedQuotas,
    students,
    selectedClassFilter,
    searchQuery,
    genderFilter,
    sortDirection,
    hideEmptyClasses,
    profileMap,
  ]);

  // Daftar gabungan seluruh murid yang sudah diplotting (urut abjad)
  const filteredAlphabeticalRows: ClassRecapStudentRow[] = useMemo(() => {
    return assignedStudents
      .filter((s) => {
        if (selectedClassFilter !== 'all') {
          const q = orderedQuotas.find((cq) => cq.id === selectedClassFilter);
          if (!q || !isStudentInQuota(s, q)) return false;
        }
        return matchesFilters(s);
      })
      .map((s, idx) => toRecapRow(s, idx));
  }, [assignedStudents, selectedClassFilter, orderedQuotas, searchQuery, genderFilter, profileMap]);

  const filteredUnassigned = useMemo(
    () => unassignedStudents.filter(matchesFilters),
    [unassignedStudents, searchQuery, genderFilter]
  );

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

  // ===================================================================
  // EXPORT & CETAK EXCEL (MULTI-SHEET & PER KELAS)
  // ===================================================================
  const mapRowToExcel = (row: ClassRecapStudentRow) => ({
    No: row.no,
    'No. Registrasi': row.registrationNumber,
    'Nama Lengkap Calon Murid': row.fullName,
    'L / P': row.gender === 'Laki-laki' ? 'L' : 'P',
    Kelas: row.className,
    'Asal Sekolah': row.previousSchoolName,
    'Nilai Akhir Tes': row.finalScore !== null ? Number(row.finalScore.toFixed(2)) : '-',
    'Status BAM': row.bamStatus,
    'BAM Dibayar (Rp)': row.amountPaid,
    'Sisa BAM (Rp)': row.remaining,
    'No. WA Wali': row.parentPhone,
  });

  const handleExportMultiSheetRecapExcel = () => {
    const academicYear = effectiveSchoolInfo?.academicYear || '2027/2028';
    const schoolName = effectiveSchoolInfo?.name || 'SMPS Al-Hadiid Cileungsi';
    const printDate = formatDateLabel();
    const sortLabel = sortDirection === 'asc' ? 'Urut Abjad A-Z' : 'Urut Abjad Z-A';

    // Sheet 1: Ringkasan Rekap Per Kelas
    const summaryData: Record<string, any>[] = classRecapGroups.map((g, idx) => ({
      No: idx + 1,
      Rombel: g.className,
      'Wali Kelas': g.homeroomTeacher,
      Kuota: g.capacity,
      Terisi: g.filled,
      'Sisa Bangku': g.remainingSeats,
      'Ikhwan (L)': g.maleCount,
      'Akhwat (P)': g.femaleCount,
      'Rata-rata Nilai': g.avgScore !== null ? Number(g.avgScore.toFixed(2)) : '-',
      'BAM Lunas': g.bamLunasCount,
      'BAM Diangsur': g.bamDiangsurCount,
      'Belum Bayar BAM': g.bamUnpaidCount,
    }));

    const totalCap = classRecapGroups.reduce((a, g) => a + g.capacity, 0);
    const totalFill = classRecapGroups.reduce((a, g) => a + g.filled, 0);
    const allSummaryScored = classRecapGroups
      .flatMap((g) => g.students)
      .map((r) => r.finalScore)
      .filter((v): v is number => v !== null);
    summaryData.push({
      No: '',
      Rombel: 'TOTAL',
      'Wali Kelas': `${classRecapGroups.length} Rombel Kelas`,
      Kuota: totalCap,
      Terisi: totalFill,
      'Sisa Bangku': Math.max(0, totalCap - totalFill),
      'Ikhwan (L)': classRecapGroups.reduce((a, g) => a + g.maleCount, 0),
      'Akhwat (P)': classRecapGroups.reduce((a, g) => a + g.femaleCount, 0),
      'Rata-rata Nilai':
        allSummaryScored.length > 0
          ? Number((allSummaryScored.reduce((a, b) => a + b, 0) / allSummaryScored.length).toFixed(2))
          : '-',
      'BAM Lunas': classRecapGroups.reduce((a, g) => a + g.bamLunasCount, 0),
      'BAM Diangsur': classRecapGroups.reduce((a, g) => a + g.bamDiangsurCount, 0),
      'Belum Bayar BAM': classRecapGroups.reduce((a, g) => a + g.bamUnpaidCount, 0),
    });

    const sheets: ExcelSheetDefinition[] = [
      {
        sheetName: 'Rekap Per Kelas',
        data: summaryData,
        metadata: {
          title: 'REKAPITULASI PENEMPATAN PER KELAS CALON MURID BARU',
          schoolName,
          academicYear,
          printDate,
        },
      },
      {
        sheetName: 'Semua Terplot A-Z',
        data: filteredAlphabeticalRows.map(mapRowToExcel),
        metadata: {
          title: `DAFTAR SELURUH CALON MURID SUDAH DIPLOTTING (${sortLabel})`,
          schoolName,
          academicYear,
          printDate,
        },
      },
    ];

    classRecapGroups.forEach((g) => {
      if (g.students.length === 0 && hideEmptyClasses) return;
      sheets.push({
        sheetName: `Kelas ${g.className}`,
        data: g.students.map(mapRowToExcel),
        metadata: {
          title: `DAFTAR CALON MURID KELAS ${g.className} (${sortLabel}) - WALI: ${g.homeroomTeacher}`,
          schoolName,
          academicYear,
          printDate,
        },
      });
    });

    exportMultiSheetExcel(
      sheets,
      `Rekap_Per_Kelas_SPMB_${academicYear.replace('/', '_')}_${Date.now()}`
    );
  };

  const handleExportAlphabeticalOnlyExcel = () => {
    const academicYear = effectiveSchoolInfo?.academicYear || '2027/2028';
    const sortLabel = sortDirection === 'asc' ? 'Urut Abjad A-Z' : 'Urut Abjad Z-A';
    exportToExcel(
      filteredAlphabeticalRows.map(mapRowToExcel),
      `Rekap_Abjad_Murid_Terplotting_${academicYear.replace('/', '_')}_${Date.now()}`,
      'Daftar Murid A-Z',
      {
        title: `DAFTAR REKAP CALON MURID SUDAH DIPLOTTING (${sortLabel})`,
        schoolName: effectiveSchoolInfo?.name || 'SMPS Al-Hadiid Cileungsi',
        academicYear,
        printDate: formatDateLabel(),
      }
    );
  };

  const handleExportSingleClassExcel = (group: ClassRecapGroup) => {
    const academicYear = effectiveSchoolInfo?.academicYear || '2027/2028';
    const sortLabel = sortDirection === 'asc' ? 'Urut Abjad A-Z' : 'Urut Abjad Z-A';
    exportToExcel(
      group.students.map(mapRowToExcel),
      `Daftar_Murid_Kelas_${fileSafe(group.className)}_${academicYear.replace('/', '_')}`,
      `Kelas ${group.className}`,
      {
        title: `DAFTAR CALON MURID KELAS ${group.className} (${sortLabel}) - WALI: ${group.homeroomTeacher}`,
        schoolName: effectiveSchoolInfo?.name || 'SMPS Al-Hadiid Cileungsi',
        academicYear,
        printDate: formatDateLabel(),
      }
    );
  };

  // ===================================================================
  // EXPORT & PRATINJAU / CETAK PDF (OFFICIAL A4 LANDSCAPE)
  // ===================================================================
  const safeDownloadPdf = (options: BuildClassRecapPdfOptions, filename: string) => {
    try {
      downloadClassRecapPDF(options, filename);
    } catch (err: any) {
      console.error('[FilledClassesSection] Download PDF error:', err);
      Swal.fire({
        icon: 'error',
        title: 'Gagal Mengunduh PDF',
        text: err?.message || 'Terjadi kesalahan saat membuat dokumen PDF.',
      });
    }
  };

  const openPdfPreview = (options: BuildClassRecapPdfOptions, title: string, filename: string) => {
    try {
      const html = buildClassRecapPrintableHtml(options);
      setPdfPreview({ html, title, filename, options });
    } catch (err: any) {
      console.error('[FilledClassesSection] Preview PDF error:', err);
      Swal.fire({
        icon: 'error',
        title: 'Gagal Membuka Pratinjau Cetak',
        text: err?.message || 'Terjadi kesalahan saat menyiapkan tampilan cetak.',
      });
    }
  };

  const handleDownloadFullRecapPdf = () => {
    const academicYear = effectiveSchoolInfo?.academicYear || '2027/2028';
    if (viewMode === 'alphabetical_all') {
      safeDownloadPdf(
        {
          schoolInfo: effectiveSchoolInfo,
          groups: classRecapGroups,
          allRows: filteredAlphabeticalRows,
          mode: 'alphabetical_all',
          sortDirection,
        },
        `Rekap_Abjad_Murid_Terplotting_${academicYear.replace('/', '_')}.pdf`
      );
      return;
    }

    safeDownloadPdf(
      {
        schoolInfo: effectiveSchoolInfo,
        groups: classRecapGroups,
        mode: 'per_class',
        sortDirection,
      },
      `Rekap_Per_Kelas_SPMB_${academicYear.replace('/', '_')}.pdf`
    );
  };

  const handlePreviewFullRecapPdf = () => {
    const academicYear = effectiveSchoolInfo?.academicYear || '2027/2028';
    if (viewMode === 'alphabetical_all') {
      openPdfPreview(
        {
          schoolInfo: effectiveSchoolInfo,
          groups: classRecapGroups,
          allRows: filteredAlphabeticalRows,
          mode: 'alphabetical_all',
          sortDirection,
        },
        'Pratinjau Cetak & PDF — Daftar Rekap Gabungan Urut Abjad',
        `Rekap_Abjad_Murid_Terplotting_${academicYear.replace('/', '_')}.pdf`
      );
      return;
    }

    openPdfPreview(
      {
        schoolInfo: effectiveSchoolInfo,
        groups: classRecapGroups,
        mode: 'per_class',
        sortDirection,
      },
      'Pratinjau Cetak & PDF — Rekap Per Kelas & Daftar Murid Urut Abjad',
      `Rekap_Per_Kelas_SPMB_${academicYear.replace('/', '_')}.pdf`
    );
  };

  const handleDownloadSingleClassPdf = (group: ClassRecapGroup) => {
    const academicYear = effectiveSchoolInfo?.academicYear || '2027/2028';
    safeDownloadPdf(
      {
        schoolInfo: effectiveSchoolInfo,
        groups: [group],
        mode: 'single_class',
        sortDirection,
      },
      `Daftar_Murid_Kelas_${fileSafe(group.className)}_${academicYear.replace('/', '_')}.pdf`
    );
  };

  const handlePreviewSingleClassPdf = (group: ClassRecapGroup) => {
    const academicYear = effectiveSchoolInfo?.academicYear || '2027/2028';
    openPdfPreview(
      {
        schoolInfo: effectiveSchoolInfo,
        groups: [group],
        mode: 'single_class',
        sortDirection,
      },
      `Pratinjau Cetak & PDF — Kelas ${group.className}`,
      `Daftar_Murid_Kelas_${fileSafe(group.className)}_${academicYear.replace('/', '_')}.pdf`
    );
  };

  const handlePrintFromModal = () => {
    try {
      const win = pdfIframeRef.current?.contentWindow;
      if (win) {
        win.focus();
        win.print();
        return;
      }
    } catch {
      // Fallback ke print halaman utama
    }
    window.print();
  };

  const closePdfPreview = () => {
    setPdfPreview(null);
  };

  const totalGroupsFilled = classRecapGroups.reduce((a, g) => a + g.filled, 0);
  const totalGroupsCapacity = classRecapGroups.reduce((a, g) => a + g.capacity, 0);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-slate-900 text-white p-6 rounded-2xl border border-slate-800 shadow-xl flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs uppercase tracking-wider mb-1">
            <School className="w-4 h-4" /> Laporan Rekapitulasi Rombongan Belajar
          </div>
          <h2 className="text-2xl font-black text-white">
            Data Rekap Per Kelas &amp; Daftar Murid Urut Abjad
          </h2>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl">
            Rekap khusus calon murid yang sudah diplotting kelasnya, otomatis diurutkan berdasarkan abjad ({sortDirection === 'asc' ? 'A–Z' : 'Z–A'}) dan siap diunduh atau dicetak dalam format Excel maupun PDF resmi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            onClick={
              viewMode === 'alphabetical_all'
                ? handleExportAlphabeticalOnlyExcel
                : handleExportMultiSheetRecapExcel
            }
            className="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>
              {viewMode === 'alphabetical_all' ? 'Download Excel A–Z' : 'Download Excel Rekap'}
            </span>
          </button>

          <button
            onClick={handleDownloadFullRecapPdf}
            className="px-3.5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>
              {viewMode === 'alphabetical_all' ? 'Download PDF A–Z' : 'Download PDF Rekap'}
            </span>
          </button>

          <button
            onClick={handlePreviewFullRecapPdf}
            className="px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak PDF</span>
          </button>

          <button
            onClick={() => window.print()}
            className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Cetak Layar</span>
          </button>
        </div>
      </div>

      {/* Summary Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] text-slate-500 font-semibold">Total Rombel Kelas 7</div>
          <div className="text-xl font-extrabold text-slate-900 mt-1">{orderedQuotas.length} Kelas</div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            TP {effectiveSchoolInfo?.academicYear || '2027/2028'}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] text-slate-500 font-semibold">Total Daya Tampung</div>
          <div className="text-xl font-extrabold text-indigo-600 mt-1">{totalCapacity} Murid</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Maksimum Keseluruhan</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] text-slate-500 font-semibold">Sudah Diplotting Kelas</div>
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
          <div className="text-[11px] text-slate-500 font-semibold">Belum Diplotting</div>
          <div className="text-xl font-extrabold text-rose-600 mt-1">{unassignedStudents.length} Murid</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Menunggu Plotting</div>
        </div>
      </div>

      {/* Mode Switcher Tabs + Rasio Gender */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-bold">
          <button
            onClick={() => setViewMode('per_class')}
            className={`px-3 py-2 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'per_class'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Rekap Per Kelas ({orderedQuotas.length})</span>
          </button>

          <button
            onClick={() => setViewMode('alphabetical_all')}
            className={`px-3 py-2 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'alphabetical_all'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            <ListOrdered className="w-3.5 h-3.5" />
            <span>Daftar Gabungan Abjad ({totalAssigned})</span>
          </button>

          <button
            onClick={() => setViewMode('unassigned')}
            className={`px-3 py-2 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'unassigned'
                ? 'bg-amber-500 text-slate-950 shadow-xs'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            <UserX className="w-3.5 h-3.5" />
            <span>Belum Diplotting ({unassignedStudents.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold">
          <Users className="w-4 h-4 text-slate-500" />
          <span className="text-blue-700">Ikhwan (L): {assignedLaki}</span>
          <span className="text-slate-300">|</span>
          <span className="text-pink-700">Akhwat (P): {assignedPerempuan}</span>
        </div>
      </div>

      {/* Filter & Sort Controls */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 text-xs print:hidden">
        <div className="relative w-full xl:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari nama, no. reg, kelas, asal sekolah..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Urutan Abjad Toggle */}
          <button
            onClick={() => setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
            className="px-3 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg font-bold flex items-center gap-1.5 hover:bg-emerald-100 cursor-pointer"
          >
            {sortDirection === 'asc' ? (
              <>
                <ArrowDownAZ className="w-4 h-4" />
                <span>Abjad A → Z</span>
              </>
            ) : (
              <>
                <ArrowUpZA className="w-4 h-4" />
                <span>Abjad Z → A</span>
              </>
            )}
          </button>

          {/* Gender Filter */}
          <div className="flex items-center bg-slate-100 p-1 rounded-lg">
            <button
              onClick={() => setGenderFilter('all')}
              className={`px-2.5 py-1 rounded font-bold transition-all cursor-pointer ${
                genderFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Semua
            </button>
            <button
              onClick={() => setGenderFilter('Laki-laki')}
              className={`px-2.5 py-1 rounded font-bold transition-all cursor-pointer ${
                genderFilter === 'Laki-laki' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600'
              }`}
            >
              L
            </button>
            <button
              onClick={() => setGenderFilter('Perempuan')}
              className={`px-2.5 py-1 rounded font-bold transition-all cursor-pointer ${
                genderFilter === 'Perempuan' ? 'bg-pink-600 text-white shadow-xs' : 'text-slate-600'
              }`}
            >
              P
            </button>
          </div>

          {/* Class Filter */}
          {viewMode !== 'unassigned' && (
            <select
              value={selectedClassFilter}
              onChange={(e) => setSelectedClassFilter(e.target.value)}
              className="p-2 bg-slate-50 border border-slate-200 rounded-lg font-bold text-slate-800 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="all">Semua Rombel ({totalAssigned} Murid)</option>
              {orderedQuotas.map((q) => {
                const count = students.filter((s) => isStudentInQuota(s, q)).length;
                return (
                  <option key={q.id} value={q.id}>
                    {q.className} ({count}/{q.capacity})
                  </option>
                );
              })}
            </select>
          )}

          {viewMode === 'per_class' && (
            <label className="flex items-center gap-1.5 px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={hideEmptyClasses}
                onChange={(e) => setHideEmptyClasses(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>Sembunyikan kelas kosong</span>
            </label>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* VIEW 1: REKAP PER KELAS (RINGKASAN + DETAIL TIAP ROMBEL ABJAD)    */}
      {/* ================================================================= */}
      {viewMode === 'per_class' && (
        <div className="space-y-6">
          {/* Tabel Ringkasan Rekapitulasi Per Kelas */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="bg-emerald-900 text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-black">Ringkasan Rekapitulasi Per Kelas</h3>
                <p className="text-[11px] text-emerald-200">
                  Hanya menghitung calon murid yang sudah diplotting ke rombongan belajar.
                </p>
              </div>
              <span className="text-xs font-bold bg-emerald-800 border border-emerald-700 px-3 py-1 rounded-lg">
                Total Terplotting: {totalGroupsFilled} / {totalGroupsCapacity} Murid
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 uppercase text-[10px]">
                    <th className="p-3 text-center w-10">No</th>
                    <th className="p-3">Kelas</th>
                    <th className="p-3">Wali Kelas</th>
                    <th className="p-3 text-center">Terisi / Kuota</th>
                    <th className="p-3 text-center">Sisa</th>
                    <th className="p-3 text-center">L</th>
                    <th className="p-3 text-center">P</th>
                    <th className="p-3 text-center">Rata Nilai</th>
                    <th className="p-3 text-center">BAM Lunas</th>
                    <th className="p-3 text-center">Diangsur</th>
                    <th className="p-3 text-center print:hidden">Unduh / Cetak Kelas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {classRecapGroups.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="p-6 text-center text-slate-400 font-medium">
                        Belum ada data kelas yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    classRecapGroups.map((g, idx) => (
                      <tr key={g.quotaId} className="hover:bg-slate-50">
                        <td className="p-3 text-center font-mono font-bold text-slate-500">{idx + 1}</td>
                        <td className="p-3 font-black text-slate-900">{g.className}</td>
                        <td className="p-3 text-slate-600 font-medium">{g.homeroomTeacher}</td>
                        <td className="p-3 text-center font-bold text-emerald-700">
                          {g.filled} / {g.capacity}
                        </td>
                        <td className="p-3 text-center font-semibold text-amber-700">{g.remainingSeats}</td>
                        <td className="p-3 text-center font-bold text-blue-700">{g.maleCount}</td>
                        <td className="p-3 text-center font-bold text-pink-700">{g.femaleCount}</td>
                        <td className="p-3 text-center font-bold text-indigo-700">
                          {g.avgScore !== null ? g.avgScore.toFixed(2).replace(/\.00$/, '') : '-'}
                        </td>
                        <td className="p-3 text-center font-bold text-emerald-700">{g.bamLunasCount}</td>
                        <td className="p-3 text-center font-bold text-amber-700">{g.bamDiangsurCount}</td>
                        <td className="p-3 print:hidden">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => handleExportSingleClassExcel(g)}
                              title={`Download Excel ${g.className}`}
                              className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                            >
                              <FileSpreadsheet className="w-3 h-3" />
                              <span>XLS</span>
                            </button>
                            <button
                              onClick={() => handleDownloadSingleClassPdf(g)}
                              title={`Download PDF ${g.className}`}
                              className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                            >
                              <FileText className="w-3 h-3" />
                              <span>PDF</span>
                            </button>
                            <button
                              onClick={() => handlePreviewSingleClassPdf(g)}
                              title={`Cetak PDF ${g.className}`}
                              className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                            >
                              <Printer className="w-3 h-3" />
                              <span>Cetak</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {classRecapGroups.length > 0 && (
                  <tfoot>
                    <tr className="bg-emerald-50 font-black text-slate-900 border-t-2 border-emerald-200">
                      <td className="p-3" />
                      <td className="p-3">TOTAL</td>
                      <td className="p-3 text-slate-600">{classRecapGroups.length} Rombel</td>
                      <td className="p-3 text-center text-emerald-800">
                        {totalGroupsFilled} / {totalGroupsCapacity}
                      </td>
                      <td className="p-3 text-center text-amber-800">
                        {Math.max(0, totalGroupsCapacity - totalGroupsFilled)}
                      </td>
                      <td className="p-3 text-center text-blue-800">
                        {classRecapGroups.reduce((a, g) => a + g.maleCount, 0)}
                      </td>
                      <td className="p-3 text-center text-pink-800">
                        {classRecapGroups.reduce((a, g) => a + g.femaleCount, 0)}
                      </td>
                      <td className="p-3 text-center text-indigo-800">-</td>
                      <td className="p-3 text-center text-emerald-800">
                        {classRecapGroups.reduce((a, g) => a + g.bamLunasCount, 0)}
                      </td>
                      <td className="p-3 text-center text-amber-800">
                        {classRecapGroups.reduce((a, g) => a + g.bamDiangsurCount, 0)}
                      </td>
                      <td className="p-3 print:hidden" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Kartu Roster Detail Per Kelas (Urut Abjad) */}
          {classRecapGroups.map((g) => {
            const pct = g.capacity > 0 ? Math.min(100, (g.filled / g.capacity) * 100) : 0;
            return (
              <div
                key={g.quotaId}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden break-inside-avoid"
              >
                <div className="bg-slate-900 text-white p-5 border-b border-slate-800 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold text-[10px]">
                        {g.academicYear}
                      </span>
                      <span className="text-slate-300 text-xs font-semibold">
                        Wali Kelas: <strong className="text-white">{g.homeroomTeacher}</strong>
                      </span>
                      <span className="text-amber-300 text-[11px] font-bold">
                        • Urut Abjad {sortDirection === 'asc' ? 'A–Z' : 'Z–A'}
                      </span>
                    </div>
                    <h3 className="text-lg font-black text-white flex items-center gap-2">
                      <GraduationCap className="w-5 h-5 text-emerald-400" />
                      <span>Kelas {g.className}</span>
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <div className="bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800 text-right min-w-[130px]">
                      <div className="text-[10px] text-slate-400 font-bold uppercase">Terisi / Kuota</div>
                      <div className="font-extrabold text-emerald-400">
                        {g.filled}/{g.capacity} ({pct.toFixed(0)}%)
                      </div>
                    </div>

                    <div className="bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800">
                      <div className="text-[10px] text-slate-400 font-bold uppercase">Gender</div>
                      <div className="font-bold text-slate-200">
                        <span className="text-blue-400">{g.maleCount} L</span> •{' '}
                        <span className="text-pink-400">{g.femaleCount} P</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 print:hidden">
                      <button
                        onClick={() => handleExportSingleClassExcel(g)}
                        className="px-2.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Excel</span>
                      </button>
                      <button
                        onClick={() => handleDownloadSingleClassPdf(g)}
                        className="px-2.5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                      <button
                        onClick={() => handlePreviewSingleClassPdf(g)}
                        className="px-2.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Cetak</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-slate-600 font-bold border-b border-slate-200 uppercase text-[10px]">
                        <th className="p-3 text-center w-12">No</th>
                        <th className="p-3">Nama Lengkap Calon Murid ({sortDirection === 'asc' ? 'A–Z' : 'Z–A'})</th>
                        <th className="p-3">No. Reg SPMB</th>
                        <th className="p-3 text-center">L / P</th>
                        <th className="p-3">Asal Sekolah</th>
                        <th className="p-3 text-center">Nilai Tes</th>
                        <th className="p-3">Pembayaran BAM</th>
                        <th className="p-3">No. WA Wali</th>
                        {isAdminMode && <th className="p-3 text-center print:hidden">Pindah Kelas</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-slate-700">
                      {g.students.length === 0 ? (
                        <tr>
                          <td colSpan={isAdminMode ? 9 : 8} className="p-6 text-center text-slate-400 font-medium">
                            Belum ada calon murid yang diplotting di kelas {g.className}.
                          </td>
                        </tr>
                      ) : (
                        g.students.map((row, idx) => {
                          const s = row.studentId
                            ? students.find((st) => st.id === row.studentId)
                            : students.find((st) => st.registrationNumber === row.registrationNumber && st.fullName === row.fullName);
                          return (
                            <tr key={`${g.quotaId}-${row.studentId || row.registrationNumber}-${idx}`} className="hover:bg-slate-50 transition-colors">
                              <td className="p-3 text-center font-mono font-bold text-slate-600">{idx + 1}</td>
                              <td className="p-3 font-bold text-slate-900">{row.fullName}</td>
                              <td className="p-3 font-mono font-bold text-emerald-800">{row.registrationNumber}</td>
                              <td className="p-3 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                    row.gender === 'Laki-laki'
                                      ? 'bg-blue-100 text-blue-800'
                                      : 'bg-pink-100 text-pink-800'
                                  }`}
                                >
                                  {row.gender === 'Laki-laki' ? 'L' : 'P'}
                                </span>
                              </td>
                              <td className="p-3 text-slate-600 font-medium">{row.previousSchoolName}</td>
                              <td className="p-3 text-center">
                                {row.finalScore !== null ? (
                                  <span className="font-black text-indigo-800">
                                    {row.finalScore.toFixed(2).replace(/\.00$/, '')}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                              <td className="p-3">
                                <span
                                  className={`px-2 py-0.5 rounded font-bold text-[10px] border ${
                                    row.bamStatus === 'Lunas'
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                      : row.bamStatus === 'Diangsur'
                                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                                      : 'bg-slate-100 text-slate-600 border-slate-200'
                                  }`}
                                >
                                  {row.bamStatus}
                                </span>
                                {row.amountPaid > 0 && (
                                  <div className="text-[10px] text-slate-500 mt-0.5">
                                    {formatRupiah(row.amountPaid)}
                                  </div>
                                )}
                              </td>
                              <td className="p-3 font-mono text-slate-600">{row.parentPhone}</td>
                              {isAdminMode && s && (
                                <td className="p-3 text-center print:hidden">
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
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 2: DAFTAR GABUNGAN SELURUH MURID TERPLOTTING URUT ABJAD      */}
      {/* ================================================================= */}
      {viewMode === 'alphabetical_all' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-slate-900 text-white p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black">
                Daftar Gabungan Calon Murid Sudah Diplotting ({filteredAlphabeticalRows.length} Murid)
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Seluruh calon murid yang sudah memiliki kelas, diurutkan berdasarkan abjad ({sortDirection === 'asc' ? 'A–Z' : 'Z–A'}).
              </p>
            </div>
            <div className="flex items-center gap-1.5 print:hidden">
              <button
                onClick={handleExportAlphabeticalOnlyExcel}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
              <button
                onClick={handleDownloadFullRecapPdf}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
              <button
                onClick={handlePreviewFullRecapPdf}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-600 font-bold border-b border-slate-200 uppercase text-[10px]">
                  <th className="p-3 text-center w-12">No</th>
                  <th className="p-3">Nama Lengkap Calon Murid ({sortDirection === 'asc' ? 'A–Z' : 'Z–A'})</th>
                  <th className="p-3">No. Reg SPMB</th>
                  <th className="p-3 text-center">L / P</th>
                  <th className="p-3 text-center">Kelas</th>
                  <th className="p-3">Asal Sekolah</th>
                  <th className="p-3 text-center">Nilai Tes</th>
                  <th className="p-3">Pembayaran BAM</th>
                  <th className="p-3">No. WA Wali</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-700">
                {filteredAlphabeticalRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-400 font-medium">
                      Belum ada calon murid yang sudah diplotting sesuai filter saat ini.
                    </td>
                  </tr>
                ) : (
                  filteredAlphabeticalRows.map((row, idx) => (
                    <tr key={`all-${row.registrationNumber}-${idx}`} className="hover:bg-slate-50">
                      <td className="p-3 text-center font-mono font-bold text-slate-500">{idx + 1}</td>
                      <td className="p-3 font-bold text-slate-900">{row.fullName}</td>
                      <td className="p-3 font-mono font-bold text-emerald-800">{row.registrationNumber}</td>
                      <td className="p-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            row.gender === 'Laki-laki'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-pink-100 text-pink-800'
                          }`}
                        >
                          {row.gender === 'Laki-laki' ? 'L' : 'P'}
                        </span>
                      </td>
                      <td className="p-3 text-center font-black text-blue-700">{row.className}</td>
                      <td className="p-3 text-slate-600">{row.previousSchoolName}</td>
                      <td className="p-3 text-center font-black text-indigo-800">
                        {row.finalScore !== null ? row.finalScore.toFixed(2).replace(/\.00$/, '') : '-'}
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] border ${
                            row.bamStatus === 'Lunas'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : row.bamStatus === 'Diangsur'
                              ? 'bg-amber-100 text-amber-800 border-amber-300'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {row.bamStatus}
                        </span>
                        {row.amountPaid > 0 && (
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {formatRupiah(row.amountPaid)}
                          </div>
                        )}
                      </td>
                      <td className="p-3 font-mono text-slate-600">{row.parentPhone}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 3: BELUM DIPLOTTING KELAS                                    */}
      {/* ================================================================= */}
      {viewMode === 'unassigned' && (
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
          <div className="bg-amber-500 text-slate-950 p-5 border-b border-amber-600 flex items-center justify-between">
            <div>
              <h3 className="text-base font-black flex items-center gap-2">
                <UserX className="w-5 h-5 text-slate-900" />
                <span>Daftar Calon Murid Belum Diplotting ({filteredUnassigned.length} Murid)</span>
              </h3>
              <p className="text-xs text-slate-800 mt-0.5">
                Murid berikut belum masuk ke dalam laporan rekap per kelas. Diurutkan berdasarkan abjad ({sortDirection === 'asc' ? 'A–Z' : 'Z–A'}).
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-amber-100/60 text-slate-800 font-bold border-b border-amber-200 uppercase text-[10px]">
                  <th className="p-3 text-center w-12">No</th>
                  <th className="p-3">Nama Lengkap Calon Murid</th>
                  <th className="p-3">No. Reg SPMB</th>
                  <th className="p-3 text-center">L / P</th>
                  <th className="p-3">Asal Sekolah</th>
                  <th className="p-3 text-center">Nilai Tes</th>
                  <th className="p-3">Pembayaran BAM</th>
                  {isAdminMode && <th className="p-3 text-center print:hidden">Plotting Ke Kelas</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-700">
                {filteredUnassigned.length === 0 ? (
                  <tr>
                    <td colSpan={isAdminMode ? 8 : 7} className="p-6 text-center text-slate-400 font-medium">
                      Seluruh calon murid telah memiliki alokasi kelas!
                    </td>
                  </tr>
                ) : (
                  filteredUnassigned.map((s, idx) => {
                    const profile = profileMap.get(s.id);
                    return (
                      <tr key={s.id} className="hover:bg-amber-50/50 transition-colors">
                        <td className="p-3 text-center font-mono font-bold text-slate-600">{idx + 1}</td>
                        <td className="p-3 font-bold text-slate-900">{s.fullName}</td>
                        <td className="p-3 font-mono font-bold text-amber-900">{s.registrationNumber}</td>
                        <td className="p-3 text-center">{s.gender === 'Laki-laki' ? 'L' : 'P'}</td>
                        <td className="p-3 text-slate-600">{s.previousSchoolName || '-'}</td>
                        <td className="p-3 text-center">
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
                          <td className="p-3 text-center print:hidden">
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

      {/* ================================================================= */}
      {/* IN-APP PRINT & PDF PREVIEW MODAL (HTML srcDoc — always renders)   */}
      {/* ================================================================= */}
      {pdfPreview && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-black">{pdfPreview.title}</h3>
                <p className="text-[11px] text-slate-300">
                  Format A4 Landscape resmi dengan kop surat sekolah dan daftar urut abjad.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => safeDownloadPdf(pdfPreview.options, pdfPreview.filename)}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  onClick={handlePrintFromModal}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Sekarang</span>
                </button>
                <button
                  onClick={closePdfPreview}
                  className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg cursor-pointer"
                  title="Tutup Pratinjau"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-200 p-3 sm:p-4 overflow-hidden">
              <div className="w-full h-full bg-white rounded-lg shadow-lg overflow-hidden">
                <iframe
                  ref={pdfIframeRef}
                  srcDoc={pdfPreview.html}
                  title={pdfPreview.title}
                  className="w-full h-full border-0 bg-white"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
