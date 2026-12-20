import type { ActiveFilterState } from './filters';

export type StudioTransition = 'none' | 'fade' | 'slide' | 'zoom' | 'flash';
export type StudioTextStyle = 'classic' | 'boxed' | 'neon' | 'karaoke' | 'headline' | 'outline';
export type StudioTextMotion = 'none' | 'pop' | 'slide' | 'fade' | 'pulse';
export type StudioDuetLayout = 'none' | 'side-by-side' | 'top-bottom';
export type StudioAspectRatio = '9:16' | '4:5' | '1:1' | '16:9';
export type StudioBgStyle = 'black' | 'blur' | 'dark-grad' | 'pink-grad';
export type StudioEffect = 'none' | 'vhs' | 'rgb' | 'glow' | 'cinema' | 'shake' | 'bw-pulse';
export type StudioClipMotion = 'none' | 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right';

export interface StudioClip {
  id: string;
  kind: 'video' | 'image';
  url: string;
  name: string;
  sourceDurationSec: number;
  trimStartSec: number;
  trimEndSec: number;
  speed: number;
  volume: number;
  transitionIn: StudioTransition;
  motion?: StudioClipMotion;
  rotation?: number; // 0 | 90 | 180 | 270
  flipX?: boolean;
  thumbnailUrl?: string;
  file?: File;
  isRemixSource?: boolean;
}

export interface StudioPipLayer {
  id: string;
  kind: 'image' | 'video';
  url: string;
  name: string;
  x: number; // 0..100
  y: number; // 0..100
  sizePct: number; // 20..55 (% of canvas width)
  rounded: boolean;
  startSec: number;
  endSec: number;
}

export interface StudioSfxMarker {
  id: string;
  sfxId: string;
  label: string;
  timeSec: number;
}

export interface StudioTextLayer {
  id: string;
  text: string;
  startSec: number;
  endSec: number;
  x: number; // 0..100 percentage of canvas width
  y: number; // 0..100 percentage of canvas height
  fontSize: number; // base px on 360px preview width
  color: string;
  style: StudioTextStyle;
  motion: StudioTextMotion;
}

export interface StudioStickerLayer {
  id: string;
  emoji: string;
  startSec: number;
  endSec: number;
  x: number; // 0..100
  y: number; // 0..100
  size: number; // base px on 360px preview width
}

export interface StudioVoiceover {
  url: string;
  blob?: Blob;
  durationSec: number;
  volume: number;
}

export interface StudioMusicTrack {
  songId: string;
  title: string;
  artist: string;
  artwork?: string | null;
  previewUrl?: string | null;
  startSec: number;
  durationSec: number;
  volume: number;
}

export interface StudioTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  filterPresetId: string;
  accentGradient: string;
  suggestedClipDurations: number[];
  transitions: StudioTransition[];
  speedPattern: number[];
  texts: Array<{
    text: string;
    startSec: number;
    endSec: number;
    x: number;
    y: number;
    fontSize: number;
    color: string;
    style: StudioTextStyle;
    motion: StudioTextMotion;
  }>;
  addYoursPrompt?: string;
}

export interface StudioDraft {
  id: string;
  title: string;
  updatedAt: string;
  templateId?: string | null;
  filter: ActiveFilterState;
  textLayers: StudioTextLayer[];
  stickerLayers: StudioStickerLayer[];
  music: StudioMusicTrack | null;
  duetLayout: StudioDuetLayout;
  clipCount: number;
  totalDurationSec: number;
  addYoursPrompt?: string;
}

export const STUDIO_DRAFTS_KEY = 'tc_studio_drafts_v1';

export const STUDIO_TRANSITIONS: Array<{ id: StudioTransition; label: string }> = [
  { id: 'none', label: 'Cut' },
  { id: 'fade', label: 'Fade' },
  { id: 'slide', label: 'Slide' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'flash', label: 'Flash' },
];

export const STUDIO_SPEEDS = [0.5, 1, 1.5, 2] as const;

export const STUDIO_ASPECT_RATIOS: Array<{
  id: StudioAspectRatio;
  label: string;
  width: number;
  height: number;
  cssClass: string;
}> = [
  { id: '9:16', label: '9:16 Reel', width: 720, height: 1280, cssClass: 'aspect-[9/16]' },
  { id: '4:5', label: '4:5 Post', width: 720, height: 900, cssClass: 'aspect-[4/5]' },
  { id: '1:1', label: '1:1 Square', width: 720, height: 720, cssClass: 'aspect-square' },
  { id: '16:9', label: '16:9 Wide', width: 1280, height: 720, cssClass: 'aspect-[16/9]' },
];

export const STUDIO_BG_STYLES: Array<{ id: StudioBgStyle; label: string }> = [
  { id: 'black', label: 'Black' },
  { id: 'blur', label: 'Soft Blur' },
  { id: 'dark-grad', label: 'Midnight' },
  { id: 'pink-grad', label: 'Sunset' },
];

export const STUDIO_EFFECTS: Array<{ id: StudioEffect; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'cinema', label: 'Cinema' },
  { id: 'vhs', label: 'VHS Film' },
  { id: 'rgb', label: 'RGB Split' },
  { id: 'glow', label: 'Glow Bloom' },
  { id: 'shake', label: 'Bass Shake' },
  { id: 'bw-pulse', label: 'Noir Pulse' },
];

export const STUDIO_CLIP_MOTIONS: Array<{ id: StudioClipMotion; label: string }> = [
  { id: 'none', label: 'Static' },
  { id: 'zoom-in', label: 'Zoom In' },
  { id: 'zoom-out', label: 'Zoom Out' },
  { id: 'pan-left', label: 'Pan Left' },
  { id: 'pan-right', label: 'Pan Right' },
];

export function generateBpmBeats(bpm: number, totalDurationSec: number): number[] {
  const safeBpm = Math.max(60, Math.min(180, bpm));
  const interval = 60 / safeBpm;
  const maxT = Math.max(2, totalDurationSec);
  const out: number[] = [];
  for (let t = interval; t < maxT; t += interval) {
    out.push(Number(t.toFixed(2)));
  }
  return out;
}

export const STUDIO_TEXT_STYLES: Array<{ id: StudioTextStyle; label: string }> = [
  { id: 'classic', label: 'Classic' },
  { id: 'boxed', label: 'Boxed' },
  { id: 'headline', label: 'Bold' },
  { id: 'karaoke', label: 'Karaoke' },
  { id: 'neon', label: 'Glow' },
  { id: 'outline', label: 'Outline' },
];

export const STUDIO_TEXT_MOTIONS: Array<{ id: StudioTextMotion; label: string }> = [
  { id: 'none', label: 'Static' },
  { id: 'pop', label: 'Pop' },
  { id: 'slide', label: 'Slide Up' },
  { id: 'fade', label: 'Fade' },
  { id: 'pulse', label: 'Pulse' },
];

export const STUDIO_COLOR_PALETTE = [
  '#FFFFFF',
  '#111118',
  '#EC4899',
  '#F59E0B',
  '#10B981',
  '#38BDF8',
  '#A78BFA',
  '#EF4444',
];

export const STUDIO_STICKER_SET = [
  '🔥', '✨', '💯', '❤️', '😂', '🎬', '🎵', '🇰🇪',
  '🌍', '👑', '⚡', '💎', '😍', '🙌', '🚀', '📸',
  '🥳', '😎', '💥', '🌟', '🎉', '🤩', '🫶', '🎤',
];

export const STUDIO_TEMPLATES: StudioTemplate[] = [
  {
    id: 'beat-drop',
    name: 'Beat Drop',
    category: 'Trending',
    description: 'Fast 3-cut hype edit with flash transitions',
    filterPresetId: 'vivid',
    accentGradient: 'from-[#EC4899] via-[#7C3AED] to-[#1E1B4B]',
    suggestedClipDurations: [2.2, 1.5, 2.5],
    transitions: ['none', 'flash', 'zoom'],
    speedPattern: [1, 1.5, 1],
    addYoursPrompt: 'Show your best beat drop moment',
    texts: [
      {
        text: 'Wait for the drop...',
        startSec: 0,
        endSec: 2.1,
        x: 50,
        y: 22,
        fontSize: 22,
        color: '#FFFFFF',
        style: 'boxed',
        motion: 'fade',
      },
      {
        text: 'RIGHT HERE',
        startSec: 2.2,
        endSec: 4.5,
        x: 50,
        y: 74,
        fontSize: 28,
        color: '#F59E0B',
        style: 'headline',
        motion: 'pop',
      },
    ],
  },
  {
    id: 'campus-vlog',
    name: 'Campus Vlog',
    category: 'Daily',
    description: 'Warm day-in-my-life story with smooth fades',
    filterPresetId: 'los-angeles',
    accentGradient: 'from-[#F59E0B] via-[#EC4899] to-[#4C1D95]',
    suggestedClipDurations: [3, 3, 3],
    transitions: ['none', 'fade', 'slide'],
    speedPattern: [1, 1, 1],
    addYoursPrompt: 'A day on campus with you',
    texts: [
      {
        text: 'A day in my life',
        startSec: 0.2,
        endSec: 2.8,
        x: 50,
        y: 18,
        fontSize: 24,
        color: '#FFFFFF',
        style: 'classic',
        motion: 'slide',
      },
      {
        text: 'Good energy only',
        startSec: 3.2,
        endSec: 6.2,
        x: 50,
        y: 78,
        fontSize: 20,
        color: '#FFFFFF',
        style: 'karaoke',
        motion: 'pop',
      },
    ],
  },
  {
    id: 'flashback-3cut',
    name: 'Flashback 3-Cut',
    category: 'Throwback',
    description: '90s film grain look with dramatic zoom cuts',
    filterPresetId: 'vhs',
    accentGradient: 'from-[#334155] via-[#0F172A] to-[#020617]',
    suggestedClipDurations: [2.5, 2.5, 3],
    transitions: ['none', 'zoom', 'fade'],
    speedPattern: [1, 0.5, 1],
    addYoursPrompt: 'Core memory from this year',
    texts: [
      {
        text: 'Core memory unlocked',
        startSec: 0.2,
        endSec: 3.0,
        x: 50,
        y: 50,
        fontSize: 22,
        color: '#FFFFFF',
        style: 'outline',
        motion: 'fade',
      },
    ],
  },
  {
    id: 'before-after',
    name: 'Before & After',
    category: 'Transform',
    description: 'Clean 2-clip reveal built for glow-ups',
    filterPresetId: 'juno',
    accentGradient: 'from-[#10B981] via-[#065F46] to-[#0B0B12]',
    suggestedClipDurations: [2.5, 3.5],
    transitions: ['none', 'flash'],
    speedPattern: [1, 1],
    addYoursPrompt: 'Before vs After glow-up',
    texts: [
      {
        text: 'BEFORE',
        startSec: 0,
        endSec: 2.3,
        x: 50,
        y: 22,
        fontSize: 26,
        color: '#FFFFFF',
        style: 'boxed',
        motion: 'pop',
      },
      {
        text: 'AFTER',
        startSec: 2.5,
        endSec: 5.8,
        x: 50,
        y: 22,
        fontSize: 28,
        color: '#10B981',
        style: 'neon',
        motion: 'pop',
      },
    ],
  },
  {
    id: 'quote-reel',
    name: 'Quote Reel',
    category: 'Minimal',
    description: 'Moody noir grading for bold hooks & thoughts',
    filterPresetId: 'noir',
    accentGradient: 'from-[#3F3F46] via-[#18181B] to-[#09090B]',
    suggestedClipDurations: [5],
    transitions: ['none'],
    speedPattern: [0.5],
    addYoursPrompt: 'One lesson that changed your year',
    texts: [
      {
        text: 'Read that again.',
        startSec: 0.3,
        endSec: 4.8,
        x: 50,
        y: 48,
        fontSize: 24,
        color: '#FFFFFF',
        style: 'headline',
        motion: 'fade',
      },
    ],
  },
  {
    id: 'pov-hook',
    name: 'POV Hook',
    category: 'Viral',
    description: 'Slide transitions with crisp Nairobi street tone',
    filterPresetId: 'tokyo',
    accentGradient: 'from-[#2563EB] via-[#7C3AED] to-[#EC4899]',
    suggestedClipDurations: [2.5, 2.5, 2.5],
    transitions: ['none', 'slide', 'slide'],
    speedPattern: [1, 1, 1.5],
    addYoursPrompt: 'POV: Weekend vibes',
    texts: [
      {
        text: 'POV: Friday just hit',
        startSec: 0,
        endSec: 2.4,
        x: 50,
        y: 20,
        fontSize: 21,
        color: '#FFFFFF',
        style: 'boxed',
        motion: 'slide',
      },
    ],
  },
];

export function computeClipEffectiveDuration(clip: StudioClip): number {
  const raw = Math.max(0.4, clip.trimEndSec - clip.trimStartSec);
  const spd = Math.max(0.25, Math.min(4, clip.speed || 1));
  return raw / spd;
}

export interface TimelineClipOffset {
  clip: StudioClip;
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export function computeTimelineOffsets(clips: StudioClip[]): {
  items: TimelineClipOffset[];
  totalDurationSec: number;
} {
  let cursor = 0;
  const items: TimelineClipOffset[] = clips.map((clip, index) => {
    const durationSec = computeClipEffectiveDuration(clip);
    const startSec = cursor;
    const endSec = cursor + durationSec;
    cursor = endSec;
    return { clip, index, startSec, endSec, durationSec };
  });
  return { items, totalDurationSec: cursor };
}

export function findActiveClipAtTime(
  offsets: TimelineClipOffset[],
  timeSec: number
): { item: TimelineClipOffset; localTimeSec: number; sourceTimeSec: number } | null {
  if (offsets.length === 0) return null;
  const t = Math.max(0, timeSec);
  let chosen = offsets[offsets.length - 1];
  for (const item of offsets) {
    if (t >= item.startSec && t < item.endSec) {
      chosen = item;
      break;
    }
  }
  const localTimeSec = Math.max(0, Math.min(chosen.durationSec, t - chosen.startSec));
  const sourceTimeSec = Math.min(
    chosen.clip.trimEndSec,
    chosen.clip.trimStartSec + localTimeSec * (chosen.clip.speed || 1)
  );
  return { item: chosen, localTimeSec, sourceTimeSec };
}

export function formatStudioTime(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${mins}:${String(rem).padStart(2, '0')}.${tenths}`;
}

export function loadStudioDrafts(): StudioDraft[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STUDIO_DRAFTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudioDraft[]) : [];
  } catch {
    return [];
  }
}

export function saveStudioDraft(draft: StudioDraft): StudioDraft[] {
  const existing = loadStudioDrafts().filter((d) => d.id !== draft.id);
  const next = [draft, ...existing].slice(0, 15);
  try {
    window.localStorage.setItem(STUDIO_DRAFTS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function deleteStudioDraft(id: string): StudioDraft[] {
  const next = loadStudioDrafts().filter((d) => d.id !== id);
  try {
    window.localStorage.setItem(STUDIO_DRAFTS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function splitCaptionIntoTimedLayers(
  script: string,
  totalDurationSec: number,
  startOffsetSec = 0
): StudioTextLayer[] {
  const words = script
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (words.length === 0) return [];

  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += 4) {
    chunks.push(words.slice(i, i + 4).join(' '));
  }

  const usableDuration = Math.max(1.5, totalDurationSec - startOffsetSec);
  const perChunk = usableDuration / chunks.length;

  return chunks.map((text, idx) => ({
    id: `cap-${Date.now()}-${idx}`,
    text,
    startSec: Number((startOffsetSec + idx * perChunk).toFixed(2)),
    endSec: Number((startOffsetSec + (idx + 1) * perChunk).toFixed(2)),
    x: 50,
    y: 74,
    fontSize: 20,
    color: '#FFFFFF',
    style: 'karaoke',
    motion: 'pop',
  }));
}
