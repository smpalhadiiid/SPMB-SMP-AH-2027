import { StudentData, ClassQuota, BamPaymentRecord, BamGender } from '../types';
import { PaymentRepository } from '../repositories/PaymentRepository';
import { fetchBamPaymentsFromSupabase } from './supabaseClient';
import { getStoredBamPayments, saveBamPayments } from './storage';
import {
  fetchAndCacheBamItems,
  getTotalBamCost,
  calculateBamRemaining,
  getBamPaymentStatus,
  normalizeBamGender,
} from './bamPricing';
import { fetchHasilUjianSupabase, fetchUjianSupabase, resolvePassingGrade } from '../services/cbtSupabaseService';

export type BamEligibilityRule = 'lunas_or_diangsur' | 'lunas_only' | 'all_students';
export type PlacementStrategy = 'peringkat' | 'merata';

export interface StudentPlacementProfile {
  student: StudentData;
  rawGender: BamGender;
  genderLabel: 'Laki-laki' | 'Perempuan';
  // Nilai Tes
  hasTestScore: boolean;
  diagnosticScore: number | null;
  generalScore: number | null;
  religiousScore: number | null;
  finalScore: number | null;
  passedPassingGrade: boolean;
  // Data Pembayaran BAM
  totalBam: number;
  amountPaid: number;
  remaining: number;
  bamStatus: 'Belum Bayar' | 'Diangsur' | 'Lunas';
  hasPendingBam: boolean;
  pendingBamAmount: number;
  hasVerifiedBam: boolean;
  latestBamDate?: string;
  // Kelayakan Penempatan
  isEligible: boolean;
  ineligibilityReasons: string[];
}

export interface AutoPlacementOptions {
  bamRule: BamEligibilityRule;
  minScore: number;
  strategy: PlacementStrategy;
  separateGender: boolean;
  onlyUnassigned: boolean;
  targetQuotaIds?: string[];
}

export interface AutoPlacementProposal {
  studentId: string;
  registrationNumber: string;
  fullName: string;
  gender: 'Laki-laki' | 'Perempuan';
  finalScore: number | null;
  bamStatus: 'Belum Bayar' | 'Diangsur' | 'Lunas';
  amountPaid: number;
  remaining: number;
  currentClassName: string | null;
  proposedQuotaId: string;
  proposedClassName: string;
  proposedHomeroomTeacher: string;
}

export interface AutoPlacementResult {
  proposals: AutoPlacementProposal[];
  skippedNoScore: number;
  skippedBam: number;
  skippedLowScore: number;
  skippedNoCapacity: number;
  skippedAlreadyAssigned: number;
  remainingSeatsByQuota: Record<string, number>;
}

/**
 * Normalisasi nama kelas (trim spasi trailing dari DB seperti '7 A ')
 */
export function normalizeClassName(name?: string | null): string {
  return String(name || '').trim();
}

/**
 * Cek apakah seorang siswa ditempatkan di rombel tertentu
 */
export function isStudentInQuota(student: StudentData, quota: ClassQuota): boolean {
  if (student.assignedClassId && student.assignedClassId === quota.id) return true;
  const studentClass = normalizeClassName(student.assignedClassName).toLowerCase();
  const quotaClass = normalizeClassName(quota.className).toLowerCase();
  return Boolean(studentClass && quotaClass && studentClass === quotaClass);
}

/**
 * Hitung jumlah siswa aktual yang terdaftar di sebuah rombel berdasarkan array students
 */
export function getDynamicQuotaFilledCount(students: StudentData[], quota: ClassQuota): number {
  return students.filter((s) => isStudentInQuota(s, quota)).length;
}

/**
 * Hitung ulang field filled pada setiap ClassQuota secara akurat dari data siswa aktual
 */
export function recalculateQuotaFilledCounts(
  students: StudentData[],
  classQuotas: ClassQuota[]
): ClassQuota[] {
  return classQuotas.map((q) => ({
    ...q,
    className: normalizeClassName(q.className),
    filled: getDynamicQuotaFilledCount(students, q),
  }));
}

/**
 * Mengambil seluruh data pembayaran BAM terbaru dari Supabase (tabel payments),
 * digabung fallback cloud & localStorage, serta memperbarui cache item BAM.
 */
export async function fetchNormalizedBamPayments(): Promise<BamPaymentRecord[]> {
  try {
    await fetchAndCacheBamItems();
  } catch {
    // Abaikan jika gagal menyegarkan item BAM, pakai cache yang tersedia
  }

  try {
    const { data } = await PaymentRepository.list('bam');
    if (data && data.length > 0) {
      const mapped: BamPaymentRecord[] = data.map((p) => ({
        id: p.id,
        transactionNumber: p.receiptNumber || `TRX-BAM-${p.id.slice(0, 8)}`,
        receiptNumber: p.receiptNumber,
        receiptIssuedAt: p.receiptIssuedAt,
        registrationNumber: p.registrationNumber || 'SPMB',
        studentId: p.studentId,
        studentName: p.studentName || 'Calon Murid',
        gender: p.gender === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
        paymentDate: p.paymentDate || new Date().toISOString().split('T')[0],
        totalBamCost: p.amount || 0,
        amountPaid: p.amount || 0,
        installmentType: 'Lunas',
        status: p.status,
        verificationStatus: p.status,
        verifiedAt: p.verifiedAt,
        verifiedBy: p.verifiedBy,
        rejectionReason: p.rejectionReason,
        paymentStatus: p.status === 'verified' ? undefined : 'Belum Bayar',
        paymentMethod: p.paymentMethod || 'Transfer Bank',
        totalPaidToDate: p.status === 'verified' ? (p.amount || 0) : 0,
        remainingBalance: 0,
        proofUrl: p.proofUrl,
        notes: p.notes,
      }));
      saveBamPayments(mapped);
      return mapped;
    }

    const cloud = await fetchBamPaymentsFromSupabase();
    if (cloud && cloud.length > 0) {
      saveBamPayments(cloud);
      return cloud;
    }
  } catch (err) {
    console.warn('[classPlacement] Gagal memuat data pembayaran BAM dari Supabase:', err);
  }

  return getStoredBamPayments();
}

/**
 * Mengambil nilai tes terbaru dari hasil_ujian dan passing grade aktif dari ujian
 */
export async function fetchPlacementExamContext(): Promise<{
  passingGrade: number;
  scoreByStudentId: Record<string, { finalScore: number; diagnosticScore?: number; generalScore?: number; religiousScore?: number }>;
}> {
  const scoreByStudentId: Record<string, { finalScore: number; diagnosticScore?: number; generalScore?: number; religiousScore?: number }> = {};
  let passingGrade = 70;

  try {
    const [ujianList, hasilList] = await Promise.all([
      fetchUjianSupabase().catch(() => []),
      fetchHasilUjianSupabase().catch(() => []),
    ]);

    if (ujianList && ujianList.length > 0) {
      const activeUjian = ujianList.find((u) => u.aktif) || ujianList[0];
      passingGrade = resolvePassingGrade(ujianList, activeUjian?.id);
    }

    if (hasilList && hasilList.length > 0) {
      // Pilih nilai terbaru / tertinggi per pesertaId
      hasilList.forEach((h) => {
        if (!h.pesertaId) return;
        const val = Number(h.nilaiAkhir);
        if (Number.isNaN(val)) return;
        const existing = scoreByStudentId[h.pesertaId];
        if (!existing || val >= existing.finalScore) {
          scoreByStudentId[h.pesertaId] = {
            finalScore: val,
          };
        }
      });
    }
  } catch (err) {
    console.warn('[classPlacement] Gagal memuat konteks nilai CBT:', err);
  }

  return { passingGrade, scoreByStudentId };
}

/**
 * Menghitung profil penempatan kelas lengkap untuk 1 calon murid berdasarkan
 * Perolehan Nilai Tes dan Data Pembayaran BAM terverifikasi.
 */
export function getStudentPlacementProfile(
  student: StudentData,
  bamPayments: BamPaymentRecord[],
  options?: {
    minScore?: number;
    bamRule?: BamEligibilityRule;
    cbtScoreOverride?: { finalScore: number; diagnosticScore?: number; generalScore?: number; religiousScore?: number };
  }
): StudentPlacementProfile {
  const minScore = options?.minScore ?? 0;
  const bamRule: BamEligibilityRule = options?.bamRule ?? 'lunas_or_diangsur';

  const rawGender = normalizeBamGender(student);
  const genderLabel: 'Laki-laki' | 'Perempuan' = rawGender === 'akhwat' ? 'Perempuan' : 'Laki-laki';

  // 1. Evaluasi Perolehan Nilai Tes
  const rawDiag = student.diagnosticScore !== undefined && student.diagnosticScore !== null ? Number(student.diagnosticScore) : null;
  const rawGen = student.generalScore !== undefined && student.generalScore !== null ? Number(student.generalScore) : null;
  const rawRel = student.religiousScore !== undefined && student.religiousScore !== null ? Number(student.religiousScore) : null;
  const rawFinal = student.finalScore !== undefined && student.finalScore !== null ? Number(student.finalScore) : null;
  const cbtFinal = options?.cbtScoreOverride?.finalScore;

  const hasStudentScores =
    (rawFinal !== null && !Number.isNaN(rawFinal) && rawFinal > 0) ||
    (rawDiag !== null && !Number.isNaN(rawDiag) && rawDiag > 0) ||
    (rawGen !== null && !Number.isNaN(rawGen) && rawGen > 0) ||
    (rawRel !== null && !Number.isNaN(rawRel) && rawRel > 0);

  const hasCbtScore = typeof cbtFinal === 'number' && !Number.isNaN(cbtFinal);
  const hasTestScore = hasStudentScores || hasCbtScore || Boolean(student.testSubmitted && rawFinal !== null);

  let finalScore: number | null = null;
  if (rawFinal !== null && !Number.isNaN(rawFinal) && (rawFinal > 0 || student.testSubmitted)) {
    finalScore = rawFinal;
  } else if (hasCbtScore) {
    finalScore = cbtFinal;
  } else if (hasStudentScores) {
    const parts = [rawDiag, rawGen, rawRel].filter((v): v is number => v !== null && !Number.isNaN(v));
    finalScore = parts.length > 0 ? Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100) / 100 : null;
  }

  const passedPassingGrade = finalScore !== null && finalScore >= minScore;

  // 2. Evaluasi Data Pembayaran BAM (identik dengan AdminBamPaymentSection)
  const totalBam = getTotalBamCost(student);
  const studentPayments = bamPayments.filter(
    (p) =>
      p.studentId === student.id ||
      (student.registrationNumber && p.registrationNumber === student.registrationNumber) ||
      (student.fullName && p.studentName && p.studentName.toLowerCase() === student.fullName.toLowerCase())
  );

  const verifiedPayments = studentPayments.filter((p) => {
    if (p.status === 'pending' || p.verificationStatus === 'pending') return false;
    if (p.status === 'rejected' || p.verificationStatus === 'rejected') return false;
    return (
      p.status === 'verified' ||
      p.verificationStatus === 'verified' ||
      (!p.status &&
        !p.verificationStatus &&
        (p.paymentStatus === 'Lunas' ||
          p.paymentStatus === 'Diangsur' ||
          p.paymentStatus === 'LUNAS' ||
          p.paymentStatus === 'SEBAGIAN'))
    );
  });

  const pendingPayments = studentPayments.filter(
    (p) => p.status === 'pending' || p.verificationStatus === 'pending'
  );

  const hasPendingStudentField =
    student.initialPaymentStatus === 'pending' &&
    Boolean(student.initialPaymentProofUrl || student.initialPaymentAmount);
  const hasPendingBam = pendingPayments.length > 0 || hasPendingStudentField;
  const pendingBamAmount =
    Number(pendingPayments[0]?.amountPaid) ||
    (hasPendingStudentField ? Number(student.initialPaymentAmount) || 0 : 0);

  let amountPaid = verifiedPayments.reduce((acc, p) => acc + (Number(p.amountPaid) || 0), 0);
  if (
    student.initialPaymentStatus === 'verified' &&
    student.initialPaymentAmount &&
    Number(student.initialPaymentAmount) > amountPaid
  ) {
    amountPaid = Number(student.initialPaymentAmount);
  }

  const remaining = calculateBamRemaining(totalBam, amountPaid);
  const bamStatus = getBamPaymentStatus(totalBam, amountPaid);
  const hasVerifiedBam = bamStatus === 'Lunas' || bamStatus === 'Diangsur' || student.initialPaymentStatus === 'verified';
  const latestBamDate =
    verifiedPayments[0]?.paymentDate ||
    (student.initialPaymentStatus === 'verified' ? student.initialPaymentDate : undefined);

  // 3. Cek Kelayakan Penempatan Kelas berdasarkan aturan aktif
  const ineligibilityReasons: string[] = [];

  if (!hasTestScore) {
    ineligibilityReasons.push('Belum ada nilai tes');
  } else if (minScore > 0 && !passedPassingGrade) {
    ineligibilityReasons.push(`Nilai < ${minScore}`);
  }

  if (bamRule === 'lunas_only') {
    if (bamStatus !== 'Lunas') {
      ineligibilityReasons.push(bamStatus === 'Diangsur' ? 'BAM belum lunas' : 'Belum bayar BAM');
    }
  } else if (bamRule === 'lunas_or_diangsur') {
    if (!hasVerifiedBam) {
      ineligibilityReasons.push(hasPendingBam ? 'BAM menunggu verifikasi' : 'Belum bayar BAM');
    }
  }

  return {
    student,
    rawGender,
    genderLabel,
    hasTestScore,
    diagnosticScore: rawDiag,
    generalScore: rawGen,
    religiousScore: rawRel,
    finalScore,
    passedPassingGrade,
    totalBam,
    amountPaid,
    remaining,
    bamStatus,
    hasPendingBam,
    pendingBamAmount,
    hasVerifiedBam,
    latestBamDate,
    isEligible: ineligibilityReasons.length === 0,
    ineligibilityReasons,
  };
}

/**
 * Menghitung rekomendasi penempatan kelas otomatis (plotting rombel) berdasarkan:
 * 1. Perolehan Nilai Tes (peringkat / distribusi merata)
 * 2. Data Pembayaran BAM terverifikasi (Lunas diprioritaskan di atas Diangsur bila nilai sama)
 * 3. Sisa daya tampung aktual masing-masing rombel
 */
export function computeAutoPlacementPlan(
  profiles: StudentPlacementProfile[],
  classQuotas: ClassQuota[],
  options: AutoPlacementOptions
): AutoPlacementResult {
  const orderedQuotas = [...classQuotas]
    .filter((q) => !options.targetQuotaIds || options.targetQuotaIds.length === 0 || options.targetQuotaIds.includes(q.id))
    .sort((a, b) => normalizeClassName(a.className).localeCompare(normalizeClassName(b.className), 'id', { numeric: true }));

  const remainingSeatsByQuota: Record<string, number> = {};
  orderedQuotas.forEach((q) => {
    const used = options.onlyUnassigned
      ? profiles.filter((p) => isStudentInQuota(p.student, q)).length
      : 0;
    remainingSeatsByQuota[q.id] = Math.max(0, q.capacity - used);
  });

  let skippedNoScore = 0;
  let skippedBam = 0;
  let skippedLowScore = 0;
  let skippedNoCapacity = 0;
  let skippedAlreadyAssigned = 0;

  const eligible: StudentPlacementProfile[] = [];

  for (const p of profiles) {
    const alreadyAssigned = Boolean(p.student.assignedClassId || normalizeClassName(p.student.assignedClassName));
    if (options.onlyUnassigned && alreadyAssigned) {
      skippedAlreadyAssigned++;
      continue;
    }

    if (!p.hasTestScore) {
      skippedNoScore++;
      continue;
    }

    if (options.minScore > 0 && (p.finalScore === null || p.finalScore < options.minScore)) {
      skippedLowScore++;
      continue;
    }

    if (options.bamRule === 'lunas_only' && p.bamStatus !== 'Lunas') {
      skippedBam++;
      continue;
    }
    if (options.bamRule === 'lunas_or_diangsur' && !p.hasVerifiedBam) {
      skippedBam++;
      continue;
    }

    eligible.push(p);
  }

  // Urutkan kandidat: Nilai tes tertinggi, lalu status BAM (Lunas > Diangsur > Belum), lalu nominal dibayar tertinggi, lalu no. reg
  const bamRank = (status: 'Belum Bayar' | 'Diangsur' | 'Lunas') =>
    status === 'Lunas' ? 2 : status === 'Diangsur' ? 1 : 0;

  const sortCandidates = (list: StudentPlacementProfile[]) =>
    [...list].sort((a, b) => {
      const scoreDiff = (b.finalScore ?? -1) - (a.finalScore ?? -1);
      if (scoreDiff !== 0) return scoreDiff;
      const bamDiff = bamRank(b.bamStatus) - bamRank(a.bamStatus);
      if (bamDiff !== 0) return bamDiff;
      const paidDiff = b.amountPaid - a.amountPaid;
      if (paidDiff !== 0) return paidDiff;
      return (a.student.registrationNumber || '').localeCompare(b.student.registrationNumber || '');
    });

  const proposals: AutoPlacementProposal[] = [];

  const assignGroup = (candidates: StudentPlacementProfile[], quotasPool: ClassQuota[]) => {
    const sorted = sortCandidates(candidates);
    if (quotasPool.length === 0) {
      skippedNoCapacity += sorted.length;
      return;
    }

    if (options.strategy === 'peringkat') {
      // Isi rombel teratas (mis. 7 A -> 7 B -> ...) berdasarkan peringkat nilai tertinggi
      let qIdx = 0;
      for (const cand of sorted) {
        while (qIdx < quotasPool.length && (remainingSeatsByQuota[quotasPool[qIdx].id] ?? 0) <= 0) {
          qIdx++;
        }
        if (qIdx >= quotasPool.length) {
          skippedNoCapacity++;
          continue;
        }
        const target = quotasPool[qIdx];
        remainingSeatsByQuota[target.id] -= 1;
        proposals.push({
          studentId: cand.student.id,
          registrationNumber: cand.student.registrationNumber,
          fullName: cand.student.fullName,
          gender: cand.genderLabel,
          finalScore: cand.finalScore,
          bamStatus: cand.bamStatus,
          amountPaid: cand.amountPaid,
          remaining: cand.remaining,
          currentClassName: normalizeClassName(cand.student.assignedClassName) || null,
          proposedQuotaId: target.id,
          proposedClassName: normalizeClassName(target.className),
          proposedHomeroomTeacher: target.homeroomTeacher || '',
        });
      }
    } else {
      // Distribusi merata (snake draft) agar kemampuan akademik tiap rombel seimbang
      const n = quotasPool.length;
      let step = 0;
      for (const cand of sorted) {
        let assigned: ClassQuota | null = null;
        for (let attempt = 0; attempt < n; attempt++) {
          const cycle = Math.floor(step / n);
          const posInCycle = step % n;
          const idx = cycle % 2 === 0 ? posInCycle : n - 1 - posInCycle;
          const candidateQuota = quotasPool[idx];
          step++;
          if ((remainingSeatsByQuota[candidateQuota.id] ?? 0) > 0) {
            assigned = candidateQuota;
            break;
          }
        }
        if (!assigned) {
          skippedNoCapacity++;
          continue;
        }
        remainingSeatsByQuota[assigned.id] -= 1;
        proposals.push({
          studentId: cand.student.id,
          registrationNumber: cand.student.registrationNumber,
          fullName: cand.student.fullName,
          gender: cand.genderLabel,
          finalScore: cand.finalScore,
          bamStatus: cand.bamStatus,
          amountPaid: cand.amountPaid,
          remaining: cand.remaining,
          currentClassName: normalizeClassName(cand.student.assignedClassName) || null,
          proposedQuotaId: assigned.id,
          proposedClassName: normalizeClassName(assigned.className),
          proposedHomeroomTeacher: assigned.homeroomTeacher || '',
        });
      }
    }
  };

  if (options.separateGender && orderedQuotas.length >= 2) {
    const ikhwanCandidates = eligible.filter((p) => p.rawGender === 'ikhwan');
    const akhwatCandidates = eligible.filter((p) => p.rawGender === 'akhwat');
    const splitIndex = Math.ceil(orderedQuotas.length / 2);
    const ikhwanQuotas = orderedQuotas.slice(0, splitIndex);
    const akhwatQuotas = orderedQuotas.slice(splitIndex);

    assignGroup(ikhwanCandidates, ikhwanQuotas);
    assignGroup(akhwatCandidates, akhwatQuotas);
  } else {
    assignGroup(eligible, orderedQuotas);
  }

  return {
    proposals,
    skippedNoScore,
    skippedBam,
    skippedLowScore,
    skippedNoCapacity,
    skippedAlreadyAssigned,
    remainingSeatsByQuota,
  };
}
