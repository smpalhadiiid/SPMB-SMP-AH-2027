import { jsPDF } from 'jspdf';
import { BamPaymentRecord, SchoolInfo, StudentData } from '../types';

export type NormalizedPaymentVerification = 'verified' | 'pending' | 'rejected';

export interface BamInstallmentEntry {
  id: string;
  transactionNumber: string;
  receiptNumber?: string;
  paymentDate: string;
  createdAt?: string;
  amountPaid: number;
  status: NormalizedPaymentVerification;
  installmentLabel: string;
  sequenceNumber: number | null; // 1, 2, 3... only for verified payments
  cumulativePaid: number;
  remainingBalance: number;
  paymentMethod: string;
  bankName?: string;
  notes?: string;
  proofUrl?: string;
  verifiedAt?: string;
  verifiedBy?: string;
  rejectionReason?: string;
  isSettledByThisPayment: boolean;
}

export interface BamInstallmentSummary {
  totalBamCost: number;
  totalVerifiedPaid: number;
  totalPendingAmount: number;
  totalRejectedAmount: number;
  remainingBalance: number;
  progressPercent: number;
  verifiedCount: number;
  pendingCount: number;
  rejectedCount: number;
  overallStatus: 'Lunas' | 'Diangsur' | 'Menunggu Verifikasi' | 'Belum Bayar';
  entries: BamInstallmentEntry[];
}

export function formatRupiah(amount: number): string {
  return `Rp ${Math.round(Number(amount) || 0).toLocaleString('id-ID')}`;
}

export function formatIndonesianDate(dateStr?: string): string {
  if (!dateStr) return '-';
  const cleaned = dateStr.trim();
  const parsed = new Date(cleaned.includes('T') ? cleaned : `${cleaned}T00:00:00`);
  if (isNaN(parsed.getTime())) {
    return cleaned.split('T')[0] || '-';
  }
  return parsed.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatPaymentMethodLabel(method?: string, bankName?: string): string {
  const raw = (method || '').trim().toLowerCase();
  if (!raw || raw === 'manual_transfer' || raw === 'transfer_manual') {
    return bankName ? `Transfer Bank (${bankName})` : 'Transfer Bank (Manual)';
  }
  if (raw === 'cash' || raw === 'tunai') return 'Tunai / Kasir Sekolah';
  if (raw === 'qris') return 'QRIS';
  if (raw === 'va' || raw === 'virtual_account') return 'Virtual Account';
  return method || (bankName ? `Transfer ${bankName}` : 'Transfer Bank');
}

export function resolveVerificationStatus(record: Partial<BamPaymentRecord>): NormalizedPaymentVerification {
  const s = (record.status || '').toLowerCase();
  const vs = (record.verificationStatus || '').toLowerCase();
  if (s === 'rejected' || vs === 'rejected') return 'rejected';
  if (s === 'pending' || vs === 'pending') return 'pending';
  if (s === 'verified' || vs === 'verified') return 'verified';
  if (record.paymentStatus === 'Lunas' || record.paymentStatus === 'LUNAS' || record.paymentStatus === 'Diangsur' || record.paymentStatus === 'SEBAGIAN') {
    return 'verified';
  }
  return 'pending';
}

function getSortableTimestamp(dateStr?: string, createdAt?: string): number {
  if (dateStr) {
    const t = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`).getTime();
    if (!isNaN(t)) return t;
  }
  if (createdAt) {
    const t = new Date(createdAt).getTime();
    if (!isNaN(t)) return t;
  }
  return 0;
}

/**
 * Normalisasi, urutkan kronologis (paling awal -> terbaru), dan hitung
 * akumulasi terbayar & sisa tagihan pada setiap angsuran/cicilan BAM.
 */
export function buildBamInstallmentSummary(
  rawRecords: BamPaymentRecord[],
  totalBamCost: number,
  student?: Partial<StudentData>
): BamInstallmentSummary {
  const safeTotal = Math.max(0, Number(totalBamCost) || 0);

  // Deduplikasi berdasarkan ID transaksi (agar tidak menggandakan record lokal vs Supabase)
  const uniqueMap = new Map<string, BamPaymentRecord>();
  for (const r of rawRecords || []) {
    if (!r) continue;
    const key = r.id || `${r.studentId}-${r.paymentDate}-${r.amountPaid}-${r.transactionNumber}`;
    const existing = uniqueMap.get(key);
    if (!existing) {
      uniqueMap.set(key, r);
    } else {
      // Utamakan record dengan bukti / status lebih spesifik
      uniqueMap.set(key, {
        ...existing,
        ...r,
        proofUrl: r.proofUrl || existing.proofUrl,
        verifiedAt: r.verifiedAt || existing.verifiedAt,
        rejectionReason: r.rejectionReason || existing.rejectionReason,
      });
    }
  }

  // Fallback jika ada data terverifikasi di students.initialPaymentAmount tetapi belum ada row di tabel payments
  const recordsList = Array.from(uniqueMap.values());
  const verifiedFromRecords = recordsList
    .filter((r) => resolveVerificationStatus(r) === 'verified')
    .reduce((acc, r) => acc + (Number(r.amountPaid) || 0), 0);

  if (
    student &&
    student.initialPaymentStatus === 'verified' &&
    Number(student.initialPaymentAmount) > verifiedFromRecords &&
    recordsList.filter((r) => resolveVerificationStatus(r) === 'verified').length === 0
  ) {
    recordsList.push({
      id: `summary-${student.id || 'std'}`,
      transactionNumber: `BAM-${student.registrationNumber || 'VERIF'}`,
      registrationNumber: student.registrationNumber || '',
      studentId: student.id || '',
      studentName: student.fullName || '',
      gender: student.gender === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
      paymentDate: student.initialPaymentDate || student.updatedAt || student.createdAt || '',
      totalBamCost: safeTotal,
      amountPaid: Number(student.initialPaymentAmount) || 0,
      installmentType: Number(student.initialPaymentAmount) >= safeTotal ? 'Lunas' : 'Cicilan 1',
      paymentStatus: Number(student.initialPaymentAmount) >= safeTotal ? 'Lunas' : 'Diangsur',
      paymentMethod: 'Transfer Bank',
      totalPaidToDate: Number(student.initialPaymentAmount) || 0,
      remainingBalance: Math.max(0, safeTotal - (Number(student.initialPaymentAmount) || 0)),
      proofUrl: student.initialPaymentProofUrl,
      status: 'verified',
      verificationStatus: 'verified',
      notes: student.initialPaymentNotes || 'Pembayaran BAM tercatat di sistem',
    });
  }

  // Urutkan kronologis dari transaksi terlama ke terbaru untuk perhitungan saldo berjalan
  const chronological = [...recordsList].sort((a, b) => {
    const tA = getSortableTimestamp(a.paymentDate, a.createdAt);
    const tB = getSortableTimestamp(b.paymentDate, b.createdAt);
    if (tA !== tB) return tA - tB;
    return getSortableTimestamp(a.createdAt) - getSortableTimestamp(b.createdAt);
  });

  let runningVerifiedPaid = 0;
  let seq = 0;
  let pendingTotal = 0;
  let rejectedTotal = 0;
  let pendingCount = 0;
  let rejectedCount = 0;

  const entries: BamInstallmentEntry[] = chronological.map((r, idx) => {
    const status = resolveVerificationStatus(r);
    const amount = Math.max(0, Number(r.amountPaid) || 0);
    let sequenceNumber: number | null = null;
    let isSettledByThisPayment = false;
    let installmentLabel = '';

    if (status === 'verified') {
      seq += 1;
      sequenceNumber = seq;
      runningVerifiedPaid += amount;
      isSettledByThisPayment = safeTotal > 0 && runningVerifiedPaid >= safeTotal;
      if (isSettledByThisPayment) {
        installmentLabel = seq === 1 ? 'Lunas Langsung' : `Angsuran ke-${seq} (Pelunasan)`;
      } else {
        installmentLabel = `Angsuran ke-${seq}`;
      }
    } else if (status === 'pending') {
      pendingTotal += amount;
      pendingCount += 1;
      installmentLabel = 'Menunggu Verifikasi';
    } else {
      rejectedTotal += amount;
      rejectedCount += 1;
      installmentLabel = 'Ditolak Admin';
    }

    const remainingAfter = Math.max(0, safeTotal - runningVerifiedPaid);

    return {
      id: r.id || `bam-entry-${idx}`,
      transactionNumber: r.receiptNumber || r.transactionNumber || `TRX-BAM-${idx + 1}`,
      receiptNumber: r.receiptNumber,
      paymentDate: r.paymentDate || r.createdAt || '',
      createdAt: r.createdAt,
      amountPaid: amount,
      status,
      installmentLabel,
      sequenceNumber,
      cumulativePaid: runningVerifiedPaid,
      remainingBalance: remainingAfter,
      paymentMethod: formatPaymentMethodLabel(r.paymentMethod),
      notes: r.notes,
      proofUrl: r.proofUrl,
      verifiedAt: r.verifiedAt,
      verifiedBy: r.verifiedBy,
      rejectionReason: r.rejectionReason,
      isSettledByThisPayment,
    };
  });

  // Fallback jika verified amount di student record lebih besar dari akumulasi record
  const effectiveVerifiedPaid =
    student?.initialPaymentStatus === 'verified' && Number(student.initialPaymentAmount) > runningVerifiedPaid
      ? Number(student.initialPaymentAmount)
      : runningVerifiedPaid;

  const remainingBalance = Math.max(0, safeTotal - effectiveVerifiedPaid);
  const progressPercent = safeTotal > 0
    ? Math.min(100, Math.round((effectiveVerifiedPaid / safeTotal) * 100))
    : 0;

  let overallStatus: BamInstallmentSummary['overallStatus'] = 'Belum Bayar';
  if (safeTotal > 0 && effectiveVerifiedPaid >= safeTotal) {
    overallStatus = 'Lunas';
  } else if (effectiveVerifiedPaid > 0) {
    overallStatus = 'Diangsur';
  } else if (pendingCount > 0 || student?.initialPaymentStatus === 'pending') {
    overallStatus = 'Menunggu Verifikasi';
  }

  return {
    totalBamCost: safeTotal,
    totalVerifiedPaid: effectiveVerifiedPaid,
    totalPendingAmount: pendingTotal,
    totalRejectedAmount: rejectedTotal,
    remainingBalance,
    progressPercent,
    verifiedCount: seq,
    pendingCount,
    rejectedCount,
    overallStatus,
    entries,
  };
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function buildBamHistoryPrintableHtml(
  summary: BamInstallmentSummary,
  student: Partial<StudentData>,
  schoolInfo?: Partial<SchoolInfo>
): string {
  const schoolName = schoolInfo?.name || 'SMP AL-HADIID CILEUNGSI';
  const schoolAddress = schoolInfo?.address || 'Jl. Melati 1 Perumahan Cileungsi Indah, Cileungsi, Kab. Bogor';
  const schoolPhone = schoolInfo?.phone || '';
  const academicYear = schoolInfo?.academicYear || '2027/2028';
  const printedAt = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const genderLabel =
    (student.gender || '').toLowerCase().includes('perempuan') ? 'Akhwat (Perempuan)' : 'Ikhwan (Laki-laki)';

  const rowsHtml = summary.entries.length === 0
    ? `<tr><td colspan="7" style="text-align:center;padding:24px;color:#64748b;font-style:italic;">Belum ada riwayat transaksi pembayaran BAM yang tercatat.</td></tr>`
    : summary.entries.map((entry, idx) => {
        const statusColor =
          entry.status === 'verified'
            ? 'background:#dcfce7;color:#166534;border:1px solid #86efac;'
            : entry.status === 'pending'
            ? 'background:#fef3c7;color:#92400e;border:1px solid #fcd34d;'
            : 'background:#ffe4e6;color:#9f1239;border:1px solid #fda4af;';
        const statusLabel =
          entry.status === 'verified'
            ? 'Terverifikasi'
            : entry.status === 'pending'
            ? 'Menunggu'
            : 'Ditolak';

        return `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>
              <div style="font-weight:700;color:#0f172a;">${escapeHtml(entry.installmentLabel)}</div>
              <div style="font-size:10px;color:#64748b;font-family:monospace;">${escapeHtml(entry.transactionNumber)}</div>
            </td>
            <td>${escapeHtml(formatIndonesianDate(entry.paymentDate))}</td>
            <td style="text-align:right;font-family:monospace;font-weight:700;color:#047857;">${escapeHtml(formatRupiah(entry.amountPaid))}</td>
            <td style="text-align:right;font-family:monospace;font-weight:600;color:#0f172a;">
              ${entry.status === 'verified' ? escapeHtml(formatRupiah(entry.cumulativePaid)) : '-'}
            </td>
            <td style="text-align:right;font-family:monospace;font-weight:700;color:${entry.remainingBalance === 0 && entry.status === 'verified' ? '#047857' : '#be123c'};">
              ${entry.status === 'verified' ? escapeHtml(formatRupiah(entry.remainingBalance)) : '-'}
            </td>
            <td style="text-align:center;">
              <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:700;${statusColor}">${statusLabel}</span>
              ${entry.notes ? `<div style="font-size:9px;color:#64748b;margin-top:2px;">${escapeHtml(entry.notes)}</div>` : ''}
            </td>
          </tr>
        `;
      }).join('');

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Riwayat Angsuran BAM - ${escapeHtml(student.fullName || 'Calon Murid')}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #fff; font-size: 12px; }
    .kop { border-bottom: 3px double #065f46; padding-bottom: 12px; margin-bottom: 18px; text-align: center; }
    .kop h1 { margin: 0; font-size: 18px; color: #064e3b; letter-spacing: 0.4px; }
    .kop p { margin: 3px 0 0; font-size: 11px; color: #475569; }
    .doc-title { text-align: center; margin-bottom: 16px; }
    .doc-title h2 { margin: 0; font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px; color: #0f172a; }
    .doc-title span { font-size: 11px; color: #64748b; }
    .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; margin-bottom: 16px; font-size: 11px; }
    .info-row { display: flex; justify-content: space-between; gap: 8px; }
    .info-label { color: #64748b; }
    .info-val { font-weight: 700; color: #0f172a; text-align: right; }
    .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 16px; }
    .summary-card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #fff; }
    .summary-card .label { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .summary-card .value { font-size: 13px; font-weight: 800; font-family: monospace; margin-top: 3px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 11px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 8px; vertical-align: top; }
    th { background: #064e3b; color: #fff; font-size: 10px; text-transform: uppercase; letter-spacing: 0.3px; }
    tr:nth-child(even) td { background: #f8fafc; }
    .footer-sign { margin-top: 28px; display: flex; justify-content: flex-end; }
    .sign-box { width: 220px; text-align: center; font-size: 11px; }
    .sign-space { height: 52px; }
    @media print {
      body { padding: 10px; }
    }
  </style>
</head>
<body>
  <div class="kop">
    <h1>${escapeHtml(schoolName)}</h1>
    <p>${escapeHtml(schoolAddress)}${schoolPhone ? ` • Telp: ${escapeHtml(schoolPhone)}` : ''}</p>
    <p>Panitia Sistem Penerimaan Murid Baru (SPMB) TP ${escapeHtml(academicYear)}</p>
  </div>

  <div class="doc-title">
    <h2>Rekapitulasi Riwayat Angsuran / Cicilan BAM</h2>
    <span>Dicetak pada: ${escapeHtml(printedAt)}</span>
  </div>

  <div class="info-grid">
    <div class="info-row"><span class="info-label">Nama Calon Murid</span><span class="info-val">${escapeHtml(student.fullName || '-')}</span></div>
    <div class="info-row"><span class="info-label">No. Pendaftaran</span><span class="info-val">${escapeHtml(student.registrationNumber || '-')}</span></div>
    <div class="info-row"><span class="info-label">Jenis Kelamin</span><span class="info-val">${escapeHtml(genderLabel)}</span></div>
    <div class="info-row"><span class="info-label">Status Pembayaran</span><span class="info-val">${escapeHtml(summary.overallStatus)} (${summary.progressPercent}%)</span></div>
  </div>

  <div class="summary-grid">
    <div class="summary-card">
      <div class="label">Total Kewajiban BAM</div>
      <div class="value" style="color:#0f172a;">${escapeHtml(formatRupiah(summary.totalBamCost))}</div>
    </div>
    <div class="summary-card">
      <div class="label">Total Terverifikasi</div>
      <div class="value" style="color:#047857;">${escapeHtml(formatRupiah(summary.totalVerifiedPaid))}</div>
    </div>
    <div class="summary-card">
      <div class="label">Menunggu Verifikasi</div>
      <div class="value" style="color:#b45309;">${escapeHtml(formatRupiah(summary.totalPendingAmount))}</div>
    </div>
    <div class="summary-card">
      <div class="label">Sisa Tagihan</div>
      <div class="value" style="color:${summary.remainingBalance === 0 ? '#047857' : '#be123c'};">${escapeHtml(summary.remainingBalance === 0 ? 'Rp 0 (Lunas)' : formatRupiah(summary.remainingBalance))}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:36px;">No</th>
        <th>Tahap &amp; No. Transaksi</th>
        <th style="width:92px;">Tanggal</th>
        <th style="width:108px;text-align:right;">Nominal Bayar</th>
        <th style="width:108px;text-align:right;">Akumulasi</th>
        <th style="width:108px;text-align:right;">Sisa Saldo</th>
        <th style="width:105px;">Status</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="footer-sign">
    <div class="sign-box">
      <div>Cileungsi, ${escapeHtml(printedAt)}</div>
      <div style="font-weight:700;margin-top:2px;">Panitia Keuangan SPMB</div>
      <div class="sign-space"></div>
      <div style="font-weight:700;border-top:1px solid #334155;padding-top:4px;">Bendahara / Admin SPMB</div>
    </div>
  </div>
</body>
</html>`;
}

export function downloadBamHistoryPdf(
  summary: BamInstallmentSummary,
  student: Partial<StudentData>,
  schoolInfo?: Partial<SchoolInfo>
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  // Kop Sekolah
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(6, 78, 59);
  doc.text(schoolInfo?.name || 'SMP AL-HADIID CILEUNGSI', pageWidth / 2, y, { align: 'center' });
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    schoolInfo?.address || 'Jl. Melati 1 Perumahan Cileungsi Indah, Cileungsi, Kab. Bogor',
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 4;
  doc.text(
    `Panitia SPMB TP ${schoolInfo?.academicYear || '2027/2028'}`,
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 4;
  doc.setDrawColor(6, 95, 70);
  doc.setLineWidth(0.8);
  doc.line(margin, y, pageWidth - margin, y);
  doc.setLineWidth(0.25);
  doc.line(margin, y + 1.2, pageWidth - margin, y + 1.2);
  y += 8;

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('REKAPITULASI RIWAYAT ANGSURAN / CICILAN BAM', pageWidth / 2, y, { align: 'center' });
  y += 7;

  // Identitas Siswa
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 20, 2, 2, 'FD');

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('Nama Calon Murid:', margin + 4, y + 6);
  doc.text('No. Pendaftaran:', margin + contentWidth / 2 + 2, y + 6);
  doc.text('Status Pembayaran:', margin + 4, y + 13);
  doc.text('Tanggal Cetak:', margin + contentWidth / 2 + 2, y + 13);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(String(student.fullName || '-').slice(0, 34), margin + 36, y + 6);
  doc.text(String(student.registrationNumber || '-'), margin + contentWidth / 2 + 30, y + 6);
  doc.text(`${summary.overallStatus} (${summary.progressPercent}%)`, margin + 36, y + 13);
  doc.text(new Date().toLocaleDateString('id-ID'), margin + contentWidth / 2 + 30, y + 13);
  y += 25;

  // Summary Boxes
  const boxGap = 3;
  const boxW = (contentWidth - boxGap * 3) / 4;
  const cards = [
    { label: 'TOTAL KEWAJIBAN BAM', val: formatRupiah(summary.totalBamCost), color: [15, 23, 42] as [number, number, number] },
    { label: 'TERVERIFIKASI', val: formatRupiah(summary.totalVerifiedPaid), color: [4, 120, 87] as [number, number, number] },
    { label: 'MENUNGGU VERIFIKASI', val: formatRupiah(summary.totalPendingAmount), color: [180, 83, 9] as [number, number, number] },
    { label: 'SISA TAGIHAN', val: summary.remainingBalance === 0 ? 'Rp 0 (Lunas)' : formatRupiah(summary.remainingBalance), color: summary.remainingBalance === 0 ? [4, 120, 87] as [number, number, number] : [190, 18, 60] as [number, number, number] },
  ];

  cards.forEach((c, idx) => {
    const bx = margin + idx * (boxW + boxGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(bx, y, boxW, 14, 1.5, 1.5, 'FD');
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, bx + 2.5, y + 4.5);
    doc.setFontSize(8.5);
    doc.setTextColor(c.color[0], c.color[1], c.color[2]);
    doc.text(c.val, bx + 2.5, y + 10.5);
  });
  y += 20;

  // Table columns
  const cols = [
    { header: 'No', width: 9 },
    { header: 'Tahap / No. Transaksi', width: 48 },
    { header: 'Tanggal', width: 24 },
    { header: 'Nominal Bayar', width: 26 },
    { header: 'Akumulasi', width: 26 },
    { header: 'Sisa Saldo', width: 26 },
    { header: 'Status', width: 23 },
  ];

  const drawHeader = () => {
    let x = margin;
    doc.setFillColor(6, 78, 59);
    doc.rect(margin, y, contentWidth, 8, 'F');
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    cols.forEach((col, i) => {
      const align = i >= 3 && i <= 5 ? 'right' : i === 0 || i === 6 ? 'center' : 'left';
      const tx = align === 'right' ? x + col.width - 2 : align === 'center' ? x + col.width / 2 : x + 2;
      doc.text(col.header, tx, y + 5.2, { align });
      x += col.width;
    });
    y += 8;
  };

  drawHeader();

  if (summary.entries.length === 0) {
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, y, contentWidth, 12);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Belum ada riwayat angsuran / pembayaran BAM yang tercatat.', pageWidth / 2, y + 7.5, { align: 'center' });
    y += 12;
  } else {
    summary.entries.forEach((entry, idx) => {
      if (y > 265) {
        doc.addPage();
        y = 18;
        drawHeader();
      }
      const rowH = 11;
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentWidth, rowH, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, contentWidth, rowH, 'S');

      let x = margin;
      doc.setFontSize(7.5);

      // No
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(51, 65, 85);
      doc.text(String(idx + 1), x + cols[0].width / 2, y + 6.5, { align: 'center' });
      x += cols[0].width;

      // Tahap & TRX
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(entry.installmentLabel.slice(0, 28), x + 2, y + 4.8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(entry.transactionNumber.slice(0, 30), x + 2, y + 8.8);
      x += cols[1].width;

      // Tanggal
      doc.setFontSize(7.5);
      doc.setTextColor(51, 65, 85);
      doc.text(formatIndonesianDate(entry.paymentDate), x + 2, y + 6.5);
      x += cols[2].width;

      // Nominal
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(4, 120, 87);
      doc.text(formatRupiah(entry.amountPaid), x + cols[3].width - 2, y + 6.5, { align: 'right' });
      x += cols[3].width;

      // Akumulasi
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(entry.status === 'verified' ? formatRupiah(entry.cumulativePaid) : '-', x + cols[4].width - 2, y + 6.5, { align: 'right' });
      x += cols[4].width;

      // Sisa Saldo
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(entry.remainingBalance === 0 && entry.status === 'verified' ? 4 : 190, entry.remainingBalance === 0 && entry.status === 'verified' ? 120 : 18, entry.remainingBalance === 0 && entry.status === 'verified' ? 87 : 60);
      doc.text(entry.status === 'verified' ? formatRupiah(entry.remainingBalance) : '-', x + cols[5].width - 2, y + 6.5, { align: 'right' });
      x += cols[5].width;

      // Status
      const statusText = entry.status === 'verified' ? 'Terverifikasi' : entry.status === 'pending' ? 'Menunggu' : 'Ditolak';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      if (entry.status === 'verified') doc.setTextColor(22, 101, 52);
      else if (entry.status === 'pending') doc.setTextColor(146, 64, 14);
      else doc.setTextColor(159, 18, 57);
      doc.text(statusText, x + cols[6].width / 2, y + 6.5, { align: 'center' });

      y += rowH;
    });
  }

  // Signature block
  y += 12;
  if (y > 255) {
    doc.addPage();
    y = 22;
  }
  const signX = pageWidth - margin - 58;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Cileungsi, ${new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })}`, signX, y);
  doc.setFont('helvetica', 'bold');
  doc.text('Panitia Keuangan SPMB', signX, y + 5);
  doc.line(signX, y + 22, signX + 52, y + 22);
  doc.text('Bendahara / Admin SPMB', signX, y + 26);

  const safeName = (student.fullName || 'Calon_Murid').replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`Riwayat_Angsuran_BAM_${safeName}.pdf`);
}
