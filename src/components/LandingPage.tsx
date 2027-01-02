import React, { useState } from 'react';
import { SchoolInfo, CostBreakdown, TestSchedule, WebsiteConfig, UserAccount, UserRole, ClassQuota, StudentData } from '../types';
import { 
  Sparkles, CheckCircle2, Award, BookOpen, ShieldCheck, Download, Video,
  MessageSquare, ChevronRight, HelpCircle, GraduationCap, MapPin, 
  ArrowRight, HeartHandshake, Layers, Monitor, Phone, FileText, Check, X,
  ExternalLink, Play, Bell, Settings, Palette, Eye, Save, Globe, Loader2, AlertCircle,
  Image as ImageIcon
} from 'lucide-react';
import { SchoolLogo } from './SchoolLogo';
import { RealtimeQuotaSection } from './landing/RealtimeQuotaSection';
import { BrochureSection } from './landing/BrochureSection';
import { ExtracurricularSection } from './ExtracurricularSection';
import { RegistrationFlowSection } from './RegistrationFlowSection';
import { DEFAULT_EXTRACURRICULARS } from '../data/initialData';
import {
  downloadBrochureFile,
  downloadBrochureImage,
  downloadBrochurePdf,
  generateBrosurSpmbPDF,
  getBrochurePdfBlobUrl,
  isImageBrochure,
  hasAdminBrochureImage,
} from '../utils/brochureGenerator';

interface LandingPageProps {
  schoolInfo: SchoolInfo;
  costBreakdowns: CostBreakdown[];
  testSchedules: TestSchedule[];
  websiteConfig?: WebsiteConfig;
  currentUser?: UserAccount | null;
  classQuotas?: ClassQuota[];
  students?: StudentData[];
  onOpenAuth: (mode: 'login' | 'register') => void;
  onOpenWhatsApp: () => void;
  onSelectRoleView: (role: UserRole) => void;
  onUpdateWebsiteConfig?: (updated: WebsiteConfig) => void;
  onUpdateSchoolInfo?: (updated: SchoolInfo) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  schoolInfo,
  costBreakdowns,
  testSchedules,
  websiteConfig,
  currentUser,
  classQuotas = [],
  students = [],
  onOpenAuth,
  onOpenWhatsApp,
  onSelectRoleView,
  onUpdateWebsiteConfig,
  onUpdateSchoolInfo,
}) => {
  const [activeFaq, setActiveFaq] = useState<number | null>(0);
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [showBrosurModal, setShowBrosurModal] = useState(false);
  const [showImagePreviewModal, setShowImagePreviewModal] = useState(false);
  const [isDownloadingBrochure, setIsDownloadingBrochure] = useState(false);
  const [downloadingType, setDownloadingType] = useState<'image' | 'pdf' | null>(null);
  const [brochureStatusMsg, setBrochureStatusMsg] = useState<{ type: 'info' | 'success' | 'error'; text: string } | null>(null);

  // Unduh Brosur Gambar (Berasal langsung dari brosur gambar yang diupload oleh admin)
  const handleDownloadBrochureImage = async () => {
    setIsDownloadingBrochure(true);
    setDownloadingType('image');
    const isFromAdmin = hasAdminBrochureImage(schoolInfo);
    setBrochureStatusMsg({
      type: 'info',
      text: isFromAdmin
        ? 'Menyiapkan unduhan brosur gambar resmi unggahan panitia/admin...'
        : 'Menyiapkan berkas gambar brosur resmi SPMB...',
    });

    try {
      const res = await downloadBrochureImage(schoolInfo, costBreakdowns, testSchedules);
      if (res.success) {
        setBrochureStatusMsg({
          type: 'success',
          text: `✓ ${res.message}`,
        });
        setTimeout(() => {
          setShowBrosurModal(false);
          setBrochureStatusMsg(null);
        }, 2200);
      } else {
        setBrochureStatusMsg({ type: 'error', text: res.message || 'Gagal mengunduh brosur gambar.' });
      }
    } catch (err: any) {
      setBrochureStatusMsg({ type: 'error', text: 'Terjadi kendala saat mengunduh gambar brosur.' });
    } finally {
      setIsDownloadingBrochure(false);
      setDownloadingType(null);
    }
  };

  // Unduh Brosur PDF Resmi
  const handleDownloadBrochurePdf = async () => {
    setIsDownloadingBrochure(true);
    setDownloadingType('pdf');
    setBrochureStatusMsg({ type: 'info', text: 'Menyiapkan berkas brosur PDF resmi SPMB...' });

    try {
      const res = await downloadBrochurePdf(schoolInfo, costBreakdowns, testSchedules);
      if (res.success) {
        setBrochureStatusMsg({
          type: 'success',
          text: `✓ ${res.message}`,
        });
        setTimeout(() => {
          setShowBrosurModal(false);
          setBrochureStatusMsg(null);
        }, 2200);
      } else {
        setBrochureStatusMsg({ type: 'error', text: res.message || 'Gagal mengunduh brosur PDF.' });
      }
    } catch (err: any) {
      setBrochureStatusMsg({ type: 'error', text: 'Terjadi kendala saat mengunduh brosur PDF.' });
    } finally {
      setIsDownloadingBrochure(false);
      setDownloadingType(null);
    }
  };

  // Fallback download serbaguna
  const handleDownloadBrochure = async () => {
    if (isImageBrochure(schoolInfo)) {
      await handleDownloadBrochureImage();
    } else {
      await handleDownloadBrochurePdf();
    }
  };

  const handlePreviewBrochure = () => {
    if (isImageBrochure(schoolInfo)) {
      setShowImagePreviewModal(true);
      return;
    }
    try {
      const blobUrl = getBrochurePdfBlobUrl(schoolInfo, costBreakdowns, testSchedules);
      const win = window.open(blobUrl, '_blank');
      if (!win) {
        handleDownloadBrochurePdf();
      }
    } catch (e) {
      handleDownloadBrochurePdf();
    }
  };

  const getEmbedUrl = (url?: string) => {
    if (!url) return 'https://www.youtube.com/embed/pBvlONwqC9g?autoplay=1';
    if (url.includes('youtube.com/embed/')) return url;
    if (url.includes('watch?v=')) {
      const videoId = url.split('v=')[1]?.split('&')[0];
      return `https://www.youtube.com/embed/${videoId}?autoplay=1`;
    }
    if (url.includes('youtu.be/')) {
      const videoId = url.split('youtu.be/')[1]?.split('?')[0];
      return `https://www.youtube.com/embed/${videoId}?autoplay=1`;
    }
    return url;
  };
  const [showWebsiteSettingsModal, setShowWebsiteSettingsModal] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');

  const [quickSettingsForm, setQuickSettingsForm] = useState<WebsiteConfig>({
    heroTitle: websiteConfig?.heroTitle || 'Sistem Penerimaan Murid Baru (SPMB)',
    heroSubtitle: websiteConfig?.heroSubtitle || schoolInfo.tagline,
    heroBadgeText: websiteConfig?.heroBadgeText || 'SPMB TP 2027/2028 Telah Resmi Dibuka',
    showAnnouncementBanner: websiteConfig?.showAnnouncementBanner ?? true,
    announcementBannerText: websiteConfig?.announcementBannerText || '🔥 SPMB SMP Al-Hadiid Cileungsi segera dibuka',
    primaryColorTheme: websiteConfig?.primaryColorTheme || 'emerald',
    customWelcomeNotice: websiteConfig?.customWelcomeNotice || '',
    showVideoSection: websiteConfig?.showVideoSection ?? true,
    showBrochureSection: websiteConfig?.showBrochureSection ?? true,
    showQuotaSection: websiteConfig?.showQuotaSection ?? true,
    showCostSection: websiteConfig?.showCostSection ?? true,
    showScheduleSection: websiteConfig?.showScheduleSection ?? true,
    showFaqSection: websiteConfig?.showFaqSection ?? true,
  });

  const totalCosts = costBreakdowns.reduce((acc, curr) => acc + curr.amount, 0);

  const handleSaveQuickSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (onUpdateWebsiteConfig) {
      onUpdateWebsiteConfig(quickSettingsForm);
    }
    setSaveSuccessMsg('Pengaturan Tampilan Landing Page Berhasil Disimpan & Diterapkan!');
    setTimeout(() => setSaveSuccessMsg(''), 3500);
    setShowWebsiteSettingsModal(false);
  };

  const faqs = [
    {
      q: 'Bagaimana alur pendaftaran murid baru secara online?',
      a: 'Alur pendaftaran SPMB terdiri dari 8 tahapan terintegrasi: 1. Calon murid membuat akun sebelum login untuk mendaftar -> 2. Setelah berhasil login selanjutnya upload bukti pembayaran formulir -> 3. Setelah upload bukti pembayaran formulir selanjutnya mengisi data calon murid (sebelum diverifikasi admin, download formulir dan ID Card belum aktif) -> 4. Setelah diverifikasi admin panitia untuk bukti transfer dan pengisian data, fitur download formulir dan ID Card aktif pada dashboard calon murid dan admin -> 5. Calon murid melakukan ujian sesuai jadwal yang ditentukan dengan menu login ujian menggunakan Nomor Registrasi pada ID Card -> 6. Setelah selesai ujian, calon murid menunggu keputusan panitia berdasarkan hasil ujian -> 7. Setelah ada hasil ujian dan dinyatakan lulus, calon murid melakukan pembayaran BAM -> 8. Panitia memverifikasi bukti transfer dan menginput nominal transfer sehingga data pembayaran masuk ke tabel pembayaran.'
    },
    {
      q: 'Berapa biaya formulir pendaftaran dan ke rekening mana pembayarannya?',
      a: 'Biaya formulir pendaftaran adalah Rp200.000. Pembayaran dapat ditransfer ke rekening BSI (Bank Syariah Indonesia) 7123891011 a.n. Yayasan Pendidikan Islam Al-Hadiid Cileungsi.'
    },
    {
      q: 'Materi tes diagnostik apa saja yang diujikan?',
      a: 'Materi tes meliputi 3 komponen: 1. Tes Diagnostik Awal & Minat Bakat (bobot 30%), 2. Tes Pengetahuan Umum/Akademik Dasar (bobot 40%), dan 3. Tes Diniyyah (Membaca Al-Qur’an & Hafalan Juz Amma) (bobot 30%).'
    },
    {
      q: 'Apakah dokumen persyaratan fisik wajib dibawa saat tes?',
      a: 'Ya, saat tes calon murid wajib membawa cetak lembar Bukti Pendaftaran (PDF) yang diunduh dari akun SPMB beserta salinan Kartu Keluarga (KK) dan Pas Foto 3x4.'
    },
    {
      q: 'Berapa kuota penerimaan murid baru untuk Tahun Pelajaran 2027/2028?',
      a: 'Kuota terbatas dibuka untuk 8 Rombongan Belajar (Kelas 7A, 7B, 7C, 7D, 7E, 7F, 7G, 7H) dengan kuota 32 siswa per kelas. Sistem otomatis mengunci pendaftaran ketika kuota daftar ulang penuh.'
    },
  ];

  const advantages = [
    {
      title: 'Program Tahfizh Al-Qur’an 3 Juz',
      desc: 'Metode Bimbingan Murajaah & Ziyadah intensif harian.',
      icon: BookOpen,
      color: 'bg-emerald-500/10 text-emerald-600 border-emerald-200',
    },
    {
      title: 'Kurikulum Terpadu & Digital Learning',
      desc: 'Penggabungan Kurikulum Merdeka Nasional dengan Pendidikan Diniyyah & Smart Classroom.',
      icon: Monitor,
      color: 'bg-blue-500/10 text-blue-600 border-blue-200',
    },
    {
      title: '5 Basic Penguatan Al-Hadiid',
      desc: "Manhaj, Tahfizh Al-Qur'an, Bahasa Arab, Bahasa Inggris, Teknologi Informasi dan Komunikasi.",
      icon: Sparkles,
      color: 'bg-purple-500/10 text-purple-600 border-purple-200',
    },
    {
      title: 'Fasilitas Lengkap & Ber-AC',
      desc: 'Ruang kelas multimedia ber-AC, Lab Komputer, Lab IPA, Lapangan Olahraga, & Masjid Utama.',
      icon: Layers,
      color: 'bg-amber-500/10 text-amber-600 border-amber-200',
    },
    {
      title: 'Guru & Pengajar Profesional',
      desc: 'Tenaga pendidik lulusan PTN & Perguruan Tinggi Islam ternama dengan sertifikasi pendidik.',
      icon: Award,
      color: 'bg-rose-500/10 text-rose-600 border-rose-200',
    },
    {
      title: 'Prestasi Akademik & Non-Akademik',
      desc: 'Juara Olimpiade, Kompetisi Sains, Musabaqah Hifzhil Quran (MHQ), & Olah Raga.',
      icon: ShieldCheck,
      color: 'bg-teal-500/10 text-teal-600 border-teal-200',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans">
      {/* SUCCESS TOAST MESSAGE */}
      {saveSuccessMsg && (
        <div className="fixed top-4 right-4 z-50 bg-emerald-900 text-white px-5 py-3 rounded-2xl shadow-2xl border border-emerald-500 flex items-center gap-3 animate-bounce text-xs font-bold">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {/* QUICK ADMIN TOOLBAR FOR LANDING PAGE CONFIGURATION */}
      {(currentUser?.role === 'admin' || currentUser?.role === 'kepsek' || currentUser?.role === 'super_admin') && (
        <div className="bg-slate-900 border-b border-rose-500/40 text-white text-xs py-2 px-4 flex flex-col sm:flex-row items-center justify-between gap-2 shadow-lg sticky top-0 z-30">
          <div className="flex items-center gap-2 text-rose-300 font-medium">
            <Settings className="w-4 h-4 text-rose-400 shrink-0 animate-spin" style={{ animationDuration: '8s' }} />
            <span>Mode Pengelolaan Landing Page ({currentUser?.role === 'super_admin' ? 'Super Admin' : currentUser?.role === 'admin' ? 'Panitia Admin' : 'Kepala Sekolah'})</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setQuickSettingsForm({
                  heroTitle: websiteConfig?.heroTitle || 'Sistem Penerimaan Murid Baru (SPMB)',
                  heroSubtitle: websiteConfig?.heroSubtitle || schoolInfo.tagline,
                  heroBadgeText: websiteConfig?.heroBadgeText || 'SPMB TP 2027/2028 Telah Resmi Dibuka',
                  showAnnouncementBanner: websiteConfig?.showAnnouncementBanner ?? true,
                  announcementBannerText: websiteConfig?.announcementBannerText || '🔥 SPMB SMP Al-Hadiid Cileungsi segera dibuka',
                  primaryColorTheme: websiteConfig?.primaryColorTheme || 'emerald',
                  customWelcomeNotice: websiteConfig?.customWelcomeNotice || '',
                  showVideoSection: websiteConfig?.showVideoSection ?? true,
                  showBrochureSection: websiteConfig?.showBrochureSection ?? true,
                  showQuotaSection: websiteConfig?.showQuotaSection ?? true,
                  showCostSection: websiteConfig?.showCostSection ?? true,
                  showScheduleSection: websiteConfig?.showScheduleSection ?? true,
                  showFaqSection: websiteConfig?.showFaqSection ?? true,
                });
                setShowWebsiteSettingsModal(true);
              }}
              className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] rounded-lg shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5" />
              <span>⚙️ Edit Pengaturan Landing Page</span>
            </button>
            <button
              onClick={() => onSelectRoleView(currentUser?.role || 'admin')}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-[11px] rounded-lg border border-slate-700 transition-all flex items-center gap-1 cursor-pointer"
            >
              <span>Panel Dashboard</span>
            </button>
          </div>
        </div>
      )}

      {/* RUNNING ANNOUNCEMENT BANNER */}
      {websiteConfig?.showAnnouncementBanner !== false && websiteConfig?.announcementBannerText && (
        <div className="bg-gradient-to-r from-emerald-900 via-slate-900 to-rose-950 text-white text-xs py-2.5 font-semibold shadow-md flex items-center overflow-hidden border-b border-white/10 relative">
          <div className="px-4 z-20 shrink-0 bg-slate-950 py-1 flex items-center gap-2 border-r border-slate-800 shadow-md">
            <span className="px-2 py-0.5 bg-rose-600 text-white font-bold text-[10px] rounded uppercase shrink-0 animate-pulse flex items-center gap-1">
              <Bell className="w-3 h-3" /> PENGUMUMAN
            </span>
          </div>
          <div className="overflow-hidden w-full whitespace-nowrap relative flex items-center">
            <div className="animate-marquee pl-4 text-emerald-200 font-medium tracking-wide">
              {websiteConfig.announcementBannerText} &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; 🔥 {websiteConfig.announcementBannerText} &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; 📢 {websiteConfig.announcementBannerText}
            </div>
          </div>
        </div>
      )}

      {/* TAHAP 1: HERO BANNER SECTION */}
      <section className="relative bg-slate-900 text-white overflow-hidden pt-12 pb-20 lg:pt-20 lg:pb-28 border-b border-slate-800">
        {/* Background glow effects */}
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 -ml-20 -mb-20 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          {websiteConfig?.customWelcomeNotice && (
            <div className="mb-6 p-4 rounded-2xl bg-slate-800/80 border border-emerald-500/40 backdrop-blur-md text-emerald-200 text-xs leading-relaxed flex items-start gap-3 shadow-lg">
              <Sparkles className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <strong className="block text-white font-bold text-sm mb-0.5">Pesan Resmi Sekolah:</strong>
                {websiteConfig.customWelcomeNotice}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Left Column: Headlines & Call to Actions */}
            <div className="lg:col-span-7 space-y-6">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-300 text-xs font-semibold backdrop-blur-md">
                  <Sparkles className="w-4 h-4 text-blue-400" />
                  <span>{websiteConfig?.heroBadgeText || `Penerimaan Murid Baru TP ${schoolInfo.academicYear} Telah Dibuka`}</span>
                </div>
              </div>

              <div className="flex items-center gap-4 bg-slate-800/60 p-4 rounded-2xl border border-slate-700/60 backdrop-blur-md w-fit">
                <SchoolLogo size="xl" showText={false} />
                <div>
                  <div className="text-xs font-bold text-blue-400 uppercase tracking-widest">Situs Resmi SPMB SMP Al-Hadiid Cileungsi</div>
                  <div className="text-lg font-extrabold text-white">{schoolInfo.name}</div>
                  <div className="text-xs text-slate-300">Bogor, Jawa Barat</div>
                </div>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight text-white">
                {websiteConfig?.heroTitle || 'Penerimaan Murid Baru'} <br />
                <span className="text-blue-400">
                  {schoolInfo.name}
                </span>
              </h1>

              <p className="text-slate-300 text-base sm:text-lg leading-relaxed max-w-2xl">
                {websiteConfig?.heroSubtitle || schoolInfo.tagline}
              </p>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  onClick={() => onOpenAuth('register')}
                  className="px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-sm transition-all flex items-center gap-2"
                >
                  <GraduationCap className="w-5 h-5" />
                  Daftar Sekarang
                </button>

                <button
                  onClick={() => {
                    setShowBrosurModal(true);
                  }}
                  className="px-5 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm border border-slate-700 backdrop-blur-md transition-all flex items-center gap-2 cursor-pointer shadow-sm hover:border-emerald-500/50"
                  title="Unduh Brosur Resmi SPMB (Pilihan Gambar & PDF)"
                >
                  <Download className="w-4 h-4 text-emerald-400" />
                  Unduh Brosur
                </button>

                <button
                  onClick={() => setShowVideoModal(true)}
                  className="px-5 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm border border-slate-700 backdrop-blur-md transition-all flex items-center gap-2"
                >
                  <Video className="w-4 h-4 text-rose-400" />
                  Video Profil
                </button>

                <button
                  onClick={onOpenWhatsApp}
                  className="px-5 py-3.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-blue-300 font-semibold text-sm border border-slate-700 backdrop-blur-md transition-all flex items-center gap-2"
                >
                  <MessageSquare className="w-4 h-4 text-blue-400" />
                  Hubungi WhatsApp
                </button>
              </div>

              {/* Quick Key Metrics / Stats */}
              <div className="pt-6 border-t border-slate-800 grid grid-cols-3 gap-4 text-center sm:text-left">
                <div>
                  <div className="text-2xl font-bold text-blue-400">3 Juz</div>
                  <div className="text-xs text-slate-400">Target Tahfizh Quran</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-blue-400">100%</div>
                  <div className="text-xs text-slate-400">Gedung Ber-AC & Lab</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-blue-400">8 Kelas</div>
                  <div className="text-xs text-slate-400">Kuota 32 Murid / Kelas</div>
                </div>
              </div>
            </div>

            {/* Right Column: Interactive Card Preview */}
            <div className="lg:col-span-5">
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-2xl backdrop-blur-md space-y-5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
                      7A
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">SPMB ONLINE TP 2027/2028</div>
                      <div className="text-xs text-emerald-400">Gelombang 1 Masih Dibuka</div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 bg-emerald-500/20 text-emerald-300 text-xs rounded-full border border-emerald-500/30">
                    Aktif
                  </span>
                </div>

                {/* Direct quick action card */}
                <div className="bg-slate-800/80 p-4 rounded-xl space-y-3">
                  <div className="text-xs text-slate-300 font-bold flex items-center justify-between">
                    <span>8 Alur Pendaftaran SPMB:</span>
                    <span className="text-[10px] text-emerald-400 font-mono">Resmi 2027/2028</span>
                  </div>
                  <div className="space-y-1.5 text-xs text-slate-300">
                    <div className="flex items-center gap-2">
                      <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[9px] font-bold shrink-0">1</span>
                      <span className="text-[11px]">Buat akun sebelum login</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[9px] font-bold shrink-0">2</span>
                      <span className="text-[11px]">Login & upload bukti bayar formulir</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[9px] font-bold shrink-0">3</span>
                      <span className="text-[11px]">Isi data calon murid dengan lengkap setelah itu klik kirim</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[9px] font-bold shrink-0">4</span>
                      <span className="text-[11px]">download formulir dan ID Card</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[9px] font-bold shrink-0">5</span>
                      <span className="text-[11px]">menunggu jadwal tes ujian, setelah mendapatkan jadwal calon murid login ujian menggunakan username dan password saat mendaftar</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-4 h-4 rounded-full bg-amber-600 text-white flex items-center justify-center text-[9px] font-bold shrink-0">6</span>
                      <span className="text-[11px]">Menunggu keputusan hasil ujian panitia</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-4 h-4 rounded-full bg-teal-600 text-white flex items-center justify-center text-[9px] font-bold shrink-0">7</span>
                      <span className="text-[11px]">Hasil lulus → bayar Biaya Awal Masuk (BAM)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center text-[9px] font-bold shrink-0">8</span>
                      <span className="text-[11px]">Panitia verifikasi pembayaran BAM dan penempatan kelas</span>
                    </div>
                  </div>
                  <div className="pt-1 border-t border-slate-700/70">
                    <a
                      href="#alur-pendaftaran"
                      className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 transition-colors"
                    >
                      <span>Lihat flowchart alur pendaftaran</span>
                      <ArrowRight className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                <div className="pt-2 flex flex-col gap-2">
                  <button
                    onClick={() => onOpenAuth('register')}
                    className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-lg transition-all flex items-center justify-center gap-2"
                  >
                    <span>Mulai Pendaftaran Sekarang</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onOpenAuth('login')}
                    className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs rounded-xl border border-slate-700 transition-all text-center"
                  >
                    Sudah Memiliki Akun? Login Disini
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SEKSI FLOWCHART ALUR PENDAFTARAN 8 TAHAP (DI ATAS) */}
      <RegistrationFlowSection
        schoolName={schoolInfo.name}
        academicYear={schoolInfo.academicYear}
        onOpenRegister={() => onOpenAuth('register')}
      />

      {/* SEKSI STATUS KUOTA & PENDAFTAR REALTIME */}
      {(websiteConfig?.showQuotaSection ?? true) && (
        <RealtimeQuotaSection
          schoolInfo={schoolInfo}
          initialClassQuotas={classQuotas}
          initialStudents={students}
          onOpenRegister={() => onOpenAuth('register')}
          onOpenWhatsApp={onOpenWhatsApp}
        />
      )}

      {/* PROFIL SEKOLAH SECTION */}
      <section id="profil" className="py-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <span className="text-xs font-bold text-emerald-600 tracking-wider uppercase bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
              Profil Sekolah
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-3">
              Tentang SMP Al-Hadiid Cileungsi
            </h2>
            <p className="text-slate-600 text-sm mt-3 leading-relaxed">
              Sekolah Menengah Pertama Al-Hadiid Cileungsi berkomitmen menyelenggarakan pendidikan holistik yang memadukan keunggulan akademik, keluhuran akhlak, dan hafalan Al-Qur’an dalam suasana belajar yang kondusif.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-stretch">
            {/* Visi */}
            <div className="bg-slate-50 p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-xl shadow-md">
                🎯
              </div>
              <h3 className="text-xl font-bold text-slate-900">Visi Sekolah</h3>
              <p className="text-sm text-slate-700 leading-relaxed italic border-l-4 border-emerald-500 pl-4 py-1">
                "{schoolInfo.tagline}"
              </p>
            </div>

            {/* Misi */}
            <div className="bg-slate-50 p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-xl bg-teal-600 text-white flex items-center justify-center font-bold text-xl shadow-md">
                🚀
              </div>
              <h3 className="text-xl font-bold text-slate-900">Misi Utama</h3>
              <ul className="space-y-2 text-sm text-slate-700">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Menanamkan Aqidah ahlus sunnah Wal Jama’ah sebagai kekuatan dasar dalam menjalani kehidupan.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Menumbuhkan pemahaman Islam yang berpegang teguh kepada metode salafus sholih dalam seluruh aspek kehidupan.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Membangun karakter pribadi yang senantiasa bekerja keras, mandiri dan rajin belajar.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Menggali dan mengembangkan multiple intelegence murid pada sasaran yang terarah.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Menanamkan kedisiplinan diri dalam setiap sisi untuk dapat meraih kesuksesan.</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* KEUNGGULAN SEKOLAH SECTION */}
      <section id="keunggulan" className="py-16 bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <span className="text-xs font-bold text-emerald-600 tracking-wider uppercase bg-emerald-100/60 px-3 py-1 rounded-full border border-emerald-200">
              Keunggulan Kami
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-3">
              Mengapa Memilih SMP Al-Hadiid?
            </h2>
            <p className="text-slate-600 text-sm mt-2">
              Keunggulan utama yang menjadikan murid kami unggul secara akademik dan spiritual.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {advantages.map((adv, idx) => {
              const IconComp = adv.icon;
              return (
                <div key={idx} className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-all space-y-3">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center border ${adv.color}`}>
                    <IconComp className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{adv.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{adv.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* PROGRAM TAHFIZH & KURIKULUM SECTION */}
      <section className="py-16 bg-gradient-to-br from-emerald-900 to-teal-950 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div className="space-y-6">
              <span className="text-xs font-bold text-emerald-300 tracking-wider uppercase bg-emerald-800/80 px-3 py-1 rounded-full border border-emerald-700">
                Program Unggulan Tahfizh
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                Mencetak Generasi Penghafal Al-Qur'an Berakhlak Mulia
              </h2>
              <p className="text-slate-200 text-sm leading-relaxed">
                Setiap Kelas dibimbing oleh dua orang guru tahfizh. Dengan target hafalan minimal 3 Juz selama 3 tahun sekolah, dilengkapi sertifikasi syahadah hafalan.
              </p>

              <div className="grid grid-cols-2 gap-4 pt-2">
                <div className="bg-emerald-950/80 p-4 rounded-xl border border-emerald-800">
                  <div className="text-lg font-bold text-emerald-400">Target 3+ Juz</div>
                  <div className="text-xs text-slate-300 mt-1">Juz 30, Juz 29 & Juz 1 / Pilihan</div>
                </div>
                <div className="bg-emerald-950/80 p-4 rounded-xl border border-emerald-800">
                  <div className="text-lg font-bold text-emerald-400">Setoran Harian</div>
                  <div className="text-xs text-slate-300 mt-1">setiap hari murid wajib setoran hafalan</div>
                </div>
              </div>
            </div>

            <div className="bg-emerald-950/90 border border-emerald-800 p-6 rounded-2xl space-y-4">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-emerald-400" />
                <span>Integrasi Kurikulum Merdeka & Diniyyah</span>
              </h3>
              <div className="space-y-3 text-xs text-slate-200">
                <div className="p-3 bg-slate-900/80 rounded-lg border border-slate-800">
                  <div className="font-bold text-emerald-300">Kurikulum Nasional Merdeka</div>
                  <div className="text-slate-400 mt-0.5">Matematika, IPA Terpadu, IPS, Bahasa Indonesia, English, Bahasa Sunda.</div>
                </div>
                <div className="p-3 bg-slate-900/80 rounded-lg border border-slate-800">
                  <div className="font-bold text-emerald-300">Pendidikan Diniyyah Islamiyyah</div>
                  <div className="text-slate-400 mt-0.5">Tahfizh, Tajwid Al-Qur’an, Aqidah Akhlak, Fiqih Ibadah, Bahasa Arab, Siroh Nabawiyah.</div>
                </div>
                <div className="p-3 bg-slate-900/80 rounded-lg border border-slate-800">
                  <div className="font-bold text-emerald-300">Ekstrakurikuler & Skill</div>
                  <div className="text-slate-400 mt-0.5">Pramuka, Futsal, Karya Ilmiah, Basket, Bola Volly, Panahan, Karate, English Club, Desain Grafis Digital.</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SEKSI KEGIATAN EKSTRAKURIKULER */}
      {(websiteConfig?.showExtracurricularSection ?? true) && (
        <ExtracurricularSection
          items={
            Array.isArray(websiteConfig?.extracurriculars)
              ? websiteConfig.extracurriculars
              : DEFAULT_EXTRACURRICULARS
          }
          schoolName={schoolInfo.name}
        />
      )}

      {/* SEKSI BROSUR RESMI SPMB (PDF DOWNLOAD & PREVIEW) */}
      {(websiteConfig?.showBrochureSection ?? true) && (
        <BrochureSection
          schoolInfo={schoolInfo}
          costBreakdowns={costBreakdowns}
          testSchedules={testSchedules}
          onOpenRegister={() => onOpenAuth('register')}
          onOpenWhatsApp={onOpenWhatsApp}
        />
      )}

      {/* BIAYA PENDIDIKAN SECTION */}
      {(websiteConfig?.showCostSection ?? true) && (
        <section id="biaya" className="py-16 bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-3xl mx-auto mb-12">
              <span className="text-xs font-bold text-emerald-600 tracking-wider uppercase bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                Transparansi Biaya Pendidikan
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-3">
                Rincian Biaya Awal Masuk (BAM) TP {schoolInfo.academicYear}
              </h2>
              <p className="text-slate-600 text-sm mt-2">
                Acuan resmi rincian biaya penerimaan murid baru {schoolInfo.name}.
              </p>
            </div>

            <div className="max-w-5xl mx-auto space-y-8">
              {/* Form Fee & Total BAM Highlight Header */}
              <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white rounded-2xl p-6 sm:p-8 shadow-xl border border-emerald-800/50 flex flex-col md:flex-row items-center justify-between gap-6">
                <div className="space-y-2 text-center md:text-left">
                  <span className="px-3 py-1 bg-amber-400 text-slate-950 font-extrabold text-[11px] rounded-full uppercase tracking-wider">
                    A. Formulir Pendaftaran: Rp {schoolInfo.formFee.toLocaleString('id-ID')}
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-black text-white">
                    Biaya Awal Masuk (BAM)
                  </h3>
                  <p className="text-xs text-emerald-200 max-w-xl">
                    Transparan & terjangkau untuk putra (Ikhwan) dan putri (Akhwat) dengan fasilitas pendidikan lengkap & terpadu.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
                  <div className="bg-emerald-950/80 border border-emerald-500/40 p-4 rounded-xl text-center min-w-[150px]">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">Total Biaya Ikhwan</div>
                    <div className="text-xl sm:text-2xl font-black font-mono text-white mt-0.5">Rp 6.670.000</div>
                  </div>
                  <div className="bg-emerald-950/80 border border-emerald-500/40 p-4 rounded-xl text-center min-w-[150px]">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300">Total Biaya Akhwat</div>
                    <div className="text-xl sm:text-2xl font-black font-mono text-white mt-0.5">Rp 6.890.000</div>
                  </div>
                </div>
              </div>

              {/* BIAYA AWAL MASUK (BAM) TABLE */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-md overflow-hidden">
                <div className="bg-slate-100 p-4 sm:px-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-600" />
                    <span>B. Rincian Komponen Biaya Awal Masuk (BAM)</span>
                  </h3>
                  <div className="flex items-center gap-2">
                    {schoolInfo.bamBrochureUrl && (
                      <a
                        href={schoolInfo.bamBrochureUrl}
                        download={schoolInfo.bamBrochureFileName || 'BAM_SMP_2027.jpeg'}
                        className="text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-3 py-1 rounded-full border border-emerald-300 flex items-center gap-1.5 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh Dokumen SK Resmi</span>
                      </a>
                    )}
                    <span className="text-xs font-semibold text-slate-500 bg-white px-3 py-1 rounded-full border border-slate-200">
                      Sesuai SK Resmi Biaya Pendidikan
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-900 text-white font-bold uppercase text-[11px] tracking-wider">
                        <th className="py-3.5 px-4 text-center w-12">NO</th>
                        <th className="py-3.5 px-4">JENIS KEUANGAN</th>
                        <th className="py-3.5 px-4 text-right">BIAYA IKHWAN</th>
                        <th className="py-3.5 px-4 text-right">BIAYA AKHWAT</th>
                        <th className="py-3.5 px-4 text-center">KETERANGAN</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-slate-800">
                      {[
                        { no: 1, name: 'Dana Awal Pendidikan (DAP)', ikhwan: 4250000, akhwat: 4250000, ket: 'Sekali' },
                        { no: 2, name: 'Dana Praktik Komputer', ikhwan: 150000, akhwat: 150000, ket: 'Per Tahun' },
                        { no: 3, name: 'Dana Praktik IPA', ikhwan: 100000, akhwat: 100000, ket: 'Per Tahun' },
                        { no: 4, name: 'Perlengkapan / Seragam (Paket)*', ikhwan: 700000, akhwat: 920000, ket: 'Sekali', highlight: true },
                        { no: 5, name: 'Dana Penyelenggaraan Pendidikan (DPP / SPP)', ikhwan: 425000, akhwat: 425000, ket: 'Per Bulan' },
                        { no: 6, name: 'Tabungan Wajib', ikhwan: 25000, akhwat: 25000, ket: 'Per Bulan' },
                        { no: 7, name: 'MPLS / MOS', ikhwan: 100000, akhwat: 100000, ket: 'Sekali' },
                        { no: 8, name: 'Dana Sosial', ikhwan: 25000, akhwat: 25000, ket: 'Per Tahun' },
                        { no: 9, name: 'Penilaian Akhir Semester (PAS)', ikhwan: 220000, akhwat: 220000, ket: 'Per Tahun' },
                        { no: 10, name: 'Penilaian Akhir Tahun (PAT)', ikhwan: 225000, akhwat: 225000, ket: 'Per Tahun' },
                        { no: 11, name: 'Kegiatan Ekstrakurikuler / AMBAP', ikhwan: 125000, akhwat: 125000, ket: 'Per Tahun' },
                        { no: 12, name: 'Biaya Dauroh (Kegiatan Pesantren)', ikhwan: 120000, akhwat: 120000, ket: 'Per Tahun' },
                        { no: 13, name: 'Biaya Cetak (Raport, Foto, Name Tag, Kalender)', ikhwan: 205000, akhwat: 205000, ket: 'Per Tahun' },
                      ].map((row) => (
                        <tr key={row.no} className={`hover:bg-emerald-50/50 transition-colors ${row.highlight ? 'bg-amber-50/60 font-medium' : ''}`}>
                          <td className="py-3 px-4 text-center font-bold text-slate-500">{row.no}</td>
                          <td className="py-3 px-4 font-semibold text-slate-900">{row.name}</td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-emerald-800">
                            Rp {row.ikhwan.toLocaleString('id-ID')}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-emerald-800">
                            Rp {row.akhwat.toLocaleString('id-ID')}
                          </td>
                          <td className="py-3 px-4 text-center text-slate-600 font-medium">{row.ket}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-emerald-900 text-white font-extrabold text-xs sm:text-sm">
                        <td colSpan={2} className="py-4 px-4 uppercase text-right tracking-wider">
                          TOTAL BIAYA AWAL MASUK (BAM):
                        </td>
                        <td className="py-4 px-4 text-right font-mono text-amber-300 text-base">
                          Rp 6.670.000
                        </td>
                        <td className="py-4 px-4 text-right font-mono text-amber-300 text-base">
                          Rp 6.890.000
                        </td>
                        <td className="py-4 px-4 text-center text-emerald-200 font-normal text-xs">Awal Masuk</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* DETAILS GRID: SERAGAM & TAHAPAN PEMBAYARAN */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* PAKET SERAGAM */}
                <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 space-y-3 shadow-sm">
                  <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2 text-emerald-800">
                    <GraduationCap className="w-5 h-5 text-emerald-600" />
                    <span>*Perlengkapan / Seragam (Paket), Meliputi:</span>
                  </h4>
                  <ul className="space-y-2 text-xs text-slate-700 font-medium">
                    <li className="flex justify-between items-center bg-white p-2.5 rounded-lg border border-slate-200">
                      <span>1. Pakaian Seragam Putih Biru</span>
                      <span className="font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">1 Stel</span>
                    </li>
                    <li className="flex justify-between items-center bg-white p-2.5 rounded-lg border border-slate-200">
                      <span>2. Pakaian Seragam Biru Tosca</span>
                      <span className="font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">1 Stel</span>
                    </li>
                    <li className="flex justify-between items-center bg-white p-2.5 rounded-lg border border-slate-200">
                      <span>3. Pakaian Seragam Pramuka</span>
                      <span className="font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">1 Stel</span>
                    </li>
                    <li className="flex justify-between items-center bg-white p-2.5 rounded-lg border border-slate-200">
                      <span>4. Pakaian Seragam Olahraga</span>
                      <span className="font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">1 Stel</span>
                    </li>
                  </ul>
                </div>

                {/* TAHAPAN PEMBAYARAN */}
                <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 space-y-3 shadow-sm">
                  <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2 text-emerald-800">
                    <Award className="w-5 h-5 text-emerald-600" />
                    <span>*Tahapan Pembayaran BAM:</span>
                  </h4>
                  <div className="space-y-2.5 text-xs">
                    <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl space-y-1">
                      <div className="font-bold text-emerald-950 flex justify-between">
                        <span>Pilihan 1: Langsung Lunas</span>
                        <span className="text-emerald-700">Skema Prioritas</span>
                      </div>
                      <div className="text-slate-600 text-[11px]">
                        Ikhwan: <b>Rp 6.670.000</b> | Akhwat: <b>Rp 6.890.000</b>
                      </div>
                    </div>

                    <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl space-y-1">
                      <div className="font-bold text-amber-950 flex justify-between">
                        <span>Pilihan 2: Tahapan Angsuran</span>
                        <span className="text-amber-800">Skema Angsuran</span>
                      </div>
                      <div className="text-slate-700 text-[11px]">
                        DP Awal: <b>Rp 4.000.000</b> (Ikhwan/Akhwat) saat pendaftaran.<br />
                        Pelunasan Paling Lambat: <b>30 Oktober {schoolInfo.academicYear.split('/')[0]}</b>.
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* KETENTUAN PEMBAYARAN & REKENING BANK */}
              <div className="bg-slate-900 text-white p-6 sm:p-8 rounded-2xl border border-slate-800 space-y-4 shadow-xl">
                <h4 className="font-bold text-amber-400 text-sm sm:text-base flex items-center gap-2 uppercase tracking-wide">
                  <ShieldCheck className="w-5 h-5 text-amber-400" />
                  <span>*Ketentuan Pembayaran Biaya Awal Pendidikan (BAM) {schoolInfo.name}:</span>
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs border-y border-slate-800 py-4">
                  <div className="space-y-1.5">
                    <div className="text-slate-400 font-semibold uppercase text-[10px]">Bank Pembayaran Resmi:</div>
                    <div className="font-bold text-emerald-400 text-sm">{schoolInfo.bankName}</div>
                    <div className="font-mono text-base text-white font-bold">{schoolInfo.bankAccountNumber}</div>
                    <div className="text-slate-300">a.n. {schoolInfo.bankAccountName}</div>
                    <div className="text-[10px] text-slate-400">Kode Bank: <b>451</b></div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-slate-400 font-semibold uppercase text-[10px]">Format Keterangan Setoran:</div>
                    <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800 font-mono text-amber-300 text-[11px]">
                      "BAM PPDB {schoolInfo.academicYear}, a.n. NAMA SISWA"
                    </div>
                    <div className="text-slate-400 text-[10px]">Cashless / Setoran Bank BSI atau Transfer</div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-slate-400 font-semibold uppercase text-[10px]">Konfirmasi WhatsApp Admin:</div>
                    <div className="font-bold text-emerald-400 text-sm flex items-center gap-1.5">
                      <MessageSquare className="w-4 h-4 text-emerald-400" />
                      <span>0858 1499 8782 (Admin SMP)</span>
                    </div>
                    <button
                      onClick={onOpenWhatsApp}
                      className="mt-2 w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg transition-all text-xs cursor-pointer flex items-center justify-center gap-1"
                    >
                      <span>Kirim Bukti via WhatsApp</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 text-[11px] text-slate-300 leading-relaxed pt-1">
                  <p>1. Pembayaran harus memilih salah satu dari 2 pilihan tahapan pembayaran di atas.</p>
                  <p>2. Transfer melalui Bank BSI (3953157480 a.n. Al-Hadiid), Beda Bank (Kode: 451).</p>
                  <p>3. Konfirmasi dengan menunjukkan bukti pembayaran ke Sekolah atau mengirimkan foto/gambar via WhatsApp ke Admin SMP.</p>
                  <p>4. Pendaftar yang mengundurkan diri sebelum 1 Juli, biaya PPDB (selain DAP) dapat dikembalikan.</p>
                  <p>5. Pendaftar yang mengundurkan diri setelah 1 Juli, seluruh keuangan yang sudah dibayarkan tidak dikembalikan.</p>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* JADWAL GELOMBANG SPMB SECTION */}
      {(websiteConfig?.showScheduleSection ?? true) && (
        <section id="jadwal" className="py-16 bg-slate-50 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-3xl mx-auto mb-12">
              <span className="text-xs font-bold text-emerald-600 tracking-wider uppercase bg-emerald-100/60 px-3 py-1 rounded-full border border-emerald-200">
                Agenda Penting
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-3">
                Jadwal Gelombang Pendaftaran
              </h2>
              <p className="text-slate-600 text-sm mt-2">
                Pastikan Anda mendaftar pada gelombang yang tepat sebelum kuota kelas terpenuhi.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
              {testSchedules.map((ts, index) => (
                <div key={ts.id} className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4 relative overflow-hidden">
                  {index === 0 && (
                    <div className="absolute top-0 right-0 bg-emerald-600 text-white text-[10px] font-bold px-3 py-1 rounded-bl-lg uppercase">
                      semoga tercapai
                    </div>
                  )}
                  <div className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <span className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center text-sm">
                      0{index + 1}
                    </span>
                    <span>{ts.waveName}</span>
                  </div>
                  <div className="space-y-2 text-xs text-slate-600">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-800">Tanggal Tes:</span>
                      <span className="font-medium text-emerald-700">{ts.testDate} ({ts.testTime})</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="font-semibold text-slate-800">Lokasi:</span>
                      <span>{ts.location}</span>
                    </div>
                    <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100 text-slate-500 italic">
                      {ts.notes}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* FAQ SECTION */}
      {(websiteConfig?.showFaqSection ?? true) && (
        <section id="faq" className="py-16 bg-white border-b border-slate-200">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-10">
              <span className="text-xs font-bold text-emerald-600 tracking-wider uppercase bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                Pertanyaan Umum
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-3">
                FAQ (Frequently Asked Questions)
              </h2>
            </div>

            <div className="space-y-3">
              {faqs.map((faq, idx) => (
                <div key={idx} className="border border-slate-200 rounded-xl overflow-hidden">
                  <button
                    onClick={() => setActiveFaq(activeFaq === idx ? null : idx)}
                    className="w-full text-left p-4 bg-slate-50 hover:bg-slate-100 font-bold text-sm text-slate-900 flex justify-between items-center transition-colors cursor-pointer"
                  >
                    <span>{faq.q}</span>
                    <span className="text-emerald-600 text-lg font-bold">{activeFaq === idx ? '-' : '+'}</span>
                  </button>
                  {activeFaq === idx && (
                    <div className="p-4 bg-white text-xs text-slate-600 leading-relaxed border-t border-slate-200">
                      {faq.a}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* KONTAK & LOKASI SECTION */}
      <section id="kontak" className="py-16 bg-slate-900 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div className="space-y-6">
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider bg-emerald-950 px-3 py-1 rounded-full border border-emerald-800">
                Lokasi & Layanan
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                Kunjungi Kampus SMP Al-Hadiid Cileungsi
              </h2>
              <p className="text-slate-300 text-sm leading-relaxed">
                Kami siap menyambut kehadiran Bapak/Ibu untuk melihat langsung fasilitas sekolah, berkonsultasi mengenai SPMB, atau melakukan verifikasi pendaftaran.
              </p>

              <div className="space-y-3 text-xs text-slate-300">
                <div className="flex items-start gap-3">
                  <MapPin className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{schoolInfo.address}</span>
                </div>
                <div className="flex items-center gap-3">
                  <Phone className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span>{schoolInfo.phone} / Call Center Sekretariat SPMB</span>
                </div>
                <div className="flex items-center gap-3">
                  <MessageSquare className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span>WA Center: +{schoolInfo.whatsapp}</span>
                </div>
              </div>

              <div className="pt-2">
                <button
                  onClick={onOpenWhatsApp}
                  className="px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl shadow-lg transition-all flex items-center gap-2"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Chat dengan Panitia via WhatsApp</span>
                </button>
              </div>
            </div>

            {/* Simulated Google Maps Frame */}
            <div className="bg-slate-800 p-3 rounded-2xl border border-slate-700 shadow-2xl">
              <div className="w-full h-64 sm:h-80 rounded-xl bg-slate-900 flex flex-col items-center justify-center text-center p-6 space-y-3 border border-slate-800">
                <MapPin className="w-10 h-10 text-emerald-400 animate-bounce" />
                <div className="font-bold text-sm text-white">{schoolInfo.name}</div>
                <div className="text-xs text-slate-400 max-w-xs">{schoolInfo.address}</div>
                <a
                  href={`https://maps.google.com/?q=SMP+Al+Hadiid+Cileungsi`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-emerald-400 text-xs font-semibold rounded-lg border border-slate-700 flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Buka Peta di Google Maps
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* MODAL VIDEO PROFIL */}
      {showVideoModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full p-6 text-white relative shadow-2xl">
            <button
              onClick={() => setShowVideoModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white"
            >
              <X className="w-6 h-6" />
            </button>
            <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
              <Video className="w-5 h-5 text-rose-400" />
              <span>Video Profil {schoolInfo.name}</span>
            </h3>

            <div className="aspect-video bg-black rounded-xl overflow-hidden flex items-center justify-center border border-slate-800 shadow-inner">
              <iframe
                src={getEmbedUrl(schoolInfo.videoProfileUrl || 'https://youtu.be/pBvlONwqC9g?si=e_MDbYLh3-ViQQ6P')}
                title={`Video Profil ${schoolInfo.name}`}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
            <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
              <span>Video Profil & Tur Sekolah SMP Al-Hadiid Cileungsi</span>
              <a
                href={schoolInfo.videoProfileUrl || 'https://youtu.be/pBvlONwqC9g?si=e_MDbYLh3-ViQQ6P'}
                target="_blank"
                rel="noopener noreferrer"
                className="text-rose-400 hover:underline flex items-center gap-1 font-semibold"
              >
                <span>Buka di YouTube</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* MODAL BROSUR DOWNLOAD */}
      {showBrosurModal && (() => {
        const isFromAdmin = hasAdminBrochureImage(schoolInfo);
        const isImage = isImageBrochure(schoolInfo);
        const fileName = schoolInfo.brochureFileName || (isImage
          ? `Brosur_Resmi_SPMB_SMP_AlHadiid_${(schoolInfo.academicYear || '2027_2028').replace('/', '_')}.jpg`
          : `Brosur_Resmi_SPMB_SMP_AlHadiid_${(schoolInfo.academicYear || '2027_2028').replace('/', '_')}.pdf`);

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-lg w-full p-6 text-slate-900 relative shadow-2xl space-y-4 border border-slate-100">
              <button
                onClick={() => {
                  setShowBrosurModal(false);
                  setBrochureStatusMsg(null);
                }}
                className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-700">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Unduh Brosur Resmi SPMB
                  </h3>
                  <p className="text-xs text-emerald-700 font-medium">
                    Tahun Pelajaran {schoolInfo.academicYear} • {schoolInfo.name}
                  </p>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                Pilih format unduhan brosur di bawah ini. Anda dapat mengunduh <strong>format gambar (JPG/PNG)</strong> langsung dari berkas yang diunggah oleh panitia admin sekolah atau <strong>format dokumen PDF</strong> resmi.
              </p>

              {/* Status Banner Brosur Gambar Admin */}
              {isFromAdmin ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Brosur Gambar Resmi dari Admin</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-200/80 text-emerald-900 text-[10px] font-extrabold uppercase tracking-wider">
                      Aktif & Terverifikasi
                    </span>
                  </div>

                  {schoolInfo.brochureUrl && (
                    <div
                      onClick={() => {
                        setShowBrosurModal(false);
                        setShowImagePreviewModal(true);
                      }}
                      className="rounded-xl overflow-hidden border border-emerald-200 bg-white aspect-[16/9] max-h-40 relative group cursor-pointer shadow-xs"
                    >
                      <img
                        src={schoolInfo.brochureUrl}
                        alt="Brosur Gambar dari Admin"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white text-xs font-bold gap-1.5">
                        <Eye className="w-4 h-4" />
                        <span>Klik untuk Memperbesar</span>
                      </div>
                    </div>
                  )}

                  <div className="text-[11px] text-emerald-800 flex justify-between font-medium">
                    <span>Berkas: <strong className="font-mono">{fileName}</strong></span>
                    {schoolInfo.brochureFileSize && <span>Ukuran: {schoolInfo.brochureFileSize}</span>}
                  </div>
                </div>
              ) : (
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Brosur resmi sekolah siap diunduh dalam format Gambar atau PDF.</span>
                </div>
              )}

              {brochureStatusMsg && (
                <div className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                  brochureStatusMsg.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : brochureStatusMsg.type === 'error'
                    ? 'bg-rose-50 text-rose-800 border border-rose-200'
                    : 'bg-blue-50 text-blue-800 border border-blue-200'
                }`}>
                  {brochureStatusMsg.type === 'info' && <Loader2 className="w-4 h-4 animate-spin shrink-0 text-blue-600" />}
                  {brochureStatusMsg.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />}
                  {brochureStatusMsg.type === 'error' && <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />}
                  <span className="font-medium">{brochureStatusMsg.text}</span>
                </div>
              )}

              {/* DUA TOMBOL FITUR UNDUH: GAMBAR & PDF */}
              <div className="space-y-2 pt-1">
                {/* Tombol 1: Download Gambar (Berasal dari Brosur Gambar Admin) */}
                <button
                  type="button"
                  onClick={handleDownloadBrochureImage}
                  disabled={isDownloadingBrochure}
                  className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60 group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-white/20 rounded-lg group-hover:scale-105 transition-transform">
                      <ImageIcon className="w-4 h-4 text-white" />
                    </div>
                    <div className="text-left">
                      <div className="text-sm font-extrabold flex items-center gap-1.5">
                        <span>Download Brosur (Gambar)</span>
                        {isFromAdmin && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-800/80 text-[10px] font-semibold text-emerald-100">
                            Gambar Admin
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-emerald-100 font-normal">
                        {isFromAdmin ? 'Brosur gambar resmi yang diupload oleh panitia admin' : 'Format gambar digital resolusi tinggi (.jpg)'}
                      </div>
                    </div>
                  </div>
                  {isDownloadingBrochure && downloadingType === 'image' ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 shrink-0 group-hover:translate-y-0.5 transition-transform" />
                  )}
                </button>

                {/* Tombol 2: Download Brosur Dokumen PDF */}
                <button
                  type="button"
                  onClick={handleDownloadBrochurePdf}
                  disabled={isDownloadingBrochure}
                  className="w-full py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl border border-slate-200 transition-all flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60 group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-slate-200/80 rounded-lg text-slate-700">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="text-left">
                      <div className="text-xs font-bold text-slate-900">
                        Download Brosur (PDF)
                      </div>
                      <div className="text-[11px] text-slate-500 font-normal">
                        Dokumen resmi 2 halaman (lengkap dengan SK & rincian BAM)
                      </div>
                    </div>
                  </div>
                  {isDownloadingBrochure && downloadingType === 'pdf' ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0 text-slate-600" />
                  ) : (
                    <Download className="w-4 h-4 shrink-0 text-slate-600 group-hover:translate-y-0.5 transition-transform" />
                  )}
                </button>
              </div>

              {/* Tombol Pratinjau */}
              <div className="pt-1 flex items-center justify-end">
                <button
                  type="button"
                  onClick={handlePreviewBrochure}
                  disabled={isDownloadingBrochure}
                  className="text-xs text-slate-600 hover:text-emerald-700 font-semibold flex items-center gap-1.5 transition-colors cursor-pointer py-1 px-2 rounded-lg hover:bg-slate-100"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Pratinjau Brosur Layar Penuh</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL PRATINJAU GAMBAR KHUSUS UNTUK CALON MURID */}
      {showImagePreviewModal && schoolInfo.brochureUrl && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-5xl w-full h-[90vh] flex flex-col overflow-hidden shadow-2xl text-white">
            <div className="p-4 sm:px-6 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white truncate max-w-[280px] sm:max-w-md">
                    {schoolInfo.brochureFileName || 'Brosur Resmi SPMB (Gambar)'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Brosur Gambar Resmi Diupload oleh Admin • SMPS Al-Hadiid Cileungsi
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadBrochureImage}
                  disabled={isDownloadingBrochure}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isDownloadingBrochure && downloadingType === 'image' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>Download Gambar (Admin)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowImagePreviewModal(false)}
                  className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                  title="Tutup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-950 relative overflow-auto flex items-center justify-center p-4">
              <img
                src={schoolInfo.brochureUrl}
                alt="Brosur Resmi SPMB SMP Al-Hadiid"
                className="max-w-full max-h-[75vh] object-contain rounded-xl shadow-2xl"
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL PENGATURAN LANDING PAGE & TAMPILAN WEBSITE */}
      {showWebsiteSettingsModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 text-slate-900 relative shadow-2xl my-8 max-h-[90vh] overflow-y-auto space-y-6">
            <button
              onClick={() => setShowWebsiteSettingsModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>

            <div className="flex items-center gap-3 border-b pb-4">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center font-bold">
                <Palette className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Pengaturan Tampilan & Teks Landing Page</h3>
                <p className="text-xs text-slate-500">Ubah teks hero, running banner, dan seksi tampilan website secara instan</p>
              </div>
            </div>

            <form onSubmit={handleSaveQuickSettings} className="space-y-5">
              {/* Card 1: Banner & Text Utama */}
              <div className="space-y-3 p-4 bg-slate-50 rounded-xl border border-slate-200">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Globe className="w-4 h-4 text-rose-600" /> Teks Utama Banner Hero
                </h4>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Judul Utama Hero Banner
                  </label>
                  <input
                    type="text"
                    required
                    value={quickSettingsForm.heroTitle || ''}
                    onChange={(e) => setQuickSettingsForm((prev) => ({ ...prev, heroTitle: e.target.value }))}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900"
                    placeholder="Penerimaan Murid Baru (SPMB)"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sub-Judul / Tagline Hero Banner
                  </label>
                  <textarea
                    rows={2}
                    value={quickSettingsForm.heroSubtitle || ''}
                    onChange={(e) => setQuickSettingsForm((prev) => ({ ...prev, heroSubtitle: e.target.value }))}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-800"
                    placeholder="Bersunnah---Berprestasi---Berkualitas"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Teks Badge Pengumuman Hero
                  </label>
                  <input
                    type="text"
                    value={quickSettingsForm.heroBadgeText || ''}
                    onChange={(e) => setQuickSettingsForm((prev) => ({ ...prev, heroBadgeText: e.target.value }))}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-800"
                    placeholder="Pendaftaran TP 2027/2028 Telah Dibuka"
                  />
                </div>
              </div>

              {/* Card 2: Running Text Banner */}
              <div className="space-y-3 p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Bell className="w-4 h-4 text-emerald-600" /> Tampilkan Running Text Banner
                  </label>
                  <input
                    type="checkbox"
                    checked={quickSettingsForm.showAnnouncementBanner ?? true}
                    onChange={(e) => setQuickSettingsForm((prev) => ({ ...prev, showAnnouncementBanner: e.target.checked }))}
                    className="w-5 h-5 text-emerald-600 rounded cursor-pointer"
                  />
                </div>

                {quickSettingsForm.showAnnouncementBanner && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Isi Pesan Running Text (Berjalan)
                    </label>
                    <input
                      type="text"
                      value={quickSettingsForm.announcementBannerText || ''}
                      onChange={(e) => setQuickSettingsForm((prev) => ({ ...prev, announcementBannerText: e.target.value }))}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-rose-700"
                      placeholder="🔥 SPMB SMP Al-Hadiid Cileungsi segera dibuka"
                    />
                  </div>
                )}
              </div>

              {/* Card 3: Visibilitas Seksi */}
              <div className="space-y-3 p-4 bg-slate-50 rounded-xl border border-slate-200">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-blue-600" /> Visibilitas Seksi Halaman Depan
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {[
                    { key: 'showVideoSection', label: 'Seksi Video Profil' },
                    { key: 'showBrochureSection', label: 'Seksi Brosur SPMB' },
                    { key: 'showQuotaSection', label: 'Seksi Statistik Kuota' },
                    { key: 'showCostSection', label: 'Seksi Biaya Pendidikan' },
                    { key: 'showScheduleSection', label: 'Seksi Jadwal Gelombang Tes' },
                    { key: 'showFaqSection', label: 'Seksi FAQ' },
                  ].map((sec) => (
                    <label key={sec.key} className="flex items-center gap-2 p-2 rounded-lg bg-white border border-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={(quickSettingsForm as any)[sec.key] ?? true}
                        onChange={(e) => setQuickSettingsForm((prev) => ({ ...prev, [sec.key]: e.target.checked }))}
                        className="w-4 h-4 text-emerald-600 rounded"
                      />
                      <span className="font-semibold text-slate-800">{sec.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowWebsiteSettingsModal(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Simpan & Terapkan Ke Landing Page</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Kontak WhatsApp (Pojok Kanan Bawah Landing Page - Ikon Saja) */}
      {(() => {
        const rawWa = (schoolInfo?.whatsapp || '6285814998782').replace(/[^0-9]/g, '');
        const normalizedWa = rawWa.startsWith('0') ? `62${rawWa.slice(1)}` : rawWa;
        const waHref = `https://wa.me/${normalizedWa}?text=${encodeURIComponent("Assalamu'alaikum Panitia SPMB SMP Al-Hadiid Cileungsi, saya ingin bertanya mengenai pendaftaran.")}`;
        const displayWa = normalizedWa.startsWith('62')
          ? `0${normalizedWa.slice(2)}`
          : normalizedWa;

        return (
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            title={`WhatsApp Panitia SPMB (${displayWa})`}
            aria-label={`Hubungi WhatsApp Panitia SPMB (${displayWa})`}
            className="fixed bottom-5 right-5 sm:bottom-6 sm:right-6 z-40 group flex items-center justify-center w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white shadow-[0_12px_30px_-6px_rgba(16,185,129,0.65)] ring-4 ring-white/15 hover:ring-emerald-300/40 transition-all duration-200 hover:-translate-y-0.5 active:scale-95"
          >
            <span className="absolute top-0.5 right-0.5 w-3 h-3 rounded-full bg-emerald-300 animate-ping opacity-80" />
            <span className="absolute top-0.5 right-0.5 w-3 h-3 rounded-full bg-emerald-200 ring-2 ring-emerald-600" />
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="w-7 h-7 text-white transition-transform duration-200 group-hover:scale-105"
              aria-hidden="true"
            >
              <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.438 1.344-2 1.438-.531.078-1.203.109-1.938-.125-.453-.141-1.031-.344-1.781-.656-3.125-1.344-5.156-4.5-5.313-4.703-.156-.219-1.266-1.688-1.266-3.219s.797-2.281 1.078-2.594c.281-.313.625-.391.828-.391.203 0 .422.016.609.016.203 0 .469-.078.734.563.266.656.922 2.25 1 2.406.078.156.125.344.016.563-.109.219-.156.344-.313.531-.156.188-.328.422-.469.563-.156.156-.313.328-.141.625.172.313.781 1.281 1.672 2.078 1.156 1.031 2.125 1.344 2.438 1.5.313.156.5.125.688-.078.188-.219.797-.922 1.016-1.234.219-.313.422-.266.703-.156.281.109 1.813.859 2.125 1.016.313.156.516.234.594.359.078.125.078.734-.172 1.438z" />
            </svg>
          </a>
        );
      })()}
    </div>
  );
};
