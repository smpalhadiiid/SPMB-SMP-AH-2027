import React, { useMemo, useState } from 'react';
import { ExtracurricularItem } from '../types';
import {
  Clock,
  Compass,
  Trophy,
  Target,
  FlaskConical,
  Shield,
  Languages,
  Palette,
  Sparkles,
  User,
  X,
  Maximize2,
  Calendar,
} from 'lucide-react';

interface ExtracurricularSectionProps {
  items: ExtracurricularItem[];
  schoolName: string;
}

function getCategoryTheme(category?: string, name?: string) {
  const key = `${category || ''} ${name || ''}`.toLowerCase();

  if (key.includes('panah') || key.includes('sunnah')) {
    return {
      gradient: 'from-amber-700 via-orange-700 to-emerald-900',
      badge: 'bg-amber-50 text-amber-800 border-amber-200',
      icon: Target,
    };
  }
  if (key.includes('pramuka') || key.includes('kepanduan') || key.includes('karakter')) {
    return {
      gradient: 'from-emerald-800 via-teal-800 to-slate-900',
      badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      icon: Compass,
    };
  }
  if (key.includes('bela diri') || key.includes('karate') || key.includes('silat') || key.includes('taekwondo')) {
    return {
      gradient: 'from-rose-800 via-red-900 to-slate-900',
      badge: 'bg-rose-50 text-rose-800 border-rose-200',
      icon: Shield,
    };
  }
  if (key.includes('olahraga') || key.includes('futsal') || key.includes('basket') || key.includes('volly') || key.includes('voli')) {
    return {
      gradient: 'from-sky-800 via-blue-900 to-slate-900',
      badge: 'bg-sky-50 text-sky-800 border-sky-200',
      icon: Trophy,
    };
  }
  if (key.includes('ilmiah') || key.includes('sains') || key.includes('akademik') || key.includes('robot')) {
    return {
      gradient: 'from-indigo-800 via-violet-900 to-slate-900',
      badge: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      icon: FlaskConical,
    };
  }
  if (key.includes('bahasa') || key.includes('english') || key.includes('arab')) {
    return {
      gradient: 'from-cyan-800 via-teal-900 to-slate-900',
      badge: 'bg-cyan-50 text-cyan-800 border-cyan-200',
      icon: Languages,
    };
  }
  if (key.includes('desain') || key.includes('teknologi') || key.includes('seni') || key.includes('kreatif') || key.includes('multimedia')) {
    return {
      gradient: 'from-purple-800 via-fuchsia-900 to-slate-900',
      badge: 'bg-purple-50 text-purple-800 border-purple-200',
      icon: Palette,
    };
  }

  return {
    gradient: 'from-emerald-900 via-slate-800 to-slate-900',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Sparkles,
  };
}

export const ExtracurricularSection: React.FC<ExtracurricularSectionProps> = ({
  items,
  schoolName,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [previewItem, setPreviewItem] = useState<ExtracurricularItem | null>(null);

  const activeItems = useMemo(
    () => (items || []).filter((item) => item && item.isActive !== false && item.name?.trim()),
    [items]
  );

  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(
        activeItems
          .map((item) => item.category?.trim())
          .filter((cat): cat is string => Boolean(cat))
      )
    );
    return unique;
  }, [activeItems]);

  const filteredItems = useMemo(() => {
    if (selectedCategory === 'Semua') return activeItems;
    return activeItems.filter((item) => (item.category?.trim() || '') === selectedCategory);
  }, [activeItems, selectedCategory]);

  if (activeItems.length === 0) {
    return null;
  }

  return (
    <section
      id="ekstrakurikuler"
      className="py-16 bg-slate-50 border-b border-slate-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-10">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 tracking-wider uppercase bg-emerald-50 px-3.5 py-1 rounded-full border border-emerald-200">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Pengembangan Bakat &amp; Minat</span>
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-3">
            Kegiatan Ekstrakurikuler
          </h2>
          <p className="text-slate-600 text-sm mt-2 leading-relaxed">
            Beragam pilihan kegiatan pengembangan diri di {schoolName} untuk membentuk
            karakter, kebugaran, kreativitas, dan prestasi murid di luar jam pelajaran.
          </p>
        </div>

        {/* Category Filter Tabs */}
        {categories.length > 1 && (
          <div className="flex flex-wrap items-center justify-center gap-2 mb-8">
            <button
              type="button"
              onClick={() => setSelectedCategory('Semua')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer border ${
                selectedCategory === 'Semua'
                  ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300 hover:text-emerald-700'
              }`}
            >
              Semua ({activeItems.length})
            </button>
            {categories.map((cat) => {
              const count = activeItems.filter((item) => (item.category?.trim() || '') === cat).length;
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer border ${
                    active
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300 hover:text-emerald-700'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>
        )}

        {/* Activities Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredItems.map((item) => {
            const theme = getCategoryTheme(item.category, item.name);
            const IconComponent = theme.icon;
            const hasImage = Boolean(item.imageUrl && item.imageUrl.trim());

            return (
              <article
                key={item.id}
                onClick={() => setPreviewItem(item)}
                className="group bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-xl hover:border-emerald-300 transition-all duration-300 flex flex-col cursor-pointer"
              >
                {/* Activity Image / Themed Visual Header */}
                <div className="relative aspect-[16/10] overflow-hidden bg-slate-100">
                  {hasImage ? (
                    <>
                      <img
                        src={item.imageUrl}
                        alt={`Kegiatan ${item.name}`}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-slate-950/20" />
                    </>
                  ) : (
                    <div
                      className={`w-full h-full bg-gradient-to-br ${theme.gradient} flex flex-col items-center justify-center p-6 text-white relative`}
                    >
                      <div className="absolute -right-8 -bottom-8 opacity-10">
                        <IconComponent className="w-36 h-36" />
                      </div>
                      <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/25 flex items-center justify-center mb-2 shadow-lg group-hover:scale-110 transition-transform duration-300">
                        <IconComponent className="w-7 h-7 text-white" />
                      </div>
                      <span className="text-[11px] font-semibold tracking-wider uppercase text-white/80">
                        {item.category || 'Ekstrakurikuler'}
                      </span>
                    </div>
                  )}

                  {/* Category Badge */}
                  {item.category && (
                    <div className="absolute top-3 left-3">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/95 text-slate-800 shadow-sm backdrop-blur-sm">
                        {item.category}
                      </span>
                    </div>
                  )}

                  {/* Zoom Indicator */}
                  <div className="absolute top-3 right-3 w-8 h-8 rounded-full bg-slate-950/55 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity backdrop-blur-sm">
                    <Maximize2 className="w-3.5 h-3.5" />
                  </div>
                </div>

                {/* Activity Body */}
                <div className="p-5 flex-1 flex flex-col gap-3">
                  <div>
                    <h3 className="text-lg font-extrabold text-slate-900 group-hover:text-emerald-700 transition-colors leading-snug">
                      {item.name}
                    </h3>
                    {item.description && (
                      <p className="text-xs text-slate-600 mt-1.5 leading-relaxed line-clamp-2">
                        {item.description}
                      </p>
                    )}
                  </div>

                  {/* Schedule & Instructor Footer */}
                  <div className="mt-auto pt-3 border-t border-slate-100 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-3 py-2 rounded-xl">
                      <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="truncate">{item.schedule || 'Jadwal menyusul'}</span>
                    </div>
                    {item.instructor && (
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 px-1">
                        <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">Pembina: {item.instructor}</span>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Activity Detail & Image Preview Modal */}
      {previewItem && (() => {
        const theme = getCategoryTheme(previewItem.category, previewItem.name);
        const IconComponent = theme.icon;
        const hasImage = Boolean(previewItem.imageUrl && previewItem.imageUrl.trim());

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPreviewItem(null)}
          >
            <div
              className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative aspect-[16/9] bg-slate-900">
                {hasImage ? (
                  <img
                    src={previewItem.imageUrl}
                    alt={`Kegiatan ${previewItem.name}`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div
                    className={`w-full h-full bg-gradient-to-br ${theme.gradient} flex flex-col items-center justify-center text-white p-8`}
                  >
                    <div className="w-20 h-20 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center mb-3">
                      <IconComponent className="w-10 h-10 text-white" />
                    </div>
                    <p className="text-sm font-semibold text-white/90">
                      Foto dokumentasi kegiatan belum diunggah
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="absolute top-3 right-3 w-9 h-9 rounded-full bg-slate-950/70 hover:bg-slate-950 text-white flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Tutup pratinjau"
                >
                  <X className="w-5 h-5" />
                </button>

                {previewItem.category && (
                  <span className="absolute bottom-3 left-3 px-3 py-1 rounded-full text-xs font-bold bg-white/95 text-slate-800 shadow">
                    {previewItem.category}
                  </span>
                )}
              </div>

              <div className="p-6 space-y-4">
                <div>
                  <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                    {previewItem.name}
                  </h3>
                  {previewItem.description && (
                    <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                      {previewItem.description}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <div className="flex items-start gap-3 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                    <Calendar className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                        Jadwal Kegiatan
                      </div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">
                        {previewItem.schedule || 'Jadwal menyusul'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <User className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Pembina / Pelatih
                      </div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">
                        {previewItem.instructor || 'Tim Guru & Pembina'}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setPreviewItem(null)}
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
};
