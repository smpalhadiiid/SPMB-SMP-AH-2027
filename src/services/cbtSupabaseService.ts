import { supabase } from '../utils/supabaseClient';
import { CbtKategori, CbtSoal, CbtUjian, CbtHasilUjian, CbtLogUjian, StudentData } from '../types';
import { generateUUID } from '../utils/uuid';
import {
  getCbtKategori, saveCbtKategori,
  getCbtSoal, saveCbtSoal,
  getCbtUjian, saveCbtUjian,
  getCbtHasilUjian, saveCbtHasilUjian,
  getCbtLogUjian, saveCbtLogUjian,
  getDeletedHasilIds, addDeletedHasilId, removeDeletedHasilId, deleteCbtHasilUjianLocal, deleteAllCbtHasilUjianLocal,
  DEFAULT_CBT_KATEGORI, DEFAULT_CBT_SOAL, DEFAULT_CBT_UJIAN
} from '../utils/cbtStorage';

export interface CbtAnswerStats {
  pesertaId: string;
  totalSoal: number;
  totalDijawab: number;
  jumlahBenar: number;
  jumlahSalah: number;
  belumDijawab: number;
}

export interface CbtAnswerDetailItem {
  soalId: string;
  nomor: number;
  kategoriKode: string;
  pertanyaan: string;
  pilihanA: string;
  pilihanB: string;
  pilihanC: string;
  pilihanD: string;
  kunciJawaban: 'A' | 'B' | 'C' | 'D';
  kunciText: string;
  jawabanPeserta: string | null;
  jawabanPesertaText: string | null;
  status: 'benar' | 'salah' | 'kosong';
  bobot: number;
}

const INDEX_TO_LETTER = ['A', 'B', 'C', 'D'];
const LETTER_TO_INDEX: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };

// ==========================================
// 1. KATEGORI SOAL SERVICE
// ==========================================
export async function fetchKategoriSoalSupabase(): Promise<CbtKategori[]> {
  try {
    const { data, error } = await supabase
      .from('kategori_soal')
      .select('*')
      .order('created_at', { ascending: true });

    if (error || !data) {
      console.warn('Supabase fetch kategori_soal error:', error?.message);
      return getCbtKategori();
    }

    const result: CbtKategori[] = data.map(item => ({
      id: item.id,
      namaKategori: item.nama_kategori,
      kodeKategori: item.kode_kategori,
      persentaseBobot: Number(item.persentase_bobot || 30),
      keterangan: item.keterangan || '',
    }));

    saveCbtKategori(result);
    return result;
  } catch (err) {
    console.warn('Error fetching kategori_soal from Supabase:', err);
    return getCbtKategori();
  }
}

export async function createKategoriSoalSupabase(kategori: Omit<CbtKategori, 'id'> & { id?: string }): Promise<CbtKategori> {
  const id = kategori.id || generateUUID();
  const payload = {
    id,
    nama_kategori: kategori.namaKategori,
    kode_kategori: kategori.kodeKategori,
    persentase_bobot: kategori.persentaseBobot,
    keterangan: kategori.keterangan || '',
    aktif: true,
  };

  try {
    const { data, error } = await supabase
      .from('kategori_soal')
      .upsert(payload, { onConflict: 'kode_kategori' })
      .select()
      .single();

    if (error) throw error;

    const newKat: CbtKategori = {
      id: data.id,
      namaKategori: data.nama_kategori,
      kodeKategori: data.kode_kategori,
      persentaseBobot: Number(data.persentase_bobot),
      keterangan: data.keterangan || '',
    };

    const local = getCbtKategori().filter(k => k.kodeKategori !== newKat.kodeKategori);
    local.push(newKat);
    saveCbtKategori(local);
    return newKat;
  } catch (err: any) {
    console.warn('Supabase create kategori failed, saving locally:', err?.message);
    const newKat: CbtKategori = { ...kategori, id };
    const local = getCbtKategori().filter(k => k.kodeKategori !== newKat.kodeKategori);
    local.push(newKat);
    saveCbtKategori(local);
    return newKat;
  }
}

export async function updateKategoriSoalSupabase(kategori: CbtKategori): Promise<CbtKategori> {
  try {
    const { data, error } = await supabase
      .from('kategori_soal')
      .update({
        nama_kategori: kategori.namaKategori,
        kode_kategori: kategori.kodeKategori,
        persentase_bobot: kategori.persentaseBobot,
        keterangan: kategori.keterangan || '',
      })
      .eq('id', kategori.id)
      .select()
      .single();

    if (error) throw error;
  } catch (err: any) {
    console.warn('Supabase update kategori failed:', err?.message);
  }

  const local = getCbtKategori();
  const index = local.findIndex(k => k.id === kategori.id || k.kodeKategori === kategori.kodeKategori);
  if (index >= 0) {
    local[index] = kategori;
  } else {
    local.push(kategori);
  }
  saveCbtKategori(local);
  return kategori;
}

export async function deleteKategoriSoalSupabase(id: string, kodeKategori: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('kategori_soal').delete().eq('id', id);
    if (error) {
      await supabase.from('kategori_soal').delete().eq('kode_kategori', kodeKategori);
    }
  } catch (err: any) {
    console.warn('Supabase delete kategori failed:', err?.message);
  }

  const local = getCbtKategori().filter(k => k.id !== id && k.kodeKategori !== kodeKategori);
  saveCbtKategori(local);
  return true;
}

// ==========================================
// 2. BANK SOAL SERVICE
// ==========================================
export async function fetchSoalSupabase(forStudent: boolean = false): Promise<CbtSoal[]> {
  try {
    const { data, error } = await supabase
      .from('soal')
      .select('*')
      .order('created_at', { ascending: false });

    if (error || !data) {
      console.warn('Supabase fetch soal error:', error?.message);
      const local = getCbtSoal();
      if (forStudent) {
        return local.map((s) => ({
          ...s,
          jawabanBenar: undefined as any,
          correctOptionIndex: undefined as any,
        }));
      }
      return local;
    }

    const result: CbtSoal[] = data.map(item => {
      // Siswa tidak menerima kunci jawaban pada response soal
      const idx = forStudent ? undefined : (LETTER_TO_INDEX[item.jawaban_benar?.toUpperCase()] ?? 0);
      return {
        id: item.id,
        category: item.kategori_kode,
        kategoriKode: item.kategori_kode,
        questionText: item.pertanyaan,
        question: item.pertanyaan,
        options: [item.pilihan_a, item.pilihan_b, item.pilihan_c, item.pilihan_d],
        pilihanA: item.pilihan_a,
        pilihanB: item.pilihan_b,
        pilihanC: item.pilihan_c,
        pilihanD: item.pilihan_d,
        jawabanBenar: idx as any,
        correctOptionIndex: idx as any,
        bobot: Number(item.bobot || 10),
        points: Number(item.bobot || 10),
        levelKesulitan: (item.level_kesulitan || 'medium') as 'easy' | 'medium' | 'hard',
        statusAktif: item.aktif !== false,
      };
    });

    if (!forStudent) {
      saveCbtSoal(result);
    }
    return result;
  } catch (err) {
    console.warn('Error fetching soal from Supabase:', err);
    return getCbtSoal();
  }
}

export async function createSoalSupabase(soal: Omit<CbtSoal, 'id'> & { id?: string }): Promise<CbtSoal> {
  const id = soal.id || generateUUID();
  const letterAnswer = INDEX_TO_LETTER[soal.jawabanBenar] || 'A';

  const payload = {
    id,
    kategori_kode: soal.kategoriKode || soal.category,
    pertanyaan: soal.questionText || (soal as any).question || '',
    pilihan_a: soal.pilihanA || soal.options?.[0] || '',

    pilihan_b: soal.pilihanB || soal.options?.[1] || '',
    pilihan_c: soal.pilihanC || soal.options?.[2] || '',
    pilihan_d: soal.pilihanD || soal.options?.[3] || '',
    jawaban_benar: letterAnswer,
    bobot: soal.bobot || 10,
    level_kesulitan: soal.levelKesulitan || 'medium',
    aktif: soal.statusAktif !== false,
  };

  try {
    const { data, error } = await supabase
      .from('soal')
      .upsert(payload)
      .select()
      .single();

    if (error) throw error;

    const idx = LETTER_TO_INDEX[data.jawaban_benar?.toUpperCase()] ?? soal.jawabanBenar;
    const created: CbtSoal = {
      id: data.id,
      category: data.kategori_kode,
      kategoriKode: data.kategori_kode,
      questionText: data.pertanyaan,
      question: data.pertanyaan,
      options: [data.pilihan_a, data.pilihan_b, data.pilihan_c, data.pilihan_d],
      pilihanA: data.pilihan_a,
      pilihanB: data.pilihan_b,
      pilihanC: data.pilihan_c,
      pilihanD: data.pilihan_d,
      jawabanBenar: idx,
      correctOptionIndex: idx,
      bobot: Number(data.bobot),
      points: Number(data.bobot),
      levelKesulitan: data.level_kesulitan,
      statusAktif: data.aktif !== false,
    };

    const local = getCbtSoal().filter(s => s.id !== created.id);
    local.unshift(created);
    saveCbtSoal(local);
    return created;
  } catch (err: any) {
    console.warn('Supabase create soal failed, saving locally:', err?.message);
    const created: CbtSoal = { ...soal, id };
    const local = getCbtSoal().filter(s => s.id !== id);
    local.unshift(created);
    saveCbtSoal(local);
    return created;
  }
}

export async function updateSoalSupabase(soal: CbtSoal): Promise<CbtSoal> {
  const letterAnswer = INDEX_TO_LETTER[soal.jawabanBenar] || 'A';
  const payload = {
    kategori_kode: soal.kategoriKode || soal.category,
    pertanyaan: soal.questionText || (soal as any).question || '',
    pilihan_a: soal.pilihanA || soal.options?.[0] || '',

    pilihan_b: soal.pilihanB || soal.options?.[1] || '',
    pilihan_c: soal.pilihanC || soal.options?.[2] || '',
    pilihan_d: soal.pilihanD || soal.options?.[3] || '',
    jawaban_benar: letterAnswer,
    bobot: soal.bobot || 10,
    level_kesulitan: soal.levelKesulitan || 'medium',
    aktif: soal.statusAktif !== false,
  };

  try {
    const { error } = await supabase.from('soal').update(payload).eq('id', soal.id);
    if (error) throw error;
  } catch (err: any) {
    console.warn('Supabase update soal failed:', err?.message);
  }

  const local = getCbtSoal();
  const index = local.findIndex(s => s.id === soal.id);
  if (index >= 0) {
    local[index] = soal;
  } else {
    local.unshift(soal);
  }
  saveCbtSoal(local);
  return soal;
}

export async function deleteSoalSupabase(id: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('soal').delete().eq('id', id);
    if (error) console.warn('Supabase delete soal error:', error.message);
  } catch (err: any) {
    console.warn('Supabase delete soal failed:', err?.message);
  }

  const local = getCbtSoal().filter(s => s.id !== id);
  saveCbtSoal(local);
  return true;
}

export async function bulkInsertSoalSupabase(soalList: CbtSoal[]): Promise<CbtSoal[]> {
  const rows = soalList.map(soal => ({
    id: soal.id || generateUUID(),
    kategori_kode: soal.kategoriKode || soal.category,
    pertanyaan: soal.questionText || (soal as any).question || '',
    pilihan_a: soal.pilihanA || soal.options?.[0] || '',

    pilihan_b: soal.pilihanB || soal.options?.[1] || '',
    pilihan_c: soal.pilihanC || soal.options?.[2] || '',
    pilihan_d: soal.pilihanD || soal.options?.[3] || '',
    jawaban_benar: INDEX_TO_LETTER[soal.jawabanBenar] || 'A',
    bobot: soal.bobot || 10,
    level_kesulitan: soal.levelKesulitan || 'medium',
    aktif: soal.statusAktif !== false,
  }));

  try {
    const { error } = await supabase.from('soal').upsert(rows);
    if (error) console.warn('Supabase bulk insert soal warning:', error.message);
  } catch (err: any) {
    console.warn('Supabase bulk insert failed:', err?.message);
  }

  const existing = getCbtSoal();
  const merged = [...soalList, ...existing.filter(e => !soalList.some(s => s.id === e.id))];
  saveCbtSoal(merged);
  return merged;
}

export async function bulkUpdateSoalStatusSupabase(soalIds: string[], statusAktif: boolean): Promise<boolean> {
  if (soalIds.length === 0) return true;
  try {
    const { error } = await supabase
      .from('soal')
      .update({ aktif: statusAktif })
      .in('id', soalIds);
    if (error) console.warn('Supabase bulk update status error:', error.message);
  } catch (err: any) {
    console.warn('Supabase bulk update status failed:', err?.message);
  }

  const local = getCbtSoal().map(s => {
    if (soalIds.includes(s.id)) {
      return { ...s, statusAktif };
    }
    return s;
  });
  saveCbtSoal(local);
  return true;
}

export async function syncAndSaveSelectedSoalToSupabase(soalList: CbtSoal[]): Promise<boolean> {
  if (soalList.length === 0) return true;
  
  const rows = soalList.map(soal => ({
    id: soal.id || generateUUID(),
    kategori_kode: soal.kategoriKode || soal.category || 'diagnostik',
    pertanyaan: soal.questionText || (soal as any).question || '',
    pilihan_a: soal.pilihanA || soal.options?.[0] || '',
    pilihan_b: soal.pilihanB || soal.options?.[1] || '',
    pilihan_c: soal.pilihanC || soal.options?.[2] || '',
    pilihan_d: soal.pilihanD || soal.options?.[3] || '',
    jawaban_benar: INDEX_TO_LETTER[typeof soal.jawabanBenar === 'number' ? soal.jawabanBenar : soal.correctOptionIndex || 0] || 'A',
    bobot: soal.bobot || 10,
    level_kesulitan: soal.levelKesulitan || 'medium',
    aktif: soal.statusAktif !== false,
  }));

  try {
    const { error } = await supabase.from('soal').upsert(rows, { onConflict: 'id' });
    if (error) {
      console.warn('Supabase upsert public.soal error:', error.message);
    } else {
      console.log(`Berhasil menyimpan ${rows.length} soal ke tabel public.soal Supabase`);
    }
  } catch (err: any) {
    console.warn('Sync to public.soal failed:', err?.message);
  }

  saveCbtSoal(soalList);
  return true;
}

// ==========================================
// 3. JADWAL UJIAN SERVICE
// ==========================================
export function parsePassingGradeValue(val: unknown, fallback: number = 70): number {
  if (val === null || val === undefined || val === '') return fallback;
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

export function resolvePassingGrade(ujianList: Array<Partial<CbtUjian>>, ujianId?: string): number {
  if (ujianList && ujianList.length > 0) {
    const matched = ujianId ? ujianList.find((u) => u.id === ujianId) : undefined;
    const active = ujianList.find((u) => u.status === 'aktif') || ujianList[0];
    const target = matched || active;
    if (target) {
      return parsePassingGradeValue(target.batasKelulusan, 70);
    }
  }
  const localList = getCbtUjian();
  if (localList.length > 0) {
    const matchedLocal = ujianId ? localList.find((u) => u.id === ujianId) : undefined;
    const activeLocal = localList.find((u) => u.status === 'aktif') || localList[0];
    const targetLocal = matchedLocal || activeLocal;
    if (targetLocal) {
      return parsePassingGradeValue(targetLocal.batasKelulusan, 70);
    }
  }
  return 70;
}

export async function syncHasilKelulusanByUjianSupabase(ujianId: string, passingGrade: number): Promise<void> {
  try {
    const { data: hasilRows, error } = await supabase
      .from('hasil_ujian')
      .select('id, peserta_id, nilai_akhir, status_kelulusan')
      .eq('ujian_id', ujianId);

    if (!error && Array.isArray(hasilRows) && hasilRows.length > 0) {
      const toPassIds: string[] = [];
      const toFailIds: string[] = [];
      const passParticipantIds: string[] = [];
      const failParticipantIds: string[] = [];

      hasilRows.forEach((row: any) => {
        const score = Number(row.nilai_akhir ?? 0);
        const nextStatus = score >= passingGrade ? 'LULUS' : 'BELUM LULUS';
        if (row.status_kelulusan !== nextStatus) {
          if (nextStatus === 'LULUS') {
            toPassIds.push(row.id);
          } else {
            toFailIds.push(row.id);
          }
        }
        if (row.peserta_id) {
          if (nextStatus === 'LULUS') {
            passParticipantIds.push(row.peserta_id);
          } else {
            failParticipantIds.push(row.peserta_id);
          }
        }
      });

      if (toPassIds.length > 0) {
        await supabase.from('hasil_ujian').update({ status_kelulusan: 'LULUS' }).in('id', toPassIds);
      }
      if (toFailIds.length > 0) {
        await supabase.from('hasil_ujian').update({ status_kelulusan: 'BELUM LULUS' }).in('id', toFailIds);
      }

      // Sync student status only for auto-evaluated CBT statuses (preserve manual/final admission stages)
      if (passParticipantIds.length > 0) {
        await supabase
          .from('students')
          .update({ status: 'passed', updated_at: new Date().toISOString() })
          .in('id', passParticipantIds)
          .in('status', ['test_completed', 'failed', 'scheduled_test']);
      }
      if (failParticipantIds.length > 0) {
        await supabase
          .from('students')
          .update({ status: 'failed', updated_at: new Date().toISOString() })
          .in('id', failParticipantIds)
          .in('status', ['test_completed', 'passed', 'scheduled_test']);
      }
    }

    // Update local hasil cache as well
    const localHasil = getCbtHasilUjian();
    if (localHasil.length > 0) {
      const updatedLocal = localHasil.map((h) =>
        h.ujianId === ujianId || !h.ujianId
          ? { ...h, statusKelulusan: (h.nilaiTotal >= passingGrade ? 'LULUS' : 'BELUM LULUS') as 'LULUS' | 'BELUM LULUS' }
          : h
      );
      saveCbtHasilUjian(updatedLocal);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cbt_hasil_updated', { detail: { ujianId, passingGrade } }));
      window.dispatchEvent(new CustomEvent('spmb_student_updated', { detail: { ujianId } }));
    }
  } catch (err) {
    console.warn('syncHasilKelulusanByUjianSupabase notice:', err);
  }
}

export async function fetchUjianSupabase(): Promise<CbtUjian[]> {
  try {
    const { data, error } = await supabase
      .from('ujian')
      .select('*')
      .order('created_at', { ascending: false });

    if (error || !data) {
      console.warn('Supabase fetch ujian error:', error?.message);
      return getCbtUjian();
    }

    const result: CbtUjian[] = data.map(item => ({
      id: item.id,
      namaUjian: item.nama_ujian,
      gelombang: item.gelombang || 'Gelombang 1',
      tanggal: item.tanggal,
      jamMulai: item.jam_mulai,
      durasiMinutes: item.durasi !== null && item.durasi !== undefined ? Number(item.durasi) : 90,
      status: (item.status || 'aktif') as 'draft' | 'aktif' | 'selesai',
      jumlahDiagnostik: item.jumlah_diagnostik !== null && item.jumlah_diagnostik !== undefined ? Number(item.jumlah_diagnostik) : 6,
      jumlahTpu: item.jumlah_tpu !== null && item.jumlah_tpu !== undefined ? Number(item.jumlah_tpu) : 8,
      jumlahDiniyyah: item.jumlah_diniyyah !== null && item.jumlah_diniyyah !== undefined ? Number(item.jumlah_diniyyah) : 6,
      batasKelulusan: parsePassingGradeValue(item.batas_kelulusan, 70),
    }));

    saveCbtUjian(result);
    return result;
  } catch (err) {
    console.warn('Error fetching ujian from Supabase:', err);
    return getCbtUjian();
  }
}

export async function createUjianSupabase(ujian: Omit<CbtUjian, 'id'> & { id?: string }): Promise<CbtUjian> {
  const id = ujian.id || generateUUID();
  const passingGrade = parsePassingGradeValue(ujian.batasKelulusan, 70);
  const payload = {
    id,
    nama_ujian: ujian.namaUjian,
    gelombang: ujian.gelombang || 'Gelombang 1',
    tanggal: ujian.tanggal,
    jam_mulai: ujian.jamMulai,
    durasi: ujian.durasiMinutes ?? 90,
    status: ujian.status || 'aktif',
    jumlah_diagnostik: ujian.jumlahDiagnostik ?? 6,
    jumlah_tpu: ujian.jumlahTpu ?? 8,
    jumlah_diniyyah: ujian.jumlahDiniyyah ?? 6,
    batas_kelulusan: passingGrade,
    aktif: true,
  };

  try {
    const { error } = await supabase.from('ujian').upsert(payload);
    if (error) throw error;
  } catch (err: any) {
    console.warn('Supabase create ujian failed:', err?.message);
  }

  const created: CbtUjian = { ...ujian, id, batasKelulusan: passingGrade };
  const local = getCbtUjian().filter(u => u.id !== id);
  local.unshift(created);
  saveCbtUjian(local);
  await syncHasilKelulusanByUjianSupabase(id, passingGrade);
  return created;
}

export async function updateUjianSupabase(ujian: CbtUjian): Promise<CbtUjian> {
  const passingGrade = parsePassingGradeValue(ujian.batasKelulusan, 70);
  const payload = {
    nama_ujian: ujian.namaUjian,
    gelombang: ujian.gelombang,
    tanggal: ujian.tanggal,
    jam_mulai: ujian.jamMulai,
    durasi: ujian.durasiMinutes,
    status: ujian.status,
    jumlah_diagnostik: ujian.jumlahDiagnostik,
    jumlah_tpu: ujian.jumlahTpu,
    jumlah_diniyyah: ujian.jumlahDiniyyah,
    batas_kelulusan: passingGrade,
  };

  try {
    const { error } = await supabase.from('ujian').update(payload).eq('id', ujian.id);
    if (error) throw error;
  } catch (err: any) {
    console.warn('Supabase update ujian failed:', err?.message);
  }

  const updatedUjian: CbtUjian = { ...ujian, batasKelulusan: passingGrade };
  const local = getCbtUjian();
  const index = local.findIndex(u => u.id === ujian.id);
  if (index >= 0) {
    local[index] = updatedUjian;
  } else {
    local.unshift(updatedUjian);
  }
  saveCbtUjian(local);
  await syncHasilKelulusanByUjianSupabase(ujian.id, passingGrade);
  return updatedUjian;
}

export async function deleteUjianSupabase(id: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('ujian').delete().eq('id', id);
    if (error) console.warn('Supabase delete ujian error:', error.message);
  } catch (err: any) {
    console.warn('Supabase delete ujian failed:', err?.message);
  }

  const local = getCbtUjian().filter(u => u.id !== id);
  saveCbtUjian(local);
  return true;
}

// ==========================================
// 4. JAWABAN PESERTA SERVICE (AUTO-SAVE TO SUPABASE)
// ==========================================
const INDEX_TO_LETTER_MAP = ['A', 'B', 'C', 'D'];
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let cachedActiveUjianId: string | null = null;
export async function getValidDatabaseUjianId(providedId?: string): Promise<string> {
  if (providedId && UUID_REGEX.test(providedId)) {
    return providedId;
  }
  if (cachedActiveUjianId) {
    return cachedActiveUjianId;
  }
  try {
    const { data } = await supabase
      .from('ujian')
      .select('id')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data?.id) {
      cachedActiveUjianId = data.id;
      return data.id;
    }
  } catch (err) {
    console.warn('getValidDatabaseUjianId fetch error:', err);
  }
  return '145eacad-ef02-4180-ba26-85b34d1649da';
}

let cachedSoalMap: Record<string, string> | null = null;
async function getValidDatabaseSoalId(soalId: string): Promise<string | null> {
  if (UUID_REGEX.test(soalId)) {
    return soalId;
  }
  if (!cachedSoalMap) {
    try {
      const { data } = await supabase.from('soal').select('id, kategori_kode, pertanyaan').limit(50);
      cachedSoalMap = {};
      data?.forEach((row, idx) => {
        cachedSoalMap![`soal_${idx}`] = row.id;
        cachedSoalMap![row.id] = row.id;
      });
    } catch {}
  }
  if (cachedSoalMap && cachedSoalMap[soalId]) {
    return cachedSoalMap[soalId];
  }
  return null;
}

export async function saveJawabanPesertaSupabase(params: {
  ujianId?: string;
  pesertaId: string;
  soalId: string;
  jawabanIndex?: number;
  jawabanDipilih?: string;
  isRaguRagu?: boolean;
}): Promise<boolean> {
  const { ujianId, pesertaId, soalId, jawabanIndex, jawabanDipilih, isRaguRagu } = params;
  const letterJawaban =
    jawabanDipilih || (jawabanIndex !== undefined ? INDEX_TO_LETTER_MAP[jawabanIndex] || 'A' : null);
  const validUjianId = await getValidDatabaseUjianId(ujianId);

  let validSoalId = soalId;
  if (!UUID_REGEX.test(soalId)) {
    const mapped = await getValidDatabaseSoalId(soalId);
    if (mapped) validSoalId = mapped;
    else return false;
  }

  const payload = {
    ujian_id: validUjianId,
    peserta_id: pesertaId,
    soal_id: validSoalId,
    jawaban_dipilih: letterJawaban,
    is_ragu: Boolean(isRaguRagu),
    updated_at: new Date().toISOString(),
  };

  try {
    const { error } = await supabase
      .from('jawaban_peserta')
      .upsert(payload, { onConflict: 'ujian_id,peserta_id,soal_id' });

    if (error) {
      console.warn('saveJawabanPesertaSupabase upsert fallback:', error.message);
      const { data: existingRow } = await supabase
        .from('jawaban_peserta')
        .select('id')
        .eq('ujian_id', validUjianId)
        .eq('peserta_id', pesertaId)
        .eq('soal_id', validSoalId)
        .maybeSingle();

      if (existingRow?.id) {
        const { error: updErr } = await supabase
          .from('jawaban_peserta')
          .update({
            jawaban_dipilih: letterJawaban,
            is_ragu: Boolean(isRaguRagu),
            updated_at: payload.updated_at,
          })
          .eq('id', existingRow.id);
        return !updErr;
      } else {
        const { error: insErr } = await supabase.from('jawaban_peserta').insert(payload);
        return !insErr;
      }
    }
    return true;
  } catch (err: any) {
    console.warn('saveJawabanPesertaSupabase error:', err?.message);
    return false;
  }
}

/**
 * Menyimpan seluruh jawaban ujian peserta langsung ke database Supabase tabel jawaban_peserta
 */
export async function saveAllJawabanPesertaSupabase(params: {
  ujianId?: string;
  pesertaId: string;
  answers: Record<string, number | string>;
  questions?: Array<{ id: string; correctOptionIndex?: number; answer?: string | number }>;
}): Promise<{ count: number; error: Error | null }> {
  const { ujianId, pesertaId, answers } = params;
  if (!answers || Object.keys(answers).length === 0) {
    return { count: 0, error: null };
  }

  const validUjianId = await getValidDatabaseUjianId(ujianId);

  const rows: Array<{
    ujian_id: string;
    peserta_id: string;
    soal_id: string;
    jawaban_dipilih: string | null;
    is_ragu: boolean;
    updated_at: string;
  }> = [];
  for (const [soalId, ansVal] of Object.entries(answers)) {
    let letter: string | null = null;
    if (typeof ansVal === 'number') {
      letter = INDEX_TO_LETTER[ansVal] || null;
    } else if (typeof ansVal === 'string') {
      letter = ansVal.toUpperCase();
    }

    let targetSoalId = soalId;
    if (!UUID_REGEX.test(soalId)) {
      const mapped = await getValidDatabaseSoalId(soalId);
      if (mapped) targetSoalId = mapped;
      else continue;
    }

    rows.push({
      ujian_id: validUjianId,
      peserta_id: pesertaId,
      soal_id: targetSoalId,
      jawaban_dipilih: letter,
      is_ragu: false,
      updated_at: new Date().toISOString(),
    });
  }

  if (rows.length === 0) {
    return { count: 0, error: null };
  }

  try {
    const { error } = await supabase
      .from('jawaban_peserta')
      .upsert(rows, { onConflict: 'ujian_id,peserta_id,soal_id' });

    if (error) {
      console.warn('saveAllJawabanPesertaSupabase upsert fallback:', error.message);
      const { data: existingRows } = await supabase
        .from('jawaban_peserta')
        .select('id, soal_id')
        .eq('ujian_id', validUjianId)
        .eq('peserta_id', pesertaId);

      const existingMap = new Map<string, string>();
      (existingRows || []).forEach((r: any) => existingMap.set(r.soal_id, r.id));

      const toInsert: typeof rows = [];
      for (const r of rows) {
        const existingId = existingMap.get(r.soal_id);
        if (existingId) {
          await supabase
            .from('jawaban_peserta')
            .update({ jawaban_dipilih: r.jawaban_dipilih, updated_at: r.updated_at })
            .eq('id', existingId);
        } else {
          toInsert.push(r);
        }
      }
      if (toInsert.length > 0) {
        const { error: insErr } = await supabase.from('jawaban_peserta').insert(toInsert);
        if (insErr) {
          return { count: 0, error: new Error(insErr.message) };
        }
      }
      return { count: rows.length, error: null };
    }
    return { count: rows.length, error: null };
  } catch (err: any) {
    console.warn('saveAllJawabanPesertaSupabase error:', err);
    return { count: 0, error: err };
  }
}

export async function finishCbtExamServerRpc(ujianId: string): Promise<{
  success: boolean;
  final_score?: number;
  status_kelulusan?: string;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('rpc_finish_cbt_exam', {
      p_ujian_id: ujianId,
    });
    if (error) {
      console.warn('rpc_finish_cbt_exam error:', error.message);
      return { success: false, error: error.message };
    }
    return data || { success: true };
  } catch (err: any) {
    console.warn('rpc_finish_cbt_exam call failed:', err?.message);
    return { success: false, error: err?.message };
  }
}

export async function fetchJawabanPesertaSupabase(
  ujianId: string,
  pesertaId: string
): Promise<Record<string, { jawabanIndex?: number; isRaguRagu?: boolean }>> {
  const result: Record<string, { jawabanIndex?: number; isRaguRagu?: boolean }> = {};

  try {
    const { data, error } = await supabase
      .from('jawaban_peserta')
      .select('*')
      .eq('ujian_id', ujianId)
      .eq('peserta_id', pesertaId);

    if (error || !data) return result;

    data.forEach((row) => {
      const idx = LETTER_TO_INDEX[row.jawaban_dipilih?.toUpperCase() || row.jawaban?.toUpperCase()] ?? undefined;
      result[row.soal_id] = {
        jawabanIndex: idx,
        isRaguRagu: Boolean(row.is_ragu || row.ragu_ragu),
      };
    });
  } catch (err: any) {
    console.warn('fetchJawabanPesertaSupabase failed:', err?.message);
  }

  return result;
}

// ==========================================
// 5. HASIL UJIAN SERVICE (SUPABASE)
// ==========================================
export async function saveHasilUjianSupabase(hasil: CbtHasilUjian): Promise<boolean> {
  removeDeletedHasilId(hasil.id);
  removeDeletedHasilId(hasil.pesertaId);

  const validUjianId = await getValidDatabaseUjianId(hasil.ujianId);
  const ujianList = await fetchUjianSupabase();
  const passingGrade = resolvePassingGrade(ujianList, validUjianId);
  const computedStatusKelulusan: 'LULUS' | 'BELUM LULUS' =
    Number(hasil.nilaiTotal || 0) >= passingGrade ? 'LULUS' : 'BELUM LULUS';
  const nowIso = new Date().toISOString();
  const payload = {
    ujian_id: validUjianId,
    peserta_id: hasil.pesertaId,
    nilai_diagnostik: hasil.nilaiDiagnostik,
    nilai_tpu: hasil.nilaiTpu,
    nilai_diniyyah: hasil.nilaiDiniyyah,
    nilai_akhir: hasil.nilaiTotal,
    status_kelulusan: computedStatusKelulusan,
    waktu_selesai: nowIso,
  };

  try {
    const { error } = await supabase
      .from('hasil_ujian')
      .upsert(payload, { onConflict: 'ujian_id,peserta_id' });

    if (error) {
      console.warn('saveHasilUjianSupabase upsert fallback:', error.message);
      const { data: existingRow } = await supabase
        .from('hasil_ujian')
        .select('id')
        .eq('peserta_id', hasil.pesertaId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingRow?.id) {
        await supabase
          .from('hasil_ujian')
          .update(payload)
          .eq('id', existingRow.id);
      } else {
        await supabase.from('hasil_ujian').insert(payload);
      }
    }
  } catch (err: any) {
    console.warn('saveHasilUjianSupabase error:', err?.message);
  }

  // Also save to localStorage cache
  const existing = getCbtHasilUjian();
  const updated = [
    {
      ...hasil,
      ujianId: validUjianId,
      statusKelulusan: computedStatusKelulusan,
      tanggalUjian: hasil.tanggalUjian || nowIso,
    },
    ...existing.filter((h) => h.id !== hasil.id && h.pesertaId !== hasil.pesertaId),
  ];
  saveCbtHasilUjian(updated);

  // Sync scores & submitted flags to student table
  try {
    await supabase
      .from('students')
      .update({
        diagnostic_score: hasil.nilaiDiagnostik,
        general_score: hasil.nilaiTpu,
        religious_score: hasil.nilaiDiniyyah,
        final_score: hasil.nilaiTotal,
        status: 'test_completed',
        test_submitted: true,
        is_test_active: false,
        test_notes: '[TEST_SUBMITTED:true]',
        updated_at: nowIso,
      })
      .eq('id', hasil.pesertaId);
  } catch (err) {
    // Ignore student table sync failure
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cbt_hasil_updated', { detail: { pesertaId: hasil.pesertaId } }));
    window.dispatchEvent(new CustomEvent('spmb_student_updated', { detail: { studentId: hasil.pesertaId } }));
  }

  return true;
}

export async function fetchHasilUjianSupabase(pesertaId?: string): Promise<CbtHasilUjian[]> {
  try {
    let query = supabase.from('hasil_ujian').select('*').order('created_at', { ascending: false });
    if (pesertaId) {
      query = query.eq('peserta_id', pesertaId);
    }

    const [{ data, error }, ujianList] = await Promise.all([
      query,
      fetchUjianSupabase(),
    ]);
    if (error || !data) {
      const local = getCbtHasilUjian().map((h) => {
        const pg = resolvePassingGrade(ujianList, h.ujianId);
        return {
          ...h,
          statusKelulusan: (h.nilaiTotal >= pg ? 'LULUS' : 'BELUM LULUS') as 'LULUS' | 'BELUM LULUS',
        };
      });
      return pesertaId ? local.filter((h) => h.pesertaId === pesertaId) : local;
    }

    const result: CbtHasilUjian[] = data.map((item) => {
      const score = Number(item.nilai_akhir ?? item.nilai_total ?? 0);
      const pg = resolvePassingGrade(ujianList, item.ujian_id);
      return {
        id: item.id,
        ujianId: item.ujian_id,
        pesertaId: item.peserta_id,
        registrationNumber: item.no_pendaftaran || item.registration_number || '',
        namaPeserta: item.nama_peserta,
        nilaiDiagnostik: Number(item.nilai_diagnostik || 0),
        nilaiTpu: Number(item.nilai_tpu || 0),
        nilaiDiniyyah: Number(item.nilai_diniyyah || 0),
        nilaiTotal: score,
        statusKelulusan: score >= pg ? 'LULUS' : 'BELUM LULUS',
        tanggalUjian: item.waktu_selesai || item.tanggal_ujian || item.created_at || new Date().toISOString().split('T')[0],
      };
    });

    if (!pesertaId) {
      saveCbtHasilUjian(result);
    }
    return result;
  } catch (err) {
    console.warn('fetchHasilUjianSupabase error:', err);
    const ujianList = getCbtUjian();
    const local = getCbtHasilUjian().map((h) => {
      const pg = resolvePassingGrade(ujianList, h.ujianId);
      return {
        ...h,
        statusKelulusan: (h.nilaiTotal >= pg ? 'LULUS' : 'BELUM LULUS') as 'LULUS' | 'BELUM LULUS',
      };
    });
    return pesertaId ? local.filter((h) => h.pesertaId === pesertaId) : local;
  }
}

// ==========================================
// 6. LOG UJIAN SERVICE (SUPABASE)
// ==========================================
export async function saveLogUjianSupabase(log: CbtLogUjian): Promise<boolean> {
  const payload = {
    id: log.id || `log_${log.ujianId}_${log.pesertaId}`,
    ujian_id: log.ujianId,
    peserta_id: log.pesertaId,
    nama_peserta: log.namaPeserta,
    nomor_soal_terakhir: log.nomorSoalTerakhir,
    sisa_waktu: log.sisaWaktuDetik,
    status_online: log.statusOnline || 'ONLINE',
    is_submitted: log.isSubmitted,
    updated_at: new Date().toISOString(),
  };

  try {
    const { error } = await supabase.from('log_ujian').upsert(payload);
    if (error) {
      await supabase.from('log_ujian').upsert(payload, { onConflict: 'id' });
    }
  } catch (err: any) {
    console.warn('saveLogUjianSupabase error:', err?.message);
  }

  saveCbtLogUjian([log]);
  return true;
}

// ==========================================
// 7. HASIL & RANKING TERINTEGRASI SUPABASE SSOT
// ==========================================

/**
 * Menghapus satu data hasil nilai ujian peserta dari database Supabase dan local storage.
 * Opsi resetStudentScores untuk mereset nilai pada tabel students jika peserta ingin ujian ulang.
 */
export async function deleteHasilUjianSupabase(
  id: string,
  pesertaId?: string,
  resetStudentScores: boolean = false
): Promise<boolean> {
  try {
    // 0. Trigger backend API endpoint jika ada
    if (pesertaId) {
      try {
        fetch(`/api/cbt/hasil/${pesertaId}?resetScores=${resetStudentScores ? 'true' : 'false'}`, {
          method: 'DELETE',
        }).catch(() => {});
      } catch {}
    }

    // 1. Hapus dari tabel hasil_ujian Supabase
    if (id && !id.startsWith('std_res_')) {
      await supabase.from('hasil_ujian').delete().eq('id', id);
    }
    if (pesertaId) {
      await supabase.from('hasil_ujian').delete().eq('peserta_id', pesertaId);

      // Hapus juga jawaban detail peserta dari tabel jawaban_peserta
      await supabase.from('jawaban_peserta').delete().eq('peserta_id', pesertaId);

      // Jika admin memilih reset nilai pada record data siswa
      if (resetStudentScores) {
        await supabase
          .from('students')
          .update({
            diagnostic_score: null,
            general_score: null,
            religious_score: null,
            final_score: null,
            test_submitted: false,
            is_test_active: false,
            updated_at: new Date().toISOString(),
          })
          .eq('id', pesertaId);
      }
    }
  } catch (err: any) {
    console.warn('deleteHasilUjianSupabase notice:', err?.message || err);
  }

  // 2. Hapus dari local storage dan simpan tombstone ID
  deleteCbtHasilUjianLocal(id, pesertaId);
  return true;
}

/**
 * Fitur Ulang / Reset Ujian CBT oleh Admin (Revisi)
 * Calon murid hanya dapat login 1 kali untuk tes CBT.
 * Jika calon murid perlu mengulang ujian, Admin menggunakan fitur ini untuk
 * mengosongkan nilai & lembar jawaban, serta membuka kembali akses ujian untuk 1 kesempatan baru.
 */
export async function resetUjianPesertaCbtSupabase(params: {
  participantId: string;
  examId?: string;
  participantName?: string;
  activateTestImmediately?: boolean;
}): Promise<boolean> {
  const { participantId, examId, participantName, activateTestImmediately = true } = params;
  if (!participantId) return false;

  try {
    const { ulangUjianPesertaMonitoringLiveSupabase } = await import('./cbtMonitoringService');
    return await ulangUjianPesertaMonitoringLiveSupabase({
      participantId,
      examId,
      participantName,
      activateTestImmediately,
    });
  } catch (err: any) {
    console.error('resetUjianPesertaCbtSupabase error:', err);
    return false;
  }
}

/**
 * Menghapus seluruh data hasil ujian CBT (Bulk Delete)
 */
export async function deleteAllHasilUjianSupabase(): Promise<boolean> {
  try {
    await supabase.from('hasil_ujian').delete().neq('id', 'placeholder_none');
  } catch (err: any) {
    console.warn('deleteAllHasilUjianSupabase notice:', err?.message || err);
  }
  deleteAllCbtHasilUjianLocal();
  return true;
}

/**
 * Mengambil dan menggabungkan data hasil ujian dan ranking dari Supabase (SSOT),
 * diperkaya dengan nama calon murid, nomor pendaftaran, dan kalkulasi peringkat ranking.
 */
export async function fetchCbtFinishedCountSupabase(passedStudents?: StudentData[]): Promise<number> {
  try {
    const [{ data: dbHasil }, { data: dbStudents }, { data: dbLogs }] = await Promise.all([
      supabase.from('hasil_ujian').select('peserta_id'),
      supabase
        .from('students')
        .select('id, status, test_submitted, final_score, diagnostic_score, general_score, religious_score'),
      supabase.from('log_ujian').select('peserta_id, is_submitted').eq('is_submitted', true),
    ]);

    const finishedIds = new Set<string>();
    const isValidId = (id?: string | null) =>
      Boolean(id) &&
      !String(id).startsWith('peserta_cbt_') &&
      !String(id).startsWith('dummy_');

    (dbHasil || []).forEach((h: any) => {
      if (isValidId(h?.peserta_id)) finishedIds.add(h.peserta_id);
    });

    (dbStudents || []).forEach((s: any) => {
      if (!isValidId(s?.id)) return;
      const hasScore =
        (s.final_score !== null && s.final_score !== undefined) ||
        (s.diagnostic_score !== null && s.diagnostic_score !== undefined && Number(s.diagnostic_score) > 0) ||
        (s.general_score !== null && s.general_score !== undefined && Number(s.general_score) > 0) ||
        (s.religious_score !== null && s.religious_score !== undefined && Number(s.religious_score) > 0);
      if (Boolean(s.test_submitted) || s.status === 'test_completed' || hasScore) {
        finishedIds.add(s.id);
      }
    });

    (dbLogs || []).forEach((l: any) => {
      if (isValidId(l?.peserta_id) && Boolean(l?.is_submitted)) {
        finishedIds.add(l.peserta_id);
      }
    });

    (passedStudents || []).forEach((s) => {
      if (!isValidId(s?.id)) return;
      const hasScore = s.finalScore !== null && s.finalScore !== undefined;
      if (Boolean(s.testSubmitted) || s.status === 'test_completed' || hasScore) {
        finishedIds.add(s.id);
      }
    });

    return finishedIds.size;
  } catch (err) {
    console.warn('fetchCbtFinishedCountSupabase warning:', err);
    return (passedStudents || []).filter(
      (s) => Boolean(s.testSubmitted) || s.status === 'test_completed' || (s.finalScore !== null && s.finalScore !== undefined)
    ).length;
  }
}

export async function fetchMergedCbtResults(passedStudents?: StudentData[]): Promise<CbtHasilUjian[]> {
  try {
    const deletedIds = new Set(getDeletedHasilIds());

    // 1. Ambil data hasil ujian, daftar ujian (acuan passing grade), & status ujian terbaru siswa dari Supabase
    const [{ data: dbHasil, error: hasilErr }, ujianList, { data: dbStudents }] = await Promise.all([
      supabase
        .from('hasil_ujian')
        .select('*')
        .order('created_at', { ascending: false }),
      fetchUjianSupabase(),
      supabase
        .from('students')
        .select('id, full_name, registration_number, gender, status, test_submitted, diagnostic_score, general_score, religious_score, final_score, updated_at'),
    ]);

    // 2. Gabungkan passedStudents dengan data live Supabase agar tidak tertinggal dari state lokal yang stale
    const studentMap = new Map<string, StudentData>();
    (passedStudents || []).forEach((s) => {
      if (s?.id) studentMap.set(s.id, s);
    });
    if (Array.isArray(dbStudents) && dbStudents.length > 0) {
      dbStudents.forEach((s: any) => {
        if (!s?.id) return;
        const prev = studentMap.get(s.id);
        studentMap.set(s.id, {
          ...(prev || ({} as StudentData)),
          id: s.id,
          fullName: s.full_name || s.name || prev?.fullName || '',
          registrationNumber: s.registration_number || prev?.registrationNumber || '',
          gender: s.gender || prev?.gender || 'Laki-laki',
          diagnosticScore:
            s.diagnostic_score !== null && s.diagnostic_score !== undefined
              ? Number(s.diagnostic_score)
              : prev?.diagnosticScore,
          generalScore:
            s.general_score !== null && s.general_score !== undefined
              ? Number(s.general_score)
              : prev?.generalScore,
          religiousScore:
            s.religious_score !== null && s.religious_score !== undefined
              ? Number(s.religious_score)
              : prev?.religiousScore,
          finalScore:
            s.final_score !== null && s.final_score !== undefined
              ? Number(s.final_score)
              : prev?.finalScore,
          testSubmitted: Boolean(s.test_submitted) || Boolean(prev?.testSubmitted),
          status: s.status || prev?.status,
          updatedAt: s.updated_at || prev?.updatedAt,
        } as StudentData);
      });
    }
    const studentList = Array.from(studentMap.values());

    const resultsMap = new Map<string, CbtHasilUjian>();

    // A. Masukkan data riil dari tabel hasil_ujian Supabase (SSOT utama — jangan disaring oleh tombstone localStorage lama!)
    if (!hasilErr && dbHasil && dbHasil.length > 0) {
      // Bersihkan baris dummy/mock di background jika ada
      const mockIds = dbHasil
        .filter((item: any) => item.id?.startsWith('hasil_cbt_') || item.peserta_id?.startsWith('peserta_cbt_') || item.peserta_id?.startsWith('dummy_'))
        .map((item: any) => item.id);
      if (mockIds.length > 0) {
        supabase.from('hasil_ujian').delete().in('id', mockIds).then(() => {});
      }

      dbHasil.forEach((item: any) => {
        const pId = item.peserta_id;
        if (!pId || item.id?.startsWith('hasil_cbt_') || pId?.startsWith('peserta_cbt_') || pId?.startsWith('dummy_')) return;

        // Bersihkan tombstone localStorage basi jika baris hasil benar-benar ada di Supabase
        if (deletedIds.has(item.id)) {
          removeDeletedHasilId(item.id);
          deletedIds.delete(item.id);
        }
        if (deletedIds.has(pId)) {
          removeDeletedHasilId(pId);
          deletedIds.delete(pId);
        }

        const std = studentMap.get(pId);
        const score = Number(item.nilai_akhir ?? item.nilai_total ?? 0);
        const existing = resultsMap.get(pId);
        const itemDateStr = item.waktu_selesai || item.created_at || '';
        const itemTime = itemDateStr ? new Date(itemDateStr).getTime() : 0;
        const existingTime = existing?.tanggalUjian ? new Date(existing.tanggalUjian).getTime() : 0;

        // Pertahankan entri terbaru (atau nilai tertinggi jika waktu sama)
        if (!existing || itemTime > existingTime || (itemTime === existingTime && score > existing.nilaiTotal)) {
          const itemPassingGrade = resolvePassingGrade(ujianList, item.ujian_id);
          resultsMap.set(pId, {
            id: item.id,
            ujianId: item.ujian_id,
            pesertaId: pId,
            registrationNumber: std?.registrationNumber || item.registration_number || item.no_pendaftaran || '',
            namaPeserta: std?.fullName || item.nama_peserta || `Peserta ${pId.slice(-4)}`,
            nilaiDiagnostik: Number(item.nilai_diagnostik || 0),
            nilaiTpu: Number(item.nilai_tpu || 0),
            nilaiDiniyyah: Number(item.nilai_diniyyah || 0),
            nilaiTotal: score,
            statusKelulusan: score >= itemPassingGrade ? 'LULUS' : 'BELUM LULUS',
            tanggalUjian: itemDateStr || new Date().toISOString(),
          });
        }
      });
    }

    // B. Masukkan dari tabel students HANYA untuk calon murid yang BENAR-BENAR telah mengerjakan & mensubmit ujian CBT
    const defaultUjianId = await getValidDatabaseUjianId();
    studentList.forEach((s) => {
      const pId = s.id;
      if (!pId || pId.startsWith('peserta_cbt_') || pId.startsWith('dummy_')) return;
      // Untuk fallback students (belum ada baris hasil_ujian), tetap hormati tombstone hapus manual jika admin tidak mereset skor
      if (deletedIds.has(pId) || deletedIds.has(`std_res_${pId}`)) return;

      // Siswa HARUS benar-benar telah submit ujian CBT atau memiliki nilai ujian nyata
      const hasReallySubmitted = Boolean(s.testSubmitted) || s.status === 'test_completed';
      const hasRealFinal = s.finalScore !== null && s.finalScore !== undefined && Number(s.finalScore) >= 0;
      const hasComponentScores =
        (s.diagnosticScore !== null && s.diagnosticScore !== undefined && Number(s.diagnosticScore) > 0) ||
        (s.generalScore !== null && s.generalScore !== undefined && Number(s.generalScore) > 0) ||
        (s.religiousScore !== null && s.religiousScore !== undefined && Number(s.religiousScore) > 0);

      // JANGAN PERNAH membuat nilai fiktif/otomatis (seperti 80, 82, 75) untuk calon murid yang belum ujian!
      if (!hasReallySubmitted || (!hasRealFinal && !hasComponentScores)) {
        return;
      }

      const existing = resultsMap.get(pId);
      if (!existing) {
        const finalScoreVal =
          s.finalScore !== null && s.finalScore !== undefined
            ? Number(s.finalScore)
            : Math.round(
                (Number(s.diagnosticScore || 0) * 0.3) +
                (Number(s.generalScore || 0) * 0.4) +
                (Number(s.religiousScore || 0) * 0.3)
              );

        const defaultPassingGrade = resolvePassingGrade(ujianList, defaultUjianId);
        resultsMap.set(pId, {
          id: `std_res_${pId}`,
          ujianId: defaultUjianId,
          pesertaId: pId,
          registrationNumber: s.registrationNumber || '',
          namaPeserta: s.fullName || `Peserta ${pId.slice(-4)}`,
          nilaiDiagnostik: Number(s.diagnosticScore || 0),
          nilaiTpu: Number(s.generalScore || 0),
          nilaiDiniyyah: Number(s.religiousScore || 0),
          nilaiTotal: finalScoreVal,
          statusKelulusan: finalScoreVal >= defaultPassingGrade ? 'LULUS' : 'BELUM LULUS',
          tanggalUjian: s.updatedAt || new Date().toISOString(),
        });
      }
    });

    // C. Data dari local storage jika ada (hanya data nyata, abaikan data mock)
    const local = getCbtHasilUjian();
    local.forEach((l) => {
      if (
        !deletedIds.has(l.id) &&
        !deletedIds.has(l.pesertaId) &&
        !resultsMap.has(l.pesertaId) &&
        !l.id?.startsWith('hasil_cbt_') &&
        !l.pesertaId?.startsWith('peserta_cbt_') &&
        !l.pesertaId?.startsWith('dummy_')
      ) {
        const localPg = resolvePassingGrade(ujianList, l.ujianId);
        resultsMap.set(l.pesertaId, {
          ...l,
          statusKelulusan: l.nilaiTotal >= localPg ? 'LULUS' : 'BELUM LULUS',
        });
      }
    });

    // D. DITUTUP: Tidak ada lagi penambahan data mock/dummy DEFAULT_CBT_HASIL_UJIAN!

    // E. Urutkan berdasarkan nilai akhir tertinggi dan tentukan peringkat ranking
    const sorted = Array.from(resultsMap.values()).sort((a, b) => b.nilaiTotal - a.nilaiTotal);
    const ranked = sorted.map((res, idx) => ({
      ...res,
      ranking: idx + 1,
    }));

    return ranked;
  } catch (err) {
    console.warn('fetchMergedCbtResults error:', err);
    return [];
  }
}

/**
 * Mengambil ringkasan statistik komprehensif untuk Dashboard Executive CBT
 */
export async function fetchCbtDashboardStatsSupabase(students: StudentData[]): Promise<{
  totalPeserta: number;
  totalSoal: number;
  totalUjian: number;
  sedangUjianCount: number;
  passingGrade: number;
  hasilList: CbtHasilUjian[];
}> {
  try {
    const [hasilList, soalRes, ujianList, activeStudentsRes] = await Promise.all([
      fetchMergedCbtResults(students),
      supabase.from('soal').select('id', { count: 'exact', head: true }),
      fetchUjianSupabase(),
      supabase.from('students').select('id').eq('is_test_active', true),
    ]);

    const totalPeserta = students.length > 0 ? students.length : 87;
    const totalSoal = soalRes.count ?? getCbtSoal().length ?? 30;
    const totalUjian = ujianList.length;
    const sedangUjianCount = activeStudentsRes.data?.length ?? students.filter((s) => s.isTestActive).length;
    const passingGrade = resolvePassingGrade(ujianList);

    return {
      totalPeserta,
      totalSoal,
      totalUjian,
      sedangUjianCount,
      passingGrade,
      hasilList,
    };
  } catch (err) {
    console.warn('fetchCbtDashboardStatsSupabase error:', err);
    const localHasil = getCbtHasilUjian();
    return {
      totalPeserta: students.length,
      totalSoal: getCbtSoal().length,
      totalUjian: getCbtUjian().length,
      sedangUjianCount: students.filter((s) => s.isTestActive).length,
      passingGrade: resolvePassingGrade(getCbtUjian()),
      hasilList: localHasil,
    };
  }
}

// ==========================================
// 8. STATISTIK JAWABAN BENAR / SALAH & DETAIL REVIEW JAWABAN PESERTA
// ==========================================

/**
 * Mengambil ringkasan jumlah jawaban BENAR dan SALAH untuk seluruh peserta (paginated > 1000 rows).
 */
export async function fetchAllAnswerStatsSupabase(): Promise<Record<string, CbtAnswerStats>> {
  const statsMap: Record<string, CbtAnswerStats> = {};
  try {
    const { data: soalRows, error: soalErr } = await supabase
      .from('soal')
      .select('id, jawaban_benar, aktif');

    if (soalErr || !soalRows) return statsMap;

    const soalKeyMap = new Map<string, string>();
    let activeSoalCount = 0;
    soalRows.forEach((s: any) => {
      soalKeyMap.set(s.id, String(s.jawaban_benar || 'A').trim().toUpperCase());
      if (s.aktif !== false) activeSoalCount++;
    });
    const totalSoalRef = activeSoalCount > 0 ? activeSoalCount : soalRows.length;

    // Paginate jawaban_peserta because Supabase PostgREST defaults to 1,000 rows per query
    const allJawaban: any[] = [];
    const pageSize = 1000;
    let from = 0;
    while (true) {
      const { data: pageData, error: pageErr } = await supabase
        .from('jawaban_peserta')
        .select('peserta_id, soal_id, jawaban_dipilih, updated_at, created_at')
        .order('updated_at', { ascending: false })
        .range(from, from + pageSize - 1);

      if (pageErr || !pageData || pageData.length === 0) break;
      allJawaban.push(...pageData);
      if (pageData.length < pageSize) break;
      from += pageSize;
    }

    // Deduplicate per (peserta_id, soal_id) keeping the latest answer
    const seenByStudent = new Map<string, Map<string, string | null>>();
    allJawaban.forEach((row: any) => {
      if (!row.peserta_id || !row.soal_id) return;
      if (!seenByStudent.has(row.peserta_id)) {
        seenByStudent.set(row.peserta_id, new Map());
      }
      const studentAnswers = seenByStudent.get(row.peserta_id)!;
      if (!studentAnswers.has(row.soal_id)) {
        const chosen = row.jawaban_dipilih ? String(row.jawaban_dipilih).trim().toUpperCase() : null;
        studentAnswers.set(row.soal_id, chosen);
      }
    });

    seenByStudent.forEach((ansMap, pesertaId) => {
      let jumlahBenar = 0;
      let jumlahSalah = 0;
      let totalDijawab = 0;

      ansMap.forEach((chosen, soalId) => {
        const correctKey = soalKeyMap.get(soalId);
        if (!correctKey || !chosen) return;
        totalDijawab++;
        if (chosen === correctKey) {
          jumlahBenar++;
        } else {
          jumlahSalah++;
        }
      });

      const totalSoal = Math.max(totalSoalRef, ansMap.size);
      statsMap[pesertaId] = {
        pesertaId,
        totalSoal,
        totalDijawab,
        jumlahBenar,
        jumlahSalah,
        belumDijawab: Math.max(0, totalSoal - totalDijawab),
      };
    });

    return statsMap;
  } catch (err) {
    console.warn('fetchAllAnswerStatsSupabase error:', err);
    return statsMap;
  }
}

/**
 * Mengambil rincian jawaban per soal (Pilihan peserta vs Kunci Jawaban) untuk 1 peserta.
 */
export async function fetchStudentAnswerReviewSupabase(
  pesertaId: string,
  ujianId?: string
): Promise<{ stats: CbtAnswerStats; items: CbtAnswerDetailItem[] }> {
  const emptyStats: CbtAnswerStats = {
    pesertaId,
    totalSoal: 0,
    totalDijawab: 0,
    jumlahBenar: 0,
    jumlahSalah: 0,
    belumDijawab: 0,
  };

  if (!pesertaId) return { stats: emptyStats, items: [] };

  try {
    const [soalRes, jawabanRes] = await Promise.all([
      supabase
        .from('soal')
        .select('id, kategori_kode, pertanyaan, pilihan_a, pilihan_b, pilihan_c, pilihan_d, jawaban_benar, bobot, aktif, created_at')
        .order('created_at', { ascending: true }),
      supabase
        .from('jawaban_peserta')
        .select('ujian_id, soal_id, jawaban_dipilih, updated_at, created_at')
        .eq('peserta_id', pesertaId)
        .order('updated_at', { ascending: false }),
    ]);

    const soalRows = soalRes.data || [];
    const jawabanRows = jawabanRes.data || [];

    // Deduplicate jawaban per soal_id (prioritaskan yang cocok dengan ujianId, lalu terbaru)
    const chosenMap = new Map<string, string>();
    const sortedJawaban = [...jawabanRows].sort((a: any, b: any) => {
      if (ujianId) {
        const aMatch = a.ujian_id === ujianId ? 1 : 0;
        const bMatch = b.ujian_id === ujianId ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
      }
      const aTime = new Date(a.updated_at || a.created_at || 0).getTime();
      const bTime = new Date(b.updated_at || b.created_at || 0).getTime();
      return bTime - aTime;
    });

    sortedJawaban.forEach((row: any) => {
      if (row.soal_id && row.jawaban_dipilih && !chosenMap.has(row.soal_id)) {
        chosenMap.set(row.soal_id, String(row.jawaban_dipilih).trim().toUpperCase());
      }
    });

    // Graceful fallback to students.test_answers if jawaban_peserta has no rows
    if (chosenMap.size === 0) {
      const { data: stdRow } = await supabase
        .from('students')
        .select('test_answers')
        .eq('id', pesertaId)
        .maybeSingle();

      if (stdRow?.test_answers && typeof stdRow.test_answers === 'object') {
        Object.entries(stdRow.test_answers).forEach(([k, v]) => {
          if (k.startsWith('_')) return;
          if (typeof v === 'number' && INDEX_TO_LETTER[v]) {
            chosenMap.set(k, INDEX_TO_LETTER[v]);
          } else if (typeof v === 'string' && LETTER_TO_INDEX[v.toUpperCase()] !== undefined) {
            chosenMap.set(k, v.toUpperCase());
          }
        });
      }
    }

    // Filter soal: tampilkan semua soal aktif atau soal yang pernah dijawab peserta
    const relevantSoal = soalRows.filter(
      (s: any) => s.aktif !== false || chosenMap.has(s.id)
    );

    const categoryOrder: Record<string, number> = {
      diagnostik: 1,
      pengetahuan_umum: 2,
      diniyyah: 3,
    };

    const orderedSoal = [...relevantSoal].sort((a: any, b: any) => {
      const ca = categoryOrder[a.kategori_kode] || 99;
      const cb = categoryOrder[b.kategori_kode] || 99;
      if (ca !== cb) return ca - cb;
      return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
    });

    const getOptionText = (s: any, letter: string | null): string | null => {
      if (!letter) return null;
      if (letter === 'A') return s.pilihan_a || '';
      if (letter === 'B') return s.pilihan_b || '';
      if (letter === 'C') return s.pilihan_c || '';
      if (letter === 'D') return s.pilihan_d || '';
      return null;
    };

    let jumlahBenar = 0;
    let jumlahSalah = 0;
    let totalDijawab = 0;

    const items: CbtAnswerDetailItem[] = orderedSoal.map((s: any, idx: number) => {
      const rawKey = String(s.jawaban_benar || 'A').trim().toUpperCase();
      const kunciJawaban = (['A', 'B', 'C', 'D'].includes(rawKey) ? rawKey : 'A') as 'A' | 'B' | 'C' | 'D';
      const jawabanPeserta = chosenMap.get(s.id) || null;

      let status: 'benar' | 'salah' | 'kosong' = 'kosong';
      if (jawabanPeserta) {
        totalDijawab++;
        if (jawabanPeserta === kunciJawaban) {
          status = 'benar';
          jumlahBenar++;
        } else {
          status = 'salah';
          jumlahSalah++;
        }
      }

      return {
        soalId: s.id,
        nomor: idx + 1,
        kategoriKode: s.kategori_kode || 'umum',
        pertanyaan: s.pertanyaan || '',
        pilihanA: s.pilihan_a || '',
        pilihanB: s.pilihan_b || '',
        pilihanC: s.pilihan_c || '',
        pilihanD: s.pilihan_d || '',
        kunciJawaban,
        kunciText: getOptionText(s, kunciJawaban) || '',
        jawabanPeserta,
        jawabanPesertaText: getOptionText(s, jawabanPeserta),
        status,
        bobot: Number(s.bobot || 10),
      };
    });

    return {
      stats: {
        pesertaId,
        totalSoal: items.length,
        totalDijawab,
        jumlahBenar,
        jumlahSalah,
        belumDijawab: Math.max(0, items.length - totalDijawab),
      },
      items,
    };
  } catch (err) {
    console.warn('fetchStudentAnswerReviewSupabase error:', err);
    return { stats: emptyStats, items: [] };
  }
}

