export type StudioSfxId =
  | 'boom'
  | 'whoosh'
  | 'shutter'
  | 'pop'
  | 'chime'
  | 'horn'
  | 'scratch'
  | 'ding';

export interface StudioSfxPreset {
  id: StudioSfxId;
  label: string;
  description: string;
}

export const STUDIO_SFX_PRESETS: StudioSfxPreset[] = [
  { id: 'boom', label: 'Bass Drop', description: 'Heavy punchy sub hit' },
  { id: 'whoosh', label: 'Whoosh', description: 'Fast transition sweep' },
  { id: 'shutter', label: 'Shutter', description: 'Camera snap click' },
  { id: 'pop', label: 'Pop', description: 'Crisp bubble pop' },
  { id: 'chime', label: 'Chime', description: 'Bright reveal sparkle' },
  { id: 'horn', label: 'Airhorn', description: 'Hype party brass stab' },
  { id: 'scratch', label: 'Scratch', description: 'Quick vinyl rewind' },
  { id: 'ding', label: 'Ding', description: 'Sharp hook bell' },
];

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedCtx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    sharedCtx = new AC();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function playStudioSfx(id: StudioSfxId, volume = 0.7): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.value = Math.max(0.05, Math.min(1, volume));
  master.connect(ctx.destination);

  if (id === 'boom') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.52);
    g.gain.setValueAtTime(0.9, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.66);
    return;
  }

  if (id === 'whoosh') {
    const bufSize = Math.floor(ctx.sampleRate * 0.4);
    const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(300, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.18);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.39);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.65, now + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(now);
    return;
  }

  if (id === 'shutter') {
    const bufSize = Math.floor(ctx.sampleRate * 0.08);
    const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufSize);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.7, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    src.connect(hp);
    hp.connect(g);
    g.connect(master);
    src.start(now);
    return;
  }

  if (id === 'pop') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.09);
    g.gain.setValueAtTime(0.75, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.13);
    return;
  }

  if (id === 'chime') {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.28, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.38);
    });
    return;
  }

  if (id === 'horn') {
    [392, 493.88, 587.33].forEach((freq) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(lp);
      lp.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.44);
    });
    return;
  }

  if (id === 'scratch') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.linearRampToValueAtTime(160, now + 0.14);
    osc.frequency.linearRampToValueAtTime(520, now + 0.24);
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.28);
    return;
  }

  // ding
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1318.5, now);
  g.gain.setValueAtTime(0.42, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
  osc.connect(g);
  g.connect(master);
  osc.start(now);
  osc.stop(now + 0.47);
}
