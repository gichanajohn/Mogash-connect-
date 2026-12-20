import { RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import defaultFilterSample from '../../assets/images/filter_preview_sample_1797758804768.jpg';
import {
  DEFAULT_ADJUSTMENTS,
  FILTER_CATEGORIES,
  getPresetPreviewCss,
  isFilterActive,
  PHOTO_FILTER_PRESETS,
  type ActiveFilterState,
  type FilterAdjustments,
  type FilterCategory,
} from '../../lib/filters';

export const DEFAULT_FILTER_SAMPLE_SRC = defaultFilterSample;

interface FilterStripProps {
  previewSrc?: string;
  value: ActiveFilterState;
  onChange: (next: ActiveFilterState) => void;
  variant?: 'adaptive' | 'dark';
  allowAdjust?: boolean;
}

const ADJUST_TOOLS: Array<{
  key: keyof FilterAdjustments;
  label: string;
  min: number;
  max: number;
}> = [
  { key: 'brightness', label: 'Brightness', min: -50, max: 50 },
  { key: 'contrast', label: 'Contrast', min: -50, max: 50 },
  { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
  { key: 'warmth', label: 'Warmth', min: -50, max: 50 },
  { key: 'fade', label: 'Fade', min: 0, max: 50 },
  { key: 'vignette', label: 'Vignette', min: 0, max: 70 },
];

export function FilterStrip({
  previewSrc,
  value,
  onChange,
  variant = 'adaptive',
  allowAdjust = true,
}: FilterStripProps) {
  const [panel, setPanel] = useState<'filters' | 'adjust'>('filters');
  const [category, setCategory] = useState<FilterCategory>('all');
  const [activeTool, setActiveTool] = useState<keyof FilterAdjustments>('brightness');
  const [thumbFallback, setThumbFallback] = useState(false);

  const effectivePreviewSrc = !thumbFallback && previewSrc ? previewSrc : defaultFilterSample;

  const isDark = variant === 'dark';

  const filteredPresets = useMemo(() => {
    if (category === 'all') return PHOTO_FILTER_PRESETS;
    return PHOTO_FILTER_PRESETS.filter(
      (p) => p.id === 'normal' || p.categories.includes(category)
    );
  }, [category]);

  const activeToolMeta = ADJUST_TOOLS.find((t) => t.key === activeTool) ?? ADJUST_TOOLS[0];
  const hasAnyFilter = isFilterActive(value);

  const shellCls = isDark
    ? 'border-t border-white/10 bg-[#12121A] text-white'
    : 'rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] text-[#111118] dark:text-[#F5F5FA]';

  const mutedTextCls = isDark ? 'text-white/60' : 'text-[#76768C] dark:text-[#9898B0]';
  const inactiveBtnCls = isDark
    ? 'text-white/65 hover:text-white'
    : 'text-[#525266] dark:text-[#B4B4C7] hover:text-[#111118] dark:hover:text-white';
  const segmentedBgCls = isDark ? 'bg-white/8' : 'bg-black/[0.05] dark:bg-white/[0.06]';
  const activeSegCls = isDark
    ? 'bg-white/18 text-white shadow-sm'
    : 'bg-white dark:bg-[#1F1F2E] text-[#EC4899] shadow-sm';

  return (
    <div className={`${shellCls} p-3 space-y-2.5`}>
      {/* Top Row: Filters / Adjust switcher + Reset */}
      <div className="flex items-center justify-between gap-2">
        <div className={`inline-flex items-center gap-1 rounded-xl p-1 ${segmentedBgCls}`}>
          <button
            type="button"
            onClick={() => setPanel('filters')}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
              panel === 'filters' ? activeSegCls : inactiveBtnCls
            }`}
          >
            <Sparkles size={13} />
            <span>Filters</span>
          </button>
          {allowAdjust && (
            <button
              type="button"
              onClick={() => setPanel('adjust')}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                panel === 'adjust' ? activeSegCls : inactiveBtnCls
              }`}
            >
              <SlidersHorizontal size={13} />
              <span>Adjust</span>
            </button>
          )}
        </div>

        {hasAnyFilter && (
          <button
            type="button"
            onClick={() =>
              onChange({
                presetId: 'normal',
                intensity: 100,
                adjustments: { ...DEFAULT_ADJUSTMENTS },
              })
            }
            className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${mutedTextCls} hover:text-[#EC4899]`}
          >
            <RotateCcw size={12} />
            <span>Reset</span>
          </button>
        )}
      </div>

      {panel === 'filters' ? (
        <div className="space-y-2.5">
          {/* Category Chips */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {FILTER_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`min-h-[30px] shrink-0 whitespace-nowrap rounded-lg px-2.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#EC4899] text-white'
                      : isDark
                      ? 'bg-white/8 text-white/70 hover:text-white'
                      : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#525266] dark:text-[#B4B4C7]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Horizontal Scrollable Thumbnail Strip */}
          <div className="no-scrollbar flex items-start gap-2.5 overflow-x-auto pb-1">
            {filteredPresets.map((preset) => {
              const active = value.presetId === preset.id;
              const thumbCss = getPresetPreviewCss(preset.id);

              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onChange({
                      ...value,
                      presetId: preset.id,
                      intensity: preset.id === 'normal' ? 100 : value.presetId === preset.id ? value.intensity : 100,
                    })
                  }
                  className="group flex shrink-0 flex-col items-center gap-1.5 cursor-pointer"
                >
                  <div
                    className={`relative h-[68px] w-[68px] overflow-hidden rounded-xl bg-black transition-transform active:scale-95 ${
                      active
                        ? `ring-2 ring-[#EC4899] ring-offset-2 ${
                            isDark ? 'ring-offset-[#12121A]' : 'ring-offset-white dark:ring-offset-[#15151F]'
                          }`
                        : isDark
                        ? 'ring-1 ring-white/15'
                        : 'ring-1 ring-black/10 dark:ring-white/15'
                    }`}
                  >
                    <img
                      src={effectivePreviewSrc}
                      alt={preset.name}
                      referrerPolicy="no-referrer"
                      onError={() => {
                        if (!thumbFallback) setThumbFallback(true);
                      }}
                      style={{ filter: thumbCss }}
                      className="h-full w-full object-cover object-[50%_28%]"
                    />
                    {preset.overlay && (
                      <div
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
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{
                          background: `radial-gradient(circle, transparent 40%, rgba(0,0,0,${preset.vignette}) 100%)`,
                        }}
                      />
                    )}
                  </div>
                  <span
                    className={`max-w-[70px] truncate text-[11px] leading-tight ${
                      active
                        ? 'font-extrabold text-[#EC4899]'
                        : `font-semibold ${mutedTextCls}`
                    }`}
                  >
                    {preset.name}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Preset Strength Slider */}
          {value.presetId !== 'normal' && (
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className={mutedTextCls}>Strength</span>
                <span className="tabular-nums text-[#EC4899]">{value.intensity}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={value.intensity}
                onChange={(e) => onChange({ ...value, intensity: Number(e.target.value) })}
                aria-label="Filter strength"
                className="w-full accent-[#EC4899] cursor-pointer"
              />
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Adjust Tools Strip */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {ADJUST_TOOLS.map((tool) => {
              const active = activeTool === tool.key;
              const modified = value.adjustments[tool.key] !== 0;
              return (
                <button
                  key={tool.key}
                  type="button"
                  onClick={() => setActiveTool(tool.key)}
                  className={`relative min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#EC4899] text-white'
                      : isDark
                      ? 'bg-white/8 text-white/75 hover:text-white'
                      : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#525266] dark:text-[#B4B4C7]'
                  }`}
                >
                  {tool.label}
                  {modified && !active && (
                    <span
                      aria-hidden="true"
                      className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-[#EC4899] align-middle"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Adjustment Slider */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>{activeToolMeta.label}</span>
              <div className="flex items-center gap-2">
                {value.adjustments[activeToolMeta.key] !== 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...value,
                        adjustments: {
                          ...value.adjustments,
                          [activeToolMeta.key]: 0,
                        },
                      })
                    }
                    className={`text-[11px] font-semibold underline cursor-pointer ${mutedTextCls}`}
                  >
                    Zero
                  </button>
                )}
                <span className="tabular-nums text-[#EC4899]">
                  {value.adjustments[activeToolMeta.key] > 0
                    ? `+${value.adjustments[activeToolMeta.key]}`
                    : value.adjustments[activeToolMeta.key]}
                </span>
              </div>
            </div>
            <input
              type="range"
              min={activeToolMeta.min}
              max={activeToolMeta.max}
              step={1}
              value={value.adjustments[activeToolMeta.key]}
              onChange={(e) =>
                onChange({
                  ...value,
                  adjustments: {
                    ...value.adjustments,
                    [activeToolMeta.key]: Number(e.target.value),
                  },
                })
              }
              aria-label={activeToolMeta.label}
              className="w-full accent-[#EC4899] cursor-pointer"
            />
          </div>
        </div>
      )}
    </div>
  );
}

/** Lightweight visual overlay layer matching FilterStrip & canvas baking for live previews */
export function FilterOverlayLayer({
  overlay,
  overlayOpacity,
  fade,
  vignette,
  coolTintOpacity,
  warmTintOpacity,
}: {
  overlay: { color: string; blendMode: string } | null;
  overlayOpacity: number;
  fade: number;
  vignette: number;
  coolTintOpacity: number;
  warmTintOpacity: number;
}) {
  return (
    <>
      {overlay && overlayOpacity > 0.01 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: overlay.color,
            mixBlendMode: overlay.blendMode as React.CSSProperties['mixBlendMode'],
            opacity: overlayOpacity,
          }}
        />
      )}
      {coolTintOpacity > 0.005 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: '#38BDF8',
            mixBlendMode: 'soft-light',
            opacity: coolTintOpacity,
          }}
        />
      )}
      {warmTintOpacity > 0.005 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: '#F59E0B',
            mixBlendMode: 'soft-light',
            opacity: warmTintOpacity,
          }}
        />
      )}
      {fade > 0.005 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: '#2B2B33',
            mixBlendMode: 'screen',
            opacity: fade,
          }}
        />
      )}
      {vignette > 0.005 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle, transparent 38%, rgba(0,0,0,${vignette.toFixed(3)}) 100%)`,
          }}
        />
      )}
    </>
  );
}
