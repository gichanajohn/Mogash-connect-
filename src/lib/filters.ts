import { compressCanvasToBudget } from './imageUtils';

export type FilterCategory = 'all' | 'trending' | 'warm' | 'moody' | 'bw' | 'retro';

export interface FilterAdjustments {
  brightness: number; // -50 to 50 (0 = neutral)
  contrast: number; // -50 to 50 (0 = neutral)
  saturation: number; // -100 to 100 (0 = neutral)
  warmth: number; // -50 to 50 (0 = neutral; + warm amber, - cool blue)
  fade: number; // 0 to 50 (0 = none)
  vignette: number; // 0 to 70 (0 = none)
}

export const DEFAULT_ADJUSTMENTS: FilterAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  fade: 0,
  vignette: 0,
};

export interface FilterOverlay {
  type: 'solid' | 'linear';
  color: string; // solid CSS color or linear-gradient(...)
  blendMode: GlobalCompositeOperation & string;
  opacity: number; // 0..1 at 100% intensity
  /** For canvas rendering of linear gradients */
  canvasStops?: Array<{ offset: number; color: string }>;
}

export interface PhotoFilterPreset {
  id: string;
  name: string;
  categories: Exclude<FilterCategory, 'all'>[];
  brightness: number; // base multiplier, 1 = neutral
  contrast: number; // base multiplier, 1 = neutral
  saturate: number; // base multiplier, 1 = neutral
  sepia: number; // 0..1
  grayscale: number; // 0..1
  hueRotate: number; // degrees
  fade?: number; // 0..0.35 lifted blacks
  vignette?: number; // 0..0.6 radial edge darkening
  hdClarity?: number; // 0..100 crispness / 8K micro-sharpening
  overlay?: FilterOverlay;
}

export interface ActiveFilterState {
  presetId: string;
  intensity: number; // 0..100
  adjustments: FilterAdjustments;
}

export const DEFAULT_FILTER_STATE: ActiveFilterState = {
  presetId: 'normal',
  intensity: 100,
  adjustments: { ...DEFAULT_ADJUSTMENTS },
};

export const FILTER_CATEGORIES: Array<{ id: FilterCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'trending', label: 'Trending' },
  { id: 'warm', label: 'Warm' },
  { id: 'moody', label: 'Moody' },
  { id: 'bw', label: 'B&W' },
  { id: 'retro', label: 'Retro' },
];

export const PHOTO_FILTER_PRESETS: PhotoFilterPreset[] = [
  {
    id: 'normal',
    name: 'Normal',
    categories: ['trending'],
    brightness: 1,
    contrast: 1,
    saturate: 1,
    sepia: 0,
    grayscale: 0,
    hueRotate: 0,
  },
  {
    id: 'hd-8k',
    name: '8K Ultra HD',
    categories: ['trending'],
    brightness: 1.07,
    contrast: 1.19,
    saturate: 1.24,
    sepia: 0,
    grayscale: 0,
    hueRotate: -2,
    vignette: 0.08,
    hdClarity: 92,
    overlay: {
      type: 'linear',
      color: 'linear-gradient(155deg, rgba(255, 255, 255, 0.14), rgba(56, 189, 248, 0.08))',
      blendMode: 'soft-light',
      opacity: 0.65,
      canvasStops: [
        { offset: 0, color: 'rgba(255, 255, 255, 0.14)' },
        { offset: 1, color: 'rgba(56, 189, 248, 0.08)' },
      ],
    },
  },
  {
    id: 'cinema-8k',
    name: 'Cinema 8K',
    categories: ['trending', 'moody'],
    brightness: 1.04,
    contrast: 1.28,
    saturate: 1.22,
    sepia: 0.04,
    grayscale: 0,
    hueRotate: -4,
    vignette: 0.22,
    hdClarity: 88,
    overlay: {
      type: 'linear',
      color: 'linear-gradient(140deg, rgba(14, 165, 233, 0.16), rgba(245, 158, 11, 0.12))',
      blendMode: 'soft-light',
      opacity: 0.78,
      canvasStops: [
        { offset: 0, color: 'rgba(14, 165, 233, 0.16)' },
        { offset: 1, color: 'rgba(245, 158, 11, 0.12)' },
      ],
    },
  },
  {
    id: 'crystal-hdr',
    name: 'Crystal HDR',
    categories: ['trending', 'warm'],
    brightness: 1.1,
    contrast: 1.16,
    saturate: 1.32,
    sepia: 0.03,
    grayscale: 0,
    hueRotate: -2,
    hdClarity: 84,
    overlay: {
      type: 'solid',
      color: 'rgba(255, 242, 224, 0.12)',
      blendMode: 'soft-light',
      opacity: 0.72,
    },
  },
  {
    id: 'studio-4k',
    name: 'Studio 4K',
    categories: ['trending'],
    brightness: 1.09,
    contrast: 1.14,
    saturate: 1.16,
    sepia: 0,
    grayscale: 0,
    hueRotate: 1,
    hdClarity: 78,
    overlay: {
      type: 'linear',
      color: 'linear-gradient(180deg, rgba(244, 244, 255, 0.12), rgba(236, 72, 153, 0.06))',
      blendMode: 'screen',
      opacity: 0.5,
      canvasStops: [
        { offset: 0, color: 'rgba(244, 244, 255, 0.12)' },
        { offset: 1, color: 'rgba(236, 72, 153, 0.06)' },
      ],
    },
  },
  {
    id: 'clarendon',
    name: 'Clarendon',
    categories: ['trending'],
    brightness: 1.08,
    contrast: 1.24,
    saturate: 1.32,
    sepia: 0,
    grayscale: 0,
    hueRotate: -4,
    vignette: 0.14,
    overlay: {
      type: 'solid',
      color: 'rgba(127, 187, 227, 0.16)',
      blendMode: 'overlay',
      opacity: 0.85,
    },
  },
  {
    id: 'paris',
    name: 'Paris',
    categories: ['trending', 'warm'],
    brightness: 1.13,
    contrast: 0.96,
    saturate: 1.08,
    sepia: 0.08,
    grayscale: 0,
    hueRotate: -2,
    fade: 0.08,
    overlay: {
      type: 'linear',
      color: 'linear-gradient(135deg, rgba(255, 224, 210, 0.24), rgba(255, 245, 232, 0.08))',
      blendMode: 'soft-light',
      opacity: 0.8,
      canvasStops: [
        { offset: 0, color: 'rgba(255, 224, 210, 0.24)' },
        { offset: 1, color: 'rgba(255, 245, 232, 0.08)' },
      ],
    },
  },
  {
    id: 'juno',
    name: 'Juno',
    categories: ['trending', 'warm'],
    brightness: 1.05,
    contrast: 1.18,
    saturate: 1.38,
    sepia: 0.06,
    grayscale: 0,
    hueRotate: -6,
    vignette: 0.16,
    overlay: {
      type: 'solid',
      color: 'rgba(255, 198, 120, 0.14)',
      blendMode: 'soft-light',
      opacity: 0.85,
    },
  },
  {
    id: 'los-angeles',
    name: 'Los Angeles',
    categories: ['trending', 'warm'],
    brightness: 1.1,
    contrast: 1.08,
    saturate: 1.28,
    sepia: 0.16,
    grayscale: 0,
    hueRotate: -4,
    overlay: {
      type: 'linear',
      color: 'linear-gradient(180deg, rgba(255, 180, 92, 0.22), rgba(255, 118, 148, 0.1))',
      blendMode: 'soft-light',
      opacity: 0.9,
      canvasStops: [
        { offset: 0, color: 'rgba(255, 180, 92, 0.22)' },
        { offset: 1, color: 'rgba(255, 118, 148, 0.1)' },
      ],
    },
  },
  {
    id: 'gingham',
    name: 'Gingham',
    categories: ['trending', 'retro', 'warm'],
    brightness: 1.06,
    contrast: 0.94,
    saturate: 0.88,
    sepia: 0.16,
    grayscale: 0,
    hueRotate: -8,
    fade: 0.1,
    overlay: {
      type: 'solid',
      color: 'rgba(230, 221, 250, 0.22)',
      blendMode: 'soft-light',
      opacity: 0.85,
    },
  },
  {
    id: 'lark',
    name: 'Lark',
    categories: ['trending', 'moody'],
    brightness: 1.1,
    contrast: 0.92,
    saturate: 1.12,
    sepia: 0,
    grayscale: 0,
    hueRotate: 4,
    overlay: {
      type: 'solid',
      color: 'rgba(34, 152, 180, 0.1)',
      blendMode: 'screen',
      opacity: 0.65,
    },
  },
  {
    id: 'ludwig',
    name: 'Ludwig',
    categories: ['moody', 'warm'],
    brightness: 1.05,
    contrast: 1.16,
    saturate: 0.92,
    sepia: 0.08,
    grayscale: 0,
    hueRotate: 0,
    vignette: 0.2,
    overlay: {
      type: 'solid',
      color: 'rgba(140, 110, 95, 0.12)',
      blendMode: 'overlay',
      opacity: 0.75,
    },
  },
  {
    id: 'jakarta',
    name: 'Jakarta',
    categories: ['warm', 'trending'],
    brightness: 1.04,
    contrast: 1.2,
    saturate: 1.35,
    sepia: 0.18,
    grayscale: 0,
    hueRotate: -10,
    vignette: 0.18,
    overlay: {
      type: 'linear',
      color: 'linear-gradient(160deg, rgba(255, 130, 90, 0.2), rgba(112, 46, 130, 0.14))',
      blendMode: 'overlay',
      opacity: 0.8,
      canvasStops: [
        { offset: 0, color: 'rgba(255, 130, 90, 0.2)' },
        { offset: 1, color: 'rgba(112, 46, 130, 0.14)' },
      ],
    },
  },
  {
    id: 'valencia',
    name: 'Valencia',
    categories: ['warm', 'retro'],
    brightness: 1.08,
    contrast: 1.06,
    saturate: 1.18,
    sepia: 0.22,
    grayscale: 0,
    hueRotate: -3,
    fade: 0.06,
    overlay: {
      type: 'solid',
      color: 'rgba(255, 224, 152, 0.2)',
      blendMode: 'soft-light',
      opacity: 0.85,
    },
  },
  {
    id: 'tokyo',
    name: 'Tokyo',
    categories: ['moody', 'trending'],
    brightness: 1.02,
    contrast: 1.22,
    saturate: 1.16,
    sepia: 0,
    grayscale: 0,
    hueRotate: 8,
    vignette: 0.26,
    overlay: {
      type: 'linear',
      color: 'linear-gradient(145deg, rgba(32, 168, 220, 0.2), rgba(236, 72, 153, 0.14))',
      blendMode: 'soft-light',
      opacity: 0.9,
      canvasStops: [
        { offset: 0, color: 'rgba(32, 168, 220, 0.2)' },
        { offset: 1, color: 'rgba(236, 72, 153, 0.14)' },
      ],
    },
  },
  {
    id: 'vivid',
    name: 'Vivid',
    categories: ['trending'],
    brightness: 1.07,
    contrast: 1.2,
    saturate: 1.48,
    sepia: 0,
    grayscale: 0,
    hueRotate: 0,
    vignette: 0.08,
    hdClarity: 45,
  },
  {
    id: 'aden',
    name: 'Aden',
    categories: ['retro', 'warm'],
    brightness: 1.16,
    contrast: 0.9,
    saturate: 0.86,
    sepia: 0.14,
    grayscale: 0,
    hueRotate: -16,
    fade: 0.12,
    overlay: {
      type: 'linear',
      color: 'linear-gradient(90deg, rgba(66, 10, 14, 0.18), transparent)',
      blendMode: 'soft-light',
      opacity: 0.75,
      canvasStops: [
        { offset: 0, color: 'rgba(66, 10, 14, 0.18)' },
        { offset: 1, color: 'rgba(66, 10, 14, 0)' },
      ],
    },
  },
  {
    id: 'reyes',
    name: 'Reyes',
    categories: ['retro', 'warm'],
    brightness: 1.12,
    contrast: 0.86,
    saturate: 0.78,
    sepia: 0.28,
    grayscale: 0,
    hueRotate: 0,
    fade: 0.14,
    overlay: {
      type: 'solid',
      color: 'rgba(239, 205, 173, 0.24)',
      blendMode: 'soft-light',
      opacity: 0.85,
    },
  },
  {
    id: 'slumber',
    name: 'Slumber',
    categories: ['retro', 'moody'],
    brightness: 1.04,
    contrast: 0.94,
    saturate: 0.74,
    sepia: 0.22,
    grayscale: 0,
    hueRotate: -6,
    fade: 0.12,
    vignette: 0.22,
    overlay: {
      type: 'solid',
      color: 'rgba(125, 105, 24, 0.18)',
      blendMode: 'soft-light',
      opacity: 0.8,
    },
  },
  {
    id: 'vhs',
    name: '90s Film',
    categories: ['retro', 'moody'],
    brightness: 1.05,
    contrast: 1.08,
    saturate: 0.92,
    sepia: 0.24,
    grayscale: 0,
    hueRotate: -12,
    fade: 0.18,
    vignette: 0.32,
    overlay: {
      type: 'linear',
      color: 'linear-gradient(135deg, rgba(245, 158, 11, 0.18), rgba(16, 185, 129, 0.14))',
      blendMode: 'screen',
      opacity: 0.55,
      canvasStops: [
        { offset: 0, color: 'rgba(245, 158, 11, 0.18)' },
        { offset: 1, color: 'rgba(16, 185, 129, 0.14)' },
      ],
    },
  },
  {
    id: 'moon',
    name: 'Moon',
    categories: ['bw', 'trending'],
    brightness: 1.1,
    contrast: 1.14,
    saturate: 0,
    sepia: 0,
    grayscale: 1,
    hueRotate: 0,
    fade: 0.08,
    vignette: 0.16,
  },
  {
    id: 'noir',
    name: 'Noir',
    categories: ['bw', 'moody'],
    brightness: 0.98,
    contrast: 1.44,
    saturate: 0,
    sepia: 0,
    grayscale: 1,
    hueRotate: 0,
    vignette: 0.38,
    hdClarity: 55,
  },
];

export function getFilterPreset(id?: string | null): PhotoFilterPreset {
  if (!id) return PHOTO_FILTER_PRESETS[0];
  return PHOTO_FILTER_PRESETS.find((p) => p.id === id) ?? PHOTO_FILTER_PRESETS[0];
}

export function isFilterActive(state?: ActiveFilterState | null): boolean {
  if (!state) return false;
  if (state.presetId !== 'normal' && state.intensity > 0) return true;
  const a = state.adjustments;
  return Boolean(
    a.brightness !== 0 ||
      a.contrast !== 0 ||
      a.saturation !== 0 ||
      a.warmth !== 0 ||
      a.fade !== 0 ||
      a.vignette !== 0
  );
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function computeFilterValues(state: ActiveFilterState) {
  const preset = getFilterPreset(state.presetId);
  const t = preset.id === 'normal' ? 0 : Math.min(1, Math.max(0, state.intensity / 100));
  const a = state.adjustments;

  const baseBrightness = lerp(1, preset.brightness, t);
  const baseContrast = lerp(1, preset.contrast, t);
  const baseSaturate = lerp(1, preset.saturate, t);
  const baseSepia = lerp(0, preset.sepia, t);
  const baseGrayscale = lerp(0, preset.grayscale, t);
  const baseHue = lerp(0, preset.hueRotate, t);
  const baseFade = lerp(0, preset.fade ?? 0, t);
  const baseVignette = lerp(0, preset.vignette ?? 0, t);
  const hdClarity = Math.round(lerp(0, preset.hdClarity ?? 0, t));

  const adjBrightness = 1 + a.brightness / 100; // 0.5..1.5
  const adjContrast = 1 + a.contrast / 100; // 0.5..1.5
  const adjSaturate = Math.max(0, 1 + a.saturation / 100); // 0..2
  const adjWarmSepia = a.warmth > 0 ? (a.warmth / 50) * 0.35 : 0;
  const adjCoolHue = a.warmth < 0 ? (a.warmth / 50) * 14 : 0;
  const adjCoolSaturate = a.warmth < 0 ? 1 + Math.abs(a.warmth / 50) * 0.08 : 1;

  const brightness = Math.max(0.4, Math.min(1.8, baseBrightness * adjBrightness));
  const contrast = Math.max(0.4, Math.min(2.0, baseContrast * adjContrast));
  const saturate = Math.max(0, Math.min(2.4, baseSaturate * adjSaturate * adjCoolSaturate));
  const sepia = Math.max(0, Math.min(1, baseSepia + adjWarmSepia));
  const grayscale = Math.max(0, Math.min(1, baseGrayscale));
  const hueRotate = baseHue + adjCoolHue;
  const fade = Math.max(0, Math.min(0.48, baseFade + a.fade / 150));
  const vignette = Math.max(0, Math.min(0.75, baseVignette + a.vignette / 100));

  const cssFilter = [
    Math.abs(brightness - 1) > 0.005 ? `brightness(${brightness.toFixed(3)})` : '',
    Math.abs(contrast - 1) > 0.005 ? `contrast(${contrast.toFixed(3)})` : '',
    Math.abs(saturate - 1) > 0.005 ? `saturate(${saturate.toFixed(3)})` : '',
    sepia > 0.005 ? `sepia(${sepia.toFixed(3)})` : '',
    grayscale > 0.005 ? `grayscale(${grayscale.toFixed(3)})` : '',
    Math.abs(hueRotate) > 0.2 ? `hue-rotate(${hueRotate.toFixed(1)}deg)` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const overlayOpacity = preset.overlay ? preset.overlay.opacity * t : 0;

  return {
    preset,
    cssFilter: cssFilter || 'none',
    hdClarity,
    fade,
    vignette,
    overlay: preset.overlay && overlayOpacity > 0.01 ? preset.overlay : null,
    overlayOpacity,
    coolTintOpacity: a.warmth < 0 ? Math.abs(a.warmth / 50) * 0.14 : 0,
    warmTintOpacity: a.warmth > 0 ? (a.warmth / 50) * 0.12 : 0,
  };
}

export function getPresetPreviewCss(presetId: string): string {
  return computeFilterValues({
    presetId,
    intensity: 100,
    adjustments: DEFAULT_ADJUSTMENTS,
  }).cssFilter;
}

export function drawFilterOverlaysOnCanvas(
  ctx: CanvasRenderingContext2D,
  state: ActiveFilterState,
  width: number,
  height: number
) {
  const computed = computeFilterValues(state);

  if (computed.overlay) {
    ctx.save();
    ctx.globalAlpha = computed.overlayOpacity;
    ctx.globalCompositeOperation = (computed.overlay.blendMode || 'source-over') as GlobalCompositeOperation;
    if (computed.overlay.type === 'linear' && computed.overlay.canvasStops) {
      const grad = ctx.createLinearGradient(0, 0, width, height);
      for (const stop of computed.overlay.canvasStops) {
        grad.addColorStop(stop.offset, stop.color);
      }
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = computed.overlay.color;
    }
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (computed.coolTintOpacity > 0.005) {
    ctx.save();
    ctx.globalAlpha = computed.coolTintOpacity;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (computed.warmTintOpacity > 0.005) {
    ctx.save();
    ctx.globalAlpha = computed.warmTintOpacity;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (computed.fade > 0.005) {
    ctx.save();
    ctx.globalAlpha = computed.fade;
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = '#2B2B33';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (computed.vignette > 0.005) {
    ctx.save();
    const cx = width / 2;
    const cy = height / 2;
    const innerR = Math.min(width, height) * 0.34;
    const outerR = Math.hypot(cx, cy);
    const vig = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${computed.vignette.toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

export async function bakeFilterToBlob(
  imageSrc: string,
  state: ActiveFilterState
): Promise<Blob> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load image for filter processing'));
    el.src = imageSrc;
  });

  const width = img.naturalWidth || 1080;
  const height = img.naturalHeight || 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const computed = computeFilterValues(state);
  ctx.filter = computed.cssFilter;
  ctx.drawImage(img, 0, 0, width, height);
  ctx.filter = 'none';

  drawFilterOverlaysOnCanvas(ctx, state, width, height);

  return compressCanvasToBudget(canvas);
}

// Compact embedded video filter tag (stripped everywhere captions render)
const FILTER_TAG_RE = /\s*\[filter:([a-z0-9_-]+):(\d{1,3})\]\s*/gi;

export function buildEmbeddedFilterTag(state: ActiveFilterState): string {
  if (!state || state.presetId === 'normal' || state.intensity <= 0) return '';
  return `[filter:${state.presetId}:${Math.round(Math.min(100, Math.max(0, state.intensity)))}]`;
}

export function stripEmbeddedFilterTag(caption?: string | null): string {
  if (!caption) return '';
  return caption.replace(FILTER_TAG_RE, ' ').trim();
}

export function parseEmbeddedFilter(caption?: string | null): ActiveFilterState | null {
  if (!caption) return null;
  const m = caption.match(/\[filter:([a-z0-9_-]+):(\d{1,3})\]/i);
  if (!m) return null;
  const presetId = m[1].toLowerCase();
  const preset = PHOTO_FILTER_PRESETS.find((p) => p.id === presetId);
  if (!preset || preset.id === 'normal') return null;
  const intensity = Math.min(100, Math.max(0, Number(m[2]) || 100));
  return {
    presetId: preset.id,
    intensity,
    adjustments: { ...DEFAULT_ADJUSTMENTS },
  };
}
