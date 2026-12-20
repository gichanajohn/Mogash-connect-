// Synthesized Web Audio ringback, incoming ringtone, and subtle call state chimes.
// Uses Web Audio API directly so ringtones work reliably offline/online without broken external assets.

export interface ToneHandle {
  stop: () => void;
}

function createAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    return new AudioCtx();
  } catch {
    return null;
  }
}

function playToneSegment(
  ctx: AudioContext,
  freqs: number[],
  startTime: number,
  durationSec: number,
  peakGain: number
) {
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, startTime);
  master.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.035);
  master.gain.setValueAtTime(peakGain, Math.max(startTime + 0.04, startTime + durationSec - 0.08));
  master.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);
  master.connect(ctx.destination);

  for (const freq of freqs) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(master);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  }
}

/** Outgoing subtle dual-tone dial ringback while waiting for recipient to answer. */
export function startOutgoingRingback(): ToneHandle {
  const ctx = createAudioContext();
  if (!ctx) return { stop: () => {} };

  let stopped = false;

  const pulse = () => {
    if (stopped) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime + 0.03;
    playToneSegment(ctx, [440, 480], now, 1.05, 0.045);
  };

  pulse();
  const intervalId = window.setInterval(pulse, 3100);

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(intervalId);
      void ctx.close().catch(() => {});
    },
  };
}

/** Incoming pleasant two-chime trill when another user is calling you. */
export function startIncomingRingtone(): ToneHandle {
  const ctx = createAudioContext();
  if (!ctx) return { stop: () => {} };

  let stopped = false;

  const ringBurst = () => {
    if (stopped) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime + 0.03;
    playToneSegment(ctx, [659.25, 987.77], now, 0.24, 0.07);
    playToneSegment(ctx, [783.99, 1174.66], now + 0.26, 0.34, 0.075);
    playToneSegment(ctx, [987.77, 1318.51], now + 0.65, 0.42, 0.06);
  };

  ringBurst();
  const intervalId = window.setInterval(ringBurst, 2600);

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(intervalId);
      void ctx.close().catch(() => {});
    },
  };
}

export function playCallConnectedChime(): void {
  const ctx = createAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  const now = ctx.currentTime + 0.02;
  playToneSegment(ctx, [587.33], now, 0.12, 0.055);
  playToneSegment(ctx, [880], now + 0.11, 0.2, 0.065);
  window.setTimeout(() => {
    void ctx.close().catch(() => {});
  }, 550);
}

export function playCallEndedChime(): void {
  const ctx = createAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  const now = ctx.currentTime + 0.02;
  playToneSegment(ctx, [523.25], now, 0.12, 0.05);
  playToneSegment(ctx, [392.0], now + 0.11, 0.2, 0.05);
  window.setTimeout(() => {
    void ctx.close().catch(() => {});
  }, 550);
}
