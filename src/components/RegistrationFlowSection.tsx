import React, { useState, useCallback, useRef } from 'react';
import {
  Download,
  Maximize2,
  X,
  ArrowRight,
  ArrowDown,
  CheckCircle2,
} from 'lucide-react';

export interface RegistrationFlowSectionProps {
  schoolName?: string;
  academicYear?: string;
  onOpenRegister?: () => void;
}

interface FlowStepItem {
  number: number;
  title: string;
  phase: 'Registrasi' | 'Ujian CBT' | 'Pengumuman' | 'Daftar Ulang';
  accentHex: string;
  lightBgHex: string;
  borderHex: string;
}

const FLOW_STEPS: FlowStepItem[] = [
  {
    number: 1,
    title: 'Buat akun sebelum login',
    phase: 'Registrasi',
    accentHex: '#059669',
    lightBgHex: '#ecfdf5',
    borderHex: '#a7f3d0',
  },
  {
    number: 2,
    title: 'Login & upload bukti bayar formulir',
    phase: 'Registrasi',
    accentHex: '#059669',
    lightBgHex: '#ecfdf5',
    borderHex: '#a7f3d0',
  },
  {
    number: 3,
    title: 'Isi data calon murid dengan lengkap setelah itu klik kirim',
    phase: 'Registrasi',
    accentHex: '#059669',
    lightBgHex: '#ecfdf5',
    borderHex: '#a7f3d0',
  },
  {
    number: 4,
    title: 'Download formulir dan ID Card',
    phase: 'Registrasi',
    accentHex: '#059669',
    lightBgHex: '#ecfdf5',
    borderHex: '#a7f3d0',
  },
  {
    number: 5,
    title:
      'Menunggu jadwal tes ujian, setelah mendapatkan jadwal calon murid login ujian menggunakan username dan password saat mendaftar',
    phase: 'Ujian CBT',
    accentHex: '#4f46e5',
    lightBgHex: '#eef2ff',
    borderHex: '#c7d2fe',
  },
  {
    number: 6,
    title: 'Menunggu keputusan hasil ujian panitia',
    phase: 'Pengumuman',
    accentHex: '#d97706',
    lightBgHex: '#fffbeb',
    borderHex: '#fde68a',
  },
  {
    number: 7,
    title: 'Hasil lulus → bayar Biaya Awal Masuk (BAM)',
    phase: 'Daftar Ulang',
    accentHex: '#0d9488',
    lightBgHex: '#f0fdfa',
    borderHex: '#99f6e4',
  },
  {
    number: 8,
    title: 'Panitia verifikasi pembayaran BAM dan penempatan kelas',
    phase: 'Daftar Ulang',
    accentHex: '#2563eb',
    lightBgHex: '#eff6ff',
    borderHex: '#bfdbfe',
  },
];

function wrapSvgLines(text: string, maxChars: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

const FlowchartSvg: React.FC<{
  schoolName: string;
  academicYear: string;
  svgRef?: React.RefObject<SVGSVGElement | null>;
}> = ({ schoolName, academicYear, svgRef }) => {
  // Layout coordinates (viewBox 0 0 1320 680)
  // Row 1: MULAI (x:36..136) -> 1 -> 2 -> 3 -> 4 (right edge ~1284)
  // Row 2: 5 -> 6 -> Diamond (Lulus?) -> 7 -> 8 -> SELESAI
  const row1Y = 128;
  const row1H = 148;
  const row1Mid = row1Y + row1H / 2;

  const row2Y = 382;
  const row2H = 166;
  const row2Mid = row2Y + row2H / 2;

  const row1Boxes = [
    { step: FLOW_STEPS[0], x: 184, w: 230 },
    { step: FLOW_STEPS[1], x: 462, w: 238 },
    { step: FLOW_STEPS[2], x: 748, w: 256 },
    { step: FLOW_STEPS[3], x: 1052, w: 228 },
  ];

  const row2Boxes = [
    { step: FLOW_STEPS[4], x: 40, w: 300 },
    { step: FLOW_STEPS[5], x: 388, w: 204 },
    // Diamond sits between x=640..760 (cx=700, cy=row2Mid)
    { step: FLOW_STEPS[6], x: 814, w: 196 },
    { step: FLOW_STEPS[7], x: 1054, w: 226 },
  ];

  const renderProcessNode = (
    step: FlowStepItem,
    x: number,
    y: number,
    w: number,
    h: number,
    maxChars: number,
    fontSize = 14
  ) => {
    const lines = wrapSvgLines(step.title, maxChars);
    const lineHeight = fontSize + 5;
    const textStartY = y + 66;
    return (
      <g key={step.number}>
        {/* Subtle drop shadow shape */}
        <rect
          x={x + 2}
          y={y + 3}
          width={w}
          height={h}
          rx={14}
          fill="#0f172a"
          opacity={0.05}
        />
        {/* Main process rectangle */}
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={14}
          fill="#ffffff"
          stroke={step.borderHex}
          strokeWidth={2}
        />
        {/* Phase top band */}
        <path
          d={`M ${x + 14} ${y} H ${x + w - 14} Q ${x + w} ${y} ${x + w} ${y + 14} V ${y + 38} H ${x} V ${y + 14} Q ${x} ${y} ${x + 14} ${y} Z`}
          fill={step.lightBgHex}
        />
        <line
          x1={x}
          y1={y + 38}
          x2={x + w}
          y2={y + 38}
          stroke={step.borderHex}
          strokeWidth={1.25}
        />
        {/* Step number circle */}
        <circle cx={x + 22} cy={y + 19} r={12} fill={step.accentHex} />
        <text
          x={x + 22}
          y={y + 20}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={12}
          fontWeight={800}
          fill="#ffffff"
          fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
        >
          {step.number}
        </text>
        {/* Phase title */}
        <text
          x={x + 42}
          y={y + 20}
          dominantBaseline="central"
          fontSize={11}
          fontWeight={700}
          letterSpacing={0.6}
          fill={step.accentHex}
          fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
        >
          {step.phase.toUpperCase()}
        </text>
        {/* Step description */}
        <text
          x={x + 16}
          y={textStartY}
          fontSize={fontSize}
          fontWeight={600}
          fill="#0f172a"
          fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
        >
          {lines.map((line, i) => (
            <tspan key={i} x={x + 16} dy={i === 0 ? 0 : lineHeight}>
              {line}
            </tspan>
          ))}
        </text>
      </g>
    );
  };

  const diamondCx = 700;
  const diamondCy = row2Mid;
  const diamondRx = 62;
  const diamondRy = 52;

  return (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1320 680"
      role="img"
      aria-label={`Flowchart 8 Alur Pendaftaran SPMB ${schoolName} Resmi ${academicYear}`}
      className="w-full h-auto block"
    >
      <defs>
        <marker
          id="fc-arrow-emerald"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#059669" />
        </marker>
        <marker
          id="fc-arrow-slate"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#475569" />
        </marker>
        <marker
          id="fc-arrow-amber"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#d97706" />
        </marker>
        <pattern
          id="fc-grid"
          width="28"
          height="28"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="1.5" cy="1.5" r="1" fill="#cbd5e1" opacity="0.45" />
        </pattern>
      </defs>

      {/* Canvas Background */}
      <rect width="1320" height="680" fill="#f8fafc" />
      <rect width="1320" height="680" fill="url(#fc-grid)" />

      {/* Header Band inside Flowchart Image */}
      <rect x="0" y="0" width="1320" height="86" fill="#0f172a" />
      <rect x="0" y="81" width="1320" height="5" fill="#059669" />
      <text
        x="40"
        y="34"
        fontSize="13"
        fontWeight="700"
        letterSpacing="1.2"
        fill="#6ee7b7"
        fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
      >
        {`RESMI ${academicYear}  ·  ${schoolName.toUpperCase()}`}
      </text>
      <text
        x="40"
        y="62"
        fontSize="26"
        fontWeight="800"
        fill="#ffffff"
        fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
      >
        Flowchart 8 Alur Pendaftaran SPMB
      </text>
      <text
        x="1280"
        y="50"
        textAnchor="end"
        fontSize="13"
        fontWeight="600"
        fill="#cbd5e1"
        fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
      >
        Alur Resmi Online · Tahap 1 s.d. 8
      </text>

      {/* Row 1 Phase Caption */}
      <text
        x="40"
        y="112"
        fontSize="11"
        fontWeight="700"
        letterSpacing="0.8"
        fill="#047857"
        fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
      >
        TAHAP 1–4 · REGISTRASI AKUN, PEMBAYARAN FORMULIR &amp; ID CARD
      </text>

      {/* TERMINAL: MULAI */}
      <g>
        <rect
          x={40}
          y={row1Mid - 27}
          width={98}
          height={54}
          rx={27}
          fill="#0f172a"
        />
        <text
          x={89}
          y={row1Mid + 1}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={13}
          fontWeight={800}
          letterSpacing={0.8}
          fill="#ffffff"
          fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
        >
          MULAI
        </text>
      </g>

      {/* Arrow MULAI -> Step 1 */}
      <line
        x1={138}
        y1={row1Mid}
        x2={176}
        y2={row1Mid}
        stroke="#059669"
        strokeWidth={2.5}
        markerEnd="url(#fc-arrow-emerald)"
      />

      {/* Row 1 Process Nodes (1, 2, 3, 4) */}
      {row1Boxes.map(({ step, x, w }, i) => (
        <g key={step.number}>
          {renderProcessNode(
            step,
            x,
            row1Y,
            w,
            row1H,
            i === 2 ? 25 : 22,
            14
          )}
          {i < row1Boxes.length - 1 && (
            <line
              x1={x + w}
              y1={row1Mid}
              x2={row1Boxes[i + 1].x - 7}
              y2={row1Mid}
              stroke="#059669"
              strokeWidth={2.5}
              markerEnd="url(#fc-arrow-emerald)"
            />
          )}
        </g>
      ))}

      {/* Orthogonal Snake Connector: Step 4 bottom -> across -> Step 5 top */}
      <path
        d={`M ${1052 + 114} ${row1Y + row1H} V 328 H 190 V ${row2Y - 8}`}
        fill="none"
        stroke="#475569"
        strokeWidth={2.5}
        strokeLinejoin="round"
        markerEnd="url(#fc-arrow-slate)"
      />
      {/* Pill caption on connector line */}
      <rect
        x={536}
        y={314}
        width={248}
        height={28}
        rx={14}
        fill="#ffffff"
        stroke="#cbd5e1"
        strokeWidth={1.5}
      />
      <text
        x={660}
        y={329}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={11.5}
        fontWeight={700}
        fill="#334155"
        fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
      >
        Lanjut ke Tahap Ujian &amp; Hasil (5–8)
      </text>

      {/* Row 2 Phase Caption */}
      <text
        x="40"
        y="368"
        fontSize="11"
        fontWeight="700"
        letterSpacing="0.8"
        fill="#3730a3"
        fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
      >
        TAHAP 5–8 · PELAKSANAAN UJIAN CBT, PENGUMUMAN KELULUSAN &amp; DAFTAR ULANG BAM
      </text>

      {/* Step 5 & Step 6 */}
      {renderProcessNode(row2Boxes[0].step, row2Boxes[0].x, row2Y, row2Boxes[0].w, row2H, 32, 13.5)}
      <line
        x1={row2Boxes[0].x + row2Boxes[0].w}
        y1={row2Mid}
        x2={row2Boxes[1].x - 7}
        y2={row2Mid}
        stroke="#475569"
        strokeWidth={2.5}
        markerEnd="url(#fc-arrow-slate)"
      />

      {renderProcessNode(row2Boxes[1].step, row2Boxes[1].x, row2Y, row2Boxes[1].w, row2H, 20, 14)}
      <line
        x1={row2Boxes[1].x + row2Boxes[1].w}
        y1={row2Mid}
        x2={diamondCx - diamondRx - 7}
        y2={row2Mid}
        stroke="#d97706"
        strokeWidth={2.5}
        markerEnd="url(#fc-arrow-amber)"
      />

      {/* DECISION DIAMOND: Lulus? */}
      <g>
        <polygon
          points={`${diamondCx},${diamondCy - diamondRy + 3} ${diamondCx + diamondRx + 2},${diamondCy + 3} ${diamondCx},${diamondCy + diamondRy + 3} ${diamondCx - diamondRx + 2},${diamondCy + 3}`}
          fill="#0f172a"
          opacity={0.05}
        />
        <polygon
          points={`${diamondCx},${diamondCy - diamondRy} ${diamondCx + diamondRx},${diamondCy} ${diamondCx},${diamondCy + diamondRy} ${diamondCx - diamondRx},${diamondCy}`}
          fill="#fffbeb"
          stroke="#d97706"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
        <text
          x={diamondCx}
          y={diamondCy - 7}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={12}
          fontWeight={800}
          fill="#92400e"
          fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
        >
          Hasil
        </text>
        <text
          x={diamondCx}
          y={diamondCy + 10}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={13}
          fontWeight={800}
          fill="#92400e"
          fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
        >
          Lulus?
        </text>
      </g>

      {/* Branch YES -> Step 7 */}
      <line
        x1={diamondCx + diamondRx}
        y1={row2Mid}
        x2={row2Boxes[2].x - 7}
        y2={row2Mid}
        stroke="#059669"
        strokeWidth={2.5}
        markerEnd="url(#fc-arrow-emerald)"
      />
      <text
        x={(diamondCx + diamondRx + row2Boxes[2].x) / 2 - 2}
        y={row2Mid - 14}
        textAnchor="middle"
        fontSize={11.5}
        fontWeight={800}
        fill="#047857"
        fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
      >
        YA
      </text>

      {/* Branch NOT YET / BELUM LULUS downward */}
      <line
        x1={diamondCx}
        y1={diamondCy + diamondRy}
        x2={diamondCx}
        y2={582}
        stroke="#94a3b8"
        strokeWidth={2}
        strokeDasharray="4 4"
        markerEnd="url(#fc-arrow-slate)"
      />
      <text
        x={diamondCx + 10}
        y={548}
        fontSize={10.5}
        fontWeight={700}
        fill="#64748b"
        fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
      >
        BELUM
      </text>
      <rect
        x={diamondCx - 96}
        y={589}
        width={192}
        height={32}
        rx={16}
        fill="#f1f5f9"
        stroke="#cbd5e1"
        strokeWidth={1.5}
      />
      <text
        x={diamondCx}
        y={606}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={11}
        fontWeight={600}
        fill="#475569"
        fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
      >
        Arahan / Tes Ulang Panitia
      </text>

      {/* Step 7 & Step 8 */}
      {renderProcessNode(row2Boxes[2].step, row2Boxes[2].x, row2Y, row2Boxes[2].w, row2H, 20, 13.5)}
      <line
        x1={row2Boxes[2].x + row2Boxes[2].w}
        y1={row2Mid}
        x2={row2Boxes[3].x - 7}
        y2={row2Mid}
        stroke="#059669"
        strokeWidth={2.5}
        markerEnd="url(#fc-arrow-emerald)"
      />

      {renderProcessNode(row2Boxes[3].step, row2Boxes[3].x, row2Y, row2Boxes[3].w, row2H, 22, 13.5)}

      {/* Arrow Step 8 -> SELESAI */}
      <g>
        <path
          d={`M ${row2Boxes[3].x + row2Boxes[3].w / 2} ${row2Y + row2H} V 582`}
          fill="none"
          stroke="#059669"
          strokeWidth={2.5}
          markerEnd="url(#fc-arrow-emerald)"
        />
        <rect
          x={row2Boxes[3].x + row2Boxes[3].w / 2 - 61}
          y={588}
          width={122}
          height={40}
          rx={20}
          fill="#059669"
        />
        <text
          x={row2Boxes[3].x + row2Boxes[3].w / 2}
          y={609}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={12.5}
          fontWeight={800}
          letterSpacing={0.8}
          fill="#ffffff"
          fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
        >
          SELESAI
        </text>
      </g>

      {/* Bottom Legend Strip */}
      <line x1="40" y1="640" x2="1280" y2="640" stroke="#e2e8f0" strokeWidth={1.5} />
      <g transform="translate(40, 652)">
        <rect x="0" y="0" width="28" height="14" rx="7" fill="#0f172a" />
        <text
          x="36"
          y="7.5"
          dominantBaseline="central"
          fontSize="11.5"
          fontWeight="600"
          fill="#475569"
          fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
        >
          Mulai / Selesai
        </text>

        <rect x="148" y="0" width="24" height="14" rx="3" fill="#ffffff" stroke="#059669" strokeWidth="2" />
        <text
          x="180"
          y="7.5"
          dominantBaseline="central"
          fontSize="11.5"
          fontWeight="600"
          fill="#475569"
          fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
        >
          Tahap Proses (1–8)
        </text>

        <polygon points="326,7 338,0 350,7 338,14" fill="#fffbeb" stroke="#d97706" strokeWidth="2" />
        <text
          x="358"
          y="7.5"
          dominantBaseline="central"
          fontSize="11.5"
          fontWeight="600"
          fill="#475569"
          fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
        >
          Keputusan Hasil Ujian
        </text>

        <text
          x="1240"
          y="7.5"
          textAnchor="end"
          dominantBaseline="central"
          fontSize="11.5"
          fontWeight="600"
          fill="#64748b"
          fontFamily="Plus Jakarta Sans, system-ui, -apple-system, sans-serif"
        >
          Portal Resmi SPMB {schoolName}
        </text>
      </g>
    </svg>
  );
};

export const RegistrationFlowSection: React.FC<RegistrationFlowSectionProps> = ({
  schoolName = 'SMP Al-Hadiid Cileungsi',
  academicYear = '2027/2028',
  onOpenRegister,
}) => {
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const handleDownloadPoster = useCallback(async () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    setIsDownloading(true);
    try {
      const serializer = new XMLSerializer();
      const source = serializer.serializeToString(svgEl);
      const svgBlob = new Blob([source], {
        type: 'image/svg+xml;charset=utf-8',
      });
      const url = URL.createObjectURL(svgBlob);

      const img = new Image();
      img.onload = () => {
        const scale = 1.5; // Crisp 1980 x 1020 PNG output
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(1320 * scale);
        canvas.height = Math.round(680 * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const pngUrl = canvas.toDataURL('image/png');
          const link = document.createElement('a');
          link.href = pngUrl;
          link.download = `Flowchart_Alur_Pendaftaran_SPMB_${academicYear.replace('/', '_')}.png`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
        URL.revokeObjectURL(url);
        setIsDownloading(false);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        setIsDownloading(false);
      };
      img.src = url;
    } catch {
      setIsDownloading(false);
    }
  }, [academicYear]);

  return (
    <section
      id="alur-pendaftaran"
      className="py-12 lg:py-16 bg-white border-b border-slate-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Section Heading */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <div className="text-xs font-semibold text-emerald-700 flex items-center gap-2">
              <span>Flowchart Alur Pendaftaran</span>
              <span aria-hidden="true">·</span>
              <span>Resmi {academicYear}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight text-balance">
              8 Alur Pendaftaran SPMB {schoolName}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Diagram alur resmi pendaftaran murid baru mulai dari buat akun hingga verifikasi Biaya Awal Masuk (BAM) dan penempatan kelas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsLightboxOpen(true)}
              className="py-2 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-4 h-4 text-slate-600" />
              <span>Perbesar Flowchart</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPoster}
              disabled={isDownloading}
              className="py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>{isDownloading ? 'Menyiapkan PNG...' : 'Unduh Flowchart (PNG)'}</span>
            </button>
          </div>
        </div>

        {/* Desktop & Tablet Crisp SVG Flowchart */}
        <div
          className="hidden md:block rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 cursor-pointer group"
          onClick={() => setIsLightboxOpen(true)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsLightboxOpen(true);
            }
          }}
          aria-label="Perbesar flowchart 8 alur pendaftaran SPMB"
        >
          <FlowchartSvg
            schoolName={schoolName}
            academicYear={academicYear}
            svgRef={svgRef}
          />
          <div className="px-5 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>Klik gambar flowchart untuk memperbesar tampilan</span>
            <span className="text-emerald-700 font-semibold inline-flex items-center gap-1 whitespace-nowrap">
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Perbesar</span>
            </span>
          </div>
        </div>

        {/* Mobile Vertical Flowchart */}
        <div className="md:hidden rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
          <div className="text-center pb-1">
            <span className="inline-block px-5 py-1.5 rounded-full bg-slate-900 text-white text-xs font-bold tracking-wide">
              MULAI
            </span>
          </div>

          {FLOW_STEPS.map((step, idx) => (
            <React.Fragment key={step.number}>
              <div className="flex justify-center">
                <ArrowDown className="w-4 h-4 text-emerald-600" />
              </div>

              {idx === 6 && (
                <div className="flex flex-col items-center gap-1.5 py-1">
                  <div className="w-28 h-28 flex items-center justify-center">
                    <div className="w-20 h-20 rotate-45 bg-amber-50 border-2 border-amber-500 flex items-center justify-center rounded-md">
                      <span className="-rotate-45 text-center text-[11px] font-extrabold text-amber-900 leading-tight">
                        Hasil
                        <br />
                        Lulus?
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-semibold">
                    <span className="text-emerald-700">Ya ↓</span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="text-slate-500">Belum: Arahan panitia</span>
                  </div>
                </div>
              )}

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div
                  className="px-3.5 py-2 flex items-center gap-2 border-b border-slate-100"
                  style={{ backgroundColor: step.lightBgHex }}
                >
                  <span
                    className="w-6 h-6 rounded-full text-white flex items-center justify-center text-xs font-bold tabular-nums shrink-0"
                    style={{ backgroundColor: step.accentHex }}
                  >
                    {step.number}
                  </span>
                  <span
                    className="text-[11px] font-bold uppercase tracking-wide"
                    style={{ color: step.accentHex }}
                  >
                    {step.phase}
                  </span>
                </div>
                <p className="px-3.5 py-3 text-sm font-semibold text-slate-900 leading-relaxed">
                  {step.title}
                </p>
              </div>
            </React.Fragment>
          ))}

          <div className="flex justify-center">
            <ArrowDown className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-center pt-1">
            <span className="inline-block px-5 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-bold tracking-wide">
              SELESAI
            </span>
          </div>
        </div>

        {/* CTA Footer */}
        {onOpenRegister && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Seluruh tahapan dari buat akun hingga penempatan kelas terhubung di portal {schoolName}.
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenRegister}
              className="py-2.5 px-5 rounded-xl bg-slate-900 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Mulai Tahap 1: Buat Akun</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Lightbox Modal for Fullscreen Flowchart Inspection */}
      {isLightboxOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setIsLightboxOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-6xl w-full max-h-[92vh] overflow-auto border border-slate-200 p-4 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="text-xs font-semibold text-emerald-700">
                  Resmi {academicYear} · {schoolName}
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                  Flowchart 8 Alur Pendaftaran SPMB
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadPoster}
                  disabled={isDownloading}
                  className="py-2 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isDownloading ? 'Menyiapkan...' : 'Unduh PNG'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsLightboxOpen(false)}
                  className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
                  aria-label="Tutup pratinjau flowchart"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="rounded-xl overflow-x-auto border border-slate-200 bg-slate-50">
              <div className="min-w-[920px]">
                <FlowchartSvg
                  schoolName={schoolName}
                  academicYear={academicYear}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
