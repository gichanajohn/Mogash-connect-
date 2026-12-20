import type { LiveGiftTier } from './liveGifts';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'triangle'
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.03);
}

export function playLiveGiftSound(tier: LiveGiftTier, combo = 1, muted = false) {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const pitchBoost = Math.min(1.5, 1 + (Math.max(1, combo) - 1) * 0.045);

  if (tier === 'classic') {
    playTone(ctx, 523.25 * pitchBoost, 0, 0.14, 0.06, 'sine');
    playTone(ctx, 659.25 * pitchBoost, 0.055, 0.18, 0.05, 'triangle');
    return;
  }

  if (tier === 'culture') {
    playTone(ctx, 293.66 * pitchBoost, 0, 0.15, 0.08, 'triangle');
    playTone(ctx, 440.0 * pitchBoost, 0.08, 0.16, 0.075, 'triangle');
    playTone(ctx, 587.33 * pitchBoost, 0.16, 0.24, 0.085, 'sine');
    playTone(ctx, 739.99 * pitchBoost, 0.24, 0.34, 0.07, 'triangle');
    return;
  }

  if (tier === 'luxury') {
    playTone(ctx, 523.25 * pitchBoost, 0, 0.22, 0.08, 'triangle');
    playTone(ctx, 659.25 * pitchBoost, 0.07, 0.26, 0.07, 'triangle');
    playTone(ctx, 783.99 * pitchBoost, 0.14, 0.34, 0.08, 'sine');
    playTone(ctx, 1046.5 * pitchBoost, 0.22, 0.42, 0.07, 'sine');
    return;
  }

  // Legend fanfare chord
  const notes = [392.0, 523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, idx) => {
    playTone(ctx, f, idx * 0.065, 0.65, idx === notes.length - 1 ? 0.09 : 0.065, 'triangle');
  });
  playTone(ctx, 1318.5, 0.35, 0.72, 0.07, 'sine');
}

export function playBattleStartSound(muted = false) {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  playTone(ctx, 220, 0, 0.22, 0.08, 'sawtooth');
  playTone(ctx, 330, 0.14, 0.26, 0.08, 'sawtooth');
  playTone(ctx, 440, 0.28, 0.45, 0.09, 'triangle');
}

export function playBattleVictorySound(muted = false) {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  playTone(ctx, 523.25, 0, 0.2, 0.08, 'triangle');
  playTone(ctx, 659.25, 0.1, 0.2, 0.08, 'triangle');
  playTone(ctx, 783.99, 0.2, 0.24, 0.09, 'triangle');
  playTone(ctx, 1046.5, 0.32, 0.6, 0.1, 'sine');
}

export function playGoalReachedSound(muted = false) {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
    playTone(ctx, f, i * 0.08, 0.45, 0.08, 'sine');
  });
}

export type LiveSoundFxId = 'applause' | 'airhorn' | 'drumroll' | 'sparkle' | 'hype' | 'pop';

export const LIVE_SOUNDBOARD_PRESETS: Array<{
  id: LiveSoundFxId;
  emoji: string;
  label: string;
}> = [
  { id: 'applause', emoji: '👏', label: 'Applause' },
  { id: 'airhorn', emoji: '📢', label: 'Airhorn' },
  { id: 'drumroll', emoji: '🥁', label: 'Drumroll' },
  { id: 'sparkle', emoji: '✨', label: 'Sparkle' },
  { id: 'hype', emoji: '🚀', label: 'Hype Drop' },
  { id: 'pop', emoji: '💖', label: 'Like Pop' },
];

export function playLiveSoundFx(fx: LiveSoundFxId, muted = false) {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  switch (fx) {
    case 'applause': {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        playTone(ctx, f, i * 0.055, 0.28, 0.06, 'triangle');
      });
      break;
    }
    case 'airhorn': {
      [349.23, 440, 523.25].forEach((f) => {
        playTone(ctx, f, 0, 0.16, 0.065, 'sawtooth');
        playTone(ctx, f, 0.18, 0.42, 0.075, 'sawtooth');
      });
      break;
    }
    case 'drumroll': {
      for (let i = 0; i < 8; i++) {
        playTone(ctx, 130 + i * 18, i * 0.065, 0.07, 0.07, 'triangle');
      }
      playTone(ctx, 698.46, 0.56, 0.45, 0.09, 'sine');
      break;
    }
    case 'sparkle': {
      [880, 1174.66, 1567.98, 2093].forEach((f, i) => {
        playTone(ctx, f, i * 0.045, 0.26, 0.055, 'sine');
      });
      break;
    }
    case 'hype': {
      [261.63, 392, 523.25, 783.99].forEach((f, i) => {
        playTone(ctx, f, i * 0.07, 0.34, 0.08, 'sawtooth');
      });
      break;
    }
    case 'pop': {
      playTone(ctx, 660, 0, 0.07, 0.045, 'sine');
      playTone(ctx, 990, 0.03, 0.08, 0.04, 'sine');
      break;
    }
  }
}
