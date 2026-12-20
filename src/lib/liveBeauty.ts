export type LiveBeautyLookId =
  | 'natural'
  | 'ultra-hd-8k'
  | 'cinema-8k'
  | 'soft-glow'
  | 'glass-skin'
  | 'golden-hour'
  | 'studio-pro'
  | 'velvet-rose'
  | 'clear-matte'
  | 'night-boost';

export type LiveRingLightId = 'none' | 'soft-white' | 'warm-gold' | 'pink-halo' | 'ice-blue';

export interface LiveBeautyState {
  lookId: LiveBeautyLookId;
  smooth: number;   // 0..100 soft-focus radiance
  glow: number;     // 0..100 skin highlight bloom
  brighten: number; // 0..100 exposure lift
  warmth: number;   // -50..50 cool to warm
  contour: number;  // 0..100 contrast & vignette sculpting
  rosy: number;     // 0..100 soft rosy cheek warmth
  clarity?: number; // 0..100 HD / 8K crisp micro-sharpening
  ringLight: LiveRingLightId;
  zoom?: number;    // 0.75 (wide fit) .. 1 (middle default) .. 1.75 (close)
}

export interface LiveBeautyLookPreset {
  id: LiveBeautyLookId;
  name: string;
  tagline: string;
  swatchGradient: string;
  values: Omit<LiveBeautyState, 'lookId' | 'ringLight'>;
}

export const DEFAULT_LIVE_BEAUTY: LiveBeautyState = {
  lookId: 'natural',
  smooth: 0,
  glow: 0,
  brighten: 0,
  warmth: 0,
  contour: 0,
  rosy: 0,
  clarity: 0,
  ringLight: 'none',
  zoom: 1,
};

export const LIVE_BEAUTY_LOOKS: LiveBeautyLookPreset[] = [
  {
    id: 'natural',
    name: 'Natural',
    tagline: 'Pure camera',
    swatchGradient: 'from-slate-400 to-slate-600',
    values: { smooth: 0, glow: 0, brighten: 0, warmth: 0, contour: 0, rosy: 0, clarity: 0 },
  },
  {
    id: 'ultra-hd-8k',
    name: '8K Ultra HD',
    tagline: 'Crystal 8K crisp',
    swatchGradient: 'from-cyan-300 via-sky-400 to-indigo-500',
    values: { smooth: 18, glow: 22, brighten: 20, warmth: 2, contour: 32, rosy: 10, clarity: 92 },
  },
  {
    id: 'cinema-8k',
    name: 'Cinema 8K',
    tagline: 'Pro HDR depth',
    swatchGradient: 'from-amber-400 via-rose-500 to-indigo-600',
    values: { smooth: 20, glow: 28, brighten: 14, warmth: 10, contour: 40, rosy: 16, clarity: 86 },
  },
  {
    id: 'soft-glow',
    name: 'Soft Glow',
    tagline: 'Silky warmth',
    swatchGradient: 'from-amber-200 via-rose-200 to-pink-300',
    values: { smooth: 42, glow: 38, brighten: 16, warmth: 12, contour: 14, rosy: 22, clarity: 25 },
  },
  {
    id: 'glass-skin',
    name: 'Glass Skin',
    tagline: 'Dewy luminous',
    swatchGradient: 'from-white via-pink-100 to-sky-200',
    values: { smooth: 58, glow: 55, brighten: 28, warmth: -4, contour: 10, rosy: 18, clarity: 42 },
  },
  {
    id: 'golden-hour',
    name: 'Golden Hour',
    tagline: 'Sun-kissed',
    swatchGradient: 'from-amber-300 via-orange-300 to-rose-400',
    values: { smooth: 30, glow: 44, brighten: 18, warmth: 34, contour: 22, rosy: 26, clarity: 38 },
  },
  {
    id: 'studio-pro',
    name: 'Studio Pro',
    tagline: 'Crisp ring light',
    swatchGradient: 'from-sky-200 via-slate-100 to-indigo-200',
    values: { smooth: 28, glow: 24, brighten: 32, warmth: 2, contour: 34, rosy: 10, clarity: 74 },
  },
  {
    id: 'velvet-rose',
    name: 'Velvet Rose',
    tagline: 'Rosy haze',
    swatchGradient: 'from-rose-300 via-pink-400 to-fuchsia-400',
    values: { smooth: 48, glow: 40, brighten: 14, warmth: 10, contour: 18, rosy: 56, clarity: 30 },
  },
  {
    id: 'clear-matte',
    name: 'Clear Matte',
    tagline: 'Even & balanced',
    swatchGradient: 'from-stone-300 via-amber-100 to-stone-400',
    values: { smooth: 52, glow: 10, brighten: 12, warmth: 6, contour: 28, rosy: 12, clarity: 48 },
  },
  {
    id: 'night-boost',
    name: 'Night Boost',
    tagline: 'Low-light lift',
    swatchGradient: 'from-indigo-400 via-violet-400 to-amber-300',
    values: { smooth: 36, glow: 42, brighten: 58, warmth: 14, contour: 20, rosy: 16, clarity: 54 },
  },
];

export const LIVE_RING_LIGHTS: Array<{
  id: LiveRingLightId;
  label: string;
  swatch: string;
  borderColor: string;
  glowCss: string;
}> = [
  { id: 'none', label: 'Off', swatch: '#27272A', borderColor: 'transparent', glowCss: 'none' },
  {
    id: 'soft-white',
    label: 'Daylight',
    swatch: '#F8FAFC',
    borderColor: 'rgba(255,255,255,0.72)',
    glowCss: 'inset 0 0 42px 14px rgba(255,255,255,0.34), inset 0 0 120px 26px rgba(255,255,255,0.12)',
  },
  {
    id: 'warm-gold',
    label: 'Warm Gold',
    swatch: '#FDE68A',
    borderColor: 'rgba(253,230,138,0.72)',
    glowCss: 'inset 0 0 46px 14px rgba(253,224,71,0.28), inset 0 0 120px 28px rgba(251,146,60,0.12)',
  },
  {
    id: 'pink-halo',
    label: 'Pink Halo',
    swatch: '#F9A8D4',
    borderColor: 'rgba(244,114,182,0.7)',
    glowCss: 'inset 0 0 48px 14px rgba(236,72,153,0.3), inset 0 0 120px 28px rgba(192,132,252,0.12)',
  },
  {
    id: 'ice-blue',
    label: 'Ice Blue',
    swatch: '#BAE6FD',
    borderColor: 'rgba(125,211,252,0.68)',
    glowCss: 'inset 0 0 44px 14px rgba(56,189,248,0.28), inset 0 0 120px 26px rgba(129,140,248,0.1)',
  },
];

export function isLiveBeautyActive(beauty?: LiveBeautyState | null): boolean {
  if (!beauty) return false;
  return (
    beauty.smooth > 0 ||
    beauty.glow > 0 ||
    beauty.brighten > 0 ||
    beauty.warmth !== 0 ||
    beauty.contour > 0 ||
    beauty.rosy > 0 ||
    (beauty.clarity ?? 0) > 0 ||
    beauty.ringLight !== 'none'
  );
}

export function computeLiveBeautyCss(beauty?: LiveBeautyState | null): {
  filterParts: string;
  clarityLevel: number;
  softGlowOpacity: number;
  rosyOpacity: number;
  vignetteOpacity: number;
  ringGlowCss: string;
  ringBorderColor: string;
} {
  if (!beauty) {
    return {
      filterParts: '',
      clarityLevel: 0,
      softGlowOpacity: 0,
      rosyOpacity: 0,
      vignetteOpacity: 0,
      ringGlowCss: 'none',
      ringBorderColor: 'transparent',
    };
  }

  const clarityLevel = Math.max(0, Math.min(100, beauty.clarity ?? 0));
  const brightness = 1 + beauty.brighten * 0.0042 + beauty.glow * 0.0012 + clarityLevel * 0.0005;
  const contrast = 1 + beauty.contour * 0.0032 - beauty.smooth * 0.0016 + clarityLevel * 0.0018;
  const saturate =
    1 +
    beauty.rosy * 0.002 +
    beauty.glow * 0.0012 +
    clarityLevel * 0.0015 +
    (beauty.warmth > 0 ? beauty.warmth * 0.003 : 0);
  const sepia = beauty.warmth > 0 ? beauty.warmth * 0.0045 : 0;
  const hueRotate = beauty.warmth < 0 ? beauty.warmth * 0.35 : beauty.rosy * -0.08;

  const parts: string[] = [];
  if (Math.abs(brightness - 1) > 0.005) parts.push(`brightness(${brightness.toFixed(3)})`);
  if (Math.abs(contrast - 1) > 0.005) parts.push(`contrast(${Math.max(0.84, contrast).toFixed(3)})`);
  if (Math.abs(saturate - 1) > 0.005) parts.push(`saturate(${saturate.toFixed(3)})`);
  if (sepia > 0.005) parts.push(`sepia(${sepia.toFixed(3)})`);
  if (Math.abs(hueRotate) > 0.2) parts.push(`hue-rotate(${hueRotate.toFixed(1)}deg)`);

  const ring = LIVE_RING_LIGHTS.find((r) => r.id === beauty.ringLight) ?? LIVE_RING_LIGHTS[0];

  return {
    filterParts: parts.join(' '),
    clarityLevel,
    softGlowOpacity: Math.min(0.42, beauty.smooth * 0.0024 + beauty.glow * 0.0028),
    rosyOpacity: Math.min(0.28, beauty.rosy * 0.0028),
    vignetteOpacity: Math.min(0.55, beauty.contour * 0.0045),
    ringGlowCss: ring.glowCss,
    ringBorderColor: ring.borderColor,
  };
}
