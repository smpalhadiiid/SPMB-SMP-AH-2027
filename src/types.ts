export type UserRole = 'student' | 'admin' | 'kepsek' | 'super_admin';

export type AdmissionStatus =
  | 'draft'               // Step 1-2: Akun dibuat
  | 'pending_payment'     // Step 3: Menunggu Pembayaran Formulir
  | 'verifying_payment'   // Step 3: Menunggu Verifikasi Pembayaran
  | 'filling_form'        // Step 4: Isi Formulir Data Lengkap
  | 'form_submitted'      // Step 5: Formulir Terkirim, Nomor Pendaftaran Terbit
  | 'form_verified'       // Step 5: Formulir Telah Diverifikasi Panitia
  | 'scheduled_test'      // Step 7: Menunggu Tes
  | 'test_completed'      // Step 8: Tes Selesai, Menunggu Pengumuman
  | 'passed'              // Step 9: Dinyatakan Lulus
  | 'passed_reserved'     // Step 9: Cadangan
  | 'failed'              // Step 9: Tidak Lulus
  | 're_registration_paid'// Step 10: Bukti Daftar Ulang Diupload
  | 're_registered'       // Step 10: Daftar Ulang Diverifikasi
  | 'class_assigned'      // Step 12: Penempatan Kelas Selesai
  | 'completed';          // Step 12: Selesai seluruh proses

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  username?: string;
  password?: string;
  phone: string;
  role: UserRole;
  registrationNumber?: string;
  createdAt: string;
  status?: 'active' | 'disabled';
  mustChangePassword?: boolean;
  lastLogin?: string;
}

export interface AuditLogEntry {
  id: string;
  adminId: string;
  adminName: string;
  action: 'UPDATE_USERNAME' | 'UPDATE_PASSWORD' | 'RESET_PASSWORD' | 'ENABLE_USER' | 'DISABLE_USER' | 'CREATE_USER';
  targetUserId: string;
  targetUserName: string;
  details?: string;
  timestamp: string;
}

export interface StudentData {
  id: string; // Same as UserAccount ID
  registrationNumber: string; // e.g., SPMB20270001
  status: AdmissionStatus;
  userEmail: string;
  createdAt: string;
  updatedAt?: string;
  version?: number;

  // Verification flag by Admin
  isFormVerified?: boolean; // Set to true when Admin verifies form & payment
  isFormVerifiedByAdmin?: boolean; // Alias compatibility
  entryPath?: string; // Jalur Masuk
  selectedProgram?: string; // Program Pilihan

  // Kredensial Akun Calon Murid untuk Kartu Ujian & Login CBT
  username?: string;
  password?: string;
  examUsername?: string;
  examPassword?: string;

  // Step 2: Registrasi
  fullName: string;
  phone: string;
  
  // Step 3: Pembayaran Formulir
  formPaymentProofUrl?: string;
  formPaymentDate?: string;
  formPaymentAmount: number; // e.g. 200000
  formPaymentStatus: 'unpaid' | 'pending' | 'verified' | 'rejected';
  formPaymentNotes?: string;

  // Step 4: Data Pribadi
  nik: string;
  nisn?: string;
  birthPlace: string;
  birthDate: string;
  gender: 'Laki-laki' | 'Perempuan';
  religion: string;
  childOrder?: string;       // Anak ke
  totalSiblings?: string;    // Dari berapa saudara
  address: string;
  village?: string;          // Desa/Kelurahan
  subdistrict: string;       // Kecamatan
  city: string;              // Kabupaten/Kota
  province: string;
  postalCode?: string;

  // Data Sekolah Asal
  previousSchoolName: string;
  previousSchool?: string; // Alias compatibility
  previousSchoolNpsn?: string;
  previousSchoolAddress?: string;

  // Data Orang Tua - Ayah
  fatherName: string;
  fatherBirthPlace?: string;
  fatherBirthDate?: string;
  fatherJob?: string;
  fatherEducation: string;
  fatherPhone: string;

  // Data Orang Tua - Ibu
  motherName: string;
  motherBirthPlace?: string;
  motherBirthDate?: string;
  motherJob: string;
  motherEducation?: string;
  motherPhone: string;

  // Data Wali (Optional)
  guardianName?: string;
  guardianRelation?: string;
  guardianPhone?: string;

  // Upload Dokumen
  photoUrl?: string;        // Pas Foto
  kkUrl?: string;           // Kartu Keluarga
  birthCertUrl?: string;    // Akta Lahir
  reportCardUrl?: string;   // Rapor
  kipUrl?: string;          // Kartu KIP (opsional)
  certificateUrl?: string;  // Piagam Prestasi (opsional)

  // Step 7 & 8: Tes Diagnostik & Ujian Online
  isTestActive?: boolean;     // Set by Admin to open online exam
  testSubmitted?: boolean;    // Set when student submits exam answers
  testAnswers?: Record<string, string>;
  testScheduleDate?: string;
  testLocation?: string;
  diagnosticScore?: number;  // Tes Diagnostik Awal (Bobot 30%)
  generalScore?: number;     // Tes Pengetahuan Umum (Bobot 40%)
  religiousScore?: number;   // Tes Diniyyah (Bobot 30%)
  finalScore?: number;       // Weighted average score
  testNotes?: string;
  retestCount?: number;      // Jumlah remedial / ujian ulang yang diambil
  previousScores?: Array<{
    date: string;
    diagnosticScore: number;
    generalScore: number;
    religiousScore: number;
    finalScore: number;
    status: string;
  }>;

  // Step 10: Pembayaran Daftar Ulang (Awal Masuk)
  initialPaymentProofUrl?: string;
  initialPaymentDate?: string;
  initialPaymentAmount: number;
  initialPaymentStatus: 'unpaid' | 'pending' | 'verified' | 'rejected';
  initialPaymentNotes?: string;

  // Step 11 & 12: Penempatan Kelas
  assignedClassId?: string;
  assignedClassName?: string; // e.g., 7 A
  assignedHomeroomTeacher?: string;
  firstDayDate?: string;
  mplsInfo?: string;
}

export interface ExamQuestion {
  id: string;
  category: 'diagnostik' | 'pengetahuan_umum' | 'diniyyah' | string;

  questionText: string;
  imageUrl?: string;
  options: string[]; // [Option A, Option B, Option C, Option D]
  correctOptionIndex: number; // 0, 1, 2, 3
  points: number;
  difficulty?: 'easy' | 'medium' | 'hard';
  isActive?: boolean;
}

export interface CbtKategori {
  id: string;
  namaKategori: string;
  kodeKategori: 'diagnostik' | 'pengetahuan_umum' | 'diniyyah' | string;
  persentaseBobot: number; // e.g. 30, 40, 30
  keterangan?: string;
}

export interface CbtSoal extends ExamQuestion {
  kategoriKode: 'diagnostik' | 'pengetahuan_umum' | 'diniyyah' | string;
  question?: string;
  pilihanA: string;

  pilihanB: string;
  pilihanC: string;
  pilihanD: string;
  jawabanBenar: number; // 0, 1, 2, 3
  bobot: number;
  levelKesulitan: 'easy' | 'medium' | 'hard';
  statusAktif: boolean;
  imageUrl?: string;
}

export interface CbtUjian {
  id: string;
  namaUjian: string;
  gelombang: string;
  tanggal: string;
  jamMulai: string;
  durasiMinutes: number;
  status: 'draft' | 'aktif' | 'selesai';
  jumlahDiagnostik: number; // default 6
  jumlahTpu: number;        // default 8
  jumlahDiniyyah: number;   // default 6
  batasKelulusan: number;   // e.g. 70
}

export interface CbtJawabanPeserta {
  id?: string;
  ujianId: string;
  pesertaId: string;
  soalId: string;
  jawabanDipilih?: number; // 0, 1, 2, 3 or undefined
  isRagu?: boolean;
  updatedAt?: string;
}

export interface CbtHasilUjian {
  id: string;
  ujianId: string;
  pesertaId: string;
  registrationNumber: string;
  namaPeserta: string;
  nilaiDiagnostik: number; // e.g. 25
  nilaiTpu: number;        // e.g. 35
  nilaiDiniyyah: number;   // e.g. 30
  nilaiTotal: number;      // e.g. 90
  statusKelulusan: 'LULUS' | 'BELUM LULUS';
  ranking?: number;
  tanggalUjian: string;
}

export interface CbtLogUjian {
  id?: string;
  ujianId: string;
  pesertaId: string;
  namaPeserta: string;
  nomorSoalTerakhir: number;
  sisaWaktuDetik: number;
  statusOnline: 'ONLINE' | 'OFFLINE';
  isSubmitted: boolean;
  updatedAt: string;
}

export type CbtMonitoringStatus =
  | 'BELUM_MULAI'
  | 'AKTIF'
  | 'TIDAK_AKTIF'
  | 'SELESAI'
  | 'TERPUTUS';

export interface CbtHeartbeatPayload {
  exam_id: string;
  participant_id: string;
  user_id?: string;
  last_seen_at: string;
  current_question: number;
  answered_count: number;
  total_questions: number;
  progress_percentage: number;
  remaining_seconds: number;
  session_id?: string;
  connection_status: 'online' | 'offline';
  server_start_time?: string;
  server_end_time?: string;
  isSubmitted?: boolean;
  is_submitted?: boolean;
}

export type CbtActivityEventType =
  | 'exam_login'
  | 'exam_start'
  | 'view_question'
  | 'save_answer'
  | 'mark_doubtful'
  | 'tab_switch'
  | 'window_blur'
  | 'network_offline'
  | 'network_reconnect'
  | 'save_failed'
  | 'exam_submit'
  | 'exam_finish'
  | 'exam_reset'
  | 'participant_deleted';

export interface CbtActivityLogItem {
  id: string;
  examId: string;
  participantId: string;
  participantName?: string;
  eventType: CbtActivityEventType;
  title: string;
  description: string;
  questionNumber?: number;
  timestamp: string; // ISO string
  isSuspicious?: boolean;
}

export interface CbtParticipantLiveStatus {
  participantId: string;
  registrationNumber: string;
  fullName: string;
  gender: 'Laki-laki' | 'Perempuan';
  examId: string;
  status: CbtMonitoringStatus;
  progressPercentage: number;
  answeredCount: number;
  totalQuestions: number;
  currentQuestionNumber: number;
  remainingSeconds: number;
  lastSeenAt: string | null;
  serverStartTime: string | null;
  serverEndTime: string | null;
  isSubmitted: boolean;
  score?: number;
  needsAttention: boolean;
  attentionReasons: string[];
  recentActivities: CbtActivityLogItem[];
  connectionStatus: 'online' | 'offline';
  doubtfulCount?: number;
}

export interface CbtLiveMonitoringSummary {
  examId: string;
  examName: string;
  totalParticipants: number;
  activeCount: number;       // Sedang Ujian (heartbeat < 60s)
  notStartedCount: number;   // Belum Mulai
  finishedCount: number;     // Selesai
  inactiveCount: number;     // Tidak Aktif (60-120s)
  disconnectedCount: number; // Terputus (> 120s)
  needsAttentionCount: number; // Perlu diperiksa
  connectionQuality: 'connected' | 'polling' | 'error';
  lastUpdated: string;
}

export interface CbtExamSession {
  ujianId: string;
  pesertaId: string;
  questions: CbtSoal[];
  answers: Record<string, number>; // soalId -> selected option index
  doubtfuls: Record<string, boolean>; // soalId -> boolean
  currentIndex: number;
  remainingTimeSeconds: number;
  isCompleted: boolean;
  startedAt?: string;
  serverStartTime?: string;
  serverEndTime?: string;
}

export interface TestSchedule {
  id: string;
  waveName: string; // Gelombang 1 / Gelombang 2
  testDate: string;
  testTime: string;
  location: string;
  notes: string;
  isOnlineActive?: boolean;
  durationMinutes?: number;
  passingGrade?: number;
}

export interface ClassQuota {
  id: string;
  academicYear: string; // e.g., 2027/2028
  level: string;        // e.g., Kelas 7
  className: string;    // e.g., 7 A
  capacity: number;     // e.g., 32
  filled: number;       // auto calculated based on verified re-registered students
  homeroomTeacher: string;
}

export interface CostBreakdown {
  id: string;
  title: string;
  amount: number;
  amountIkhwan?: number;
  amountAkhwat?: number;
  period?: string;
  description: string;
  isMandatory: boolean;
}

export interface SchoolInfo {
  name: string;
  subTitle: string;
  tagline: string;
  address: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  formFee: number;
  academicYear: string;
  // Logo Sekolah untuk Kop Surat & Cetak Formulir
  logoUrl?: string;
  logoFileName?: string;
  logoFileSize?: string;
  // Media, Brosur, & Profil Tambahan
  brochureUrl?: string;
  brochureFileName?: string;
  brochureFileType?: string;
  brochureFileSize?: string;
  bamBrochureUrl?: string;
  bamBrochureFileName?: string;
  bamBrochureFileType?: string;
  bamBrochureFileSize?: string;
  videoProfileUrl?: string;
  headmasterName?: string;
  headmasterNiy?: string;
  npsn?: string;
  accreditation?: string;
  principalGreeting?: string;
  socialMedia?: {
    instagram?: string;
    facebook?: string;
    youtube?: string;
    tiktok?: string;
  };
}

export interface GasConfig {
  spreadsheetId: string;
  webAppUrl: string;
  lastSyncedAt?: string;
  autoSync: boolean;
}

export interface ExtracurricularItem {
  id: string;
  name: string;
  schedule: string;
  imageUrl?: string;
  category?: string;
  instructor?: string;
  description?: string;
  isActive?: boolean;
}

export interface WebsiteConfig {
  heroTitle?: string;
  heroSubtitle?: string;
  heroBadgeText?: string;
  announcementBannerText?: string;
  showAnnouncementBanner?: boolean;
  primaryColorTheme?: 'emerald' | 'blue' | 'indigo' | 'purple' | 'teal';
  showVideoSection?: boolean;
  showBrochureSection?: boolean;
  showQuotaSection?: boolean;
  showCostSection?: boolean;
  showScheduleSection?: boolean;
  showFaqSection?: boolean;
  showExtracurricularSection?: boolean;
  extracurriculars?: ExtracurricularItem[];
  customWelcomeNotice?: string;
}

export interface FormPaymentRecord {
  id: string;
  transactionNumber: string; // e.g. TRX-FORM-001
  receiptNumber?: string; // e.g. KWT-FRM-2027-00001
  receiptIssuedAt?: string;
  registrationNumber: string; // e.g. SPMB20270001
  studentId: string;
  studentName: string;
  gender: 'Laki-laki' | 'Perempuan';
  paymentDate: string; // YYYY-MM-DD
  amount: number;
  category: 'Internal' | 'Eksternal' | 'Bazaar';
  proofUrl?: string;
  status?: 'verified' | 'pending' | 'rejected';
  notes?: string;
  createdAt: string;
}

export type BamInstallmentType = 'Lunas' | 'Cicilan 1' | 'Cicilan 2' | 'Cicilan 3' | 'Cicilan 4' | 'Cicilan 5' | 'Cicilan 6' | 'Cicilan 7' | 'Cicilan 8' | 'Cicilan 9' | 'Cicilan 10' | 'Belum Bayar';

export type BamGender = 'ikhwan' | 'akhwat';

export interface BamItem {
  id: string;
  gender: BamGender;
  nama_item: string;
  nominal: number;
  urutan: number;
  aktif: boolean;
  keterangan?: string;
  created_at?: string;
  updated_at?: string;
}

export type BamPaymentStatus = 'Belum Bayar' | 'Diangsur' | 'Lunas' | 'BELUM BAYAR' | 'SEBAGIAN' | 'LUNAS' | 'Cicilan 1' | 'Cicilan 2' | 'Cicilan 3';

export type BamDiscountCategory = 'none' | 'saudara' | 'melanjutkan' | 'lainnya';

export interface BamDiscountConfig {
  category: BamDiscountCategory;
  amount: number; // Nominal potongan (Rp)
  notes?: string; // Keterangan / alasan potongan (terutama untuk kategori lainnya)
  updatedAt?: string;
  updatedBy?: string;
}

export interface BamPaymentRecord {
  id: string;
  transactionNumber: string; // e.g. TRX-BAM-001
  receiptNumber?: string; // e.g. KWT-BAM-2027-00001
  receiptIssuedAt?: string;
  registrationNumber: string; // e.g. SPMB20270001
  studentId: string;
  studentName: string;
  gender: 'Laki-laki' | 'Perempuan';
  paymentDate: string; // YYYY-MM-DD
  totalBamCost: number; // Total nominal BAM sesuai gender dari Supabase
  amountPaid: number; // nominal bayar transaksi ini
  installmentType: BamInstallmentType;
  paymentStatus?: 'Belum Bayar' | 'Diangsur' | 'Lunas' | 'BELUM BAYAR' | 'SEBAGIAN' | 'LUNAS';
  paymentMethod?: string; // e.g. 'Transfer Bank Mandiri', 'Tunai/Kasir', 'BSI'
  itemName?: string; // Item BAM spesifik bila dicicil per item atau akumulasi
  itemAmount?: number;
  totalPaidToDate: number; // akumulasi terbayar
  remainingBalance: number; // totalBamCost - totalPaidToDate (Saldo / Tunggakan)
  proofUrl?: string;
  status?: 'unpaid' | 'pending' | 'verified' | 'rejected';
  verificationStatus?: 'unpaid' | 'pending' | 'verified' | 'rejected';
  verifiedAt?: string;
  verifiedBy?: string;
  rejectionReason?: string;
  notes?: string;
  createdAt?: string;
}

