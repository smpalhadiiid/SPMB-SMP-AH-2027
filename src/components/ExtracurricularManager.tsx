import React, { useRef, useState } from 'react';
import { ExtracurricularItem } from '../types';
import { DEFAULT_EXTRACURRICULARS } from '../data/initialData';
import Swal from 'sweetalert2';
import {
  Plus,
  Trash2,
  Edit,
  Upload,
  Image as ImageIcon,
  Clock,
  X,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Eye,
  EyeOff,
  Check,
  Loader2,
  Sparkles,
  AlertCircle,
  User,
} from 'lucide-react';

interface ExtracurricularManagerProps {
  items: ExtracurricularItem[];
  onChange: (updated: ExtracurricularItem[]) => void;
  onSaveNow?: (updated: ExtracurricularItem[]) => void;
}

const CATEGORY_SUGGESTIONS = [
  'Olahraga',
  'Olahraga Sunnah',
  'Kepanduan & Karakter',
  'Bela Diri',
  'Akademik & Sains',
  'Bahasa',
  'Teknologi & Kreativitas',
  'Seni & Budaya',
];

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB raw input
const MAX_WIDTH = 960;
const JPEG_QUALITY = 0.8;

/**
 * Resize and compress uploaded image on client side using canvas so that
 * it stores reliably inside WebsiteConfig JSON & loads quickly on the landing page.
 */
async function compressImageToDataUrl(file: File): Promise<{ dataUrl: string; sizeKb: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File yang dipilih bukan gambar yang valid.'));
      img.onload = () => {
        const scale = img.width > MAX_WIDTH ? MAX_WIDTH / img.width : 1;
        const targetWidth = Math.max(1, Math.round(img.width * scale));
        const targetHeight = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser tidak mendukung pemrosesan gambar.'));
          return;
        }

        // Fill white background for transparent PNGs converted to JPEG
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        const approxBytes = Math.round((dataUrl.length * 3) / 4);
        resolve({ dataUrl, sizeKb: Math.max(1, Math.round(approxBytes / 1024)) });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function estimateDataUrlKb(dataUrl?: string): number | null {
  if (!dataUrl || !dataUrl.startsWith('data:')) return null;
  return Math.max(1, Math.round(((dataUrl.length * 3) / 4) / 1024));
}

export const ExtracurricularManager: React.FC<ExtracurricularManagerProps> = ({
  items,
  onChange,
  onSaveNow,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<ExtracurricularItem>({
    id: '',
    name: '',
    schedule: '',
    category: 'Olahraga',
    instructor: '',
    description: '',
    imageUrl: '',
    isActive: true,
  });
  const [formError, setFormError] = useState('');
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [uploadedSizeKb, setUploadedSizeKb] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const commitUpdate = (updated: ExtracurricularItem[], autoSave = false) => {
    onChange(updated);
    if (autoSave && onSaveNow) {
      onSaveNow(updated);
    }
  };

  const openAddModal = () => {
    setEditingId(null);
    setFormState({
      id: `ekskul-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: '',
      schedule: '',
      category: 'Olahraga',
      instructor: '',
      description: '',
      imageUrl: '',
      isActive: true,
    });
    setUploadedSizeKb(null);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (item: ExtracurricularItem) => {
    setEditingId(item.id);
    setFormState({
      id: item.id,
      name: item.name || '',
      schedule: item.schedule || '',
      category: item.category || '',
      instructor: item.instructor || '',
      description: item.description || '',
      imageUrl: item.imageUrl || '',
      isActive: item.isActive !== false,
    });
    setUploadedSizeKb(estimateDataUrlKb(item.imageUrl));
    setFormError('');
    setModalOpen(true);
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFormError('');
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setFormError('Format gambar harus JPG, PNG, atau WebP.');
      e.target.value = '';
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setFormError('Ukuran file gambar maksimal 5 MB.');
      e.target.value = '';
      return;
    }

    setIsProcessingImage(true);
    try {
      const { dataUrl, sizeKb } = await compressImageToDataUrl(file);
      setFormState((prev) => ({ ...prev, imageUrl: dataUrl }));
      setUploadedSizeKb(sizeKb);
    } catch (err: any) {
      setFormError(err?.message || 'Gagal memproses gambar kegiatan.');
    } finally {
      setIsProcessingImage(false);
      e.target.value = '';
    }
  };

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = formState.name.trim();
    const trimmedSchedule = formState.schedule.trim();

    if (!trimmedName) {
      setFormError('Nama kegiatan wajib diisi.');
      return;
    }
    if (!trimmedSchedule) {
      setFormError('Jadwal kegiatan wajib diisi (contoh: Sabtu, 08.00 - 10.00 WIB).');
      return;
    }

    const cleanedItem: ExtracurricularItem = {
      ...formState,
      name: trimmedName,
      schedule: trimmedSchedule,
      category: formState.category?.trim() || '',
      instructor: formState.instructor?.trim() || '',
      description: formState.description?.trim() || '',
      imageUrl: formState.imageUrl || '',
      isActive: formState.isActive !== false,
    };

    const nextList = editingId
      ? items.map((item) => (item.id === editingId ? cleanedItem : item))
      : [...items, cleanedItem];

    commitUpdate(nextList, true);
    setModalOpen(false);

    Swal.fire({
      icon: 'success',
      title: editingId ? 'Kegiatan Diperbarui' : 'Kegiatan Ditambahkan',
      text: `"${cleanedItem.name}" telah ${editingId ? 'diperbarui' : 'ditambahkan'} dan disimpan ke tampilan website.`,
      timer: 2000,
      showConfirmButton: false,
    });
  };

  const handleDeleteItem = async (item: ExtracurricularItem) => {
    const res = await Swal.fire({
      title: 'Hapus Kegiatan Ekstrakurikuler?',
      text: `Kegiatan "${item.name}" akan dihapus dari halaman depan website.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Ya, Hapus',
      cancelButtonText: 'Batal',
    });

    if (!res.isConfirmed) return;
    const nextList = items.filter((entry) => entry.id !== item.id);
    commitUpdate(nextList, true);

    Swal.fire({
      icon: 'success',
      title: 'Berhasil Dihapus',
      text: `Kegiatan "${item.name}" telah dihapus.`,
      timer: 1800,
      showConfirmButton: false,
    });
  };

  const handleToggleActive = (id: string) => {
    const nextList = items.map((item) =>
      item.id === id ? { ...item, isActive: item.isActive === false ? true : false } : item
    );
    commitUpdate(nextList, true);
  };

  const handleMove = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= items.length) return;
    const nextList = [...items];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(targetIndex, 0, moved);
    commitUpdate(nextList, true);
  };

  const handleResetDefault = async () => {
    const res = await Swal.fire({
      title: 'Reset ke Daftar Default?',
      text: 'Daftar ekstrakurikuler akan dikembalikan ke 9 kegiatan bawaan sekolah (foto yang sudah diunggah akan terganti).',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#059669',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Ya, Reset',
      cancelButtonText: 'Batal',
    });

    if (!res.isConfirmed) return;
    commitUpdate(DEFAULT_EXTRACURRICULARS, true);
    Swal.fire({
      icon: 'success',
      title: 'Daftar Direset',
      text: 'Kegiatan ekstrakurikuler berhasil dikembalikan ke bawaan sekolah.',
      timer: 1800,
      showConfirmButton: false,
    });
  };

  const withPhotoCount = items.filter((item) => Boolean(item.imageUrl?.trim())).length;
  const activeCount = items.filter((item) => item.isActive !== false).length;

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-600" />
            <span>Kelola Kegiatan Ekstrakurikuler (Landing Page)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Upload gambar kegiatan, atur nama kegiatan, dan tentukan jadwal yang tampil di halaman depan.
            Perubahan disimpan otomatis saat Anda menekan tombol simpan kegiatan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-full">
            {activeCount} Aktif
          </span>
          <span className="text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 px-2.5 py-1 rounded-full">
            {withPhotoCount}/{items.length} Berfoto
          </span>
          <button
            type="button"
            onClick={handleResetDefault}
            className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Default</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Kegiatan</span>
          </button>
        </div>
      </div>

      {/* Cards Grid */}
      {items.length === 0 ? (
        <div className="p-10 text-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50">
          <ImageIcon className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <div className="text-sm font-bold text-slate-700">Belum ada kegiatan ekstrakurikuler</div>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            Klik tombol &ldquo;Tambah Kegiatan&rdquo; untuk mulai menambahkan foto, nama, dan jadwal kegiatan.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Kegiatan Pertama</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item, idx) => {
            const hasImage = Boolean(item.imageUrl && item.imageUrl.trim());
            const isActive = item.isActive !== false;

            return (
              <div
                key={item.id}
                className={`rounded-2xl border overflow-hidden flex flex-col transition-all ${
                  isActive
                    ? 'bg-white border-slate-200 hover:border-emerald-300 shadow-sm'
                    : 'bg-slate-50 border-slate-200/80 opacity-75'
                }`}
              >
                {/* Thumbnail Preview */}
                <div className="relative aspect-[16/10] bg-slate-100 overflow-hidden">
                  {hasImage ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 bg-slate-100 p-4 text-center">
                      <ImageIcon className="w-8 h-8 mb-1.5 text-slate-300" />
                      <span className="text-[11px] font-medium">Belum ada foto kegiatan</span>
                    </div>
                  )}

                  {/* Top status pills */}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    {!isActive && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900/80 text-white">
                        Disembunyikan
                      </span>
                    )}
                    {item.category && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/95 text-slate-800 shadow-sm">
                        {item.category}
                      </span>
                    )}
                  </div>

                  {/* Quick Upload/Edit overlay trigger */}
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="absolute bottom-2.5 right-2.5 px-2.5 py-1.5 rounded-lg bg-slate-950/75 hover:bg-slate-950 text-white text-[11px] font-semibold flex items-center gap-1.5 backdrop-blur-sm transition-colors cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>{hasImage ? 'Ganti Foto' : 'Upload Foto'}</span>
                  </button>
                </div>

                {/* Details */}
                <div className="p-4 flex-1 flex flex-col gap-2">
                  <div className="font-bold text-sm text-slate-900 leading-snug">
                    {item.name}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{item.schedule || 'Belum diatur'}</span>
                  </div>
                  {item.instructor && (
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <User className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.instructor}</span>
                    </div>
                  )}
                  {item.description && (
                    <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                      {item.description}
                    </p>
                  )}

                  {/* Action Toolbar */}
                  <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleMove(idx, 'up')}
                        disabled={idx === 0}
                        title="Geser ke atas"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(idx, 'down')}
                        disabled={idx === items.length - 1}
                        title="Geser ke bawah"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(item.id)}
                        title={isActive ? 'Sembunyikan dari halaman depan' : 'Tampilkan di halaman depan'}
                        className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                          isActive
                            ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            : 'border-slate-200 text-slate-500 hover:bg-slate-100'
                        }`}
                      >
                        {isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Edit className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item)}
                        title="Hapus kegiatan"
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="sticky top-0 z-10 bg-white px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h4 className="text-base font-extrabold text-slate-900">
                  {editingId ? 'Edit Kegiatan Ekstrakurikuler' : 'Tambah Kegiatan Ekstrakurikuler'}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Lengkapi foto dokumentasi, nama kegiatan, dan jadwal latihan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Image Upload Section */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Upload Gambar Kegiatan
                </label>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleImageFileChange}
                  className="hidden"
                />

                {formState.imageUrl ? (
                  <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                    <img
                      src={formState.imageUrl}
                      alt="Pratinjau gambar kegiatan"
                      className="w-full aspect-[16/9] object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-slate-950/80 via-slate-950/40 to-transparent flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-white">
                        {uploadedSizeKb ? `Ukuran tersimpan: ~${uploadedSizeKb} KB` : 'Foto kegiatan siap ditampilkan'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isProcessingImage}
                          className="px-3 py-1.5 rounded-lg bg-white text-slate-900 hover:bg-slate-100 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Ganti</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormState((prev) => ({ ...prev, imageUrl: '' }));
                            setUploadedSizeKb(null);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isProcessingImage}
                    className="w-full p-6 rounded-2xl border-2 border-dashed border-slate-300 hover:border-emerald-400 bg-slate-50 hover:bg-emerald-50/40 transition-all flex flex-col items-center justify-center text-center gap-2 cursor-pointer"
                  >
                    {isProcessingImage ? (
                      <>
                        <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
                        <span className="text-xs font-semibold text-emerald-700">
                          Mengompresi &amp; memproses gambar...
                        </span>
                      </>
                    ) : (
                      <>
                        <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                          <Upload className="w-6 h-6" />
                        </div>
                        <div className="text-xs font-bold text-slate-800">
                          Klik untuk memilih gambar kegiatan
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Format JPG, PNG, atau WebP (maks. 5 MB). Otomatis dikompres agar ringan dimuat.
                        </div>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Nama Kegiatan */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Kegiatan <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={formState.name}
                  onChange={(e) => setFormState((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Contoh: Panahan, Pramuka SIT, Futsal..."
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Jadwal Kegiatan */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Jadwal Kegiatan <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={formState.schedule}
                  onChange={(e) => setFormState((prev) => ({ ...prev, schedule: e.target.value }))}
                  placeholder="Contoh: Sabtu, 08.00 - 10.00 WIB"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Kategori & Pembina */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Kategori
                  </label>
                  <input
                    type="text"
                    list="ekskul-category-list"
                    value={formState.category || ''}
                    onChange={(e) => setFormState((prev) => ({ ...prev, category: e.target.value }))}
                    placeholder="Contoh: Olahraga"
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <datalist id="ekskul-category-list">
                    {CATEGORY_SUGGESTIONS.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Pembina / Pelatih (Opsional)
                  </label>
                  <input
                    type="text"
                    value={formState.instructor || ''}
                    onChange={(e) => setFormState((prev) => ({ ...prev, instructor: e.target.value }))}
                    placeholder="Contoh: Ust. Fauzan"
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Deskripsi */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Deskripsi Singkat (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={formState.description || ''}
                  onChange={(e) => setFormState((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Jelaskan singkat tujuan atau aktivitas kegiatan ini..."
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Status Tampil */}
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formState.isActive !== false}
                  onChange={(e) => setFormState((prev) => ({ ...prev, isActive: e.target.checked }))}
                  className="w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500"
                />
                <span className="text-xs font-semibold text-slate-700">
                  Tampilkan kegiatan ini di Landing Page
                </span>
              </label>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveItem}
                  disabled={isProcessingImage}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{editingId ? 'Simpan Perubahan' : 'Simpan Kegiatan'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
