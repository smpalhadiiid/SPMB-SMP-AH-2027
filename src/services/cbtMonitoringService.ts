import { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../utils/supabaseClient';
import {
  StudentData,
  CbtMonitoringStatus,
  CbtHeartbeatPayload,
  CbtActivityLogItem,
  CbtParticipantLiveStatus,
  CbtLiveMonitoringSummary,
  CbtHasilUjian,
} from '../types';
import { generateUUID } from '../utils/uuid';
import {
  getDeletedMonitoringIds,
  addDeletedMonitoringId,
  removeDeletedMonitoringId,
  clearAllDeletedMonitoringIds,
  addDeletedHasilId,
  removeDeletedHasilId,
  clearCbtExamSession,
} from '../utils/cbtStorage';

// =====================================================================
// KONFIGURASI TERPUSAT MONITORING CBT (CENTRALIZED CONFIG)
// =====================================================================
export const CBT_MONITORING_CONFIG = {
  // Threshold Status Online / Offline sesuai instruksi sistem:
  // 🟢 AKTIF: Heartbeat < 60 detik
  ACTIVE_THRESHOLD_SEC: 60,
  // 🟡 TIDAK AKTIF: Heartbeat 60 - 120 detik
  INACTIVE_THRESHOLD_SEC: 120,
  // 🔴 TERPUTUS: Heartbeat > 120 detik
  DISCONNECTED_THRESHOLD_SEC: 120,
  // Interval pengiriman Heartbeat peserta (15 - 30 detik)
  HEARTBEAT_INTERVAL_MS: 18000,
  // Interval fallback polling admin
  POLLING_FALLBACK_INTERVAL_MS: 5000,
  // Batas toleransi tanpa heartbeat sebelum ditandai perlu diperiksa (120 detik)
  ATTENTION_INACTIVE_SEC: 120,
  // Maksimal log aktivitas disimpan per peserta
  MAX_ACTIVITIES_PER_USER: 40,
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// State key template pada tabel spmb_app_state
const getSessionsStateKey = (examId: string) => `cbt_sessions_${examId}`;
const getActivitiesStateKey = (examId: string) => `cbt_activities_${examId}`;

export interface MonitoringChannelCallbacks {
  onHeartbeat?: (heartbeat: CbtHeartbeatPayload) => void;
  onActivity?: (activity: CbtActivityLogItem) => void;
  onDbChange?: (table: string, payload: any) => void;
  onStatusChange?: (status: 'connected' | 'polling' | 'error') => void;
}

// Memory cache untuk optimasi pengiriman dan rendering
const activeSessionsCache: Record<string, Record<string, CbtHeartbeatPayload>> = {};
const activeActivitiesCache: Record<string, CbtActivityLogItem[]> = {};

/**
 * Format Countdown Timer: HH:MM:SS atau MM:SS
 */
export function formatCountdownTimer(totalSeconds: number): string {
  if (totalSeconds <= 0) return '00:00:00';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Format Waktu Terakhir Aktif (Relative & Timestamp)
 */
export function formatLastSeen(isoDate: string | null): { timeStr: string; relativeStr: string; secondsAgo: number } {
  if (!isoDate) {
    return { timeStr: '-', relativeStr: 'Belum terdeteksi', secondsAgo: 999999 };
  }

  const d = new Date(isoDate);
  if (isNaN(d.getTime())) {
    return { timeStr: '-', relativeStr: 'Waktu tidak valid', secondsAgo: 999999 };
  }

  const now = Date.now();
  const diffSec = Math.max(0, Math.floor((now - d.getTime()) / 1000));
  const timeStr = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  let relativeStr = '';
  if (diffSec < 5) relativeStr = 'Baru saja';
  else if (diffSec < 60) relativeStr = `${diffSec} dtk lalu`;
  else if (diffSec < 3600) relativeStr = `${Math.floor(diffSec / 60)} mnt lalu`;
  else relativeStr = `${Math.floor(diffSec / 3600)} jam lalu`;

  return { timeStr, relativeStr, secondsAgo: diffSec };
}

/**
 * Evaluasi status peserta berdasarkan timestamp heartbeat dan status ujian
 */
export function determineParticipantStatus(params: {
  isSubmitted: boolean;
  hasStarted: boolean;
  lastSeenAt: string | null;
}): CbtMonitoringStatus {
  const { isSubmitted, hasStarted, lastSeenAt } = params;

  if (isSubmitted) {
    return 'SELESAI';
  }

  if (!hasStarted || !lastSeenAt) {
    return 'BELUM_MULAI';
  }

  const { secondsAgo } = formatLastSeen(lastSeenAt);

  if (secondsAgo < CBT_MONITORING_CONFIG.ACTIVE_THRESHOLD_SEC) {
    return 'AKTIF';
  }

  if (secondsAgo <= CBT_MONITORING_CONFIG.INACTIVE_THRESHOLD_SEC) {
    return 'TIDAK_AKTIF';
  }

  return 'TERPUTUS';
}

// =====================================================================
// 1. SUPABASE REALTIME SUBSCRIPTION (POOLED BROADCAST + UNIQUE DB SYNC)
// =====================================================================

// Pool broadcast channel per examId agar tidak saling menimpa / thrash
const broadcastChannelsPool = new Map<string, RealtimeChannel>();
// Kumpulan listener callback monitoring aktif per examId
const monitoringListeners = new Map<string, Set<MonitoringChannelCallbacks>>();
let dbChannelSequence = 0;

function notifyMonitoringListeners(
  examId: string,
  type: 'heartbeat' | 'activity',
  payload: any
) {
  const listeners = monitoringListeners.get(examId);
  if (!listeners || listeners.size === 0) return;
  listeners.forEach((cb) => {
    try {
      if (type === 'heartbeat') {
        cb.onHeartbeat?.(payload);
      } else {
        cb.onActivity?.(payload);
      }
    } catch (err) {
      console.warn('Monitoring listener callback error:', err);
    }
  });
}

export function getOrCreateParticipantChannel(examId: string): RealtimeChannel {
  const existing = broadcastChannelsPool.get(examId);
  if (existing && (existing as any).state !== 'closed' && (existing as any).state !== 'errored') {
    return existing;
  }

  const channelName = `cbt-live-room-${examId}`;
  // Cek apakah Supabase client sudah memiliki channel dengan topik yang sama
  try {
    const existingInClient = supabase
      .getChannels()
      .find((ch) => ch.topic === `realtime:${channelName}`);
    if (existingInClient && (existingInClient as any).state !== 'closed' && (existingInClient as any).state !== 'errored') {
      broadcastChannelsPool.set(examId, existingInClient);
      return existingInClient;
    }
  } catch {}

  const channel = supabase.channel(channelName, {
    config: {
      broadcast: { ack: false, self: false },
    },
  });

  // Daftarkan listener broadcast SEBELUM subscribe() — JANGAN pernah menambahkan postgres_changes di channel broadcast ini
  try {
    channel.on('broadcast', { event: 'heartbeat' }, ({ payload }) => {
      if (payload && payload.participant_id) {
        if (!activeSessionsCache[examId]) activeSessionsCache[examId] = {};
        activeSessionsCache[examId][payload.participant_id] = payload;
        if (!activeSessionsCache['GLOBAL']) activeSessionsCache['GLOBAL'] = {};
        activeSessionsCache['GLOBAL'][payload.participant_id] = payload;
        notifyMonitoringListeners(examId, 'heartbeat', payload);
      }
    });

    channel.on('broadcast', { event: 'activity' }, ({ payload }) => {
      if (payload && payload.participantId) {
        if (!activeActivitiesCache[examId]) activeActivitiesCache[examId] = [];
        activeActivitiesCache[examId].unshift(payload);
        if (activeActivitiesCache[examId].length > 200) {
          activeActivitiesCache[examId].pop();
        }
        notifyMonitoringListeners(examId, 'activity', payload);
      }
    });

    channel.subscribe((status) => {
      const listeners = monitoringListeners.get(examId);
      if (!listeners) return;
      listeners.forEach((cb) => {
        if (status === 'SUBSCRIBED') {
          cb.onStatusChange?.('connected');
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          cb.onStatusChange?.('polling');
        }
      });
    });
  } catch (err) {
    console.warn('Realtime broadcast channel subscribe notice:', err);
  }

  broadcastChannelsPool.set(examId, channel);
  return channel;
}

/**
 * Inisialisasi Supabase Realtime Channel untuk Monitoring Ujian
 * Menggunakan channel broadcast terpisah + channel postgres_changes unik per mount
 * agar tidak pernah memicu error "cannot add postgres_changes callbacks after subscribe()".
 */
export function subscribeToCbtMonitoringChannel(
  examId: string,
  callbacks: MonitoringChannelCallbacks
): () => void {
  if (!isSupabaseConfigured()) {
    callbacks.onStatusChange?.('polling');
    return () => {};
  }

  // 1. Daftarkan callback pada pool broadcast channel (aman meski dipanggil berulang / banyak user)
  let listenersSet = monitoringListeners.get(examId);
  if (!listenersSet) {
    listenersSet = new Set<MonitoringChannelCallbacks>();
    monitoringListeners.set(examId, listenersSet);
  }
  listenersSet.add(callbacks);

  let broadcastCh: RealtimeChannel | null = null;
  try {
    broadcastCh = getOrCreateParticipantChannel(examId);
    if ((broadcastCh as any)?.state === 'joined') {
      callbacks.onStatusChange?.('connected');
    }
  } catch (err) {
    console.warn('Realtime monitoring broadcast init notice:', err);
  }

  // 2. Buat channel khusus postgres_changes dengan nama UNIK setiap kali subscribe
  let dbChannel: RealtimeChannel | null = null;
  try {
    dbChannelSequence += 1;
    const uniqueDbChannelName = `cbt-db-sync-${examId}-${dbChannelSequence}-${Math.random().toString(36).slice(2, 7)}`;
    dbChannel = supabase.channel(uniqueDbChannelName);

    dbChannel
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'jawaban_peserta' },
        (payload) => {
          callbacks.onDbChange?.('jawaban_peserta', payload);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'hasil_ujian' },
        (payload) => {
          callbacks.onDbChange?.('hasil_ujian', payload);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'students' },
        (payload) => {
          callbacks.onDbChange?.('students', payload);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'spmb_app_state' },
        (payload) => {
          callbacks.onDbChange?.('spmb_app_state', payload);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          callbacks.onStatusChange?.('connected');
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          callbacks.onStatusChange?.('polling');
        }
      });
  } catch (err) {
    console.warn('Realtime postgres_changes monitoring fallback to polling:', err);
    callbacks.onStatusChange?.('polling');
  }

  return () => {
    const currentSet = monitoringListeners.get(examId);
    if (currentSet) {
      currentSet.delete(callbacks);
      if (currentSet.size === 0) {
        monitoringListeners.delete(examId);
      }
    }
    if (dbChannel) {
      try {
        supabase.removeChannel(dbChannel);
      } catch {}
      dbChannel = null;
    }
  };
}

// =====================================================================
// 2. PESERTA: KIRIM HEARTBEAT KE SUPABASE
// =====================================================================

const lastSentHeartbeatByParticipant: Record<string, number> = {};

/**
 * Mengirim Heartbeat Peserta secara efisien & aman concurrency ke Supabase Realtime & Database SSOT
 */
export async function sendCbtHeartbeatSupabase(heartbeat: CbtHeartbeatPayload): Promise<boolean> {
  const now = Date.now();
  const examId = heartbeat.exam_id;
  const participantId = heartbeat.participant_id;
  const throttleKey = `${examId}_${participantId}`;

  // Hindari spam heartbeat berlebihan per peserta (< 1.5 detik)
  if (now - (lastSentHeartbeatByParticipant[throttleKey] || 0) < 1500) {
    return true;
  }
  lastSentHeartbeatByParticipant[throttleKey] = now;

  // Update memory cache lokal
  if (!activeSessionsCache[examId]) activeSessionsCache[examId] = {};
  activeSessionsCache[examId][participantId] = heartbeat;
  if (!activeSessionsCache['GLOBAL']) activeSessionsCache['GLOBAL'] = {};
  activeSessionsCache['GLOBAL'][participantId] = heartbeat;

  // 1. Broadcast langsung melalui Supabase Realtime Channel (non-blocking)
  try {
    const ch = getOrCreateParticipantChannel(examId);
    ch.send({
      type: 'broadcast',
      event: 'heartbeat',
      payload: heartbeat,
    }).catch(() => {});

    if (examId !== 'ALL_EXAMS') {
      const globalCh = getOrCreateParticipantChannel('ALL_EXAMS');
      globalCh.send({
        type: 'broadcast',
        event: 'heartbeat',
        payload: heartbeat,
      }).catch(() => {});
    }
  } catch (err) {
    console.warn('Realtime broadcast heartbeat error:', err);
  }

  // 2. Sync terpusat via backend Express route (memiliki antrean/merge aman untuk banyak user bersamaan)
  let serverSynced = false;
  try {
    const resp = await fetch('/api/cbt/heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(heartbeat),
    });
    if (resp.ok) {
      serverSynced = true;
    }
  } catch {}

  // 3. Simpan per-baris peserta (students & log_ujian tidak saling menimpa antar peserta)
  //    Hanya fallback read-merge spmb_app_state jika endpoint server tidak tersedia
  try {
    const tasks: PromiseLike<any>[] = [
      supabase.from('students').update({
        is_test_active: !heartbeat.isSubmitted && heartbeat.remaining_seconds > 0,
        test_submitted: Boolean(heartbeat.isSubmitted),
        updated_at: new Date().toISOString(),
      }).eq('id', participantId),
    ];

    if (UUID_REGEX.test(examId)) {
      tasks.push(
        supabase.from('log_ujian').upsert({
          id: `log_${examId}_${participantId}`,
          ujian_id: examId,
          peserta_id: participantId,
          nama_peserta: heartbeat.user_id || participantId,
          nomor_soal_terakhir: heartbeat.current_question || 1,
          sisa_waktu: heartbeat.remaining_seconds || 0,
          status_online: heartbeat.connection_status === 'online' ? 'ONLINE' : 'OFFLINE',
          is_submitted: Boolean(heartbeat.isSubmitted),
          updated_at: new Date().toISOString(),
        })
      );
    }

    if (!serverSynced) {
      // Safe read-modify-merge agar tidak menghapus sesi peserta lain saat banyak user aktif
      const key = getSessionsStateKey(examId);
      const [examRowRes, globalRowRes] = await Promise.all([
        supabase.from('spmb_app_state').select('payload').eq('key', key).maybeSingle(),
        supabase.from('spmb_app_state').select('payload').eq('key', 'cbt_live_all_sessions').maybeSingle(),
      ]);

      const mergedExamSessions = {
        ...((examRowRes.data?.payload && typeof examRowRes.data.payload === 'object') ? examRowRes.data.payload : {}),
        [participantId]: heartbeat,
      };
      const mergedGlobalSessions = {
        ...((globalRowRes.data?.payload && typeof globalRowRes.data.payload === 'object') ? globalRowRes.data.payload : {}),
        [participantId]: heartbeat,
      };

      tasks.push(
        supabase.from('spmb_app_state').upsert({
          key,
          payload: mergedExamSessions,
          updated_at: new Date().toISOString(),
        }),
        supabase.from('spmb_app_state').upsert({
          key: 'cbt_live_all_sessions',
          payload: mergedGlobalSessions,
          updated_at: new Date().toISOString(),
        })
      );
    }

    await Promise.all(tasks);
  } catch (err) {
    console.warn('Persist heartbeat to Supabase state notice:', err);
  }

  return true;
}

// =====================================================================
// 3. CATAT EVENT / LOG AKTIVITAS PESERTA
// =====================================================================

/**
 * Mencatat log aktivitas peserta (misal: buka soal, simpan jawaban, tab switch, offline/online)
 */
export async function recordCbtActivityLogSupabase(activity: Omit<CbtActivityLogItem, 'id' | 'timestamp'> & {
  id?: string;
  timestamp?: string;
}): Promise<boolean> {
  const examId = activity.examId;
  const fullItem: CbtActivityLogItem = {
    id: activity.id || `act_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    examId: activity.examId,
    participantId: activity.participantId,
    participantName: activity.participantName,
    eventType: activity.eventType,
    title: activity.title,
    description: activity.description,
    questionNumber: activity.questionNumber,
    timestamp: activity.timestamp || new Date().toISOString(),
    isSuspicious: Boolean(activity.isSuspicious),
  };

  // Update memory cache
  if (!activeActivitiesCache[examId]) activeActivitiesCache[examId] = [];
  activeActivitiesCache[examId].unshift(fullItem);
  if (activeActivitiesCache[examId].length > 200) {
    activeActivitiesCache[examId].pop();
  }

  // 1. Broadcast via Realtime Channel
  try {
    const ch = getOrCreateParticipantChannel(examId);
    ch.send({
      type: 'broadcast',
      event: 'activity',
      payload: fullItem,
    }).catch(() => {});

    if (examId !== 'ALL_EXAMS') {
      const globalCh = getOrCreateParticipantChannel('ALL_EXAMS');
      globalCh.send({
        type: 'broadcast',
        event: 'activity',
        payload: fullItem,
      }).catch(() => {});
    }
  } catch {}

  // 2. Sync terpusat via Express API (merge aman antar banyak user)
  let serverSynced = false;
  try {
    const resp = await fetch('/api/cbt/activity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fullItem),
    });
    if (resp.ok) {
      serverSynced = true;
    }
  } catch {}

  // 3. Fallback read-merge-upsert ke Supabase Database hanya jika API server tidak terjangkau
  if (!serverSynced) {
    try {
      const key = getActivitiesStateKey(examId);
      const { data: existingRow } = await supabase.from('spmb_app_state').select('payload').eq('key', key).maybeSingle();
      const existingList: any[] = Array.isArray(existingRow?.payload) ? existingRow.payload : [];
      const merged = [fullItem, ...existingList.filter((it: any) => it?.id !== fullItem.id)].slice(0, 150);

      await supabase.from('spmb_app_state').upsert({
        key,
        payload: merged,
        updated_at: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('Persist activity log to Supabase notice:', err);
    }
  }

  return true;
}

// =====================================================================
// 4. PANITIA / ADMIN: LOAD DATA MONITORING LENGKAP DARI SUPABASE
// =====================================================================

export async function fetchCbtLiveMonitoringFromSupabase(
  examId: string,
  allStudents: StudentData[],
  totalExamQuestions: number = 30
): Promise<{
  participants: CbtParticipantLiveStatus[];
  summary: CbtLiveMonitoringSummary;
  isFromSupabase: boolean;
}> {
  let isFromSupabase = false;
  const isGlobalExam = !examId || examId === 'ALL' || examId === 'ALL_EXAMS';

  // 0. Fetch Ujian Passing Grade (batas_kelulusan) from Supabase
  const ujianPassingMap: Record<string, number> = {};
  let defaultPassingGrade = 70;
  try {
    const { data: ujianRows } = await supabase
      .from('ujian')
      .select('id, status, batas_kelulusan, created_at')
      .order('created_at', { ascending: false });
    if (Array.isArray(ujianRows) && ujianRows.length > 0) {
      ujianRows.forEach((u: any) => {
        if (u.batas_kelulusan !== null && u.batas_kelulusan !== undefined) {
          ujianPassingMap[u.id] = Number(u.batas_kelulusan);
        }
      });
      const activeUjian = ujianRows.find((u: any) => u.status === 'aktif') || ujianRows[0];
      if (activeUjian && activeUjian.batas_kelulusan !== null && activeUjian.batas_kelulusan !== undefined) {
        defaultPassingGrade = Number(activeUjian.batas_kelulusan);
      }
    }
  } catch {}
  const activeExamPassingGrade = (!isGlobalExam && ujianPassingMap[examId] !== undefined)
    ? ujianPassingMap[examId]
    : defaultPassingGrade;

  // 1. Fetch Hasil Ujian (Submit status & scores)
  let hasilMap: Record<string, CbtHasilUjian> = {};
  try {
    let query = supabase.from('hasil_ujian').select('*');
    if (!isGlobalExam) {
      query = query.eq('ujian_id', examId);
    }
    let { data: hasilData, error: hasilErr } = await query;

    // Graceful fallback jika kolom ujian_id belum ada pada tabel hasil_ujian (Error 42703)
    if (hasilErr && (hasilErr.code === '42703' || hasilErr.message?.includes('ujian_id'))) {
      const fallback = await supabase.from('hasil_ujian').select('*');
      if (!fallback.error && fallback.data) {
        hasilData = fallback.data;
        hasilErr = null;
      }
    }

    if (!hasilErr && hasilData) {
      isFromSupabase = true;
      hasilData.forEach((row: any) => {
        const score = Number(row.nilai_akhir ?? row.nilai_total ?? 0);
        const pg = row.ujian_id && ujianPassingMap[row.ujian_id] !== undefined
          ? ujianPassingMap[row.ujian_id]
          : activeExamPassingGrade;
        hasilMap[row.peserta_id] = {
          id: row.id,
          ujianId: row.ujian_id,
          pesertaId: row.peserta_id,
          registrationNumber: row.registration_number || '',
          namaPeserta: row.nama_peserta || '',
          nilaiDiagnostik: Number(row.nilai_diagnostik || 0),
          nilaiTpu: Number(row.nilai_tpu || 0),
          nilaiDiniyyah: Number(row.nilai_diniyyah || 0),
          nilaiTotal: score,
          statusKelulusan: score >= pg ? 'LULUS' : 'BELUM LULUS',
          tanggalUjian: row.waktu_selesai || row.tanggal_ujian || row.created_at,
        };
      });
    }
  } catch (err) {
    console.warn('Failed fetching hasil_ujian from Supabase:', err);
  }

  // 2. Fetch Jawaban Peserta Count (Jawaban terisi nyata per peserta)
  let answersCountMap: Record<string, number> = {};
  let doubtfulCountMap: Record<string, number> = {};
  try {
    let query = supabase.from('jawaban_peserta').select('peserta_id, jawaban_dipilih, is_ragu');
    if (!isGlobalExam) {
      query = query.eq('ujian_id', examId);
    }
    let { data: ansData, error: ansErr } = await query;

    // Graceful fallback jika kolom ujian_id belum ada pada tabel jawaban_peserta (Error 42703)
    if (ansErr && (ansErr.code === '42703' || ansErr.message?.includes('ujian_id'))) {
      const fallback = await supabase.from('jawaban_peserta').select('peserta_id, jawaban_dipilih, is_ragu');
      if (!fallback.error && fallback.data) {
        ansData = fallback.data;
        ansErr = null;
      }
    }

    if (!ansErr && ansData) {
      isFromSupabase = true;
      ansData.forEach((row: any) => {
        const pId = row.peserta_id;
        if (row.jawaban_dipilih) {
          answersCountMap[pId] = (answersCountMap[pId] || 0) + 1;
        }
        if (row.is_ragu) {
          doubtfulCountMap[pId] = (doubtfulCountMap[pId] || 0) + 1;
        }
      });
    }
  } catch (err) {
    console.warn('Failed fetching jawaban_peserta counts:', err);
  }

  // 3. Fetch Heartbeats Sessions dari spmb_app_state (Exam Session + Global Sessions)
  let liveSessions: Record<string, CbtHeartbeatPayload> = {};
  try {
    let stateRows: any[] = [];
    if (isGlobalExam) {
      const { data, error } = await supabase
        .from('spmb_app_state')
        .select('key, payload')
        .like('key', 'cbt_%');
      if (!error && data) stateRows = data;
    } else {
      const { data, error } = await supabase
        .from('spmb_app_state')
        .select('key, payload')
        .in('key', [getSessionsStateKey(examId), 'cbt_live_all_sessions']);
      if (!error && data) stateRows = data;
    }

    if (stateRows && stateRows.length > 0) {
      isFromSupabase = true;
      stateRows.forEach((row) => {
        if (row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)) {
          liveSessions = { ...liveSessions, ...row.payload };
        }
      });
      activeSessionsCache[examId] = liveSessions;
      activeSessionsCache['GLOBAL'] = { ...(activeSessionsCache['GLOBAL'] || {}), ...liveSessions };
    } else if (activeSessionsCache[examId] || activeSessionsCache['GLOBAL']) {
      liveSessions = { ...(activeSessionsCache['GLOBAL'] || {}), ...(activeSessionsCache[examId] || {}) };
    }
  } catch (err) {
    if (activeSessionsCache[examId] || activeSessionsCache['GLOBAL']) {
      liveSessions = { ...(activeSessionsCache['GLOBAL'] || {}), ...(activeSessionsCache[examId] || {}) };
    }
  }

  // 4. Tambahan: Baca detak jantung langsung dari tabel log_ujian di Supabase
  try {
    let logQuery = supabase.from('log_ujian').select('*');
    if (!isGlobalExam && UUID_REGEX.test(examId)) {
      logQuery = logQuery.eq('ujian_id', examId);
    }
    let { data: logData, error: logErr } = await logQuery;

    // Graceful fallback jika kolom ujian_id belum ada pada tabel log_ujian (Error 42703)
    if (logErr && (logErr.code === '42703' || logErr.message?.includes('ujian_id'))) {
      const fallback = await supabase.from('log_ujian').select('*');
      if (!fallback.error && fallback.data) {
        logData = fallback.data;
        logErr = null;
      }
    }

    if (!logErr && logData && logData.length > 0) {
      isFromSupabase = true;
      logData.forEach((row: any) => {
        const pId = row.peserta_id;
        if (pId && !liveSessions[pId]) {
          const totQ = totalExamQuestions || 30;
          const ansC = answersCountMap[pId] || 0;
          liveSessions[pId] = {
            exam_id: row.ujian_id || examId,
            participant_id: pId,
            user_id: row.nama_peserta || pId,
            last_seen_at: row.updated_at,
            current_question: row.nomor_soal_terakhir || 1,
            answered_count: ansC,
            total_questions: totQ,
            progress_percentage: Math.min(100, Math.round((ansC / totQ) * 100)),
            remaining_seconds: row.sisa_waktu || 0,
            session_id: row.id,
            connection_status: row.status_online?.toLowerCase() === 'online' ? 'online' : 'offline',
            isSubmitted: Boolean(row.is_submitted),
          };
        }
      });
    }
  } catch (err) {
    console.warn('Failed reading log_ujian:', err);
  }

  // 5. Fallback ambil dari Express API live
  try {
    const apiPath = isGlobalExam ? '/api/cbt/live-all' : `/api/cbt/live/${examId}`;
    const apiRes = await fetch(apiPath);
    if (apiRes.ok) {
      const json = await apiRes.json();
      if (json.sessions && typeof json.sessions === 'object') {
        liveSessions = { ...liveSessions, ...json.sessions };
      }
    }
  } catch {}

  // 6. Fetch Activity Logs dari spmb_app_state
  let activityLogs: CbtActivityLogItem[] = [];
  try {
    if (isGlobalExam) {
      const { data: actRows, error: actErr } = await supabase
        .from('spmb_app_state')
        .select('key, payload')
        .like('key', 'cbt_activities_%');

      if (!actErr && actRows && actRows.length > 0) {
        isFromSupabase = true;
        const combined: CbtActivityLogItem[] = [];
        actRows.forEach((row: any) => {
          if (Array.isArray(row.payload)) {
            combined.push(...row.payload);
          }
        });
        combined.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
        activityLogs = combined;
        activeActivitiesCache[examId] = activityLogs;
      } else if (activeActivitiesCache[examId]) {
        activityLogs = activeActivitiesCache[examId];
      }
    } else {
      const { data: actData, error: actErr } = await supabase
        .from('spmb_app_state')
        .select('payload')
        .eq('key', getActivitiesStateKey(examId))
        .maybeSingle();

      if (!actErr && Array.isArray(actData?.payload)) {
        isFromSupabase = true;
        activityLogs = actData.payload;
        activeActivitiesCache[examId] = activityLogs;
      } else if (activeActivitiesCache[examId]) {
        activityLogs = activeActivitiesCache[examId];
      }
    }
  } catch (err) {
    if (activeActivitiesCache[examId]) {
      activityLogs = activeActivitiesCache[examId];
    }
  }

  // Petakan activity logs per peserta
  const activitiesByParticipant: Record<string, CbtActivityLogItem[]> = {};
  activityLogs.forEach((act) => {
    if (!activitiesByParticipant[act.participantId]) {
      activitiesByParticipant[act.participantId] = [];
    }
    activitiesByParticipant[act.participantId].push(act);
  });

  // 7. Siapkan Daftar Calon Murid (Kombinasi data lokal & selalu sinkronkan status ujian terbaru dari Supabase DB)
  let effectiveStudents = [...allStudents];
  try {
    const { data: dbStudents, error: dbStdErr } = await supabase
      .from('students')
      .select('id, full_name, registration_number, gender, phone, status, is_test_active, test_submitted, diagnostic_score, general_score, religious_score, final_score, test_notes, updated_at')
      .order('full_name', { ascending: true });

    if (!dbStdErr && dbStudents && dbStudents.length > 0) {
      isFromSupabase = true;
      const dbStudentMap = new Map<string, any>();
      dbStudents.forEach((row: any) => dbStudentMap.set(row.id, row));

      if (effectiveStudents.length === 0) {
        effectiveStudents = dbStudents.map((s: any) => ({
          id: s.id,
          fullName: s.full_name || s.name || '',
          registrationNumber: s.registration_number || '',
          gender: s.gender || 'Laki-laki',
          phone: s.phone || '',
          status: s.status || 'draft',
          isTestActive: Boolean(s.is_test_active || (s.test_notes && s.test_notes.includes('[IS_TEST_ACTIVE:true]')) || s.status === 'scheduled_test'),
          testSubmitted: Boolean(s.test_submitted || (s.test_notes && s.test_notes.includes('[TEST_SUBMITTED:true]')) || s.status === 'test_completed' || (s.final_score !== null && s.final_score !== undefined)),
          diagnosticScore: s.diagnostic_score !== null && s.diagnostic_score !== undefined ? Number(s.diagnostic_score) : undefined,
          generalScore: s.general_score !== null && s.general_score !== undefined ? Number(s.general_score) : undefined,
          religiousScore: s.religious_score !== null && s.religious_score !== undefined ? Number(s.religious_score) : undefined,
          finalScore: s.final_score !== null && s.final_score !== undefined ? Number(s.final_score) : undefined,
          updatedAt: s.updated_at,
        } as any));
      } else {
        effectiveStudents = effectiveStudents.map((std) => {
          const fresh = dbStudentMap.get(std.id);
          if (!fresh) return std;
          return {
            ...std,
            status: fresh.status || std.status,
            isTestActive: Boolean(fresh.is_test_active || (fresh.test_notes && fresh.test_notes.includes('[IS_TEST_ACTIVE:true]')) || fresh.status === 'scheduled_test'),
            testSubmitted: Boolean(fresh.test_submitted || (fresh.test_notes && fresh.test_notes.includes('[TEST_SUBMITTED:true]')) || fresh.status === 'test_completed' || (fresh.final_score !== null && fresh.final_score !== undefined)),
            diagnosticScore: fresh.diagnostic_score !== null && fresh.diagnostic_score !== undefined ? Number(fresh.diagnostic_score) : undefined,
            generalScore: fresh.general_score !== null && fresh.general_score !== undefined ? Number(fresh.general_score) : undefined,
            religiousScore: fresh.religious_score !== null && fresh.religious_score !== undefined ? Number(fresh.religious_score) : undefined,
            finalScore: fresh.final_score !== null && fresh.final_score !== undefined ? Number(fresh.final_score) : undefined,
            updatedAt: fresh.updated_at || std.updatedAt,
          };
        });
      }
    }
  } catch {}

  // Filter keluar peserta yang telah dihapus dari Monitoring Live (Tombstone)
  const deletedMonitoringIds = new Set(getDeletedMonitoringIds());
  effectiveStudents = effectiveStudents.filter((s) => !deletedMonitoringIds.has(s.id));

  // Sisipkan peserta yang aktif di sesi live namun belum tercatat di array murid
  const knownStudentIds = new Set<string>();
  effectiveStudents.forEach((s) => {
    if (s.id) knownStudentIds.add(s.id);
    if (s.registrationNumber) knownStudentIds.add(s.registrationNumber);
  });
  Object.keys(liveSessions).forEach((sessionId) => {
    if (deletedMonitoringIds.has(sessionId)) return;
    if (!knownStudentIds.has(sessionId)) {
      const sessionItem = liveSessions[sessionId];
      effectiveStudents.push({
        id: sessionId,
        fullName: sessionItem.user_id || `Calon Murid ${sessionId.slice(-4)}`,
        registrationNumber: sessionId.startsWith('std_') ? sessionId.replace('std_', 'SPMB') : sessionId,
        gender: 'Laki-laki',
        status: sessionItem.isSubmitted ? 'test_completed' : 'scheduled_test',
        isTestActive: !sessionItem.isSubmitted,
        testSubmitted: Boolean(sessionItem.isSubmitted),
      } as any);
      knownStudentIds.add(sessionId);
    }
  });

  // 8. Susun Peserta & Evaluasi Status Live Tiap Calon Murid
  const participants: CbtParticipantLiveStatus[] = effectiveStudents.map((std) => {
    const pId = std.id;
    const session = liveSessions[pId] || liveSessions[std.registrationNumber] || (activeSessionsCache[examId] ? activeSessionsCache[examId][pId] : undefined);

    // Hasil ujian dari tabel hasil_ujian atau dari student object
    const hasil = hasilMap[pId] || (std.finalScore !== undefined && std.finalScore !== null ? {
      id: `hasil_${pId}`,
      ujianId: examId,
      pesertaId: pId,
      registrationNumber: std.registrationNumber || '',
      namaPeserta: std.fullName || '',
      nilaiDiagnostik: std.diagnosticScore || 0,
      nilaiTpu: std.generalScore || 0,
      nilaiDiniyyah: std.religiousScore || 0,
      nilaiTotal: std.finalScore || 0,
      statusKelulusan: (std.finalScore || 0) >= activeExamPassingGrade ? 'LULUS' : 'BELUM LULUS',
      tanggalUjian: std.updatedAt || new Date().toISOString(),
    } : undefined);

    const userActivities = activitiesByParticipant[pId] || [];

    const isSubmitted = Boolean(
      hasil ||
      std.testSubmitted === true ||
      std.status === 'test_completed' ||
      session?.isSubmitted ||
      (session?.connection_status === 'offline' && session?.remaining_seconds === 0)
    );

    // Penting: std.isTestActive hanya menandakan akses/jadwal dibuka oleh admin (belum tentu sudah klik Mulai Ujian)
    const hasStarted = Boolean(
      session ||
      hasil ||
      std.testSubmitted === true ||
      std.status === 'test_completed' ||
      (answersCountMap[pId] || 0) > 0
    );

    const answeredCount = hasStarted
      ? Math.max(answersCountMap[pId] || 0, session?.answered_count || 0)
      : 0;

    const totalQuestions = session?.total_questions || totalExamQuestions || 20;
    const progressPercentage = hasStarted
      ? Math.min(100, Math.round((answeredCount / totalQuestions) * 100))
      : 0;

    // Sisa Waktu Detik
    let remainingSeconds = hasStarted ? (session?.remaining_seconds ?? (90 * 60)) : 0;
    if (hasStarted && session?.server_end_time) {
      const msLeft = new Date(session.server_end_time).getTime() - Date.now();
      remainingSeconds = Math.max(0, Math.floor(msLeft / 1000));
    }
    if (isSubmitted || !hasStarted) {
      remainingSeconds = 0;
    }

    const lastSeenAt = session?.last_seen_at || (hasil ? hasil.tanggalUjian : null);

    let status: CbtMonitoringStatus;
    if (isSubmitted) {
      status = 'SELESAI';
    } else if (!hasStarted) {
      status = 'BELUM_MULAI';
    } else if (lastSeenAt) {
      const { secondsAgo } = formatLastSeen(lastSeenAt);
      if (secondsAgo < CBT_MONITORING_CONFIG.ACTIVE_THRESHOLD_SEC) {
        status = 'AKTIF';
      } else if (secondsAgo <= CBT_MONITORING_CONFIG.INACTIVE_THRESHOLD_SEC) {
        status = 'TIDAK_AKTIF';
      } else {
        status = 'TERPUTUS';
      }
    } else {
      status = 'BELUM_MULAI';
    }

    // Deteksi Technical Attention / Perlu Diperiksa (hanya dievaluasi untuk sesi aktif/berjalan setelah reset terakhir)
    const attentionReasons: string[] = [];
    const resetEventTimestamps = userActivities
      .filter((a) => a.eventType === 'exam_reset')
      .map((a) => new Date(a.timestamp || 0).getTime())
      .filter((t) => !isNaN(t));
    const latestResetTime = resetEventTimestamps.length > 0 ? Math.max(...resetEventTimestamps) : 0;
    const postResetActivities = latestResetTime > 0
      ? userActivities.filter((a) => new Date(a.timestamp || 0).getTime() > latestResetTime)
      : userActivities;

    if (hasStarted && !isSubmitted) {
      // Alasan 1: Sesi terputus / tanpa heartbeat > 2 menit tapi belum selesai
      if (lastSeenAt) {
        const { secondsAgo } = formatLastSeen(lastSeenAt);
        if (secondsAgo > CBT_MONITORING_CONFIG.ATTENTION_INACTIVE_SEC) {
          attentionReasons.push(`Tidak ada heartbeat selama ${Math.floor(secondsAgo / 60)} menit`);
        }
      }

      // Alasan 2: Reconnect jaringan berulang
      const reconnectCount = postResetActivities.filter((a) => a.eventType === 'network_reconnect' || a.eventType === 'network_offline').length;
      if (reconnectCount >= 2) {
        attentionReasons.push(`Terjadi kendala koneksi/reconnect ${reconnectCount} kali`);
      }

      // Alasan 3: Tab switch / Window blur terdeteksi
      const blurCount = postResetActivities.filter((a) => a.eventType === 'window_blur' || a.eventType === 'tab_switch').length;
      if (blurCount >= 1) {
        attentionReasons.push(`Terdeteksi perpindahan jendela/tab ${blurCount} kali`);
      }

      // Alasan 4: Penyimpanan jawaban gagal
      const failCount = postResetActivities.filter((a) => a.eventType === 'save_failed').length;
      if (failCount >= 1) {
        attentionReasons.push(`Penyimpanan jawaban sempat gagal ${failCount} kali`);
      }
    }

    const needsAttention = attentionReasons.length > 0;

    return {
      participantId: pId,
      registrationNumber: std.registrationNumber || hasil?.registrationNumber || 'REG-SPMB',
      fullName: std.fullName || hasil?.namaPeserta || 'Calon Murid',
      gender: (std.gender === 'Perempuan' ? 'Perempuan' : 'Laki-laki'),
      examId,
      status,
      progressPercentage,
      answeredCount,
      totalQuestions,
      currentQuestionNumber: hasStarted ? (session?.current_question || (answeredCount > 0 ? answeredCount : 1)) : 1,
      remainingSeconds,
      lastSeenAt,
      serverStartTime: hasStarted ? (session?.server_start_time || null) : null,
      serverEndTime: hasStarted ? (session?.server_end_time || null) : null,
      isSubmitted,
      score: hasil?.nilaiTotal ?? std.finalScore,
      needsAttention,
      attentionReasons,
      recentActivities: userActivities,
      connectionStatus: (hasStarted ? ((session?.connection_status as any) || (status === 'AKTIF' ? 'online' : 'offline')) : 'offline'),
      doubtfulCount: hasStarted ? (doubtfulCountMap[pId] || 0) : 0,
    };
  });

  // 7. Hitung Summary Statistik
  const totalParticipants = participants.length;
  const activeCount = participants.filter((p) => p.status === 'AKTIF').length;
  const notStartedCount = participants.filter((p) => p.status === 'BELUM_MULAI').length;
  const finishedCount = participants.filter((p) => p.status === 'SELESAI').length;
  const inactiveCount = participants.filter((p) => p.status === 'TIDAK_AKTIF').length;
  const disconnectedCount = participants.filter((p) => p.status === 'TERPUTUS').length;
  const needsAttentionCount = participants.filter((p) => p.needsAttention).length;

  const summary: CbtLiveMonitoringSummary = {
    examId,
    examName: isGlobalExam ? 'Semua Ujian Aktif (Global Live)' : 'Ujian CBT Online',
    totalParticipants,
    activeCount,
    notStartedCount,
    finishedCount,
    inactiveCount,
    disconnectedCount,
    needsAttentionCount,
    connectionQuality: isFromSupabase ? 'connected' : 'polling',
    lastUpdated: new Date().toISOString(),
  };

  return { participants, summary, isFromSupabase };
}

// =====================================================================
// 5. DETAIL JAWABAN PESERTA DARI SUPABASE
// =====================================================================

export async function fetchParticipantDetailedAnswers(
  examId: string,
  participantId: string
): Promise<Array<{
  soalId: string;
  jawabanDipilih?: string;
  jawabanIndex?: number;
  isRagu: boolean;
  updatedAt?: string;
}>> {
  try {
    let query = supabase
      .from('jawaban_peserta')
      .select('soal_id, jawaban_dipilih, is_ragu, updated_at')
      .eq('peserta_id', participantId);

    if (examId && examId !== 'ALL' && examId !== 'ALL_EXAMS') {
      query = query.eq('ujian_id', examId);
    }

    let { data, error } = await query;

    if (error && (error.code === '42703' || error.message?.includes('ujian_id'))) {
      const fallback = await supabase
        .from('jawaban_peserta')
        .select('soal_id, jawaban_dipilih, is_ragu, updated_at')
        .eq('peserta_id', participantId);
      if (!fallback.error && fallback.data) {
        data = fallback.data;
        error = null;
      }
    }

    if (error || !data) return [];

    const LETTER_TO_IDX: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };

    return data.map((row) => ({
      soalId: row.soal_id,
      jawabanDipilih: row.jawaban_dipilih || undefined,
      jawabanIndex: row.jawaban_dipilih ? LETTER_TO_IDX[row.jawaban_dipilih.toUpperCase()] : undefined,
      isRagu: Boolean(row.is_ragu),
      updatedAt: row.updated_at,
    }));
  } catch (err) {
    console.warn('fetchParticipantDetailedAnswers error:', err);
    return [];
  }
}

// =====================================================================
// 6. FITUR ULANG UJIAN & HAPUS DATA PESERTA MONITORING LIVE (REVISI)
// =====================================================================

/**
 * Ulang Ujian (Reset Sesi & Jawaban) pada Menu Monitoring Live
 * Mengizinkan calon murid melakukan ujian ulang dari awal (Question #1 dengan timer penuh).
 * Menghapus jawaban_peserta, hasil_ujian, log_ujian, mereset tabel students dan sesi lokal.
 */
export async function ulangUjianPesertaMonitoringLiveSupabase(params: {
  participantId: string;
  examId?: string;
  participantName?: string;
  registrationNumber?: string;
  activateTestImmediately?: boolean;
}): Promise<boolean> {
  const { participantId, examId, participantName, registrationNumber, activateTestImmediately = true } = params;
  if (!participantId) return false;

  try {
    const examTargetId =
      examId && examId !== 'ALL' && examId !== 'ALL_EXAMS'
        ? examId
        : '7c690ee0-7321-4604-a05d-ea664019bcfc';

    // 0. Trigger backend API endpoint dan tunggu agar state server & Supabase sinkron sebelum refresh
    try {
      await fetch('/api/cbt/reset-ujian', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participantId,
          examId: examTargetId,
          participantName,
          activateTestImmediately,
        }),
      }).catch(() => {});
    } catch {}

    // 1. Hapus jawaban peserta dari Supabase
    let delAnsQuery = supabase.from('jawaban_peserta').delete().eq('peserta_id', participantId);
    if (examId && examId !== 'ALL' && examId !== 'ALL_EXAMS' && UUID_REGEX.test(examId)) {
      delAnsQuery = delAnsQuery.eq('ujian_id', examId);
    }
    const { error: delAnsErr } = await delAnsQuery;
    if (delAnsErr && (delAnsErr.code === '42703' || delAnsErr.message?.includes('ujian_id'))) {
      await supabase.from('jawaban_peserta').delete().eq('peserta_id', participantId);
    }

    // 2. Hapus hasil_ujian dari Supabase
    let delHasilQuery = supabase.from('hasil_ujian').delete().eq('peserta_id', participantId);
    if (examId && examId !== 'ALL' && examId !== 'ALL_EXAMS' && UUID_REGEX.test(examId)) {
      delHasilQuery = delHasilQuery.eq('ujian_id', examId);
    }
    const { error: delHasilErr } = await delHasilQuery;
    if (delHasilErr && (delHasilErr.code === '42703' || delHasilErr.message?.includes('ujian_id'))) {
      await supabase.from('hasil_ujian').delete().eq('peserta_id', participantId);
    }

    // 3. Hapus log_ujian dari Supabase
    await supabase.from('log_ujian').delete().eq('peserta_id', participantId);

    // 4. Reset status, test_notes & skor pada tabel students agar siswa kembali ke status Belum Ujian namun tetap boleh ujian ulang
    let cleanedTestNotes: string | null = activateTestImmediately === true ? '[IS_TEST_ACTIVE:true]' : null;
    try {
      const { data: stdRow } = await supabase
        .from('students')
        .select('test_notes')
        .eq('id', participantId)
        .maybeSingle();

      if (stdRow?.test_notes) {
        const baseNotes = String(stdRow.test_notes)
          .replace(/\[TEST_SUBMITTED:(true|false)\]/g, '')
          .replace(/\[IS_TEST_ACTIVE:(true|false)\]/g, '')
          .trim();
        if (activateTestImmediately === true) {
          cleanedTestNotes = baseNotes ? `${baseNotes} [IS_TEST_ACTIVE:true]` : '[IS_TEST_ACTIVE:true]';
        } else {
          cleanedTestNotes = baseNotes || null;
        }
      }
    } catch {}

    await supabase
      .from('students')
      .update({
        diagnostic_score: null,
        general_score: null,
        religious_score: null,
        final_score: null,
        test_submitted: false,
        is_test_active: activateTestImmediately === true,
        status: 'scheduled_test',
        test_notes: cleanedTestNotes,
        updated_at: new Date().toISOString(),
      })
      .eq('id', participantId);

    // 5. Bersihkan seluruh session & activity log anomali peserta di spmb_app_state (lintas seluruh jadwal ujian)
    try {
      const { data: allCbtStateRows } = await supabase
        .from('spmb_app_state')
        .select('key, payload')
        .like('key', 'cbt_%');

      if (allCbtStateRows && allCbtStateRows.length > 0) {
        const upsertPromises: PromiseLike<any>[] = [];
        for (const row of allCbtStateRows) {
          if (
            (row.key.startsWith('cbt_sessions_') || row.key === 'cbt_live_all_sessions') &&
            row.payload &&
            typeof row.payload === 'object' &&
            !Array.isArray(row.payload)
          ) {
            const hasById = Object.prototype.hasOwnProperty.call(row.payload, participantId);
            const hasByReg = Boolean(registrationNumber && Object.prototype.hasOwnProperty.call(row.payload, registrationNumber));
            if (hasById || hasByReg) {
              const updated = { ...row.payload };
              delete updated[participantId];
              if (registrationNumber) delete updated[registrationNumber];
              upsertPromises.push(
                supabase.from('spmb_app_state').upsert({
                  key: row.key,
                  payload: updated,
                  updated_at: new Date().toISOString(),
                })
              );
            }
          } else if (row.key.startsWith('cbt_activities_') && Array.isArray(row.payload)) {
            const filtered = row.payload.filter((item: any) => item?.participantId !== participantId);
            if (filtered.length !== row.payload.length) {
              upsertPromises.push(
                supabase.from('spmb_app_state').upsert({
                  key: row.key,
                  payload: filtered,
                  updated_at: new Date().toISOString(),
                })
              );
            }
          }
        }
        if (upsertPromises.length > 0) {
          await Promise.all(upsertPromises);
        }
      }
    } catch (e) {
      console.warn('Clear session state notice:', e);
    }

    // 6. Bersihkan seluruh memori cache sesi dan aktivitas peserta
    Object.keys(activeSessionsCache).forEach((cacheKey) => {
      if (activeSessionsCache[cacheKey]) {
        delete activeSessionsCache[cacheKey][participantId];
        if (registrationNumber) {
          delete activeSessionsCache[cacheKey][registrationNumber];
        }
      }
    });
    Object.keys(activeActivitiesCache).forEach((cacheKey) => {
      if (Array.isArray(activeActivitiesCache[cacheKey])) {
        activeActivitiesCache[cacheKey] = activeActivitiesCache[cacheKey].filter(
          (item) => item?.participantId !== participantId
        );
      }
    });

    // 7. Hapus dari tombstone (baik monitoring maupun hasil) agar calon murid dapat aktif kembali
    removeDeletedMonitoringId(participantId);
    removeDeletedHasilId(participantId);

    // 8. Bersihkan session lokal dari storage
    clearCbtExamSession(examTargetId, participantId);
    if (typeof window !== 'undefined') {
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k.includes(participantId)) {
            if (k.startsWith('spmb_cbt_session_') || k.startsWith('spmb_cbt_answers_')) {
              localStorage.removeItem(k);
            }
          }
        }
      } catch {}
    }

    // 9. Catat aktivitas audit Ulang Ujian (isSuspicious: false agar status pemeriksaan tetap Normal)
    await recordCbtActivityLogSupabase({
      examId: examTargetId,
      participantId,
      participantName: participantName || participantId,
      eventType: 'exam_reset',
      title: 'Ujian Diulang oleh Panitia',
      description: `Panitia telah mereset sesi sehingga status ${participantName || 'peserta'} kembali ke Belum Ujian dan diizinkan ujian ulang.`,
      isSuspicious: false,
    });

    // 10. Dispatch event real-time ke window
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cbt_exam_reset', { detail: { participantId, examId, activateTestImmediately } }));
      window.dispatchEvent(new CustomEvent('cbt_monitoring_updated'));
      window.dispatchEvent(new CustomEvent('cbt_hasil_updated'));
      window.dispatchEvent(new CustomEvent('spmb_student_updated', { detail: { id: participantId } }));
    }

    return true;
  } catch (err: any) {
    console.error('ulangUjianPesertaMonitoringLiveSupabase error:', err);
    return false;
  }
}

/**
 * Hapus Data & Sesi Peserta pada Menu Monitoring Live
 * Menghapus peserta dari pemantauan live, membersihkan sesi aktif di Supabase/spmb_app_state,
 * dan opsi menghapus hasil/jawaban jika diinginkan oleh admin.
 */
export async function hapusPesertaMonitoringLiveSupabase(params: {
  participantId: string;
  examId?: string;
  participantName?: string;
  deleteAnswers?: boolean;
  deleteHasil?: boolean;
  resetScores?: boolean;
}): Promise<boolean> {
  const {
    participantId,
    examId,
    participantName,
    deleteAnswers = true,
    deleteHasil = true,
    resetScores = true,
  } = params;

  if (!participantId) return false;

  try {
    const examTargetId =
      examId && examId !== 'ALL' && examId !== 'ALL_EXAMS'
        ? examId
        : '7c690ee0-7321-4604-a05d-ea664019bcfc';

    // 1. Simpan ke tombstone monitoring agar tidak muncul lagi di live monitoring
    addDeletedMonitoringId(participantId);

    // 2. Jika dipilih deleteAnswers, hapus dari tabel jawaban_peserta
    if (deleteAnswers) {
      await supabase.from('jawaban_peserta').delete().eq('peserta_id', participantId);
    }

    // 3. Jika dipilih deleteHasil, hapus dari tabel hasil_ujian dan simpan tombstone
    if (deleteHasil) {
      await supabase.from('hasil_ujian').delete().eq('peserta_id', participantId);
      addDeletedHasilId(`hasil_${participantId}`, participantId);
    }

    // 4. Hapus log_ujian
    await supabase.from('log_ujian').delete().eq('peserta_id', participantId);

    // 5. Bersihkan heartbeat / session di spmb_app_state
    try {
      const { data: curState } = await supabase
        .from('spmb_app_state')
        .select('payload')
        .eq('key', getSessionsStateKey(examTargetId))
        .maybeSingle();

      if (curState?.payload && typeof curState.payload === 'object') {
        const updated = { ...curState.payload };
        delete updated[participantId];
        await supabase.from('spmb_app_state').upsert({
          key: getSessionsStateKey(examTargetId),
          payload: updated,
          updated_at: new Date().toISOString(),
        });
      }

      const { data: globalState } = await supabase
        .from('spmb_app_state')
        .select('payload')
        .eq('key', 'cbt_live_all_sessions')
        .maybeSingle();

      if (globalState?.payload && typeof globalState.payload === 'object') {
        const updatedGlobal = { ...globalState.payload };
        delete updatedGlobal[participantId];
        await supabase.from('spmb_app_state').upsert({
          key: 'cbt_live_all_sessions',
          payload: updatedGlobal,
          updated_at: new Date().toISOString(),
        });
      }
    } catch {}

    // 6. Bersihkan cache memori
    if (activeSessionsCache[examTargetId]) {
      delete activeSessionsCache[examTargetId][participantId];
    }
    if (activeSessionsCache['GLOBAL']) {
      delete activeSessionsCache['GLOBAL'][participantId];
    }

    // 7. Reset scores pada students jika diminta
    if (resetScores) {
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
        .eq('id', participantId);
    }

    // 8. Bersihkan session lokal
    clearCbtExamSession(examTargetId, participantId);

    // 9. Catat activity log audit
    await recordCbtActivityLogSupabase({
      examId: examTargetId,
      participantId,
      participantName: participantName || participantId,
      eventType: 'participant_deleted',
      title: 'Peserta Dihapus dari Monitoring Live',
      description: `Panitia telah menghapus data sesi pemantauan live untuk ${participantName || 'peserta'}.`,
    });

    // 10. Dispatch event real-time ke window
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cbt_monitoring_updated'));
      window.dispatchEvent(new CustomEvent('cbt_hasil_updated'));
      window.dispatchEvent(new CustomEvent('spmb_student_updated', { detail: { id: participantId } }));
    }

    return true;
  } catch (err: any) {
    console.error('hapusPesertaMonitoringLiveSupabase error:', err);
    return false;
  }
}

/**
 * Hapus seluruh sesi peserta pada Monitoring Live (Bulk Clear)
 */
export async function hapusSemuaPesertaMonitoringLiveSupabase(examId?: string): Promise<boolean> {
  try {
    const examTargetId =
      examId && examId !== 'ALL' && examId !== 'ALL_EXAMS'
        ? examId
        : '7c690ee0-7321-4604-a05d-ea664019bcfc';

    // Bersihkan app state sessions
    await supabase.from('spmb_app_state').upsert({
      key: getSessionsStateKey(examTargetId),
      payload: {},
      updated_at: new Date().toISOString(),
    });

    await supabase.from('spmb_app_state').upsert({
      key: 'cbt_live_all_sessions',
      payload: {},
      updated_at: new Date().toISOString(),
    });

    // Kosongkan log_ujian
    await supabase.from('log_ujian').delete().neq('id', 'placeholder_none');

    // Kosongkan cache
    delete activeSessionsCache[examTargetId];
    delete activeSessionsCache['GLOBAL'];

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cbt_monitoring_updated'));
    }
    return true;
  } catch (err: any) {
    console.error('hapusSemuaPesertaMonitoringLiveSupabase error:', err);
    return false;
  }
}

/**
 * Cek ke Supabase apakah peserta memiliki event exam_reset yang lebih baru daripada waktu mulai sesi lokal.
 * Mencegah browser peserta memulihkan / auto-submit sesi lama yang sudah direset admin (Ulang Ujian).
 */
export async function checkIfParticipantExamReset(
  participantId: string,
  sessionStartIso?: string
): Promise<boolean> {
  if (!participantId) return false;
  try {
    const { data: actRows, error } = await supabase
      .from('spmb_app_state')
      .select('payload')
      .like('key', 'cbt_activities_%');

    if (error || !actRows) return false;

    const sessionStartMs = sessionStartIso ? new Date(sessionStartIso).getTime() : 0;
    let latestResetMs = 0;

    actRows.forEach((row: any) => {
      if (Array.isArray(row.payload)) {
        row.payload.forEach((act: any) => {
          if (act?.participantId === participantId && act?.eventType === 'exam_reset' && act?.timestamp) {
            const ts = new Date(act.timestamp).getTime();
            if (!isNaN(ts) && ts > latestResetMs) {
              latestResetMs = ts;
            }
          }
        });
      }
    });

    if (latestResetMs === 0) return false;
    return sessionStartMs > 0 ? latestResetMs > sessionStartMs : true;
  } catch {
    return false;
  }
}

