// Unified Web Audio API SFX & mobile haptics engine for all 13 games (zero external MP3 assets)

const MUTE_KEY = 'tc_arcade_muted_v1';
const HAPTICS_KEY = 'tc_arcade_haptics_v1';

let sharedCtx: AudioContext | null = null;

function readBoolPref(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === '1';
  } catch {
    return fallback;
  }
}

export function isArcadeMuted(): boolean {
  return readBoolPref(MUTE_KEY, false);
}

export function setArcadeMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function isArcadeHapticsEnabled(): boolean {
  return readBoolPref(HAPTICS_KEY, true);
}

export function setArcadeHapticsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(HAPTICS_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export type HapticKind = 'tap' | 'lock' | 'correct' | 'combo' | 'wrong' | 'victory';

export function triggerHaptic(kind: HapticKind): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (!isArcadeHapticsEnabled()) return;
  try {
    switch (kind) {
      case 'tap':
        navigator.vibrate(12);
        break;
      case 'lock':
        navigator.vibrate(20);
        break;
      case 'correct':
        navigator.vibrate([18, 30, 22]);
        break;
      case 'combo':
        navigator.vibrate([22, 24, 28, 24, 34]);
        break;
      case 'wrong':
        navigator.vibrate([45, 35, 55]);
        break;
      case 'victory':
        navigator.vibrate([30, 30, 30, 30, 80]);
        break;
    }
  } catch {
    // ignore browsers that block vibration
  }
}

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined' || isArcadeMuted()) return null;
  try {
    if (!sharedCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      sharedCtx = new Ctx();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume();
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

export function unlockDuelAudio(): void {
  if (typeof window === 'undefined') return;
  try {
    if (!sharedCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      sharedCtx = new Ctx();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume();
    }
    const osc = sharedCtx.createOscillator();
    const gain = sharedCtx.createGain();
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(sharedCtx.destination);
    osc.start();
    osc.stop(sharedCtx.currentTime + 0.02);
  } catch {
    // ignore autoplay unlock errors
  }
}

function playTone(
  freq: number,
  duration = 0.12,
  type: OscillatorType = 'sine',
  volume = 0.08,
  delay = 0
): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + delay;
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
    osc.stop(now + duration + 0.02);
  } catch {
    // ignore audio glitches
  }
}

export function playTapSfx(pitchBoost = 0): void {
  playTone(440 + Math.min(260, pitchBoost * 18), 0.045, 'triangle', 0.045);
  triggerHaptic('tap');
}

export function playTickSfx(urgent = false): void {
  playTone(urgent ? 880 : 620, 0.06, 'triangle', urgent ? 0.07 : 0.045);
  if (urgent) triggerHaptic('tap');
}

export function playCountdownBeepSfx(finalGo = false): void {
  if (finalGo) {
    playTone(987.77, 0.22, 'triangle', 0.09);
    playTone(1318.5, 0.26, 'triangle', 0.08, 0.06);
    triggerHaptic('lock');
  } else {
    playTone(587.33, 0.09, 'triangle', 0.065);
  }
}

export function playLockSfx(): void {
  playTone(520, 0.09, 'sine', 0.07);
  playTone(760, 0.11, 'sine', 0.06, 0.05);
  triggerHaptic('lock');
}

export function playSpinSfx(): void {
  [360, 420, 500, 580, 680, 780].forEach((freq, i) => {
    playTone(freq, 0.055, 'triangle', 0.045, i * 0.045);
  });
  triggerHaptic('tap');
}

export function playCorrectSfx(): void {
  playTone(523.25, 0.11, 'triangle', 0.08);
  playTone(659.25, 0.12, 'triangle', 0.08, 0.07);
  playTone(783.99, 0.18, 'triangle', 0.09, 0.14);
  triggerHaptic('correct');
}

export function playComboSfx(streak: number): void {
  const step = Math.min(streak, 8);
  const base = 480 + step * 48;
  playTone(base, 0.1, 'triangle', 0.085);
  playTone(base * 1.25, 0.12, 'triangle', 0.085, 0.06);
  playTone(base * 1.5, 0.2, 'triangle', 0.095, 0.12);
  triggerHaptic('combo');
}

export function playWrongSfx(): void {
  playTone(230, 0.14, 'sawtooth', 0.055);
  playTone(175, 0.2, 'sawtooth', 0.05, 0.08);
  triggerHaptic('wrong');
}

export function playRoundClearSfx(): void {
  playTone(587.33, 0.12, 'triangle', 0.08);
  playTone(739.99, 0.14, 'triangle', 0.08, 0.08);
  playTone(880, 0.24, 'triangle', 0.09, 0.16);
  triggerHaptic('correct');
}

export function playVictorySfx(): void {
  playTone(523.25, 0.14, 'triangle', 0.08);
  playTone(659.25, 0.14, 'triangle', 0.08, 0.09);
  playTone(783.99, 0.14, 'triangle', 0.08, 0.18);
  playTone(1046.5, 0.34, 'triangle', 0.1, 0.27);
  triggerHaptic('victory');
}
