// =====================================================================
// src/components/payment/AdminBamPaymentSection.tsx
// Modul Pengelolaan & Pembayaran Biaya Awal Masuk (BAM)
// SPMB SMPS Al-Hadiid Cileungsi
//
// FITUR LENGKAP:
// A. Audit & Single Source of Truth Supabase
// B. Nominal BAM Ikhwan & Akhwat Terpisah Ketat
// C. Struktur Data BAM (id, gender, nama_item, nominal, urutan, aktif)
// D. Alur Upload File -> Preview -> Validasi -> Tombol [SIMPAN DATA BAM]
// E. Validasi Ketat Sebelum Simpan (Deteksi Baris & Kolom Bermasalah)
// F. Tab Pengelolaan BAM Terpisah: IKHWAN & AKHWAT
// G. Modal Edit Item BAM -> Update ke Supabase
// H. Supabase SSOT
// I. Tabel Rincian Pembayaran BAM Calon Murid
// J. Perhitungan BAM: Total - Bayar = Tunggakan (BELUM BAYAR / SEBAGIAN / LUNAS)
// K. Filter Calon Murid (Nama, No Reg, Gender, Status, Reset Filter)
// L. Modal Rincian Pembayaran per Calon Murid (Data + Tabel Rincian)
// S. Cetak Surat Keterangan Tunggakan BAM
// =====================================================================

import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  StudentData,
  BamPaymentRecord,
  BamInstallmentType,
  SchoolInfo,
  BamItem,
  BamGender,
  CostBreakdown,
  BamDiscountConfig,
} from '../../types';
import {
  getStoredBamPayments,
  saveBamPayments,
  getStoredSchoolInfo,
  saveSchoolInfo,
} from '../../utils/storage';
import { PaymentRepository } from '../../repositories/PaymentRepository';
import { BamInstallmentHistoryPanel } from './BamInstallmentHistoryPanel';
import { AdminBamInstallmentRecapTable } from './AdminBamInstallmentRecapTable';
import { BamDiscountModal } from './BamDiscountModal';
import { EditBamPaymentModal, EditBamPaymentPayload } from './EditBamPaymentModal';
import {
  BAM_DISCOUNT_STORAGE_KEY,
  BAM_DISCOUNT_UPDATED_EVENT,
  computeNetBamTotal,
  fetchBamDiscountsFromSupabase,
  getBamDiscountLabel,
  getStoredBamDiscounts,
  getStudentBamDiscount,
  saveStudentBamDiscount,
} from '../../utils/bamDiscount';
import {
  BAM_CONFIG,
  DEFAULT_BAM_ITEMS_IKHWAN,
  DEFAULT_BAM_ITEMS_AKHWAT,
  getLoadedBamItems,
  setLoadedBamItems,
  calculateTotalFromItems,
  fetchAndCacheBamItems,
  getTotalBamCost,
  calculateBamRemaining,
  getBamPaymentStatus,
  normalizeBamGender,
  getStudentCategory,
} from '../../utils/bamPricing';
import {
  fetchBamItemsFromSupabase,
  saveBamItemsToSupabase,
  deleteBamItemFromSupabase,
  fetchBamPaymentsFromSupabase,
} from '../../utils/supabaseClient';
import {
  FileText, Plus, Search, Filter, CheckCircle2,
  Calendar, DollarSign, Calculator, Trash2, Database, Pencil,
  Upload, Download, Save, AlertCircle, Info, Eye, Layers, ShieldCheck,
  Image as ImageIcon, ZoomIn, RefreshCw, Check, RotateCcw,
  AlertTriangle, FileSpreadsheet, X, UserCheck, User, CreditCard, Tag
} from 'lucide-react';
import { PaymentProofModal, ProofModalData } from './PaymentProofModal';
import { PaymentProofThumbnail } from './PaymentProofThumbnail';
import { getStoredPaymentProofs } from '../../utils/paymentProofStorage';
import {
  generatePaymentReceiptPDF,
  generateReportPDF,
  generateSuratTunggakanBamPDF,
} from '../../utils/pdfGenerator';
import { exportToExcel } from '../../utils/excelExporter';

interface AdminBamPaymentSectionProps {
  students: StudentData[];
  onUpdateStudents: (updated: StudentData[]) => void;
  schoolInfo?: SchoolInfo;
  onUpdateSchoolInfo?: (updated: SchoolInfo) => void;
  costBreakdowns?: CostBreakdown[];
  onUpdateCostBreakdowns?: (updated: CostBreakdown[]) => void;
}

export const AdminBamPaymentSection: React.FC<AdminBamPaymentSectionProps> = ({
  students,
  onUpdateStudents,
  schoolInfo: propSchoolInfo,
  onUpdateSchoolInfo,
}) => {
  const effectiveSchoolInfo = propSchoolInfo || getStoredSchoolInfo();

  // -------------------------------------------------------------------
  // MAIN NAVIGATION TABS:
  // 1. 'payments'     (Tabel Pembayaran & Rincian Calon Murid)
  // 2. 'verification' (Antrean Verifikasi Pembayaran BAM Ketat)
  // 3. 'items'        (Kelola Item BAM Terpisah IKHWAN / AKHWAT)
  // 4. 'upload'       (Upload & Validasi Data BAM Baru)
  // 5. 'installments' (Rekap Riwayat Angsuran/Cicilan BAM per Calon Murid)
  // -------------------------------------------------------------------
  const [activeTopTab, setActiveTopTab] = useState<'payments' | 'verification' | 'items' | 'upload' | 'installments'>('payments');

  // -------------------------------------------------------------------
  // 1. STATE ITEM BAM (IKHWAN & AKHWAT) DARI SUPABASE
  // -------------------------------------------------------------------
  const [activeGenderTab, setActiveGenderTab] = useState<BamGender>('ikhwan');
  const [ikhwanItems, setIkhwanItems] = useState<BamItem[]>(() => getLoadedBamItems('ikhwan'));
  const [akhwatItems, setAkhwatItems] = useState<BamItem[]>(() => getLoadedBamItems('akhwat'));
  const [isLoadingBamItems, setIsLoadingBamItems] = useState(false);
  const [isSavingToSupabase, setIsSavingToSupabase] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [bamDiscounts, setBamDiscounts] = useState<Record<string, BamDiscountConfig>>(() =>
    getStoredBamDiscounts()
  );
  const [discountTargetStudent, setDiscountTargetStudent] = useState<StudentBamSummary | null>(null);
  const [editPaymentTarget, setEditPaymentTarget] = useState<{
    summary: StudentBamSummary;
    recordId?: string | null;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchBamDiscountsFromSupabase().then((remote) => {
      if (!cancelled && remote) {
        setBamDiscounts(remote);
      }
    });

    const handleUpdated = () => setBamDiscounts(getStoredBamDiscounts());
    const handleStorage = (e: StorageEvent) => {
      if (e.key === BAM_DISCOUNT_STORAGE_KEY) {
        setBamDiscounts(getStoredBamDiscounts());
      }
    };
    window.addEventListener(BAM_DISCOUNT_UPDATED_EVENT, handleUpdated);
    window.addEventListener('storage', handleStorage);
    return () => {
      cancelled = true;
      window.removeEventListener(BAM_DISCOUNT_UPDATED_EVENT, handleUpdated);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // Load items from Supabase on mount
  const reloadBamItemsFromSupabase = async () => {
    setIsLoadingBamItems(true);
    try {
      const res = await fetchBamItemsFromSupabase();
      if (res.ikhwan && res.ikhwan.length > 0) {
        setIkhwanItems(res.ikhwan);
        setLoadedBamItems('ikhwan', res.ikhwan);
      } else {
        // Fallback default
        setIkhwanItems(DEFAULT_BAM_ITEMS_IKHWAN);
        setLoadedBamItems('ikhwan', DEFAULT_BAM_ITEMS_IKHWAN);
      }

      if (res.akhwat && res.akhwat.length > 0) {
        setAkhwatItems(res.akhwat);
        setLoadedBamItems('akhwat', res.akhwat);
      } else {
        setAkhwatItems(DEFAULT_BAM_ITEMS_AKHWAT);
        setLoadedBamItems('akhwat', DEFAULT_BAM_ITEMS_AKHWAT);
      }
    } catch (e) {
      console.warn('Gagal memuat item BAM dari Supabase:', e);
    } finally {
      setIsLoadingBamItems(false);
    }
  };

  useEffect(() => {
    reloadBamItemsFromSupabase();
  }, []);

  // -------------------------------------------------------------------
  // 2. STATE MODAL EDIT / TAMBAH ITEM BAM
  // -------------------------------------------------------------------
  const [editingItem, setEditingItem] = useState<{
    id?: string;
    gender: BamGender;
    nama_item: string;
    nominal: number;
    urutan: number;
    aktif: boolean;
    keterangan?: string;
  } | null>(null);

  const handleOpenEditItem = (item: BamItem) => {
    setEditingItem({ ...item });
  };

  const handleOpenAddItem = (gender: BamGender) => {
    const list = gender === 'ikhwan' ? ikhwanItems : akhwatItems;
    setEditingItem({
      gender,
      nama_item: '',
      nominal: 0,
      urutan: list.length + 1,
      aktif: true,
      keterangan: '',
    });
  };

  const handleSaveEditedItem = async () => {
    if (!editingItem) return;
    if (!editingItem.nama_item.trim()) {
      alert('Nama item BAM tidak boleh kosong.');
      return;
    }
    if (editingItem.nominal < 0 || isNaN(editingItem.nominal)) {
      alert('Nominal BAM harus berupa angka lebih besar atau sama dengan 0.');
      return;
    }

    const gender = editingItem.gender;
    const currentList = gender === 'ikhwan' ? [...ikhwanItems] : [...akhwatItems];

    let updatedList: BamItem[];
    if (editingItem.id) {
      // Update existing item
      updatedList = currentList.map(it => (it.id === editingItem.id ? { ...it, ...editingItem } : it));
    } else {
      // Add new item
      const newItem: BamItem = {
        id: `bam_${gender}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        gender,
        nama_item: editingItem.nama_item.trim(),
        nominal: Number(editingItem.nominal),
        urutan: Number(editingItem.urutan),
        aktif: editingItem.aktif,
        keterangan: editingItem.keterangan?.trim() || undefined,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      updatedList = [...currentList, newItem];
    }

    // Urutkan berdasarkan urutan
    updatedList.sort((a, b) => (a.urutan || 0) - (b.urutan || 0));

    // Update state & cache
    if (gender === 'ikhwan') {
      setIkhwanItems(updatedList);
      setLoadedBamItems('ikhwan', updatedList);
    } else {
      setAkhwatItems(updatedList);
      setLoadedBamItems('akhwat', updatedList);
    }

    setEditingItem(null);

    // Langsung simpan ke Supabase agar tersimpan permanen
    setIsSavingToSupabase(true);
    const saveRes = await saveBamItemsToSupabase(gender, updatedList);
    setIsSavingToSupabase(false);

    if (saveRes.success) {
      setSaveSuccessMessage(`Item BAM ${gender.toUpperCase()} berhasil disimpan permanen ke Supabase.`);
      setTimeout(() => setSaveSuccessMessage(null), 4000);
    } else {
      alert(`Gagal menyimpan ke Supabase: ${saveRes.error}`);
    }
  };

  const handleDeleteItem = async (id: string, gender: BamGender) => {
    if (!window.confirm('Apakah Anda yakin ingin menghapus item BAM ini? Perubahan akan disimpan ke Supabase.')) {
      return;
    }

    const currentList = gender === 'ikhwan' ? [...ikhwanItems] : [...akhwatItems];
    const updatedList = currentList.filter(it => it.id !== id);

    if (gender === 'ikhwan') {
      setIkhwanItems(updatedList);
      setLoadedBamItems('ikhwan', updatedList);
    } else {
      setAkhwatItems(updatedList);
      setLoadedBamItems('akhwat', updatedList);
    }

    setIsSavingToSupabase(true);
    await deleteBamItemFromSupabase(id, gender);
    await saveBamItemsToSupabase(gender, updatedList);
    setIsSavingToSupabase(false);

    setSaveSuccessMessage(`Item BAM ${gender.toUpperCase()} berhasil dihapus dari Supabase.`);
    setTimeout(() => setSaveSuccessMessage(null), 4000);
  };

  // Simpan seluruh data item aktif ke Supabase secara eksplisit
  const handleSaveAllItemsToSupabase = async (gender: BamGender) => {
    setIsSavingToSupabase(true);
    const list = gender === 'ikhwan' ? ikhwanItems : akhwatItems;
    const res = await saveBamItemsToSupabase(gender, list);
    setIsSavingToSupabase(false);

    if (res.success) {
      setSaveSuccessMessage(`Seluruh Data BAM ${gender.toUpperCase()} berhasil disimpan permanen ke Supabase.`);
      setTimeout(() => setSaveSuccessMessage(null), 5000);
    } else {
      alert(`Gagal menyimpan: ${res.error}`);
    }
  };

  // -------------------------------------------------------------------
  // 3. UPLOAD & VALIDASI DATA BAM (SECTION D & E)
  // -------------------------------------------------------------------
  interface ParsedBamRow {
    rowNumber: number;
    gender: BamGender;
    nama_item: string;
    nominal: number;
    urutan: number;
    keterangan?: string;
  }

  interface ValidationError {
    rowNumber: number;
    column: string;
    message: string;
  }

  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [previewParsedRows, setPreviewParsedRows] = useState<ParsedBamRow[]>([]);
  const [validationErrors, setValidationErrors] = useState<ValidationError[]>([]);
  const [isProcessingUpload, setIsProcessingUpload] = useState<boolean>(false);
  const [uploadSuccessAlert, setUploadSuccessAlert] = useState<string | null>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadedFileName(file.name);
    setUploadSuccessAlert(null);
    setIsProcessingUpload(true);
    setValidationErrors([]);
    setPreviewParsedRows([]);

    const reader = new FileReader();

    reader.onload = evt => {
      try {
        const data = evt.target?.result;
        let rows: any[] = [];

        if (file.name.endsWith('.json')) {
          const parsedJson = JSON.parse(data as string);
          rows = Array.isArray(parsedJson) ? parsedJson : parsedJson.items || [];
        } else {
          // XLSX / CSV
          const workbook = XLSX.read(data, { type: 'binary' });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          rows = XLSX.utils.sheet_to_json(worksheet, { defval: '' });
        }

        // Parse and validate rows
        const parsed: ParsedBamRow[] = [];
        const errors: ValidationError[] = [];
        const seenItems = new Set<string>();

        if (rows.length === 0) {
          errors.push({
            rowNumber: 1,
            column: 'File',
            message: 'File tidak memuat data atau lembar kerja kosong.',
          });
        }

        rows.forEach((row, idx) => {
          const rowNum = idx + 2; // Menganggap baris 1 adalah header kolom

          // 1. Ekstraksi Gender
          const rawGender = String(row.gender || row.Gender || row.kategori || row.Kategori || '').toLowerCase().trim();
          let gender: BamGender | null = null;
          if (rawGender.includes('ikhwan') || rawGender.includes('laki') || rawGender === 'l') {
            gender = 'ikhwan';
          } else if (rawGender.includes('akhwat') || rawGender.includes('perempuan') || rawGender === 'p') {
            gender = 'akhwat';
          }

          if (!gender) {
            errors.push({
              rowNumber: rowNum,
              column: 'gender / kategori',
              message: `Nilai gender "${rawGender || '(kosong)'}" tidak valid. Harus diisi 'ikhwan' atau 'akhwat'.`,
            });
          }

          // 2. Ekstraksi Nama Item
          const namaItem = String(row.nama_item || row.nama || row.item || row.Item || row.komponen || '').trim();
          if (!namaItem) {
            errors.push({
              rowNumber: rowNum,
              column: 'nama_item',
              message: 'Nama item BAM kosong atau tidak ditemukan.',
            });
          }

          // 3. Ekstraksi Nominal
          const rawNominal = row.nominal ?? row.Nominal ?? row.biaya ?? row.Biaya ?? row.jumlah ?? row.Jumlah;
          const cleanNominalStr = String(rawNominal).replace(/[^0-9.-]+/g, '');
          const nominal = Number(cleanNominalStr);

          if (rawNominal === undefined || rawNominal === null || rawNominal === '' || isNaN(nominal)) {
            errors.push({
              rowNumber: rowNum,
              column: 'nominal',
              message: `Nominal "${rawNominal}" bukan angka yang valid.`,
            });
          } else if (nominal < 0) {
            errors.push({
              rowNumber: rowNum,
              column: 'nominal',
              message: `Nominal tidak boleh negatif (${nominal}).`,
            });
          }

          // 4. Deteksi Duplikasi
          if (gender && namaItem) {
            const key = `${gender}_${namaItem.toLowerCase()}`;
            if (seenItems.has(key)) {
              errors.push({
                rowNumber: rowNum,
                column: 'nama_item',
                message: `Duplikasi item tidak diperbolehkan: "${namaItem}" untuk gender ${gender}.`,
              });
            } else {
              seenItems.add(key);
            }
          }

          // Urutan
          const urutan = Number(row.urutan || row.Urutan || row.no || row.No || idx + 1) || idx + 1;
          const keterangan = String(row.keterangan || row.Keterangan || row.notes || row.Notes || '').trim();

          if (gender) {
            parsed.push({
              rowNumber: rowNum,
              gender,
              nama_item: namaItem,
              nominal: isNaN(nominal) ? 0 : nominal,
              urutan,
              keterangan: keterangan || undefined,
            });
          }
        });

        setValidationErrors(errors);
        setPreviewParsedRows(parsed);
      } catch (err: any) {
        setValidationErrors([
          {
            rowNumber: 1,
            column: 'Format File',
            message: `Gagal membaca file: ${err.message || 'Format tidak didukung.'}`,
          },
        ]);
      } finally {
        setIsProcessingUpload(false);
      }
    };

    if (file.name.endsWith('.json')) {
      reader.readAsText(file);
    } else {
      reader.readAsBinaryString(file);
    }
  };

  // TOMBOL EKSPLISIT: "SIMPAN DATA BAM" (SECTION D)
  const handleSaveUploadedDataBam = async () => {
    if (validationErrors.length > 0) {
      alert('Data BAM belum dapat disimpan. Mohon periksa baris dan kolom yang bermasalah terlebih dahulu.');
      return;
    }

    if (previewParsedRows.length === 0) {
      alert('Tidak ada data BAM yang dapat disimpan. Silakan unggah file terlebih dahulu.');
      return;
    }

    setIsSavingToSupabase(true);

    try {
      // Pisahkan baris sesuai gender
      const newIkhwanRows = previewParsedRows.filter(r => r.gender === 'ikhwan');
      const newAkhwatRows = previewParsedRows.filter(r => r.gender === 'akhwat');

      let updatedIkhwanList = [...ikhwanItems];
      let updatedAkhwatList = [...akhwatItems];

      if (newIkhwanRows.length > 0) {
        updatedIkhwanList = newIkhwanRows.map((r, i) => ({
          id: `bam_ikhwan_${Date.now()}_${i + 1}`,
          gender: 'ikhwan' as const,
          nama_item: r.nama_item,
          nominal: r.nominal,
          urutan: r.urutan,
          aktif: true,
          keterangan: r.keterangan,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }));
        setIkhwanItems(updatedIkhwanList);
        setLoadedBamItems('ikhwan', updatedIkhwanList);
        await saveBamItemsToSupabase('ikhwan', updatedIkhwanList);
      }

      if (newAkhwatRows.length > 0) {
        updatedAkhwatList = newAkhwatRows.map((r, i) => ({
          id: `bam_akhwat_${Date.now()}_${i + 1}`,
          gender: 'akhwat' as const,
          nama_item: r.nama_item,
          nominal: r.nominal,
          urutan: r.urutan,
          aktif: true,
          keterangan: r.keterangan,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }));
        setAkhwatItems(updatedAkhwatList);
        setLoadedBamItems('akhwat', updatedAkhwatList);
        await saveBamItemsToSupabase('akhwat', updatedAkhwatList);
      }

      setUploadSuccessAlert(
        `✓ Berhasil! Sebanyak ${previewParsedRows.length} item BAM (${newIkhwanRows.length} Ikhwan, ${newAkhwatRows.length} Akhwat) telah disimpan secara permanen ke Supabase.`
      );
      setPreviewParsedRows([]);
      setUploadedFileName('');
    } catch (err: any) {
      alert(`Terjadi kesalahan saat menyimpan data BAM: ${err.message}`);
    } finally {
      setIsSavingToSupabase(false);
    }
  };

  // Download Sample Template
  const handleDownloadTemplate = () => {
    const templateData = [
      {
        kategori: 'ikhwan',
        nama_item: 'Dana Pengembangan Sarana & Prasarana',
        nominal: 4500000,
        urutan: 1,
        keterangan: 'Fasilitas multimedia & sarpras digital',
      },
      {
        kategori: 'ikhwan',
        nama_item: 'Paket Seragam Lengkap Ikhwan (5 Stel)',
        nominal: 1500000,
        urutan: 2,
        keterangan: 'Putih Biru, Pramuka, Batik, Olahraga, Muslim',
      },
      {
        kategori: 'akhwat',
        nama_item: 'Dana Pengembangan Sarana & Prasarana',
        nominal: 4500000,
        urutan: 1,
        keterangan: 'Fasilitas multimedia & sarpras digital',
      },
      {
        kategori: 'akhwat',
        nama_item: 'Paket Seragam Lengkap Akhwat + Jilbab Syar\'i (5 Stel)',
        nominal: 1720000,
        urutan: 2,
        keterangan: 'Putih Biru + Jilbab, Pramuka, Batik, Olahraga, Gamis',
      },
    ];

    exportToExcel(
      templateData,
      'Template_Data_BAM_SMP_AlHadiid',
      'Template BAM',
      {
        title: 'TEMPLATE IMPORT DATA BIAYA AWAL MASUK (BAM)',
        schoolName: effectiveSchoolInfo.name || 'SMPS AL-HADIID CILEUNGSI',
        academicYear: effectiveSchoolInfo.academicYear,
        printDate: new Date().toLocaleDateString('id-ID'),
      }
    );
  };

  // -------------------------------------------------------------------
  // 4. DATA PEMBAYARAN BAM DARI SELURUH CALON MURID (SECTION I, J, K, L)
  // -------------------------------------------------------------------
  const [bamPayments, setBamPayments] = useState<BamPaymentRecord[]>(() => getStoredBamPayments());
  const [activeProofData, setActiveProofData] = useState<ProofModalData | null>(null);

  // Sync payments from Supabase
  useEffect(() => {
    PaymentRepository.list('bam').then(({ data }) => {
      if (data && data.length > 0) {
        const mapped: BamPaymentRecord[] = data.map(p => ({
          id: p.id,
          transactionNumber: p.receiptNumber || `TRX-BAM-${p.id.slice(0, 8)}`,
          receiptNumber: p.receiptNumber,
          receiptIssuedAt: p.receiptIssuedAt,
          registrationNumber: p.registrationNumber || 'SPMB',
          studentId: p.studentId,
          studentName: p.studentName || 'Calon Murid',
          gender: p.gender === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
          paymentDate: p.paymentDate || new Date().toISOString().split('T')[0],
          createdAt: p.createdAt,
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
        setBamPayments(mapped);
        saveBamPayments(mapped);
      } else {
        fetchBamPaymentsFromSupabase().then(cloud => {
          if (cloud && cloud.length > 0) {
            setBamPayments(cloud);
            saveBamPayments(cloud);
          }
        });
      }
    }).catch(e => console.warn('Load bam payments error:', e));
  }, [students]);

  // Combined Rows of BAM for each Student
  interface StudentBamSummary {
    student: StudentData;
    registrationNumber: string;
    fullName: string;
    gender: 'Laki-laki' | 'Perempuan';
    rawGender: BamGender;
    grossBam: number;
    discount: BamDiscountConfig | null;
    discountAmount: number;
    totalBam: number;
    amountPaid: number;
    remaining: number;
    status: 'Belum Bayar' | 'Diangsur' | 'Lunas';
    latestPaymentDate?: string;
    paymentMethod?: string;
    proofUrl?: string;
    notes?: string;
    matchingPayments: BamPaymentRecord[];
    hasPendingVerification: boolean;
    pendingAmount: number;
    pendingProofUrl?: string;
    pendingPayments: BamPaymentRecord[];
    verifiedPayments: BamPaymentRecord[];
    allPayments: BamPaymentRecord[];
  }

  const studentBamSummaries: StudentBamSummary[] = useMemo(() => {
    return students.map(st => {
      const rawGender = normalizeBamGender(st);
      const genderDisplay = rawGender === 'akhwat' ? 'Perempuan' : 'Laki-laki';

      // Total BAM awal dihitung secara dinamis dari item BAM aktif Supabase sesuai gender calon murid
      const grossBam = getTotalBamCost(st);
      // Terapkan potongan/diskon BAM jika ada
      const discount = getStudentBamDiscount(bamDiscounts, st);
      const { discountAmount, netBam: totalBam } = computeNetBamTotal(grossBam, discount);

      // Cari semua pembayaran BAM calon murid ini
      const studentPayments = bamPayments.filter(
        p => p.studentId === st.id || p.registrationNumber === st.registrationNumber ||
             (st.fullName && p.studentName && p.studentName.toLowerCase() === st.fullName.toLowerCase())
      );

      // Pisahkan pembayaran yang SUDAH DIVERIFIKASI admin dan yang MASIH MENUNGGU VERIFIKASI (PENDING)
      const verifiedPayments = studentPayments.filter(p => {
        if (p.status === 'pending' || p.verificationStatus === 'pending') return false;
        if (p.status === 'rejected' || p.verificationStatus === 'rejected') return false;
        return (
          p.status === 'verified' ||
          p.verificationStatus === 'verified' ||
          (!p.status && !p.verificationStatus && (p.paymentStatus === 'Lunas' || p.paymentStatus === 'Diangsur' || p.paymentStatus === 'LUNAS' || p.paymentStatus === 'SEBAGIAN'))
        );
      });

      const pendingPayments = studentPayments.filter(p => {
        return p.status === 'pending' || p.verificationStatus === 'pending';
      });

      const hasPendingStudentField = st.initialPaymentStatus === 'pending' && Boolean(st.initialPaymentProofUrl || st.initialPaymentAmount);
      const hasPendingVerification = pendingPayments.length > 0 || hasPendingStudentField;
      const pendingAmount = pendingPayments[0]?.amountPaid || (hasPendingStudentField ? st.initialPaymentAmount : 0);
      const pendingProofUrl = pendingPayments.find(p => !!p.proofUrl)?.proofUrl || (hasPendingStudentField ? st.initialPaymentProofUrl : undefined);

      // REVISI KETAT ATURAN BAM:
      // Hanya pembayaran yang SUDAH DIVERIFIKASI admin yang masuk ke perhitungan paid & Daftar Pembayaran!
      let paid = verifiedPayments.reduce((acc, p) => acc + (Number(p.amountPaid) || 0), 0);
      if (st.initialPaymentStatus === 'verified' && st.initialPaymentAmount && st.initialPaymentAmount > paid) {
        paid = st.initialPaymentAmount;
      }

      const remaining = calculateBamRemaining(totalBam, paid);
      const status = getBamPaymentStatus(totalBam, paid);
      const latestPayDate = verifiedPayments[0]?.paymentDate || (st.initialPaymentStatus === 'verified' ? st.initialPaymentDate : undefined);
      const proofUrl = verifiedPayments.find(p => !!p.proofUrl)?.proofUrl || pendingProofUrl || st.initialPaymentProofUrl;

      return {
        student: st,
        registrationNumber: st.registrationNumber || 'SPMB',
        fullName: st.fullName || 'Calon Murid',
        gender: genderDisplay,
        rawGender,
        grossBam,
        discount,
        discountAmount,
        totalBam,
        amountPaid: paid,
        remaining,
        status,
        latestPaymentDate: latestPayDate,
        paymentMethod: verifiedPayments[0]?.paymentMethod || (paid > 0 ? 'Transfer Bank' : undefined),
        proofUrl,
        notes: verifiedPayments[0]?.notes || st.initialPaymentNotes,
        matchingPayments: verifiedPayments,
        hasPendingVerification,
        pendingAmount,
        pendingProofUrl,
        pendingPayments,
        verifiedPayments,
        allPayments: studentPayments,
      };
    });
  }, [students, bamPayments, ikhwanItems, akhwatItems, bamDiscounts]);

  // Antrean Pembayaran BAM yang Menunggu Verifikasi Ketat Admin
  interface PendingBamVerificationItem {
    id: string;
    studentId: string;
    studentName: string;
    registrationNumber: string;
    gender: 'Laki-laki' | 'Perempuan';
    rawGender: BamGender;
    totalBam: number;
    amountClaimed: number;
    paymentDate: string;
    paymentMethod: string;
    installmentType: string;
    proofUrl?: string;
    notes?: string;
    sourcePaymentId?: string;
    student: StudentData;
  }

  const pendingBamItems: PendingBamVerificationItem[] = useMemo(() => {
    const list: PendingBamVerificationItem[] = [];
    const seenStudentIds = new Set<string>();

    // 1. Dari tabel payments / bamPayments yang berstatus 'pending'
    bamPayments.filter(p => p.status === 'pending' || p.verificationStatus === 'pending').forEach(p => {
      const student = students.find(s => s.id === p.studentId || s.registrationNumber === p.registrationNumber) || {
        id: p.studentId,
        registrationNumber: p.registrationNumber,
        fullName: p.studentName,
        gender: p.gender,
      } as StudentData;

      seenStudentIds.add(p.studentId);
      const rawGender = normalizeBamGender(student);
      const totalBam = getTotalBamCost(student);

      list.push({
        id: p.id,
        studentId: p.studentId,
        studentName: p.studentName || student.fullName,
        registrationNumber: p.registrationNumber || student.registrationNumber || 'SPMB',
        gender: p.gender || (rawGender === 'akhwat' ? 'Perempuan' : 'Laki-laki'),
        rawGender,
        totalBam,
        amountClaimed: Number(p.amountPaid) || 0,
        paymentDate: p.paymentDate || new Date().toISOString().split('T')[0],
        paymentMethod: p.paymentMethod || 'Transfer Bank BSI',
        installmentType: p.installmentType || 'Cicilan',
        proofUrl: p.proofUrl,
        notes: p.notes,
        sourcePaymentId: p.id,
        student,
      });
    });

    // 2. Dari data student yang memiliki initialPaymentStatus === 'pending' dan bukti/nominal
    students.filter(st => st.initialPaymentStatus === 'pending' && Boolean(st.initialPaymentProofUrl || st.initialPaymentAmount)).forEach(st => {
      if (!seenStudentIds.has(st.id)) {
        const rawGender = normalizeBamGender(st);
        const totalBam = getTotalBamCost(st);
        list.push({
          id: `std_pending_${st.id}`,
          studentId: st.id,
          studentName: st.fullName,
          registrationNumber: st.registrationNumber || 'SPMB',
          gender: rawGender === 'akhwat' ? 'Perempuan' : 'Laki-laki',
          rawGender,
          totalBam,
          amountClaimed: Number(st.initialPaymentAmount) || 0,
          paymentDate: st.initialPaymentDate || new Date().toISOString().split('T')[0],
          paymentMethod: 'Transfer Bank BSI',
          installmentType: 'Cicilan 1',
          proofUrl: st.initialPaymentProofUrl,
          notes: st.initialPaymentNotes,
          student: st,
        });
      }
    });

    return list;
  }, [bamPayments, students]);

  const pendingVerificationCount = pendingBamItems.length;

  // KPI Calculations
  const kpiData = useMemo(() => {
    const totalCalonMurid = studentBamSummaries.length;
    const totalTagihanBAM = studentBamSummaries.reduce((a, c) => a + c.totalBam, 0);
    const totalPembayaranBAM = studentBamSummaries.reduce((a, c) => a + c.amountPaid, 0);
    const totalTunggakan = studentBamSummaries.reduce((a, c) => a + c.remaining, 0);

    const jumlahLunas = studentBamSummaries.filter(s => s.status === 'Lunas').length;
    const jumlahSebagian = studentBamSummaries.filter(s => s.status === 'Diangsur').length;
    const jumlahBelumBayar = studentBamSummaries.filter(s => s.status === 'Belum Bayar').length;

    return {
      totalCalonMurid,
      totalTagihanBAM,
      totalPembayaranBAM,
      totalTunggakan,
      jumlahLunas,
      jumlahSebagian,
      jumlahBelumBayar,
    };
  }, [studentBamSummaries]);

  // Filter Calon Murid (Section K)
  const [searchStudentQuery, setSearchStudentQuery] = useState('');
  const [filterStudentGender, setFilterStudentGender] = useState<'all' | 'ikhwan' | 'akhwat'>('all');
  const [filterStudentStatus, setFilterStudentStatus] = useState<string>('all');

  const filteredStudentSummaries = useMemo(() => {
    return studentBamSummaries.filter(row => {
      // Filter Gender
      if (filterStudentGender === 'ikhwan' && row.rawGender !== 'ikhwan') return false;
      if (filterStudentGender === 'akhwat' && row.rawGender !== 'akhwat') return false;

      // Filter Status
      if (filterStudentStatus === 'PENDING_VERIFIKASI') {
        if (!row.hasPendingVerification) return false;
      } else if (filterStudentStatus !== 'all' && row.status.toLowerCase() !== filterStudentStatus.toLowerCase()) {
        return false;
      }

      // Filter Search
      if (searchStudentQuery.trim()) {
        const q = searchStudentQuery.toLowerCase().trim();
        const matchName = row.fullName.toLowerCase().includes(q);
        const matchReg = row.registrationNumber.toLowerCase().includes(q);
        if (!matchName && !matchReg) return false;
      }

      return true;
    });
  }, [studentBamSummaries, filterStudentGender, filterStudentStatus, searchStudentQuery]);

  const handleResetStudentFilter = () => {
    setSearchStudentQuery('');
    setFilterStudentGender('all');
    setFilterStudentStatus('all');
  };

  // -------------------------------------------------------------------
  // 4B. STATE & HANDLER VERIFIKASI KETAT PEMBAYARAN BAM OLEH ADMIN
  // -------------------------------------------------------------------
  const [verifyTargetItem, setVerifyTargetItem] = useState<PendingBamVerificationItem | null>(null);
  const [verifyInputAmount, setVerifyInputAmount] = useState<number>(0);
  const [verifyInputDate, setVerifyInputDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [verifyInputMethod, setVerifyInputMethod] = useState<string>('Transfer Bank BSI');
  const [verifyInputNotes, setVerifyInputNotes] = useState<string>('');
  
  const [rejectTargetItem, setRejectTargetItem] = useState<PendingBamVerificationItem | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [isVerifying, setIsVerifying] = useState<boolean>(false);

  // Buka modal verifikasi untuk item antrean atau dari row calon murid
  const handleOpenVerifyModal = (itemOrSummary: PendingBamVerificationItem | StudentBamSummary) => {
    let target: PendingBamVerificationItem;
    if ('student' in itemOrSummary && 'amountClaimed' in itemOrSummary) {
      target = itemOrSummary as PendingBamVerificationItem;
    } else {
      const summary = itemOrSummary as StudentBamSummary;
      const pendingRec = summary.pendingPayments[0];
      target = {
        id: pendingRec?.id || `std_pending_${summary.student.id}`,
        studentId: summary.student.id,
        studentName: summary.fullName,
        registrationNumber: summary.registrationNumber,
        gender: summary.gender,
        rawGender: summary.rawGender,
        totalBam: summary.totalBam,
        amountClaimed: Number(pendingRec?.amountPaid) || summary.pendingAmount || summary.student.initialPaymentAmount || 0,
        paymentDate: pendingRec?.paymentDate || summary.student.initialPaymentDate || new Date().toISOString().split('T')[0],
        paymentMethod: pendingRec?.paymentMethod || 'Transfer Bank BSI',
        installmentType: pendingRec?.installmentType || 'Cicilan 1',
        proofUrl: summary.pendingProofUrl || pendingRec?.proofUrl || summary.student.initialPaymentProofUrl,
        notes: pendingRec?.notes || summary.student.initialPaymentNotes,
        sourcePaymentId: pendingRec?.id,
        student: summary.student,
      };
    }

    setVerifyTargetItem(target);
    setVerifyInputAmount(target.amountClaimed > 0 ? target.amountClaimed : target.totalBam);
    setVerifyInputDate(target.paymentDate || new Date().toISOString().split('T')[0]);
    setVerifyInputMethod(target.paymentMethod || 'Transfer Bank BSI');
    setVerifyInputNotes(target.notes ? `Verifikasi BAM: ${target.notes}` : `Pembayaran BAM Diverifikasi`);
  };

  const handleOpenRejectModal = (itemOrSummary: PendingBamVerificationItem | StudentBamSummary) => {
    let target: PendingBamVerificationItem;
    if ('student' in itemOrSummary && 'amountClaimed' in itemOrSummary) {
      target = itemOrSummary as PendingBamVerificationItem;
    } else {
      const summary = itemOrSummary as StudentBamSummary;
      const pendingRec = summary.pendingPayments[0];
      target = {
        id: pendingRec?.id || `std_pending_${summary.student.id}`,
        studentId: summary.student.id,
        studentName: summary.fullName,
        registrationNumber: summary.registrationNumber,
        gender: summary.gender,
        rawGender: summary.rawGender,
        totalBam: summary.totalBam,
        amountClaimed: Number(pendingRec?.amountPaid) || summary.pendingAmount || summary.student.initialPaymentAmount || 0,
        paymentDate: pendingRec?.paymentDate || summary.student.initialPaymentDate || new Date().toISOString().split('T')[0],
        paymentMethod: pendingRec?.paymentMethod || 'Transfer Bank BSI',
        installmentType: pendingRec?.installmentType || 'Cicilan 1',
        proofUrl: summary.pendingProofUrl || pendingRec?.proofUrl || summary.student.initialPaymentProofUrl,
        notes: pendingRec?.notes || summary.student.initialPaymentNotes,
        sourcePaymentId: pendingRec?.id,
        student: summary.student,
      };
    }
    setRejectTargetItem(target);
    setRejectReason('');
  };

  const handleConfirmVerifyPayment = async () => {
    if (!verifyTargetItem) return;
    if (verifyInputAmount <= 0 || isNaN(verifyInputAmount)) {
      alert('Nominal verifikasi harus lebih dari 0.');
      return;
    }

    setIsVerifying(true);
    try {
      const student = verifyTargetItem.student;
      const verifiedAmount = Number(verifyInputAmount);
      const verifiedDate = verifyInputDate || new Date().toISOString().split('T')[0];
      const verifiedMethod = verifyInputMethod || 'Transfer Bank BSI';
      const adminNotes = verifyInputNotes || `Diverifikasi Admin Panitia Keuangan SPMB pada ${new Date().toLocaleDateString('id-ID')}`;

      // 1. Update status pembayaran di database Supabase
      if (verifyTargetItem.sourcePaymentId) {
        await PaymentRepository.update(verifyTargetItem.sourcePaymentId, {
          amount: verifiedAmount,
          paymentDate: verifiedDate,
          paymentMethod: verifiedMethod,
          notes: adminNotes,
          status: 'verified',
        });
        await PaymentRepository.updateStatus(
          verifyTargetItem.sourcePaymentId,
          'verified',
          undefined,
          adminNotes
        );
      } else {
        await PaymentRepository.create({
          studentId: student.id,
          registrationNumber: student.registrationNumber,
          studentName: student.fullName,
          gender: student.gender === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
          paymentType: 'bam',
          amount: verifiedAmount,
          status: 'verified',
          paymentDate: verifiedDate,
          paymentMethod: verifiedMethod,
          notes: adminNotes,
          proofUrl: verifyTargetItem.proofUrl,
        });
      }

      // 2. Hitung total baru
      const existingPaid = studentBamSummaries.find(s => s.student.id === student.id)?.amountPaid || 0;
      const newTotalPaid = existingPaid + verifiedAmount;
      const totalBam = getTotalBamCost(student);
      const isNowLunas = newTotalPaid >= totalBam;

      // 3. Update data student
      const updatedStudents = students.map(s => {
        if (s.id === student.id) {
          return {
            ...s,
            initialPaymentStatus: 'verified' as const,
            initialPaymentAmount: newTotalPaid,
            initialPaymentDate: verifiedDate,
            initialPaymentNotes: adminNotes,
            status: isNowLunas ? ('re_registered' as const) : ('re_registration_paid' as const),
          };
        }
        return s;
      });
      onUpdateStudents(updatedStudents);

      // 4. Update bamPayments local state & storage
      const existingPayments = getStoredBamPayments();
      let updatedBamPayments: BamPaymentRecord[];

      const foundIdx = existingPayments.findIndex(p =>
        (verifyTargetItem.sourcePaymentId && p.id === verifyTargetItem.sourcePaymentId) ||
        (p.studentId === student.id && (p.status === 'pending' || p.verificationStatus === 'pending'))
      );

      if (foundIdx >= 0) {
        updatedBamPayments = existingPayments.map((p, idx) => {
          if (idx === foundIdx) {
            return {
              ...p,
              status: 'verified' as const,
              verificationStatus: 'verified' as const,
              amountPaid: verifiedAmount,
              paymentDate: verifiedDate,
              paymentMethod: verifiedMethod,
              paymentStatus: isNowLunas ? 'Lunas' as const : 'Diangsur' as const,
              totalPaidToDate: newTotalPaid,
              remainingBalance: calculateBamRemaining(totalBam, newTotalPaid),
              verifiedAt: new Date().toISOString(),
              verifiedBy: 'Panitia Keuangan SPMB',
              notes: adminNotes,
            };
          }
          return p;
        });
      } else {
        const newRecord: BamPaymentRecord = {
          id: verifyTargetItem.sourcePaymentId || `TRX-BAM-${Date.now().toString().slice(-6)}`,
          transactionNumber: `TRX-BAM-${Date.now().toString().slice(-6)}`,
          studentId: student.id,
          registrationNumber: student.registrationNumber || 'SPMB',
          studentName: student.fullName,
          gender: student.gender === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
          paymentDate: verifiedDate,
          totalBamCost: totalBam,
          amountPaid: verifiedAmount,
          installmentType: isNowLunas ? 'Lunas' : 'Cicilan 1',
          paymentStatus: isNowLunas ? 'Lunas' : 'Diangsur',
          paymentMethod: verifiedMethod,
          totalPaidToDate: newTotalPaid,
          remainingBalance: calculateBamRemaining(totalBam, newTotalPaid),
          proofUrl: verifyTargetItem.proofUrl,
          status: 'verified',
          verificationStatus: 'verified',
          verifiedAt: new Date().toISOString(),
          verifiedBy: 'Panitia Keuangan SPMB',
          notes: adminNotes,
          createdAt: new Date().toISOString(),
        };
        updatedBamPayments = [newRecord, ...existingPayments];
      }

      setBamPayments(updatedBamPayments);
      saveBamPayments(updatedBamPayments);

      setVerifyTargetItem(null);
      setSaveSuccessMessage(`✓ Pembayaran BAM Rp ${verifiedAmount.toLocaleString('id-ID')} untuk ${student.fullName} BERHASIL DIVERIFIKASI dan kini RESMI masuk ke Daftar Pembayaran!`);
      setTimeout(() => setSaveSuccessMessage(null), 5000);
    } catch (err: any) {
      alert(`Gagal memverifikasi pembayaran BAM: ${err?.message || 'Terjadi kesalahan'}`);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleConfirmRejectPayment = async () => {
    if (!rejectTargetItem) return;
    if (!rejectReason.trim()) {
      alert('Silakan tuliskan alasan penolakan bukti transfer.');
      return;
    }

    setIsVerifying(true);
    try {
      const student = rejectTargetItem.student;
      const reasonText = rejectReason.trim();

      // 1. Update status pembayaran di database Supabase
      if (rejectTargetItem.sourcePaymentId) {
        await PaymentRepository.updateStatus(
          rejectTargetItem.sourcePaymentId,
          'rejected',
          reasonText,
          `Bukti Ditolak: ${reasonText}`
        );
      }

      // 2. Update data student
      const updatedStudents = students.map(s => {
        if (s.id === student.id) {
          return {
            ...s,
            initialPaymentStatus: 'rejected' as const,
            initialPaymentNotes: `Ditolak: ${reasonText}`,
          };
        }
        return s;
      });
      onUpdateStudents(updatedStudents);

      // 3. Update bamPayments local state & storage
      const existingPayments = getStoredBamPayments();
      const updatedBamPayments = existingPayments.map(p => {
        if ((rejectTargetItem.sourcePaymentId && p.id === rejectTargetItem.sourcePaymentId) ||
            (p.studentId === student.id && (p.status === 'pending' || p.verificationStatus === 'pending'))) {
          return {
            ...p,
            status: 'rejected' as const,
            verificationStatus: 'rejected' as const,
            rejectionReason: reasonText,
            notes: `Bukti Ditolak: ${reasonText}`,
          };
        }
        return p;
      });

      setBamPayments(updatedBamPayments);
      saveBamPayments(updatedBamPayments);

      setRejectTargetItem(null);
      setRejectReason('');
      setSaveSuccessMessage(`Bukti transfer BAM untuk ${student.fullName} telah DITOLAK. Status tetap Belum Bayar dan calon murid dapat mengunggah bukti perbaikan.`);
      setTimeout(() => setSaveSuccessMessage(null), 5000);
    } catch (err: any) {
      alert(`Gagal menolak bukti transfer: ${err?.message || 'Terjadi kesalahan'}`);
    } finally {
      setIsVerifying(false);
    }
  };

  // -------------------------------------------------------------------
  // 5. MODAL RINCIAN PEMBAYARAN PER CALON MURID (SECTION L & S)
  // -------------------------------------------------------------------
  const [selectedStudentSummary, setSelectedStudentSummary] = useState<StudentBamSummary | null>(null);

  // Perhitungan rincian item BAM calon murid yang dipilih
  const selectedStudentItemsBreakdown = useMemo(() => {
    if (!selectedStudentSummary) return [];
    const items = getLoadedBamItems(selectedStudentSummary.rawGender);
    const paidTotal = selectedStudentSummary.amountPaid;

    let runningAccumulator = 0;

    return items.map((it, idx) => {
      const itemCost = it.nominal;
      let itemPaid = 0;

      if (paidTotal >= runningAccumulator + itemCost) {
        itemPaid = itemCost;
      } else if (paidTotal > runningAccumulator) {
        itemPaid = paidTotal - runningAccumulator;
      } else {
        itemPaid = 0;
      }

      const itemRemaining = Math.max(0, itemCost - itemPaid);
      let itemStatus: 'Lunas' | 'Diangsur' | 'Belum Bayar' = 'Belum Bayar';
      if (itemPaid >= itemCost) itemStatus = 'Lunas';
      else if (itemPaid > 0) itemStatus = 'Diangsur';

      runningAccumulator += itemCost;

      return {
        no: idx + 1,
        nama_item: it.nama_item,
        nominal: itemCost,
        dibayar: itemPaid,
        sisa: itemRemaining,
        status: itemStatus,
      };
    });
  }, [selectedStudentSummary, ikhwanItems, akhwatItems]);

  // Cetak Surat Keterangan Tunggakan BAM (Section S)
  const handlePrintSuratTunggakan = (summary: StudentBamSummary) => {
    if (summary.remaining <= 0) {
      alert(`Calon murid ${summary.fullName} telah LUNAS BAM (Sisa Rp 0). Surat keterangan tunggakan hanya untuk siswa yang memiliki tunggakan.`);
      return;
    }

    const itemsForLetter = getLoadedBamItems(summary.rawGender).map(i => ({
      nama_item: i.nama_item,
      nominal: i.nominal,
    }));

    generateSuratTunggakanBamPDF(
      summary.student,
      {
        totalBam: summary.totalBam,
        totalPaid: summary.amountPaid,
        remaining: summary.remaining,
        items: itemsForLetter,
      },
      effectiveSchoolInfo
    );
  };

  // Cetak Kuitansi Pembayaran
  const handlePrintReceipt = (summary: StudentBamSummary) => {
    const payRecord = summary.matchingPayments[0] || {
      id: `TRX-BAM-${summary.registrationNumber.slice(-6)}`,
      amountPaid: summary.amountPaid,
      paymentDate: summary.latestPaymentDate || new Date().toISOString().split('T')[0],
      notes: 'Pembayaran Biaya Awal Masuk (BAM)',
    };

    generatePaymentReceiptPDF(
      {
        id: payRecord.id,
        student_id: summary.student.id,
        student_name: summary.fullName,
        registration_number: summary.registrationNumber,
        payment_type: 'bam',
        amount: summary.amountPaid,
        payment_method: 'Transfer Bank',
        bank_name: 'BSI',
        payment_date: summary.latestPaymentDate || new Date().toISOString().split('T')[0],
        status: (summary.status === 'Lunas' || summary.status === 'Diangsur') ? 'verified' : 'pending',
        notes: `Pembayaran BAM (${summary.status})${summary.discountAmount > 0 ? ` - Potongan ${getBamDiscountLabel(summary.discount)}: Rp ${summary.discountAmount.toLocaleString('id-ID')}` : ''} - Saldo Sisa: Rp ${summary.remaining.toLocaleString('id-ID')}`,
        verified_by: 'Bagian Administrasi Keuangan SPMB',
      },
      summary.student,
      effectiveSchoolInfo
    );
  };

  // Input Pembayaran Baru Modal State
  const [payingStudent, setPayingStudent] = useState<StudentBamSummary | null>(null);
  const [inputPaymentAmount, setInputPaymentAmount] = useState<number>(0);
  const [inputPaymentDate, setInputPaymentDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [inputPaymentMethod, setInputPaymentMethod] = useState<string>('Transfer Bank BSI');
  const [inputPaymentNotes, setInputPaymentNotes] = useState<string>('');
  const [isSubmittingPayment, setIsSubmittingPayment] = useState<boolean>(false);

  const handleOpenInputPayment = (summary: StudentBamSummary) => {
    setPayingStudent(summary);
    setInputPaymentAmount(summary.remaining > 0 ? summary.remaining : summary.totalBam);
    setInputPaymentDate(new Date().toISOString().split('T')[0]);
    setInputPaymentMethod('Transfer Bank BSI');
    setInputPaymentNotes(`Pembayaran BAM ${summary.fullName} (${summary.registrationNumber})`);
  };

  const handleSaveStudentPayment = async () => {
    if (!payingStudent) return;
    if (inputPaymentAmount <= 0 || isNaN(inputPaymentAmount)) {
      alert('Jumlah pembayaran harus lebih dari 0.');
      return;
    }

    setIsSubmittingPayment(true);
    const newTotalPaid = payingStudent.amountPaid + inputPaymentAmount;
    const remaining = calculateBamRemaining(payingStudent.totalBam, newTotalPaid);
    const newStatus = getBamPaymentStatus(payingStudent.totalBam, newTotalPaid);

    try {
      // 1. Simpan ke PaymentRepository (Supabase payments table) terlebih dahulu untuk mendapatkan UUID resmi
      const { data: createdPay, error: payErr } = await PaymentRepository.create({
        studentId: payingStudent.student.id,
        registrationNumber: payingStudent.registrationNumber,
        studentName: payingStudent.fullName,
        gender: payingStudent.gender,
        paymentType: 'bam',
        amount: inputPaymentAmount,
        status: 'verified',
        paymentMethod: inputPaymentMethod,
        bankName: inputPaymentMethod.includes('BSI') ? 'BSI' : 'Mandiri',
        paymentDate: inputPaymentDate,
        notes: inputPaymentNotes || `Pembayaran BAM (${newStatus}) - Sisa: Rp ${remaining.toLocaleString('id-ID')}`,
      });

      if (payErr) {
        throw payErr;
      }

      // 2. Perbarui data siswa di student state dan database Supabase
      const updatedStudents = students.map(s => {
        if (s.id === payingStudent.student.id) {
          return {
            ...s,
            initialPaymentAmount: newTotalPaid,
            initialPaymentDate: inputPaymentDate,
            initialPaymentStatus: 'verified' as const,
            initialPaymentNotes: inputPaymentNotes,
            status: newStatus === 'Lunas' ? ('re_registered' as const) : ('re_registration_paid' as const),
          };
        }
        return s;
      });
      await onUpdateStudents(updatedStudents);

      // 3. Tambahkan ke records lokal dengan ID UUID dari Supabase & status verified
      const newRecord: BamPaymentRecord = {
        id: createdPay?.id || `bam_${Date.now()}`,
        transactionNumber: createdPay?.receiptNumber || `TRX-BAM-${Date.now().toString().slice(-6)}`,
        registrationNumber: payingStudent.registrationNumber,
        studentId: payingStudent.student.id,
        studentName: payingStudent.fullName,
        gender: payingStudent.gender,
        paymentDate: inputPaymentDate,
        totalBamCost: payingStudent.totalBam,
        amountPaid: inputPaymentAmount,
        installmentType: newStatus === 'Lunas' ? 'Lunas' : 'Cicilan 1',
        paymentStatus: newStatus,
        status: 'verified',
        verificationStatus: 'verified',
        verifiedAt: new Date().toISOString(),
        verifiedBy: 'Panitia Keuangan SPMB',
        paymentMethod: inputPaymentMethod,
        totalPaidToDate: newTotalPaid,
        remainingBalance: remaining,
        notes: inputPaymentNotes,
        createdAt: createdPay?.createdAt || new Date().toISOString(),
      };

      const updatedRecords = [newRecord, ...bamPayments];
      setBamPayments(updatedRecords);
      saveBamPayments(updatedRecords);

      setPayingStudent(null);
      setSaveSuccessMessage(`Pembayaran Rp ${inputPaymentAmount.toLocaleString('id-ID')} (${newStatus}) untuk ${payingStudent.fullName} berhasil disimpan ke Supabase.`);
      setTimeout(() => setSaveSuccessMessage(null), 4000);
    } catch (e: any) {
      alert(`Gagal menyimpan pembayaran: ${e.message}`);
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  // Helper: hitung ulang ringkasan pembayaran siswa setelah edit / hapus transaksi
  const syncStudentAfterPaymentChange = async (
    target: StudentBamSummary,
    nextRecords: BamPaymentRecord[],
    overrideLegacy?: {
      amount: number;
      date: string;
      status: 'verified' | 'pending' | 'rejected' | 'unpaid';
      notes: string;
    }
  ) => {
    const isSameStudent = (p: BamPaymentRecord) =>
      p.studentId === target.student.id ||
      p.registrationNumber === target.registrationNumber ||
      (target.fullName && p.studentName && p.studentName.toLowerCase() === target.fullName.toLowerCase());

    const studentRecords = nextRecords.filter(isSameStudent);
    const verifiedRecords = studentRecords.filter((p) => {
      if (p.status === 'pending' || p.verificationStatus === 'pending') return false;
      if (p.status === 'rejected' || p.verificationStatus === 'rejected') return false;
      return true;
    });
    const pendingRecords = studentRecords.filter(
      (p) => p.status === 'pending' || p.verificationStatus === 'pending'
    );
    const rejectedRecords = studentRecords.filter(
      (p) => p.status === 'rejected' || p.verificationStatus === 'rejected'
    );

    const newTotalPaid = overrideLegacy
      ? overrideLegacy.status === 'verified'
        ? overrideLegacy.amount
        : 0
      : verifiedRecords.reduce((acc, p) => acc + (Number(p.amountPaid) || 0), 0);

    const newRemaining = calculateBamRemaining(target.totalBam, newTotalPaid);
    const newBamStatus = getBamPaymentStatus(target.totalBam, newTotalPaid);

    const newInitialPaymentStatus: 'verified' | 'pending' | 'rejected' | 'unpaid' = overrideLegacy
      ? overrideLegacy.status
      : verifiedRecords.length > 0
      ? 'verified'
      : pendingRecords.length > 0
      ? 'pending'
      : rejectedRecords.length > 0
      ? 'rejected'
      : 'unpaid';

    const latestVerifiedDate = [...verifiedRecords]
      .sort((a, b) => (b.paymentDate || b.createdAt || '').localeCompare(a.paymentDate || a.createdAt || ''))[0]
      ?.paymentDate;

    const newInitialPaymentDate = overrideLegacy
      ? overrideLegacy.date
      : latestVerifiedDate || studentRecords[0]?.paymentDate || '';

    const newInitialPaymentNotes = overrideLegacy
      ? overrideLegacy.notes
      : verifiedRecords[0]?.notes || studentRecords[0]?.notes || '';

    const nextStudentAdmissionStatus =
      newTotalPaid >= target.totalBam && target.totalBam > 0
        ? ('re_registered' as const)
        : newTotalPaid > 0
        ? ('re_registration_paid' as const)
        : target.student.status === 're_registered' || target.student.status === 're_registration_paid'
        ? ('passed' as const)
        : target.student.status;

    const updatedStudents = students.map((s) => {
      if (s.id !== target.student.id) return s;
      return {
        ...s,
        initialPaymentAmount: newTotalPaid,
        initialPaymentDate: newInitialPaymentDate || undefined,
        initialPaymentStatus: newInitialPaymentStatus,
        initialPaymentNotes: newInitialPaymentNotes || undefined,
        status: nextStudentAdmissionStatus,
      };
    });

    await onUpdateStudents(updatedStudents);

    if (selectedStudentSummary?.student.id === target.student.id) {
      const updatedStObj = updatedStudents.find((s) => s.id === target.student.id) || target.student;
      setSelectedStudentSummary({
        ...selectedStudentSummary,
        student: updatedStObj,
        amountPaid: newTotalPaid,
        remaining: newRemaining,
        status: newBamStatus,
        latestPaymentDate: latestVerifiedDate || undefined,
        notes: newInitialPaymentNotes || undefined,
        matchingPayments: verifiedRecords,
        verifiedPayments: verifiedRecords,
        pendingPayments: pendingRecords,
        allPayments: studentRecords,
        hasPendingVerification: pendingRecords.length > 0,
        pendingAmount: pendingRecords[0]?.amountPaid || 0,
      });
    }

    return { newTotalPaid, newRemaining, newBamStatus };
  };

  // Simpan hasil edit pembayaran BAM (ke Supabase + state lokal + profil siswa)
  const handleSaveEditedBamPayment = async (payload: EditBamPaymentPayload) => {
    const target = editPaymentTarget?.summary;
    if (!target) return;

    if (payload.isLegacyStudentField) {
      const { newTotalPaid, newBamStatus } = await syncStudentAfterPaymentChange(
        target,
        bamPayments,
        {
          amount: payload.amount,
          date: payload.paymentDate,
          status: payload.status,
          notes: payload.notes,
        }
      );
      setSaveSuccessMessage(
        `Data pembayaran BAM ${target.fullName} berhasil diperbarui menjadi Rp ${newTotalPaid.toLocaleString('id-ID')} (${newBamStatus}).`
      );
      setTimeout(() => setSaveSuccessMessage(null), 4000);
      return;
    }

    const { error: updErr } = await PaymentRepository.update(payload.paymentId, {
      amount: payload.amount,
      paymentDate: payload.paymentDate,
      paymentMethod: payload.paymentMethod,
      bankName: payload.paymentMethod.includes('BSI')
        ? 'BSI'
        : payload.paymentMethod.includes('Mandiri')
        ? 'Mandiri'
        : 'Kasir Sekolah',
      status: payload.status,
      notes: payload.notes,
      rejectionReason: payload.rejectionReason,
      verifiedBy: payload.status === 'verified' ? 'Panitia Keuangan SPMB' : undefined,
      verifiedAt: payload.status === 'verified' ? new Date().toISOString() : undefined,
    });

    if (updErr) {
      throw updErr;
    }

    const updatedRecords = bamPayments.map((rec) => {
      if (rec.id !== payload.paymentId) return rec;
      return {
        ...rec,
        amountPaid: payload.amount,
        paymentDate: payload.paymentDate,
        paymentMethod: payload.paymentMethod,
        status: payload.status,
        verificationStatus: payload.status,
        notes: payload.notes,
        rejectionReason: payload.rejectionReason,
      };
    });

    // Hitung ulang totalPaid & status siswa agar konsisten di semua tabel
    const { newTotalPaid, newRemaining, newBamStatus } = await syncStudentAfterPaymentChange(
      target,
      updatedRecords
    );

    const finalizedRecords = updatedRecords.map((rec) => {
      if (rec.id !== payload.paymentId) return rec;
      return {
        ...rec,
        paymentStatus: newBamStatus,
        totalPaidToDate: newTotalPaid,
        remainingBalance: newRemaining,
      };
    });

    setBamPayments(finalizedRecords);
    saveBamPayments(finalizedRecords);

    setSaveSuccessMessage(
      `Pembayaran BAM ${target.fullName} berhasil diperbarui: Rp ${payload.amount.toLocaleString('id-ID')} (Total: Rp ${newTotalPaid.toLocaleString('id-ID')} • ${newBamStatus}).`
    );
    setTimeout(() => setSaveSuccessMessage(null), 4000);
  };

  // Hapus transaksi pembayaran salah input (Supabase + state lokal + rekalkulasi siswa)
  const handleDeleteBamPayment = async (paymentId: string, isLegacyStudentField: boolean) => {
    const target = editPaymentTarget?.summary;
    if (!target) return;

    if (isLegacyStudentField) {
      await syncStudentAfterPaymentChange(target, bamPayments, {
        amount: 0,
        date: '',
        status: 'unpaid',
        notes: '',
      });
      setSaveSuccessMessage(`Nominal pembayaran BAM ${target.fullName} berhasil direset.`);
      setTimeout(() => setSaveSuccessMessage(null), 4000);
      return;
    }

    const { success, error: delErr } = await PaymentRepository.remove(paymentId);
    if (!success || delErr) {
      throw delErr || new Error('Gagal menghapus transaksi pembayaran dari database.');
    }

    const updatedRecords = bamPayments.filter((rec) => rec.id !== paymentId);
    setBamPayments(updatedRecords);
    saveBamPayments(updatedRecords);

    const { newTotalPaid, newBamStatus } = await syncStudentAfterPaymentChange(
      target,
      updatedRecords
    );

    setSaveSuccessMessage(
      `Transaksi salah input untuk ${target.fullName} berhasil dihapus. Total baru: Rp ${newTotalPaid.toLocaleString('id-ID')} (${newBamStatus}).`
    );
    setTimeout(() => setSaveSuccessMessage(null), 4000);
  };

  // Export Excel Pembayaran BAM (Filter Aware)
  const handleExportBamExcel = () => {
    const cleanYear = effectiveSchoolInfo.academicYear.replace('/', '-');
    const todayStr = new Date().toLocaleDateString('id-ID');

    const data = filteredStudentSummaries.map((s, idx) => ({
      'No. Urut': idx + 1,
      'No Pendaftaran': s.registrationNumber,
      'Nama Calon Murid': s.fullName,
      'Jenis Kelamin': s.gender,
      'Total BAM Awal': s.grossBam,
      'Kategori Potongan': s.discount ? getBamDiscountLabel(s.discount) : '-',
      'Nominal Potongan': s.discountAmount,
      'Tagihan Bersih BAM': s.totalBam,
      'Sudah Dibayar': s.amountPaid,
      'Tunggakan': s.remaining,
      'Status': s.status,
      'Tanggal Terakhir': s.latestPaymentDate || '-',
      'Metode': s.paymentMethod || '-',
    }));

    exportToExcel(
      data,
      `Laporan_Pembayaran_BAM_${cleanYear}`,
      'Rekap Pembayaran BAM',
      {
        title: 'LAPORAN REKAPITULASI PEMBAYARAN BIAYA AWAL MASUK (BAM)',
        schoolName: effectiveSchoolInfo.name || 'SMPS AL-HADIID CILEUNGSI',
        academicYear: effectiveSchoolInfo.academicYear,
        printDate: todayStr,
      }
    );
  };

  // Export PDF Pembayaran BAM (Filter Aware)
  const handleExportBamPDF = () => {
    const cleanYear = effectiveSchoolInfo.academicYear.replace('/', '_');

    const data = filteredStudentSummaries.map((s, idx) => ({
      'No. Urut': idx + 1,
      'No_Pendaftaran': s.registrationNumber,
      'Nama': s.fullName,
      'Gender': s.gender,
      'BAM_Awal': `Rp ${s.grossBam.toLocaleString('id-ID')}`,
      'Potongan': s.discountAmount > 0 ? `-Rp ${s.discountAmount.toLocaleString('id-ID')} (${getBamDiscountLabel(s.discount)})` : '-',
      'Tagihan_Bersih': `Rp ${s.totalBam.toLocaleString('id-ID')}`,
      'Total_Dibayar': `Rp ${s.amountPaid.toLocaleString('id-ID')}`,
      'Tunggakan': s.remaining > 0 ? `Rp ${s.remaining.toLocaleString('id-ID')}` : 'Rp 0 (Lunas)',
      'Status': s.status,
    }));

    generateReportPDF(
      `Laporan_Pembayaran_BAM_${cleanYear}`,
      data,
      ['No. Urut', 'No_Pendaftaran', 'Nama', 'Gender', 'BAM_Awal', 'Potongan', 'Tagihan_Bersih', 'Total_Dibayar', 'Tunggakan', 'Status'],
      effectiveSchoolInfo
    );
  };

  return (
    <div className="space-y-6">
      {/* HEADER BANNER */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 border border-slate-800">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-amber-500/20 text-amber-300 rounded-full text-xs font-semibold mb-2 border border-amber-500/30">
            <Calculator className="w-3.5 h-3.5 text-amber-400" />
            <span>Modul Keuangan & Biaya Awal Masuk (BAM)</span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            BIAYA AWAL MASUK (BAM) SPMB SMP AL-HADIID
          </h1>
          <p className="text-xs text-slate-300 mt-1">
            Pengelolaan nominal terpisah Ikhwan & Akhwat, upload data BAM, validasi data, serta pencatatan tunggakan calon murid berbasis Supabase SSOT.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={reloadBamItemsFromSupabase}
            disabled={isLoadingBamItems}
            className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 shadow-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Muat ulang dari Supabase"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingBamItems ? 'animate-spin text-amber-400' : ''}`} />
            <span>{isLoadingBamItems ? 'Sinkron...' : 'Sync Supabase'}</span>
          </button>
          <button
            onClick={handleExportBamPDF}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>Cetak PDF</span>
          </button>
          <button
            onClick={handleExportBamExcel}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* NOTIFIKASI BERHASIL DISIMPAN */}
      {saveSuccessMessage && (
        <div className="bg-emerald-50 border border-emerald-300 p-4 rounded-xl flex items-center gap-3 text-emerald-900 font-bold text-xs shadow-sm animate-fade-in">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{saveSuccessMessage}</span>
        </div>
      )}

      {/* 5 TAB UTAMA NAVIGASI */}
      <div className="bg-white p-2 rounded-2xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
        <button
          onClick={() => setActiveTopTab('payments')}
          className={`py-3 px-3 rounded-xl font-extrabold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTopTab === 'payments'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <DollarSign className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate">1. Daftar Pembayaran</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-200 shrink-0">
            {studentBamSummaries.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTopTab('installments')}
          className={`py-3 px-3 rounded-xl font-extrabold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTopTab === 'installments'
              ? 'bg-emerald-700 text-white shadow-md'
              : 'bg-emerald-50/70 text-emerald-900 border border-emerald-200 hover:bg-emerald-100'
          }`}
        >
          <FileText className="w-4 h-4 text-emerald-500 shrink-0" />
          <span className="truncate">2. Riwayat Angsuran</span>
          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
            activeTopTab === 'installments' ? 'bg-emerald-900 text-emerald-100' : 'bg-emerald-200 text-emerald-900'
          }`}>
            {studentBamSummaries.filter(s => s.verifiedPayments.length > 0 || s.amountPaid > 0).length}
          </span>
        </button>

        <button
          onClick={() => setActiveTopTab('verification')}
          className={`py-3 px-3 rounded-xl font-extrabold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer relative ${
            activeTopTab === 'verification'
              ? 'bg-amber-500 text-slate-950 shadow-md ring-2 ring-amber-400 font-black'
              : pendingVerificationCount > 0
              ? 'bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 font-bold'
              : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
          <span className="truncate">3. Antrean Verifikasi</span>
          {pendingVerificationCount > 0 ? (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white animate-pulse shrink-0">
              {pendingVerificationCount}
            </span>
          ) : (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 shrink-0">
              0
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTopTab('items')}
          className={`py-3 px-3 rounded-xl font-extrabold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTopTab === 'items'
              ? 'bg-indigo-600 text-white shadow-md'
              : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-4 h-4 text-indigo-300 shrink-0" />
          <span className="truncate">4. Data Item BAM</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-800 text-indigo-100 shrink-0">
            {ikhwanItems.length + akhwatItems.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTopTab('upload')}
          className={`py-3 px-3 rounded-xl font-extrabold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTopTab === 'upload'
              ? 'bg-amber-600 text-white shadow-md'
              : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Upload className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="truncate">5. Upload / Import</span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: TABEL RINCIAN PEMBAYARAN BAM CALON MURID (SECTION I, J, K)  */}
      {/* ================================================================= */}
      {activeTopTab === 'payments' && (
        <div className="space-y-6">
          {/* KPI CARDS (SECTION O & J) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Total Calon Murid</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1">
                {kpiData.totalCalonMurid} Siswa
              </div>
              <div className="text-[10px] text-slate-400 font-semibold pt-1 border-t border-slate-100">
                Pendaftar Ikhwan & Akhwat
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <div className="text-[11px] font-bold text-indigo-700 uppercase">Total Tagihan BAM</div>
              <div className="text-2xl font-extrabold text-indigo-900 mt-1">
                Rp {kpiData.totalTagihanBAM.toLocaleString('id-ID')}
              </div>
              <div className="text-[10px] text-indigo-600 font-bold pt-1 border-t border-slate-100">
                Akumulasi Tagihan Resmi
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <div className="text-[11px] font-bold text-emerald-700 uppercase">Total Pembayaran Terkumpul</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                Rp {kpiData.totalPembayaranBAM.toLocaleString('id-ID')}
              </div>
              <div className="text-[10px] text-emerald-600 font-bold pt-1 border-t border-slate-100">
                Dana BAM Kas Masuk
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <div className="text-[11px] font-bold text-rose-700 uppercase">Total Tunggakan BAM</div>
              <div className="text-2xl font-extrabold text-rose-600 mt-1">
                Rp {kpiData.totalTunggakan.toLocaleString('id-ID')}
              </div>
              <div className="text-[10px] text-rose-500 font-bold pt-1 border-t border-slate-100">
                Piutang Wajib Dilunasi
              </div>
            </div>
          </div>

          {/* SECOND ROW: STATISTIK STATUS */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-emerald-50/80 p-3.5 rounded-xl border border-emerald-200 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-emerald-800 uppercase">Jumlah Lunas</div>
                <div className="text-xl font-extrabold text-emerald-900 mt-0.5">{kpiData.jumlahLunas} Siswa</div>
                <div className="text-[10px] text-emerald-700 font-semibold">Tunggakan Rp 0</div>
              </div>
              <CheckCircle2 className="w-8 h-8 text-emerald-500 opacity-80" />
            </div>

            <div className="bg-amber-50/80 p-3.5 rounded-xl border border-amber-200 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-amber-800 uppercase">Jumlah Diangsur (Cicilan)</div>
                <div className="text-xl font-extrabold text-amber-900 mt-0.5">{kpiData.jumlahSebagian} Siswa</div>
                <div className="text-[10px] text-amber-700 font-semibold">Angsuran Berjalan</div>
              </div>
              <Calculator className="w-8 h-8 text-amber-500 opacity-80" />
            </div>

            <div className="bg-rose-50/80 p-3.5 rounded-xl border border-rose-200 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-rose-800 uppercase">Jumlah Belum Bayar</div>
                <div className="text-xl font-extrabold text-rose-900 mt-0.5">{kpiData.jumlahBelumBayar} Siswa</div>
                <div className="text-[10px] text-rose-700 font-semibold">Belum Ada Setoran</div>
              </div>
              <AlertTriangle className="w-8 h-8 text-rose-500 opacity-80" />
            </div>
          </div>

          {/* FILTER BERDASARKAN CALON MURID (SECTION K) */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
            <div className="flex-1 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchStudentQuery}
                onChange={e => setSearchStudentQuery(e.target.value)}
                placeholder="Cari Nama Calon Murid / No. Pendaftaran..."
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold focus:outline-indigo-500 bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-600">Gender:</span>
                <select
                  value={filterStudentGender}
                  onChange={e => setFilterStudentGender(e.target.value as any)}
                  className="border border-slate-300 rounded-lg p-2 text-xs bg-white font-semibold"
                >
                  <option value="all">Semua</option>
                  <option value="ikhwan">Ikhwan</option>
                  <option value="akhwat">Akhwat</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-600">Status:</span>
                <select
                  value={filterStudentStatus}
                  onChange={e => setFilterStudentStatus(e.target.value)}
                  className="border border-slate-300 rounded-lg p-2 text-xs bg-white font-semibold"
                >
                  <option value="all">Semua</option>
                  <option value="PENDING_VERIFIKASI">⏳ Menunggu Verifikasi ({pendingVerificationCount})</option>
                  <option value="Lunas">Lunas</option>
                  <option value="Diangsur">Diangsur</option>
                  <option value="Belum Bayar">Belum Bayar</option>
                </select>
              </div>

              {(searchStudentQuery || filterStudentGender !== 'all' || filterStudentStatus !== 'all') && (
                <button
                  onClick={handleResetStudentFilter}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg flex items-center gap-1 transition-all cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>RESET FILTER</span>
                </button>
              )}
            </div>
          </div>

          {/* TABEL RINCIAN PEMBAYARAN BAM (SECTION I) */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold text-slate-900 text-sm">
                  Tabel Rincian Pembayaran BAM ({filteredStudentSummaries.length} Data Calon Murid)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Total BAM dihitung otomatis sesuai item BAM Supabase gender Ikhwan / Akhwat.
                </p>
              </div>
              <div className="text-xs space-x-3 font-bold">
                <span className="text-purple-700">
                  Total Potongan: Rp {filteredStudentSummaries.reduce((a, c) => a + c.discountAmount, 0).toLocaleString('id-ID')}
                </span>
                <span className="text-emerald-700">
                  Total Terbayar: Rp {filteredStudentSummaries.reduce((a, c) => a + c.amountPaid, 0).toLocaleString('id-ID')}
                </span>
                <span className="text-rose-600">
                  Tunggakan: Rp {filteredStudentSummaries.reduce((a, c) => a + c.remaining, 0).toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[950px]">
                <thead>
                  <tr className="bg-slate-100 border-b font-bold text-slate-700 whitespace-nowrap">
                    <th className="p-3 w-14 text-center">No. Urut</th>
                    <th className="p-3">No. Pendaftaran</th>
                    <th className="p-3">Nama Calon Murid</th>
                    <th className="p-3">Jenis Kelamin</th>
                    <th className="p-3">Total BAM (Tagihan)</th>
                    <th className="p-3">Jumlah Dibayar</th>
                    <th className="p-3">Sisa / Tunggakan</th>
                    <th className="p-3">Tanggal Bayar</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-center">Bukti</th>
                    <th className="p-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {filteredStudentSummaries.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="p-8 text-center text-slate-400 italic">
                        Tidak ada data calon murid yang cocok dengan pencarian dan filter.
                      </td>
                    </tr>
                  ) : (
                    filteredStudentSummaries.map((s, idx) => (
                      <tr key={s.student.id} className="hover:bg-slate-50 font-medium whitespace-nowrap">
                        <td className="p-3 text-center text-slate-600 font-mono font-bold">{idx + 1}</td>
                        <td className="p-3 font-mono font-bold text-slate-700">{s.registrationNumber}</td>
                        <td className="p-3 font-extrabold text-slate-900">{s.fullName}</td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                            s.rawGender === 'ikhwan' ? 'bg-blue-100 text-blue-800' : 'bg-pink-100 text-pink-800'
                          }`}>
                            {s.gender}
                          </span>
                        </td>
                        <td className="p-3 font-semibold text-slate-700">
                          <div>Rp {s.totalBam.toLocaleString('id-ID')}</div>
                          {s.discountAmount > 0 && (
                            <div className="mt-0.5 flex flex-col gap-0.5">
                              <span className="text-[10px] text-slate-400 line-through font-normal">
                                Rp {s.grossBam.toLocaleString('id-ID')}
                              </span>
                              <span className="inline-flex items-center gap-1 w-fit px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold">
                                <Tag className="w-2.5 h-2.5 shrink-0" />
                                <span>
                                  {getBamDiscountLabel(s.discount)}: -Rp {s.discountAmount.toLocaleString('id-ID')}
                                </span>
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="p-3 font-extrabold text-emerald-700">
                          Rp {s.amountPaid.toLocaleString('id-ID')}
                        </td>
                        <td className="p-3 font-extrabold">
                          {s.remaining === 0 ? (
                            <span className="text-emerald-600">Rp 0 (Lunas)</span>
                          ) : (
                            <span className="text-rose-600">Rp {s.remaining.toLocaleString('id-ID')}</span>
                          )}
                        </td>
                        <td className="p-3 font-mono text-[11px] text-slate-500">
                          {s.latestPaymentDate || '-'}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-col gap-1 items-start">
                            <span className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                              s.status === 'Lunas'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : s.status === 'Diangsur'
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : 'bg-rose-100 text-rose-800 border border-rose-300'
                            }`}>
                              {s.status}
                            </span>
                            {s.hasPendingVerification && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300 animate-pulse" title="Bukti transfer terunggah dan sedang dalam antrean verifikasi ketat admin">
                                <span>⏳</span>
                                <span>Verifikasi Pending (Rp {s.pendingAmount.toLocaleString('id-ID')})</span>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-center">
                          {s.proofUrl ? (
                            <div className="flex items-center justify-center">
                              <PaymentProofThumbnail
                                pathOrUrl={s.proofUrl}
                                alt={`Bukti BAM ${s.fullName}`}
                                className="w-10 h-10 shrink-0 mx-auto"
                                onClick={() => setActiveProofData({
                                  url: s.proofUrl!,
                                  studentName: s.fullName,
                                  regNo: s.registrationNumber,
                                  paymentType: 'bam',
                                  amount: s.amountPaid > 0 ? s.amountPaid : s.pendingAmount,
                                  status: s.hasPendingVerification ? 'pending' : (s.status === 'Lunas' || s.status === 'Diangsur' ? 'verified' : 'pending'),
                                  date: s.latestPaymentDate,
                                  notes: s.notes,
                                })}
                              />
                            </div>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            {/* Tombol Verifikasi jika ada pembayaran menunggu */}
                            {s.hasPendingVerification && (
                              <button
                                onClick={() => handleOpenVerifyModal(s)}
                                className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-lg transition-all text-xs flex items-center gap-1 shadow-sm cursor-pointer animate-pulse"
                                title="Periksa & Verifikasi Pembayaran BAM Calon Murid Ini"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Verifikasi</span>
                              </button>
                            )}

                            {/* Tombol Lihat Rincian Calon Murid (Section L) */}
                            <button
                              onClick={() => setSelectedStudentSummary(s)}
                              className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-lg transition-all text-xs flex items-center gap-1 cursor-pointer"
                              title="Lihat Rincian Seluruh BAM Calon Murid"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Rincian</span>
                            </button>

                            {/* Tombol Potongan / Diskon BAM */}
                            <button
                              onClick={() => setDiscountTargetStudent(s)}
                              className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold rounded-lg transition-all text-xs flex items-center gap-1 cursor-pointer"
                              title="Atur Potongan / Diskon BAM (Saudara / Melanjutkan / Lainnya)"
                            >
                              <Tag className="w-3.5 h-3.5" />
                              <span>Diskon</span>
                            </button>

                            {/* Tombol Input Pembayaran */}
                            <button
                              onClick={() => handleOpenInputPayment(s)}
                              className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded-lg transition-all text-xs flex items-center gap-1 cursor-pointer"
                              title="Input Pembayaran Baru"
                            >
                              <DollarSign className="w-3.5 h-3.5" />
                              <span>Bayar</span>
                            </button>

                            {/* Tombol Edit Pembayaran (perbaiki salah input) */}
                            {(s.allPayments.length > 0 || (s.student.initialPaymentAmount || 0) > 0) && (
                              <button
                                onClick={() => setEditPaymentTarget({ summary: s })}
                                className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold rounded-lg transition-all text-xs flex items-center gap-1 cursor-pointer"
                                title="Edit / Perbaiki Transaksi Pembayaran BAM"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </button>
                            )}

                            {/* Tombol Cetak Surat Keterangan Tunggakan BAM (Section S) */}
                            {s.remaining > 0 && (
                              <button
                                onClick={() => handlePrintSuratTunggakan(s)}
                                className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg transition-all text-xs flex items-center gap-1 cursor-pointer"
                                title="Cetak Surat Keterangan Tunggakan BAM"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>Surat Tunggakan</span>
                              </button>
                            )}

                            {/* Cetak Kuitansi jika ada pembayaran */}
                            {s.amountPaid > 0 && (
                              <button
                                onClick={() => handlePrintReceipt(s)}
                                className="p-1 text-slate-500 hover:text-slate-800 rounded hover:bg-slate-100 cursor-pointer"
                                title="Cetak Kuitansi Pembayaran Terakhir"
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: REKAP RIWAYAT ANGSURAN / CICILAN BAM PER CALON MURID       */}
      {/* ================================================================= */}
      {activeTopTab === 'installments' && (
        <AdminBamInstallmentRecapTable
          rows={studentBamSummaries}
          schoolInfo={effectiveSchoolInfo}
          onSelectStudentDetail={(regNo, studentId) => {
            const match = studentBamSummaries.find(
              (s) => s.student.id === studentId || s.registrationNumber === regNo
            );
            if (match) setSelectedStudentSummary(match);
          }}
        />
      )}

      {/* ================================================================= */}
      {/* TAB 3: ANTREAN VERIFIKASI KETAT PEMBAYARAN BAM CALON MURID        */}
      {/* ================================================================= */}
      {activeTopTab === 'verification' && (
        <div className="space-y-6">
          {/* BANNER ATURAN VERIFIKASI KETAT */}
          <div className="p-5 bg-gradient-to-r from-amber-50 via-yellow-50 to-amber-100/60 rounded-2xl border-2 border-amber-300 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center text-2xl shadow-md shrink-0 mt-0.5">
                <ShieldCheck className="w-7 h-7 text-slate-950" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-amber-950 bg-amber-200/80 px-2 py-0.5 rounded-md">
                    Verifikasi Ketat Keuangan
                  </span>
                  <span className="text-xs font-bold text-amber-800">
                    Sistem Validasi Bertingkat SPMB
                  </span>
                </div>
                <h3 className="text-lg font-black text-slate-900 mt-0.5">
                  Antrean Verifikasi Bukti Transfer Biaya Awal Masuk (BAM)
                </h3>
                <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
                  Calon murid yang mengunggah bukti transfer BAM <strong>tidak otomatis masuk</strong> ke Daftar Pembayaran atau Riwayat Pembayaran. Admin wajib mencocokkan mutasi rekening bank sekolah sebelum memverifikasi dan menyetujui data pembayaran.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 self-stretch md:self-auto justify-end">
              <div className="p-3 bg-white rounded-xl border border-amber-200 text-center shadow-xs">
                <div className="text-[10px] uppercase font-bold text-slate-400">Menunggu Verifikasi</div>
                <div className="text-2xl font-black font-mono text-amber-600">{pendingVerificationCount}</div>
                <div className="text-[10px] text-amber-700 font-bold">Calon Murid</div>
              </div>
              <div className="p-3 bg-white rounded-xl border border-amber-200 text-center shadow-xs">
                <div className="text-[10px] uppercase font-bold text-slate-400">Total Nominal Klaim</div>
                <div className="text-lg font-black font-mono text-slate-900">
                  Rp {pendingBamItems.reduce((acc, c) => acc + c.amountClaimed, 0).toLocaleString('id-ID')}
                </div>
                <div className="text-[10px] text-slate-500 font-medium">Dalam Antrean</div>
              </div>
            </div>
          </div>

          {/* DAFTAR ANTREAN */}
          {pendingBamItems.length === 0 ? (
            <div className="p-12 bg-white rounded-2xl border border-slate-200 text-center space-y-4 shadow-sm">
              <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto border border-emerald-200 shadow-inner">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-extrabold text-slate-800">
                  Semua Bukti Pembayaran BAM Telah Terverifikasi!
                </h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                  Tidak ada bukti transfer BAM yang sedang menunggu verifikasi saat ini. Setiap bukti transfer baru yang diunggah calon murid akan langsung muncul di halaman ini untuk diverifikasi ketat oleh admin.
                </p>
              </div>
              <button
                onClick={() => setActiveTopTab('payments')}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-sm transition-all cursor-pointer inline-flex items-center gap-1.5"
              >
                <DollarSign className="w-4 h-4 text-emerald-400" />
                <span>Buka Tabel Pembayaran Resmi</span>
              </button>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden space-y-4 p-5">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-amber-600" />
                    <span>Daftar Bukti Transfer Masuk Menunggu Persetujuan Admin</span>
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Klik <strong>Verifikasi</strong> untuk mencocokkan nominal dan memasukkan pembayaran ke sistem resmi, atau <strong>Tolak</strong> jika bukti tidak sah.
                  </p>
                </div>
                <span className="px-3 py-1 bg-amber-100 text-amber-900 font-extrabold text-xs rounded-full border border-amber-300">
                  {pendingVerificationCount} Bukti Perlu Tindakan
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b font-bold text-slate-700 whitespace-nowrap">
                      <th className="p-3 w-12 text-center">No</th>
                      <th className="p-3">Calon Murid</th>
                      <th className="p-3">Gender</th>
                      <th className="p-3">Total Kewajiban BAM</th>
                      <th className="p-3">Nominal Diklaim Siswa</th>
                      <th className="p-3">Tanggal Transfer</th>
                      <th className="p-3">Skema / Metode</th>
                      <th className="p-3 text-center">Bukti Transfer</th>
                      <th className="p-3">Catatan Siswa</th>
                      <th className="p-3 text-center">Aksi Verifikasi Admin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pendingBamItems.map((item, idx) => (
                      <tr key={item.id} className="hover:bg-amber-50/40 font-medium whitespace-nowrap transition-colors">
                        <td className="p-3 text-center font-mono font-bold text-slate-500">{idx + 1}</td>
                        <td className="p-3">
                          <div className="font-extrabold text-slate-900">{item.studentName}</div>
                          <div className="font-mono text-[11px] text-slate-500">{item.registrationNumber}</div>
                        </td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                            item.rawGender === 'ikhwan' ? 'bg-blue-100 text-blue-800' : 'bg-pink-100 text-pink-800'
                          }`}>
                            {item.gender}
                          </span>
                        </td>
                        <td className="p-3 font-semibold text-slate-700 font-mono">
                          Rp {item.totalBam.toLocaleString('id-ID')}
                        </td>
                        <td className="p-3 font-black text-amber-900 font-mono text-sm">
                          Rp {item.amountClaimed.toLocaleString('id-ID')}
                        </td>
                        <td className="p-3 font-mono text-slate-600">
                          {item.paymentDate}
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-slate-800">{item.installmentType}</div>
                          <div className="text-[10px] text-slate-500">{item.paymentMethod}</div>
                        </td>
                        <td className="p-3 text-center">
                          {item.proofUrl ? (
                            <div className="flex items-center justify-center">
                              <PaymentProofThumbnail
                                pathOrUrl={item.proofUrl}
                                alt={`Bukti Transfer ${item.studentName}`}
                                className="w-11 h-11 shrink-0 mx-auto border-2 border-amber-300 rounded-lg hover:ring-2 hover:ring-amber-500 cursor-pointer"
                                onClick={() => setActiveProofData({
                                  url: item.proofUrl!,
                                  studentName: item.studentName,
                                  regNo: item.registrationNumber,
                                  paymentType: 'bam',
                                  amount: item.amountClaimed,
                                  status: 'pending',
                                  date: item.paymentDate,
                                  notes: item.notes,
                                })}
                              />
                            </div>
                          ) : (
                            <span className="text-slate-400 italic text-[11px]">Tanpa Foto</span>
                          )}
                        </td>
                        <td className="p-3 text-slate-600 max-w-[200px] truncate text-[11px]" title={item.notes}>
                          {item.notes || '-'}
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => handleOpenVerifyModal(item)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                              title="Setujui dan masukkan pembayaran ini ke data resmi"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Verifikasi & Masukkan</span>
                            </button>
                            <button
                              onClick={() => handleOpenRejectModal(item)}
                              className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-bold text-xs rounded-xl transition-all flex items-center gap-1 cursor-pointer"
                              title="Tolak bukti transfer ini dengan catatan"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Tolak</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: PENGELOLAAN ITEM BAM TERPISAH IKHWAN & AKHWAT (SECTION F & G) */}
      {/* ================================================================= */}
      {activeTopTab === 'items' && (
        <div className="space-y-6">
          {/* TAB SWITCHER: [ IKHWAN ] [ AKHWAT ] (SESUAI SECTION F) */}
          <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                onClick={() => setActiveGenderTab('ikhwan')}
                className={`flex-1 sm:flex-none px-6 py-2.5 rounded-xl font-extrabold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  activeGenderTab === 'ikhwan'
                    ? 'bg-blue-600 text-white shadow-md'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span>TAB 1: IKHWAN (LAKI-LAKI)</span>
                <span className="px-2 py-0.5 rounded-full text-xs bg-blue-800 text-blue-100">
                  {ikhwanItems.length} Item
                </span>
              </button>

              <button
                onClick={() => setActiveGenderTab('akhwat')}
                className={`flex-1 sm:flex-none px-6 py-2.5 rounded-xl font-extrabold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  activeGenderTab === 'akhwat'
                    ? 'bg-pink-600 text-white shadow-md'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span>TAB 2: AKHWAT (PEREMPUAN)</span>
                <span className="px-2 py-0.5 rounded-full text-xs bg-pink-800 text-pink-100">
                  {akhwatItems.length} Item
                </span>
              </button>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <button
                onClick={() => handleOpenAddItem(activeGenderTab)}
                className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-emerald-400" />
                <span>Tambah Item {activeGenderTab.toUpperCase()}</span>
              </button>

              <button
                onClick={() => handleSaveAllItemsToSupabase(activeGenderTab)}
                disabled={isSavingToSupabase}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4 text-emerald-200" />
                <span>{isSavingToSupabase ? 'Menyimpan ke Supabase...' : `Simpan ke Supabase (${activeGenderTab.toUpperCase()})`}</span>
              </button>
            </div>
          </div>

          {/* TOTAL BANNER UNTUK GENDER AKTIF */}
          <div className="p-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-2xl border border-slate-700 shadow flex flex-col sm:flex-row items-center justify-between gap-3">
            <div>
              <div className="text-xs text-amber-300 font-bold uppercase tracking-wider">
                Total Akumulasi Biaya Awal Masuk ({activeGenderTab.toUpperCase()})
              </div>
              <div className="text-2xl font-black text-white mt-0.5">
                Rp {(activeGenderTab === 'ikhwan'
                  ? calculateTotalFromItems(ikhwanItems)
                  : calculateTotalFromItems(akhwatItems)
                ).toLocaleString('id-ID')}
              </div>
            </div>
            <div className="text-xs text-slate-300 bg-slate-800/80 px-4 py-2 rounded-xl border border-slate-700">
              {activeGenderTab === 'ikhwan' ? ikhwanItems.length : akhwatItems.length} Rincian Komponen Terdaftar di Supabase
            </div>
          </div>

          {/* TABEL ITEM BAM GENDER AKTIF */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="font-extrabold text-slate-900 text-sm">
                Daftar Komponen Biaya Awal Masuk ({activeGenderTab.toUpperCase()})
              </h3>
              <span className="text-xs text-slate-500 font-semibold">
                Setiap perubahan akan disimpan secara permanen di database Supabase.
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[700px]">
                <thead>
                  <tr className="bg-slate-100 border-b font-bold text-slate-700 whitespace-nowrap">
                    <th className="p-3 w-14 text-center">No. Urut</th>
                    <th className="p-3">Nama Item BAM</th>
                    <th className="p-3">Nominal (Rp)</th>
                    <th className="p-3 w-20 text-center">Urutan</th>
                    <th className="p-3 w-24 text-center">Status</th>
                    <th className="p-3">Keterangan</th>
                    <th className="p-3 w-28 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {(() => {
                    const currentList = activeGenderTab === 'ikhwan' ? ikhwanItems : akhwatItems;
                    if (currentList.length === 0) {
                      return (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-slate-400 italic">
                            Belum ada item BAM untuk {activeGenderTab}. Silakan tambahkan atau upload data.
                          </td>
                        </tr>
                      );
                    }

                    return currentList.map((item, idx) => (
                      <tr key={item.id} className="hover:bg-slate-50 font-medium">
                        <td className="p-3 text-center text-slate-600 font-mono font-bold">{idx + 1}</td>
                        <td className="p-3 font-bold text-slate-900">{item.nama_item}</td>
                        <td className="p-3 font-extrabold text-emerald-700">
                          Rp {item.nominal.toLocaleString('id-ID')}
                        </td>
                        <td className="p-3 text-center font-mono text-slate-500">{item.urutan}</td>
                        <td className="p-3 text-center">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                            item.aktif !== false
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-slate-100 text-slate-600 border border-slate-300'
                          }`}>
                            {item.aktif !== false ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="p-3 text-slate-500 text-[11px] max-w-xs truncate">
                          {item.keterangan || '-'}
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => handleOpenEditItem(item)}
                              className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold rounded-lg transition-all text-xs flex items-center gap-1 cursor-pointer"
                              title="Edit Item BAM"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              onClick={() => handleDeleteItem(item.id, activeGenderTab)}
                              className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded transition-all cursor-pointer"
                              title="Hapus Item"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ));
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: UPLOAD / IMPORT DATA BAM (SECTION D & E)                    */}
      {/* ================================================================= */}
      {activeTopTab === 'upload' && (
        <div className="space-y-6">
          {/* UPLOAD INSTRUCTION CARD */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                  <Upload className="w-5 h-5 text-amber-600" />
                  <span>Upload & Validasi Data Biaya Awal Masuk (BAM)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Format yang didukung: Excel (.xlsx, .xls), CSV, atau JSON. Data akan divalidasi terlebih dahulu sebelum disimpan permanen ke database Supabase.
                </p>
              </div>

              <button
                onClick={handleDownloadTemplate}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
              >
                <Download className="w-4 h-4 text-slate-600" />
                <span>Unduh Format Template Excel</span>
              </button>
            </div>

            {/* DROPZONE / FILE SELECTOR */}
            <div className="border-2 border-dashed border-indigo-200 hover:border-indigo-400 bg-indigo-50/20 hover:bg-indigo-50/40 p-8 rounded-2xl text-center transition-all cursor-pointer">
              <label className="cursor-pointer block">
                <input
                  type="file"
                  accept=".xlsx, .xls, .csv, .json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <div className="w-14 h-14 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center mx-auto mb-3">
                  <Upload className="w-7 h-7" />
                </div>
                <div className="text-sm font-extrabold text-slate-800">
                  {uploadedFileName ? `File Terpilih: ${uploadedFileName}` : 'Klik untuk Memilih File Data BAM'}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Kolom minimal: <code className="bg-slate-100 px-1.5 py-0.5 rounded font-bold text-indigo-700">kategori/gender</code> (ikhwan/akhwat), <code className="bg-slate-100 px-1.5 py-0.5 rounded font-bold text-indigo-700">nama_item</code>, <code className="bg-slate-100 px-1.5 py-0.5 rounded font-bold text-indigo-700">nominal</code>
                </div>
              </label>
            </div>
          </div>

          {/* ALERT VALIDASI ERROR (SECTION E: "Data BAM belum dapat disimpan. Periksa baris/kolom berikut...") */}
          {validationErrors.length > 0 && (
            <div className="bg-rose-50 border-2 border-rose-300 p-5 rounded-2xl text-rose-900 space-y-3 shadow-sm animate-fade-in">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
                <h4 className="font-black text-sm text-rose-900">
                  Data BAM belum dapat disimpan. Periksa baris/kolom berikut:
                </h4>
              </div>
              <p className="text-xs text-rose-700">
                Sistem menolak menyimpan sebagian data demi menjaga konsistensi keuangan. Harap perbaiki kesalahan berikut pada file Anda lalu upload ulang:
              </p>
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-2">
                {validationErrors.map((err, idx) => (
                  <div key={idx} className="text-xs bg-white/80 p-2 rounded-lg border border-rose-200 flex items-start gap-2">
                    <span className="font-bold text-rose-800 font-mono shrink-0">
                      [Baris {err.rowNumber}]
                    </span>
                    <span className="font-semibold text-rose-700">
                      Kolom <span className="underline font-bold">{err.column}</span>: {err.message}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ALERT BERHASIL UPLOAD */}
          {uploadSuccessAlert && (
            <div className="bg-emerald-50 border-2 border-emerald-300 p-4 rounded-xl flex items-center gap-3 text-emerald-900 font-bold text-xs shadow-sm">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>{uploadSuccessAlert}</span>
            </div>
          )}

          {/* PREVIEW TABEL HASIL PARSE & TOMBOL [SIMPAN DATA BAM] (SECTION D) */}
          {previewParsedRows.length > 0 && validationErrors.length === 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden space-y-4 p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Pratinjau Data BAM Terbaca ({previewParsedRows.length} Item Valid)</span>
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Data siap disimpan ke Supabase. Periksa rincian di bawah ini sebelum menekan tombol simpan.
                  </p>
                </div>

                {/* TOMBOL EKSPLISIT: "SIMPAN DATA BAM" */}
                <button
                  onClick={handleSaveUploadedDataBam}
                  disabled={isSavingToSupabase}
                  className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm rounded-xl shadow-lg transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4 text-white" />
                  <span>{isSavingToSupabase ? 'Menyimpan ke Supabase...' : 'SIMPAN DATA BAM KE SUPABASE'}</span>
                </button>
              </div>

              <div className="overflow-x-auto max-h-96">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b font-bold text-slate-700 sticky top-0">
                      <th className="p-2.5 w-14 text-center">No. Urut</th>
                      <th className="p-2.5">Gender / Kategori</th>
                      <th className="p-2.5">Nama Item BAM</th>
                      <th className="p-2.5">Nominal (Rp)</th>
                      <th className="p-2.5 w-20 text-center">Urutan</th>
                      <th className="p-2.5">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {previewParsedRows.map((r, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2.5 text-center text-slate-600 font-mono font-bold">{idx + 1}</td>
                        <td className="p-2.5 font-bold">
                          <span className={`px-2 py-0.5 rounded text-[10px] uppercase ${
                            r.gender === 'ikhwan' ? 'bg-blue-100 text-blue-800' : 'bg-pink-100 text-pink-800'
                          }`}>
                            {r.gender}
                          </span>
                        </td>
                        <td className="p-2.5 font-bold text-slate-900">{r.nama_item}</td>
                        <td className="p-2.5 font-extrabold text-emerald-700">
                          Rp {r.nominal.toLocaleString('id-ID')}
                        </td>
                        <td className="p-2.5 text-center font-mono text-slate-500">{r.urutan}</td>
                        <td className="p-2.5 text-slate-500 text-[11px]">{r.keterangan || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL EDIT / TAMBAH ITEM BAM (SECTION G)                          */}
      {/* ================================================================= */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 border border-slate-200">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-extrabold text-slate-900 text-base">
                  {editingItem.id ? 'Edit Data BAM' : 'Tambah Data BAM Baru'}
                </h3>
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase mt-1 inline-block ${
                  editingItem.gender === 'ikhwan' ? 'bg-blue-100 text-blue-800' : 'bg-pink-100 text-pink-800'
                }`}>
                  Kategori: {editingItem.gender}
                </span>
              </div>
              <button
                onClick={() => setEditingItem(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Kategori Gender</label>
                <select
                  value={editingItem.gender}
                  onChange={e => setEditingItem({ ...editingItem, gender: e.target.value as BamGender })}
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-bold bg-white"
                >
                  <option value="ikhwan">Ikhwan (Laki-laki)</option>
                  <option value="akhwat">Akhwat (Perempuan)</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Nama Item BAM</label>
                <input
                  type="text"
                  value={editingItem.nama_item}
                  onChange={e => setEditingItem({ ...editingItem, nama_item: e.target.value })}
                  placeholder="Contoh: Paket Seragam Lengkap Ikhwan (5 Stel)"
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-semibold focus:outline-indigo-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Nominal (Rp)</label>
                <input
                  type="number"
                  value={editingItem.nominal}
                  onChange={e => setEditingItem({ ...editingItem, nominal: Number(e.target.value) })}
                  min="0"
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-extrabold text-emerald-700 focus:outline-emerald-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Urutan Tampilan</label>
                <input
                  type="number"
                  value={editingItem.urutan}
                  onChange={e => setEditingItem({ ...editingItem, urutan: Number(e.target.value) })}
                  min="1"
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-semibold"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Keterangan / Rincian</label>
                <textarea
                  value={editingItem.keterangan || ''}
                  onChange={e => setEditingItem({ ...editingItem, keterangan: e.target.value })}
                  rows={2}
                  placeholder="Keterangan tambahan item..."
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-medium"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="statusAktif"
                  checked={editingItem.aktif}
                  onChange={e => setEditingItem({ ...editingItem, aktif: e.target.checked })}
                  className="w-4 h-4 text-emerald-600 rounded cursor-pointer"
                />
                <label htmlFor="statusAktif" className="font-bold text-slate-700 cursor-pointer">
                  Status Item Aktif (Dihitung ke Total BAM)
                </label>
              </div>
            </div>

            <div className="pt-3 border-t flex justify-end gap-2">
              <button
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={handleSaveEditedItem}
                disabled={isSavingToSupabase}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingToSupabase ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL RINCIAN PEMBAYARAN PER CALON MURID (SECTION L & S)          */}
      {/* ================================================================= */}
      {selectedStudentSummary && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-black text-slate-900 text-base">
                  DATA CALON MURID & RINCIAN BAM
                </h3>
                <p className="text-xs text-slate-500">
                  Rincian tagihan BAM terperinci berdasarkan data resmi Supabase.
                </p>
              </div>
              <button
                onClick={() => setSelectedStudentSummary(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* DATA CALON MURID (SECTION L) */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
              <div className="font-extrabold text-slate-800 uppercase tracking-wide border-b pb-1 text-[11px]">
                DATA CALON MURID
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-700">
                <div>
                  <span className="text-slate-500">Nama Calon Murid:</span>{' '}
                  <strong className="text-slate-900">{selectedStudentSummary.fullName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Nomor Pendaftaran:</span>{' '}
                  <strong className="font-mono text-slate-900">{selectedStudentSummary.registrationNumber}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Jenis Kelamin:</span>{' '}
                  <strong className="text-slate-900">
                    {selectedStudentSummary.gender} ({selectedStudentSummary.rawGender})
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Status Pembayaran:</span>{' '}
                  <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                    selectedStudentSummary.status === 'Lunas'
                      ? 'bg-emerald-100 text-emerald-800'
                      : selectedStudentSummary.status === 'Diangsur'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}>
                    {selectedStudentSummary.status}
                  </span>
                </div>
              </div>
            </div>

            {/* BUKTI TRANSFER BAM JIKA TERSEDIA */}
            {selectedStudentSummary.proofUrl && (
              <div className="bg-emerald-50/60 p-3.5 rounded-xl border border-emerald-200 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3">
                  <PaymentProofThumbnail
                    pathOrUrl={selectedStudentSummary.proofUrl}
                    alt={`Bukti BAM ${selectedStudentSummary.fullName}`}
                    className="w-14 h-14 rounded-lg shrink-0 border border-emerald-300"
                    onClick={() => setActiveProofData({
                      url: selectedStudentSummary.proofUrl!,
                      studentName: selectedStudentSummary.fullName,
                      regNo: selectedStudentSummary.registrationNumber,
                      paymentType: 'bam',
                      amount: selectedStudentSummary.amountPaid,
                      status: selectedStudentSummary.status === 'Lunas' || selectedStudentSummary.status === 'Diangsur' ? 'verified' : 'pending',
                      date: selectedStudentSummary.latestPaymentDate,
                      notes: selectedStudentSummary.notes,
                    })}
                  />
                  <div>
                    <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-emerald-600" />
                      <span>Bukti Transfer BAM Tersedia</span>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      Klik thumbnail untuk melihat atau memverifikasi bukti dalam ukuran penuh
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveProofData({
                    url: selectedStudentSummary.proofUrl!,
                    studentName: selectedStudentSummary.fullName,
                    regNo: selectedStudentSummary.registrationNumber,
                    paymentType: 'bam',
                    amount: selectedStudentSummary.amountPaid,
                    status: selectedStudentSummary.status === 'Lunas' || selectedStudentSummary.status === 'Diangsur' ? 'verified' : 'pending',
                    date: selectedStudentSummary.latestPaymentDate,
                    notes: selectedStudentSummary.notes,
                  })}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 shadow-xs"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Lihat Bukti</span>
                </button>
              </div>
            )}

            {/* TABEL RINCIAN BAM (SECTION L) */}
            <div>
              <div className="font-extrabold text-slate-800 uppercase tracking-wide text-xs mb-2">
                RINCIAN ITEM BAM
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b font-bold text-slate-700">
                      <th className="p-2.5 w-14 text-center">No. Urut</th>
                      <th className="p-2.5">Item BAM</th>
                      <th className="p-2.5">Tagihan (Rp)</th>
                      <th className="p-2.5">Dibayar (Rp)</th>
                      <th className="p-2.5">Sisa (Rp)</th>
                      <th className="p-2.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {selectedStudentItemsBreakdown.map(item => (
                      <tr key={item.no} className="hover:bg-slate-50 font-medium">
                        <td className="p-2.5 text-center text-slate-600 font-mono font-bold">{item.no}</td>
                        <td className="p-2.5 font-bold text-slate-900">{item.nama_item}</td>
                        <td className="p-2.5 text-slate-700 font-semibold">
                          Rp {item.nominal.toLocaleString('id-ID')}
                        </td>
                        <td className="p-2.5 font-bold text-emerald-700">
                          Rp {item.dibayar.toLocaleString('id-ID')}
                        </td>
                        <td className="p-2.5 font-bold text-rose-600">
                          Rp {item.sisa.toLocaleString('id-ID')}
                        </td>
                        <td className="p-2.5 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            item.status === 'Lunas'
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.status === 'Diangsur'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}>
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* RIWAYAT ANGSURAN / CICILAN BAM KRONOLOGIS */}
            <BamInstallmentHistoryPanel
              records={selectedStudentSummary.allPayments}
              totalBamCost={selectedStudentSummary.totalBam}
              grossBamCost={selectedStudentSummary.grossBam}
              discount={selectedStudentSummary.discount}
              student={selectedStudentSummary.student}
              schoolInfo={effectiveSchoolInfo}
              title="Riwayat Angsuran / Cicilan BAM Calon Murid"
              compact
              onPreviewProof={(entry) =>
                setActiveProofData({
                  url: entry.proofUrl,
                  studentName: selectedStudentSummary.fullName,
                  regNo: selectedStudentSummary.registrationNumber,
                  paymentType: 'bam',
                  amount: entry.amountPaid,
                  status: entry.status,
                  date: entry.paymentDate,
                  notes: entry.notes,
                  rejectionReason: entry.rejectionReason,
                  gender: selectedStudentSummary.gender,
                })
              }
              onEditEntry={(entry) =>
                setEditPaymentTarget({
                  summary: selectedStudentSummary,
                  recordId: entry.id,
                })
              }
            />

            {/* RINGKASAN TOTAL BAM (SECTION L) */}
            <div className="bg-slate-900 text-white p-4 rounded-xl space-y-2 text-xs">
              {selectedStudentSummary.discountAmount > 0 && (
                <>
                  <div className="flex justify-between items-center text-slate-400">
                    <span>TOTAL BAM AWAL:</span>
                    <span className="font-semibold line-through">
                      Rp {selectedStudentSummary.grossBam.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-purple-300 font-bold">
                    <span>POTONGAN / DISKON ({getBamDiscountLabel(selectedStudentSummary.discount)}):</span>
                    <span>
                      -Rp {selectedStudentSummary.discountAmount.toLocaleString('id-ID')}
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between items-center text-slate-300">
                <span>{selectedStudentSummary.discountAmount > 0 ? 'TAGIHAN BERSIH BAM:' : 'TOTAL BAM:'}</span>
                <span className="font-extrabold text-white text-sm">
                  Rp {selectedStudentSummary.totalBam.toLocaleString('id-ID')}
                </span>
              </div>
              <div className="flex justify-between items-center text-emerald-400 font-bold">
                <span>TOTAL DIBAYAR:</span>
                <span className="text-sm">
                  Rp {selectedStudentSummary.amountPaid.toLocaleString('id-ID')}
                </span>
              </div>
              <div className="flex justify-between items-center text-rose-400 font-extrabold text-sm border-t border-slate-800 pt-2">
                <span>TOTAL TUNGGAKAN:</span>
                <span>
                  {selectedStudentSummary.remaining === 0 ? 'Rp 0 (Lunas)' : `Rp ${selectedStudentSummary.remaining.toLocaleString('id-ID')}`}
                </span>
              </div>
            </div>

            {/* AKSI DI MODAL */}
            <div className="pt-2 border-t flex flex-wrap items-center justify-between gap-2">
              <div>
                {selectedStudentSummary.remaining > 0 && (
                  <button
                    onClick={() => handlePrintSuratTunggakan(selectedStudentSummary)}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Cetak Surat Keterangan Tunggakan BAM</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setDiscountTargetStudent(selectedStudentSummary)}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 cursor-pointer"
                >
                  <Tag className="w-4 h-4" />
                  <span>Atur Diskon</span>
                </button>
                {(selectedStudentSummary.allPayments.length > 0 || (selectedStudentSummary.student.initialPaymentAmount || 0) > 0) && (
                  <button
                    onClick={() => setEditPaymentTarget({ summary: selectedStudentSummary })}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-xl flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                    <span>Edit Pembayaran</span>
                  </button>
                )}
                <button
                  onClick={() => {
                    handleOpenInputPayment(selectedStudentSummary);
                    setSelectedStudentSummary(null);
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 cursor-pointer"
                >
                  <DollarSign className="w-4 h-4" />
                  <span>Input Bayar Siswa Ini</span>
                </button>
                <button
                  onClick={() => setSelectedStudentSummary(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL INPUT PEMBAYARAN BAM                                        */}
      {/* ================================================================= */}
      {payingStudent && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-slate-200">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-extrabold text-slate-900 text-base">
                  Input Pembayaran BAM
                </h3>
                <p className="text-xs text-slate-500 font-semibold">
                  {payingStudent.fullName} ({payingStudent.registrationNumber})
                </p>
              </div>
              <button
                onClick={() => setPayingStudent(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl space-y-1 text-xs border border-slate-200">
              {payingStudent.discountAmount > 0 && (
                <>
                  <div className="flex justify-between text-slate-500">
                    <span>BAM Awal:</span>
                    <span className="line-through">Rp {payingStudent.grossBam.toLocaleString('id-ID')}</span>
                  </div>
                  <div className="flex justify-between text-purple-700 font-semibold">
                    <span>Potongan ({getBamDiscountLabel(payingStudent.discount)}):</span>
                    <span>-Rp {payingStudent.discountAmount.toLocaleString('id-ID')}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-slate-600">
                <span>{payingStudent.discountAmount > 0 ? 'Tagihan Bersih BAM:' : 'Total Biaya BAM:'}</span>
                <strong>Rp {payingStudent.totalBam.toLocaleString('id-ID')}</strong>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Telah Terbayar:</span>
                <strong>Rp {payingStudent.amountPaid.toLocaleString('id-ID')}</strong>
              </div>
              <div className="flex justify-between text-rose-600 font-extrabold pt-1 border-t border-slate-200">
                <span>Sisa Tunggakan Saat Ini:</span>
                <span>Rp {payingStudent.remaining.toLocaleString('id-ID')}</span>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nominal Pembayaran (Rp)</label>
                <input
                  type="number"
                  value={inputPaymentAmount}
                  onChange={e => setInputPaymentAmount(Number(e.target.value))}
                  min="1"
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-extrabold text-emerald-700 text-sm focus:outline-emerald-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Tanggal Pembayaran</label>
                <input
                  type="date"
                  value={inputPaymentDate}
                  onChange={e => setInputPaymentDate(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-semibold"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Metode Pembayaran</label>
                <select
                  value={inputPaymentMethod}
                  onChange={e => setInputPaymentMethod(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-semibold bg-white"
                >
                  <option value="Transfer Bank BSI">Transfer Bank BSI (451 - 3953157480)</option>
                  <option value="Transfer Bank Mandiri">Transfer Bank Mandiri</option>
                  <option value="Tunai di Kasir Sekolah">Tunai di Kasir Sekolah</option>
                  <option value="Virtual Account">Virtual Account</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Keterangan / Catatan</label>
                <input
                  type="text"
                  value={inputPaymentNotes}
                  onChange={e => setInputPaymentNotes(e.target.value)}
                  placeholder="Contoh: Cicilan Tahap 1 / Pelunasan BAM"
                  className="w-full p-2.5 border border-slate-300 rounded-xl font-medium"
                />
              </div>
            </div>

            <div className="pt-3 border-t flex justify-end gap-2">
              <button
                onClick={() => setPayingStudent(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={handleSaveStudentPayment}
                disabled={isSubmittingPayment}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl text-xs flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{isSubmittingPayment ? 'Menyimpan...' : 'Simpan Pembayaran'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL VERIFIKASI KETAT PEMBAYARAN BAM */}
      {verifyTargetItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 my-auto animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5 text-emerald-700" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-sm sm:text-base">
                    Verifikasi Ketat Pembayaran BAM
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Konfirmasi mutasi rekening sebelum memasukkan ke Daftar Pembayaran resmi.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setVerifyTargetItem(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Identitas Calon Murid Card */}
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Nama Siswa</span>
                <span className="font-extrabold text-slate-900 truncate block">{verifyTargetItem.studentName}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">No. Pendaftaran</span>
                <span className="font-mono font-bold text-slate-800 block">{verifyTargetItem.registrationNumber}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Kategori Gender</span>
                <span className="font-bold text-slate-800 block">{verifyTargetItem.gender}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Total BAM</span>
                <span className="font-mono font-black text-indigo-700 block">
                  Rp {verifyTargetItem.totalBam.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            {/* Bukti Transfer Box */}
            <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-amber-950 flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-amber-700" />
                  <span>Bukti Transfer yang Diunggah Calon Murid:</span>
                </span>
                {verifyTargetItem.proofUrl && (
                  <button
                    type="button"
                    onClick={() => setActiveProofData({
                      url: verifyTargetItem.proofUrl!,
                      studentName: verifyTargetItem.studentName,
                      regNo: verifyTargetItem.registrationNumber,
                      paymentType: 'bam',
                      amount: verifyTargetItem.amountClaimed,
                      status: 'pending',
                      date: verifyTargetItem.paymentDate,
                      notes: verifyTargetItem.notes,
                    })}
                    className="text-[11px] font-bold text-amber-800 hover:underline cursor-pointer"
                  >
                    🔍 Perbesar Layar Penuh
                  </button>
                )}
              </div>

              {verifyTargetItem.proofUrl ? (
                <div className="flex items-center gap-3 bg-white p-2.5 rounded-lg border border-amber-200">
                  <PaymentProofThumbnail
                    pathOrUrl={verifyTargetItem.proofUrl}
                    alt={`Bukti ${verifyTargetItem.studentName}`}
                    className="w-16 h-16 shrink-0 rounded-lg border border-slate-200 object-cover"
                    onClick={() => setActiveProofData({
                      url: verifyTargetItem.proofUrl!,
                      studentName: verifyTargetItem.studentName,
                      regNo: verifyTargetItem.registrationNumber,
                      paymentType: 'bam',
                      amount: verifyTargetItem.amountClaimed,
                      status: 'pending',
                      date: verifyTargetItem.paymentDate,
                      notes: verifyTargetItem.notes,
                    })}
                  />
                  <div className="text-xs space-y-0.5 min-w-0 flex-1">
                    <div className="text-[11px] text-slate-500">
                      Nominal Diklaim: <b className="font-mono text-emerald-800">Rp {verifyTargetItem.amountClaimed.toLocaleString('id-ID')}</b>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Tanggal Transfer: <b className="font-mono text-slate-800">{verifyTargetItem.paymentDate}</b>
                    </div>
                    {verifyTargetItem.notes && (
                      <div className="text-[10px] text-slate-600 truncate italic">
                        Catatan: "{verifyTargetItem.notes}"
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-center p-3 text-slate-400 italic text-xs">
                  Tidak ada berkas bukti gambar yang dilampirkan siswa.
                </div>
              )}
            </div>

            {/* Form Input Verifikasi */}
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    1. Nominal Terverifikasi Valid di Mutasi Bank (Rp) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    value={verifyInputAmount}
                    onChange={e => setVerifyInputAmount(Number(e.target.value))}
                    className="w-full p-2.5 border-2 border-emerald-400 rounded-xl font-mono font-black text-emerald-900 bg-emerald-50/40 text-sm focus:ring-2 focus:ring-emerald-500"
                  />
                  <span className="text-[10px] text-slate-500 mt-0.5 block">
                    Sesuaikan jika nominal di mutasi bank berbeda dari klaim siswa.
                  </span>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    2. Tanggal Transaksi / Mutasi <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={verifyInputDate}
                    onChange={e => setVerifyInputDate(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl font-semibold bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    3. Metode Pembayaran
                  </label>
                  <select
                    value={verifyInputMethod}
                    onChange={e => setVerifyInputMethod(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl font-semibold bg-white"
                  >
                    <option value="Transfer Bank BSI">Transfer Bank BSI (451 - 3953157480)</option>
                    <option value="Transfer Bank Mandiri">Transfer Bank Mandiri</option>
                    <option value="Tunai di Kasir Sekolah">Tunai di Kasir Sekolah</option>
                    <option value="Virtual Account">Virtual Account</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    4. Catatan Verifikasi Admin (Opsional)
                  </label>
                  <input
                    type="text"
                    value={verifyInputNotes}
                    onChange={e => setVerifyInputNotes(e.target.value)}
                    placeholder="Contoh: Cocok dengan mutasi BSI tgl 20/04"
                    className="w-full p-2.5 border border-slate-300 rounded-xl font-medium"
                  />
                </div>
              </div>
            </div>

            {/* Warning Callout */}
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-[11px] text-blue-900 flex items-start gap-2">
              <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                Setelah disetujui, pembayaran Rp {Number(verifyInputAmount || 0).toLocaleString('id-ID')} akan <strong>resmi masuk</strong> ke Daftar Pembayaran BAM, saldo tunggakan calon murid akan berkurang, dan muncul di Riwayat Pembayaran calon murid.
              </span>
            </div>

            {/* Footer Buttons */}
            <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifyTargetItem(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmVerifyPayment}
                disabled={isVerifying}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-xl text-xs flex items-center gap-2 shadow-lg hover:shadow-emerald-500/20 cursor-pointer disabled:opacity-50 active:scale-95 transition-all"
              >
                <Check className="w-4 h-4" />
                <span>{isVerifying ? 'Sedang Memverifikasi...' : '✓ Setujui & Masukkan ke Daftar Pembayaran'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TOLAK BUKTI TRANSFER BAM */}
      {rejectTargetItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 my-auto animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center">
                  <X className="w-5 h-5 text-rose-700" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-sm sm:text-base">
                    Tolak Bukti Transfer BAM
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Calon Murid: {rejectTargetItem.studentName} ({rejectTargetItem.registrationNumber})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setRejectTargetItem(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Alert banner */}
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 text-xs space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-rose-950">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Konsekuensi Penolakan Bukti Transfer</span>
              </div>
              <p className="text-[11px] text-rose-800 leading-relaxed">
                Pembayaran <strong>tidak akan masuk</strong> ke Daftar Pembayaran resmi. Status calon murid tetap <strong>Belum Bayar</strong>. Alasan penolakan akan dikirim ke dashboard calon murid agar dapat mengunggah bukti perbaikan.
              </p>
            </div>

            {/* Quick Reason Chips */}
            <div className="space-y-1.5 text-xs">
              <label className="font-bold text-slate-700 block">
                Pilih Alasan Cepat Penolakan:
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Bukti transfer buram / tidak terbaca jelas',
                  'Dana belum masuk ke rekening BSI sekolah',
                  'Nominal transfer tidak sesuai ketentuan BAM',
                  'Bukan nomor rekening resmi SMP Al-Hadiid',
                  'Bukti transfer terindikasi editan / tidak valid',
                ].map((chip, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setRejectReason(chip)}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300 border border-slate-200 text-slate-700 font-semibold text-[11px] rounded-lg transition-colors cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            {/* Textarea Alasan */}
            <div className="space-y-1 text-xs">
              <label className="font-bold text-slate-700 block">
                Alasan Penolakan Spesifik untuk Calon Murid <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={e => setRejectReason(e.target.value)}
                placeholder="Tuliskan catatan alasan penolakan secara jelas agar calon murid dapat memperbaikinya..."
                className="w-full p-2.5 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-rose-500 text-xs"
              />
            </div>

            {/* Footer Buttons */}
            <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTargetItem(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmRejectPayment}
                disabled={isVerifying || !rejectReason.trim()}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-black rounded-xl text-xs flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50 active:scale-95 transition-all"
              >
                <X className="w-4 h-4" />
                <span>{isVerifying ? 'Sedang Memproses...' : '✕ Konfirmasi Tolak Bukti Transfer'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL POTONGAN / DISKON BAM */}
      <BamDiscountModal
        isOpen={Boolean(discountTargetStudent)}
        student={discountTargetStudent?.student || null}
        grossBam={discountTargetStudent?.grossBam || 0}
        paidAmount={discountTargetStudent?.amountPaid || 0}
        currentDiscount={discountTargetStudent?.discount || null}
        onClose={() => setDiscountTargetStudent(null)}
        onSave={async (cfg) => {
          if (!discountTargetStudent) return;
          const target = discountTargetStudent;
          const updated = await saveStudentBamDiscount(target.student, cfg);
          setBamDiscounts(updated);
          if (selectedStudentSummary?.student.id === target.student.id) {
            const newDiscount = getStudentBamDiscount(updated, target.student);
            const { discountAmount: newDiscAmt, netBam: newNet } = computeNetBamTotal(target.grossBam, newDiscount);
            const newRem = calculateBamRemaining(newNet, target.amountPaid);
            const newStatus = getBamPaymentStatus(newNet, target.amountPaid);
            setSelectedStudentSummary({
              ...selectedStudentSummary,
              discount: newDiscount,
              discountAmount: newDiscAmt,
              totalBam: newNet,
              remaining: newRem,
              status: newStatus,
            });
          }
          const label = cfg && cfg.category !== 'none' && cfg.amount > 0
            ? `${getBamDiscountLabel(cfg)} (-Rp ${cfg.amount.toLocaleString('id-ID')})`
            : 'Tanpa potongan';
          setSaveSuccessMessage(`Potongan BAM untuk ${target.fullName} berhasil disimpan: ${label}.`);
          setTimeout(() => setSaveSuccessMessage(null), 4000);
        }}
      />

      {/* MODAL EDIT / PERBAIKI PEMBAYARAN BAM */}
      <EditBamPaymentModal
        isOpen={Boolean(editPaymentTarget)}
        student={editPaymentTarget?.summary.student || null}
        grossBam={editPaymentTarget?.summary.grossBam || 0}
        discount={editPaymentTarget?.summary.discount || null}
        totalBam={editPaymentTarget?.summary.totalBam || 0}
        currentTotalPaid={editPaymentTarget?.summary.amountPaid || 0}
        records={editPaymentTarget?.summary.allPayments || []}
        initialRecordId={editPaymentTarget?.recordId || null}
        onClose={() => setEditPaymentTarget(null)}
        onSave={handleSaveEditedBamPayment}
        onDelete={handleDeleteBamPayment}
        onOpenNewPayment={() => {
          if (editPaymentTarget?.summary) {
            handleOpenInputPayment(editPaymentTarget.summary);
          }
        }}
      />

      {/* PAYMENT PROOF MODAL */}
      <PaymentProofModal
        isOpen={!!activeProofData}
        onClose={() => setActiveProofData(null)}
        data={activeProofData}
      />
    </div>
  );
};
