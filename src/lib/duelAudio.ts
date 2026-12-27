// Subtle Web Audio API SFX synthesizer for snappy 1v1 duel feedback (no external audio assets)

let sharedCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!sharedCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.02);
  } catch {
    // ignore autoplay unlock errors
  }
}

function playTone(freq: number, duration = 0.12, type: OscillatorType = 'sine', volume = 0.08, delay = 0): void {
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

export function playTickSfx(urgent = false): void {
  playTone(urgent ? 880 : 620, 0.06, 'triangle', urgent ? 0.07 : 0.045);
}

export function playLockSfx(): void {
  playTone(520, 0.09, 'sine', 0.07);
  playTone(760, 0.11, 'sine', 0.06, 0.05);
}

export function playCorrectSfx(): void {
  playTone(523.25, 0.11, 'triangle', 0.08);
  playTone(659.25, 0.12, 'triangle', 0.08, 0.07);
  playTone(783.99, 0.18, 'triangle', 0.09, 0.14);
}

export function playWrongSfx(): void {
  playTone(230, 0.14, 'sawtooth', 0.055);
  playTone(175, 0.2, 'sawtooth', 0.05, 0.08);
}

export function playVictorySfx(): void {
  playTone(523.25, 0.14, 'triangle', 0.08);
  playTone(659.25, 0.14, 'triangle', 0.08, 0.09);
  playTone(783.99, 0.14, 'triangle', 0.08, 0.18);
  playTone(1046.5, 0.34, 'triangle', 0.1, 0.27);
}
