import { RotateCcw, Sparkles, Sun, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { DEFAULT_FILTER_SAMPLE_SRC } from '../media/FilterStrip';
import { getPresetPreviewCss, PHOTO_FILTER_PRESETS } from '../../lib/filters';
import {
  CAMERA_ZOOM_DEFAULT,
  CAMERA_ZOOM_MAX,
  CAMERA_ZOOM_MIN,
  CAMERA_ZOOM_PRESETS,
  clampCameraZoom,
} from '../../lib/cameraFraming';
import {
  computeLiveBeautyCss,
  DEFAULT_LIVE_BEAUTY,
  LIVE_BEAUTY_LOOKS,
  LIVE_RING_LIGHTS,
  type LiveBeautyLookPreset,
  type LiveBeautyState,
} from '../../lib/liveBeauty';

interface LiveBeautySheetProps {
  open: boolean;
  onClose: () => void;
  beauty: LiveBeautyState;
  filterId: string;
  onChangeBeauty: (next: LiveBeautyState) => void;
  onChangeFilter: (filterId: string) => void;
}

const LIVE_FILTER_CHOICES = PHOTO_FILTER_PRESETS.filter((p) =>
  [
    'normal',
    'hd-8k',
    'cinema-8k',
    'crystal-hdr',
    'studio-4k',
    'clarendon',
    'paris',
    'juno',
    'los-angeles',
    'jakarta',
    'tokyo',
    'vivid',
    'valencia',
    'moon',
    'noir',
    'gingham',
    'lark',
    'aden',
  ].includes(p.id)
);

type TabId = 'looks' | 'retouch' | 'filters';

const SLIDERS: Array<{
  key: 'clarity' | 'smooth' | 'glow' | 'brighten' | 'warmth' | 'contour' | 'rosy';
  label: string;
  min: number;
  max: number;
}> = [
  { key: 'clarity', label: '8K HD Crispness', min: 0, max: 100 },
  { key: 'smooth', label: 'Smooth', min: 0, max: 100 },
  { key: 'glow', label: 'Glow', min: 0, max: 100 },
  { key: 'brighten', label: 'Brighten', min: 0, max: 100 },
  { key: 'warmth', label: 'Warmth', min: -50, max: 50 },
  { key: 'contour', label: 'Contour', min: 0, max: 100 },
  { key: 'rosy', label: 'Rosy Blush', min: 0, max: 100 },
];

export function LiveBeautySheet({
  open,
  onClose,
  beauty,
  filterId,
  onChangeBeauty,
  onChangeFilter,
}: LiveBeautySheetProps) {
  const [tab, setTab] = useState<TabId>('looks');

  const applyLook = (look: LiveBeautyLookPreset) => {
    onChangeBeauty({
      ...beauty,
      lookId: look.id,
      ...look.values,
    });
  };

  const resetAll = () => {
    onChangeBeauty({ ...DEFAULT_LIVE_BEAUTY });
    onChangeFilter('normal');
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/35 md:p-6"
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] rounded-t-3xl md:rounded-3xl border-t md:border border-white/15 bg-[#12121B]/92 backdrop-blur-xl px-4 pt-3 pb-5 pb-safe md:pb-5 text-white shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-tr from-[#EC4899] to-[#A855F7] text-white">
                  <Sparkles size={15} />
                </span>
                <div>
                  <h3 className="font-display text-sm font-extrabold leading-tight">
                    Beauty & Looks
                  </h3>
                  <p className="text-[10px] text-white/55">
                    Live studio retouch & ring light
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={resetAll}
                  aria-label="Reset beauty and filters"
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-white/8 px-2.5 text-[11px] font-bold text-white/75 hover:bg-white/14 cursor-pointer"
                >
                  <RotateCcw size={12} />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close beauty studio"
                  className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-white/6 p-1">
              {(
                [
                  { id: 'looks', label: 'Beauty Looks' },
                  { id: 'retouch', label: 'Retouch & Light' },
                  { id: 'filters', label: 'Color Filters' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`min-h-[34px] rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    tab === t.id
                      ? 'bg-white text-[#111118]'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            {tab === 'looks' && (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-2 max-h-[210px] overflow-y-auto no-scrollbar">
                  {LIVE_BEAUTY_LOOKS.map((look) => {
                    const active = beauty.lookId === look.id;
                    const lookPreview = computeLiveBeautyCss({
                      lookId: look.id,
                      ...look.values,
                      ringLight: 'none',
                    });
                    return (
                      <button
                        key={look.id}
                        type="button"
                        onClick={() => applyLook(look)}
                        className={`flex flex-col items-center rounded-2xl border p-2 text-center transition-transform active:scale-95 cursor-pointer ${
                          active
                            ? 'border-[#EC4899] bg-[#EC4899]/18'
                            : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]'
                        }`}
                      >
                        <span
                          className={`relative h-12 w-12 overflow-hidden rounded-full bg-black shadow-inner ring-2 ${
                            active ? 'ring-[#EC4899]' : 'ring-white/20'
                          }`}
                        >
                          <img
                            src={DEFAULT_FILTER_SAMPLE_SRC}
                            alt={look.name}
                            referrerPolicy="no-referrer"
                            style={{ filter: lookPreview.filterParts || undefined }}
                            className="h-full w-full object-cover object-[50%_28%]"
                          />
                          {lookPreview.softGlowOpacity > 0 && (
                            <span
                              aria-hidden="true"
                              style={{
                                opacity: lookPreview.softGlowOpacity,
                                background:
                                  'radial-gradient(ellipse at 50% 42%, rgba(255,248,244,0.65) 0%, rgba(255,228,236,0.22) 55%, transparent 100%)',
                                mixBlendMode: 'soft-light',
                              }}
                              className="pointer-events-none absolute inset-0"
                            />
                          )}
                          {lookPreview.rosyOpacity > 0 && (
                            <span
                              aria-hidden="true"
                              style={{
                                opacity: lookPreview.rosyOpacity,
                                background:
                                  'radial-gradient(circle at 35% 48%, rgba(251,113,133,0.45), transparent 45%), radial-gradient(circle at 65% 48%, rgba(251,113,133,0.45), transparent 45%)',
                                mixBlendMode: 'screen',
                              }}
                              className="pointer-events-none absolute inset-0"
                            />
                          )}
                        </span>
                        <span className="mt-1.5 text-[10.5px] font-bold text-white leading-tight">
                          {look.name}
                        </span>
                        <span className="text-[9px] text-white/50 truncate w-full">
                          {look.tagline}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Quick Ring Light Strip */}
                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-white/75 shrink-0">
                    <Sun size={13} className="text-amber-300" />
                    Ring Light
                  </span>
                  <div className="flex items-center gap-1.5">
                    {LIVE_RING_LIGHTS.map((rl) => {
                      const active = beauty.ringLight === rl.id;
                      return (
                        <button
                          key={rl.id}
                          type="button"
                          onClick={() => onChangeBeauty({ ...beauty, ringLight: rl.id })}
                          title={rl.label}
                          aria-label={`Ring light ${rl.label}`}
                          style={{ backgroundColor: rl.swatch }}
                          className={`h-7 w-7 rounded-full border-2 transition-transform cursor-pointer ${
                            active
                              ? 'border-[#EC4899] scale-110 shadow-[0_0_12px_rgba(236,72,153,0.65)]'
                              : 'border-white/25'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Camera Framing / Zoom Control (Middle Default = 1×) */}
                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                  <span className="text-[11px] font-bold text-white/75 shrink-0">
                    Camera Zoom
                  </span>
                  <div className="flex items-center gap-1 rounded-full bg-white/8 p-0.5">
                    {CAMERA_ZOOM_PRESETS.map((preset) => {
                      const currentZoom = clampCameraZoom(beauty.zoom ?? CAMERA_ZOOM_DEFAULT);
                      const active = Math.abs(currentZoom - preset.value) < 0.08;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          title={preset.title}
                          onClick={() => onChangeBeauty({ ...beauty, zoom: preset.value })}
                          className={`min-h-[28px] rounded-full px-2.5 text-[10.5px] font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#EC4899] text-white'
                              : 'text-white/70 hover:text-white'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {tab === 'retouch' && (
              <div className="space-y-3 max-h-[240px] overflow-y-auto no-scrollbar pr-1">
                {SLIDERS.map((s) => {
                  const val = beauty[s.key] ?? 0;
                  return (
                    <label key={s.key} className="block space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold">
                        <span className="text-white/85">{s.label}</span>
                        <span className="text-amber-300 tabular-nums">{val}</span>
                      </div>
                      <input
                        type="range"
                        min={s.min}
                        max={s.max}
                        value={val}
                        onChange={(e) =>
                          onChangeBeauty({
                            ...beauty,
                            [s.key]: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#EC4899]"
                      />
                    </label>
                  );
                })}

                <label className="block space-y-1 border-t border-white/10 pt-2.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span className="text-white/85">Camera Zoom (Normal = 1×)</span>
                    <button
                      type="button"
                      onClick={() => onChangeBeauty({ ...beauty, zoom: CAMERA_ZOOM_DEFAULT })}
                      className="text-amber-300 tabular-nums hover:underline cursor-pointer"
                    >
                      {clampCameraZoom(beauty.zoom ?? CAMERA_ZOOM_DEFAULT).toFixed(2).replace(/\.00$/, '')}×
                    </button>
                  </div>
                  <input
                    type="range"
                    min={CAMERA_ZOOM_MIN}
                    max={CAMERA_ZOOM_MAX}
                    step={0.05}
                    value={clampCameraZoom(beauty.zoom ?? CAMERA_ZOOM_DEFAULT)}
                    onChange={(e) =>
                      onChangeBeauty({
                        ...beauty,
                        zoom: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#EC4899]"
                  />
                </label>

                <div className="space-y-1.5 border-t border-white/10 pt-2.5">
                  <p className="text-[11px] font-bold text-white/75">Virtual Ring Light</p>
                  <div className="grid grid-cols-5 gap-1.5">
                    {LIVE_RING_LIGHTS.map((rl) => {
                      const active = beauty.ringLight === rl.id;
                      return (
                        <button
                          key={rl.id}
                          type="button"
                          onClick={() => onChangeBeauty({ ...beauty, ringLight: rl.id })}
                          className={`flex min-h-[38px] flex-col items-center justify-center rounded-xl border px-1 text-[9.5px] font-bold cursor-pointer ${
                            active
                              ? 'border-[#EC4899] bg-[#EC4899]/20 text-white'
                              : 'border-white/10 bg-white/5 text-white/70'
                          }`}
                        >
                          <span
                            style={{ backgroundColor: rl.swatch }}
                            className="mb-1 h-3 w-3 rounded-full border border-white/30"
                          />
                          <span className="truncate w-full text-center">{rl.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {tab === 'filters' && (
              <div className="grid grid-cols-4 gap-2 max-h-[240px] overflow-y-auto no-scrollbar pr-0.5">
                {LIVE_FILTER_CHOICES.map((preset) => {
                  const active = filterId === preset.id;
                  const thumbCss = getPresetPreviewCss(preset.id);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onChangeFilter(preset.id)}
                      className={`flex flex-col items-center rounded-2xl border p-1.5 transition-transform active:scale-95 cursor-pointer ${
                        active
                          ? 'border-[#EC4899] bg-[#EC4899]/20'
                          : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]'
                      }`}
                    >
                      <span
                        className={`relative aspect-square w-full overflow-hidden rounded-xl bg-black ${
                          active ? 'ring-2 ring-[#EC4899]' : 'ring-1 ring-white/15'
                        }`}
                      >
                        <img
                          src={DEFAULT_FILTER_SAMPLE_SRC}
                          alt={preset.name}
                          referrerPolicy="no-referrer"
                          style={{ filter: thumbCss }}
                          className="h-full w-full object-cover object-[50%_28%]"
                        />
                        {preset.overlay && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0"
                            style={{
                              background: preset.overlay.color,
                              mixBlendMode: preset.overlay.blendMode as React.CSSProperties['mixBlendMode'],
                              opacity: preset.overlay.opacity,
                            }}
                          />
                        )}
                        {preset.vignette && preset.vignette > 0.05 && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0"
                            style={{
                              background: `radial-gradient(circle, transparent 40%, rgba(0,0,0,${preset.vignette}) 100%)`,
                            }}
                          />
                        )}
                      </span>
                      <span
                        className={`mt-1 w-full truncate text-center text-[10px] font-bold ${
                          active ? 'text-[#EC4899]' : 'text-white/80'
                        }`}
                      >
                        {preset.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
