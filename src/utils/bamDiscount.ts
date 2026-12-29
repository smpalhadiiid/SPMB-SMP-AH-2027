import { BamDiscountCategory, BamDiscountConfig, StudentData } from '../types';
import { fetchSupabaseState, saveSupabaseState } from './supabaseClient';

export const BAM_DISCOUNT_STORAGE_KEY = 'alhadiid_spmb_bam_discounts';
export const BAM_DISCOUNT_SUPABASE_KEY = 'bam_discounts';
export const BAM_DISCOUNT_UPDATED_EVENT = 'spmb_bam_discounts_updated';

export const BAM_DISCOUNT_PRESETS: Record<
  BamDiscountCategory,
  { label: string; shortLabel: string; defaultAmount: number; description: string }
> = {
  none: {
    label: 'Tidak Ada Potongan',
    shortLabel: 'Tanpa Diskon',
    defaultAmount: 0,
    description: 'Mengikuti total biaya awal masuk normal sesuai gender.',
  },
  saudara: {
    label: 'Kategori Saudara',
    shortLabel: 'Saudara',
    defaultAmount: 1000000,
    description: 'Potongan khusus bagi calon murid yang memiliki saudara kandung di sekolah.',
  },
  melanjutkan: {
    label: 'Kategori Melanjutkan',
    shortLabel: 'Melanjutkan',
    defaultAmount: 2125000,
    description: 'Potongan khusus bagi alumni / murid yang melanjutkan dari unit sebelumnya.',
  },
  lainnya: {
    label: 'Kategori Lainnya (Manual)',
    shortLabel: 'Lainnya',
    defaultAmount: 0,
    description: 'Nominal potongan diisi secara manual sesuai kebijakan/SK panitia.',
  },
};

export function getBamDiscountDefaultAmount(category: BamDiscountCategory): number {
  return BAM_DISCOUNT_PRESETS[category]?.defaultAmount ?? 0;
}

export function getBamDiscountLabel(discount?: BamDiscountConfig | null): string {
  if (!discount || discount.category === 'none' || (Number(discount.amount) || 0) <= 0) {
    return 'Tidak Ada Potongan';
  }
  const preset = BAM_DISCOUNT_PRESETS[discount.category];
  if (discount.category === 'lainnya' && discount.notes?.trim()) {
    return `Lainnya (${discount.notes.trim()})`;
  }
  return preset?.shortLabel || 'Potongan';
}

export function computeNetBamTotal(
  grossBam: number,
  discount?: BamDiscountConfig | null
): {
  grossBam: number;
  discountAmount: number;
  netBam: number;
} {
  const safeGross = Math.max(0, Number(grossBam) || 0);
  const rawDiscount =
    discount && discount.category !== 'none' ? Math.max(0, Number(discount.amount) || 0) : 0;
  const discountAmount = Math.min(safeGross, rawDiscount);
  const netBam = Math.max(0, safeGross - discountAmount);
  return { grossBam: safeGross, discountAmount, netBam };
}

export function getStoredBamDiscounts(): Record<string, BamDiscountConfig> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(BAM_DISCOUNT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalBamDiscounts(map: Record<string, BamDiscountConfig>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(BAM_DISCOUNT_STORAGE_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent(BAM_DISCOUNT_UPDATED_EVENT, { detail: map }));
  } catch (err) {
    console.warn('[BamDiscount] Failed to save localStorage:', err);
  }
}

export async function fetchBamDiscountsFromSupabase(): Promise<Record<string, BamDiscountConfig>> {
  try {
    const remote = await fetchSupabaseState<Record<string, BamDiscountConfig>>(BAM_DISCOUNT_SUPABASE_KEY);
    if (remote && typeof remote === 'object') {
      saveLocalBamDiscounts(remote);
      return remote;
    }
  } catch (err) {
    console.warn('[BamDiscount] fetchBamDiscountsFromSupabase warning:', err);
  }
  return getStoredBamDiscounts();
}

export function getStudentBamDiscount(
  map: Record<string, BamDiscountConfig>,
  student?: Partial<StudentData> | null
): BamDiscountConfig | null {
  if (!map || !student) return null;
  const byId = student.id ? map[student.id] : undefined;
  if (byId && byId.category !== 'none' && (Number(byId.amount) || 0) > 0) return byId;
  const byReg = student.registrationNumber ? map[student.registrationNumber] : undefined;
  if (byReg && byReg.category !== 'none' && (Number(byReg.amount) || 0) > 0) return byReg;
  return null;
}

export async function saveStudentBamDiscount(
  student: Pick<StudentData, 'id' | 'registrationNumber'>,
  config: BamDiscountConfig | null
): Promise<Record<string, BamDiscountConfig>> {
  const current = { ...(await fetchBamDiscountsFromSupabase().catch(() => getStoredBamDiscounts())) };
  const key = student.id || student.registrationNumber;
  if (!key) return current;

  if (!config || config.category === 'none' || (Number(config.amount) || 0) <= 0) {
    delete current[key];
    if (student.registrationNumber) delete current[student.registrationNumber];
  } else {
    const cleaned: BamDiscountConfig = {
      category: config.category,
      amount: Math.max(0, Math.round(Number(config.amount) || 0)),
      notes: config.notes?.trim() || undefined,
      updatedAt: new Date().toISOString(),
      updatedBy: config.updatedBy || 'Admin SPMB',
    };
    current[key] = cleaned;
  }

  saveLocalBamDiscounts(current);
  try {
    await saveSupabaseState(BAM_DISCOUNT_SUPABASE_KEY, current);
  } catch (err) {
    console.warn('[BamDiscount] saveSupabaseState warning:', err);
  }
  return current;
}
