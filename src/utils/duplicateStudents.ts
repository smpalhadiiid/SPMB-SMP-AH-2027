import { StudentData } from '../types';
import { isStudentFormFilled } from './formEligibility';

export type DuplicateMatchReason = 'Nama Sama' | 'NISN Sama' | 'Email Sama' | 'No. Reg Sama';

export interface DuplicateGroup {
  key: string;
  title: string;
  reasons: DuplicateMatchReason[];
  students: StudentData[];
  recommendedKeepId: string;
}

export interface DuplicateDetectionResult {
  groups: DuplicateGroup[];
  duplicateStudentIds: Set<string>;
  reasonsByStudentId: Map<string, DuplicateMatchReason[]>;
}

const normalizeName = (name?: string | null): string =>
  String(name || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const normalizeNisn = (nisn?: string | null): string => {
  const cleaned = String(nisn || '').replace(/\s+/g, '').trim();
  if (!cleaned || cleaned.length < 6 || /^0+$/.test(cleaned) || cleaned === '-') return '';
  return cleaned;
};

const normalizeEmail = (email?: string | null): string => {
  const cleaned = String(email || '').toLowerCase().trim();
  if (!cleaned || !cleaned.includes('@')) return '';
  return cleaned;
};

const normalizeRegNo = (regNo?: string | null): string => {
  const cleaned = String(regNo || '').toUpperCase().trim();
  if (!cleaned || cleaned === '-') return '';
  return cleaned;
};

/**
 * Menghitung skor kelengkapan data calon murid agar sistem dapat
 * merekomendasikan record mana yang paling layak dipertahankan saat terjadi duplikasi.
 */
export function computeStudentCompletenessScore(s: StudentData): number {
  let score = 0;
  if (s.assignedClassId || (s.assignedClassName && s.assignedClassName.trim())) score += 100;
  if (s.initialPaymentStatus === 'verified') score += 60;
  else if (s.initialPaymentStatus === 'pending' || s.initialPaymentProofUrl) score += 25;
  if (s.isFormVerified || s.status === 'form_verified') score += 45;
  if (s.formPaymentStatus === 'verified') score += 40;
  else if (s.formPaymentProofUrl) score += 20;
  if (s.finalScore !== undefined && s.finalScore !== null && Number(s.finalScore) > 0) score += 35;
  else if (s.testSubmitted) score += 20;
  if (isStudentFormFilled(s)) score += 30;
  if (normalizeNisn(s.nisn)) score += 10;
  if (s.previousSchoolName && s.previousSchoolName.trim()) score += 8;
  if (s.fatherName && s.fatherName.trim()) score += 5;
  if (s.motherName && s.motherName.trim()) score += 5;
  if (s.phone && s.phone.trim()) score += 4;
  if (s.address && s.address.trim()) score += 4;
  if (s.photoUrl) score += 4;
  return score;
}

/**
 * Mengembalikan daftar ringkasan label kelengkapan data untuk ditampilkan di modal duplikat.
 */
export function getStudentCompletenessBadges(s: StudentData): { label: string; tone: 'emerald' | 'blue' | 'amber' | 'slate' }[] {
  const badges: { label: string; tone: 'emerald' | 'blue' | 'amber' | 'slate' }[] = [];
  if (s.assignedClassName && s.assignedClassName.trim()) {
    badges.push({ label: `Kelas ${s.assignedClassName.trim()}`, tone: 'emerald' });
  }
  if (s.initialPaymentStatus === 'verified') {
    badges.push({ label: 'BAM Verified', tone: 'emerald' });
  } else if (s.initialPaymentStatus === 'pending' || s.initialPaymentProofUrl) {
    badges.push({ label: 'BAM Pending', tone: 'amber' });
  }
  if (s.formPaymentStatus === 'verified') {
    badges.push({ label: 'Bayar Form Lunas', tone: 'emerald' });
  } else if (s.formPaymentProofUrl) {
    badges.push({ label: 'Bukti Form Ada', tone: 'blue' });
  }
  if (s.isFormVerified || s.status === 'form_verified') {
    badges.push({ label: 'Data Verified', tone: 'emerald' });
  }
  if (s.finalScore !== undefined && s.finalScore !== null && Number(s.finalScore) > 0) {
    badges.push({ label: `Nilai ${Number(s.finalScore).toFixed(2).replace(/\.00$/, '')}`, tone: 'blue' });
  } else if (s.testSubmitted) {
    badges.push({ label: 'Sudah Tes', tone: 'blue' });
  }
  if (isStudentFormFilled(s)) {
    badges.push({ label: 'Form Terisi', tone: 'slate' });
  }
  if (badges.length === 0) {
    badges.push({ label: 'Data Awal / Kosong', tone: 'amber' });
  }
  return badges;
}

/**
 * Mendeteksi data ganda calon murid berdasarkan Nama Lengkap, NISN, Email, atau Nomor Registrasi.
 * Kelompok yang saling bersinggungan digabung menggunakan Union-Find.
 */
export function findDuplicateStudents(students: StudentData[]): DuplicateDetectionResult {
  const n = students.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const reasonsByStudentId = new Map<string, DuplicateMatchReason[]>();
  const addReason = (studentId: string, reason: DuplicateMatchReason) => {
    const existing = reasonsByStudentId.get(studentId) || [];
    if (!existing.includes(reason)) {
      reasonsByStudentId.set(studentId, [...existing, reason]);
    }
  };

  const indexBuckets = (
    reason: DuplicateMatchReason,
    extractor: (s: StudentData) => string
  ) => {
    const map = new Map<string, number[]>();
    students.forEach((s, idx) => {
      const key = extractor(s);
      if (!key) return;
      const list = map.get(key) || [];
      list.push(idx);
      map.set(key, list);
    });
    map.forEach((indices) => {
      if (indices.length > 1) {
        const first = indices[0];
        indices.forEach((i) => {
          union(first, i);
          addReason(students[i].id, reason);
        });
      }
    });
  };

  indexBuckets('Nama Sama', (s) => normalizeName(s.fullName));
  indexBuckets('NISN Sama', (s) => normalizeNisn(s.nisn));
  indexBuckets('Email Sama', (s) => normalizeEmail(s.userEmail));
  indexBuckets('No. Reg Sama', (s) => normalizeRegNo(s.registrationNumber));

  const groupMap = new Map<number, StudentData[]>();
  students.forEach((s, idx) => {
    const root = find(idx);
    const list = groupMap.get(root) || [];
    list.push(s);
    groupMap.set(root, list);
  });

  const duplicateStudentIds = new Set<string>();
  const groups: DuplicateGroup[] = [];

  groupMap.forEach((list, root) => {
    if (list.length <= 1) return;

    // Urutkan: skor kelengkapan tertinggi dulu, lalu tanggal daftar paling awal / terbaru stabil
    const sorted = [...list].sort((a, b) => {
      const diff = computeStudentCompletenessScore(b) - computeStudentCompletenessScore(a);
      if (diff !== 0) return diff;
      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return dateB - dateA;
    });

    const reasonSet = new Set<DuplicateMatchReason>();
    sorted.forEach((s) => {
      duplicateStudentIds.add(s.id);
      (reasonsByStudentId.get(s.id) || []).forEach((r) => reasonSet.add(r));
    });

    const recommended = sorted[0];
    groups.push({
      key: `dup_${root}_${recommended.id}`,
      title: recommended.fullName || recommended.registrationNumber || 'Data Ganda',
      reasons: Array.from(reasonSet),
      students: sorted,
      recommendedKeepId: recommended.id,
    });
  });

  // Urutkan kelompok berdasarkan jumlah duplikat terbanyak lalu nama A-Z
  groups.sort((a, b) => {
    if (b.students.length !== a.students.length) return b.students.length - a.students.length;
    return a.title.localeCompare(b.title, 'id', { sensitivity: 'base' });
  });

  return { groups, duplicateStudentIds, reasonsByStudentId };
}
