import { isArcadeMuted, triggerHaptic, unlockDuelAudio } from './duelAudio';

export type MockeryPhase = 'pre' | 'active' | 'post';

export type MockeryStingerKind =
  | 'countdown_hype'
  | 'whistle'
  | 'horn'
  | 'powerup'
  | 'chuckle'
  | 'boing'
  | 'rimshot'
  | 'sad_trombone'
  | 'urgent_chirp'
  | 'gasp'
  | 'fanfare';

export interface MockeryClip {
  id: string;
  phase: MockeryPhase;
  label: string;
  spokenText: string;
  stinger: MockeryStingerKind;
  langHint: 'sw' | 'en';
}

export const TAUNT_COOLDOWN_MS = 3000;
const TAUNT_MUTE_KEY = 'tc_taunt_muted_v1';

export const MOCKERY_CLIPS: MockeryClip[] = [
  // PRE-MATCH (6)
  {
    id: 'pre-123-chill',
    phase: 'pre',
    label: '1, 2, 3… tunacheza ama unachill?',
    spokenText: 'Moja, mbili, tatu! Tunacheza ama unachill?',
    stinger: 'countdown_hype',
    langHint: 'sw',
  },
  {
    id: 'pre-ready-kweli',
    phase: 'pre',
    label: 'Uko ready kweli?',
    spokenText: 'Uko ready kweli? Usiseme hukujua!',
    stinger: 'whistle',
    langHint: 'sw',
  },
  {
    id: 'pre-leo-utalia',
    phase: 'pre',
    label: 'Leo utalia, kaa chonjo!',
    spokenText: 'Leo utalia, kaa chonjo buda!',
    stinger: 'horn',
    langHint: 'sw',
  },
  {
    id: 'pre-warm-up',
    phase: 'pre',
    label: 'Wacha niku-warm up kwanza!',
    spokenText: 'Wacha niku warm up kwanza, champ!',
    stinger: 'powerup',
    langHint: 'en',
  },
  {
    id: 'pre-usiogope',
    phase: 'pre',
    label: 'Usiogope, ni mchezo tu!',
    spokenText: 'Usiogope, ni mchezo tu! Relax!',
    stinger: 'chuckle',
    langHint: 'sw',
  },
  {
    id: 'pre-twende-kazi',
    phase: 'pre',
    label: 'Twende kazi sasa!',
    spokenText: 'Twende kazi sasa! Zero mercy!',
    stinger: 'horn',
    langHint: 'sw',
  },

  // IN-GAME (8)
  {
    id: 'act-unalala',
    phase: 'active',
    label: 'Unacheza ama unalala?',
    spokenText: 'Eeeh! Unacheza ama unalala?',
    stinger: 'boing',
    langHint: 'sw',
  },
  {
    id: 'act-net-imelala',
    phase: 'active',
    label: 'Kwani net imelala?',
    spokenText: 'Kwani net imelala? Fanya haraka!',
    stinger: 'rimshot',
    langHint: 'sw',
  },
  {
    id: 'act-umechapwa',
    phase: 'active',
    label: 'Woi! Hapo umechapwa!',
    spokenText: 'Woi! Hapo umechapwa vibaya!',
    stinger: 'sad_trombone',
    langHint: 'sw',
  },
  {
    id: 'act-pick-already',
    phase: 'active',
    label: 'Buda, pick already!',
    spokenText: 'Buda, pick already! Timer inaenda!',
    stinger: 'urgent_chirp',
    langHint: 'en',
  },
  {
    id: 'act-speed-wapi',
    phase: 'active',
    label: 'Speed iko wapi leo?',
    spokenText: 'Speed iko wapi leo? Amka!',
    stinger: 'boing',
    langHint: 'sw',
  },
  {
    id: 'act-kaa-rada',
    phase: 'active',
    label: 'Kaa rada, boss!',
    spokenText: 'Kaa rada boss, usilale kwa game!',
    stinger: 'rimshot',
    langHint: 'sw',
  },
  {
    id: 'act-hiyo-close',
    phase: 'active',
    label: 'Eish! Hiyo ilikuwa close!',
    spokenText: 'Eish! Hiyo ilikuwa close sana!',
    stinger: 'gasp',
    langHint: 'sw',
  },
  {
    id: 'act-acha-pressure',
    phase: 'active',
    label: 'Acha pressure, pumua!',
    spokenText: 'Acha pressure! Pumua kwanza!',
    stinger: 'chuckle',
    langHint: 'sw',
  },

  // POST-MATCH (6)
  {
    id: 'post-mwalimu',
    phase: 'post',
    label: 'Nani mwalimu sasa?',
    spokenText: 'Nani mwalimu sasa? Sema!',
    stinger: 'fanfare',
    langHint: 'sw',
  },
  {
    id: 'post-ulioshwa',
    phase: 'post',
    label: 'Gg, lakini leo ulioshwa!',
    spokenText: 'Good game, lakini leo ulioshwa!',
    stinger: 'rimshot',
    langHint: 'sw',
  },
  {
    id: 'post-leta-rematch',
    phase: 'post',
    label: 'Leta rematch kama uko serious!',
    spokenText: 'Leta rematch kama uko serious!',
    stinger: 'horn',
    langHint: 'sw',
  },
  {
    id: 'post-jaribu-kesho',
    phase: 'post',
    label: 'Jaribu tena kesho, champ!',
    spokenText: 'Jaribu tena kesho, usife moyo!',
    stinger: 'sad_trombone',
    langHint: 'sw',
  },
  {
    id: 'post-respect-crown',
    phase: 'post',
    label: 'Respect the crown, buda!',
    spokenText: 'Respect the crown, buda! Undefeated!',
    stinger: 'fanfare',
    langHint: 'en',
  },
  {
    id: 'post-bahati-yako',
    phase: 'post',
    label: 'Leo bahati haikuwa yako!',
    spokenText: 'Pole sana, leo bahati haikuwa yako!',
    stinger: 'chuckle',
    langHint: 'sw',
  },
];

export const MOCKERY_CLIP_MAP = new Map<string, MockeryClip>(
  MOCKERY_CLIPS.map((c) => [c.id, c])
);

export function isTauntMuted(): boolean {
  if (isArcadeMuted()) return true;
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(TAUNT_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

const playbackQueue: MockeryClip[] = [];
let playbackActive = false;
const activeTimers = new Set<number>();

function clearPlaybackTimers(): void {
  for (const id of activeTimers) {
    window.clearTimeout(id);
  }
  activeTimers.clear();
}

function schedulePlaybackTimer(fn: () => void, ms: number): void {
  const id = window.setTimeout(() => {
    activeTimers.delete(id);
    fn();
  }, ms);
  activeTimers.add(id);
}

/** Immediately stops current speech synthesis and clears any queued mockery clips/timers. */
export function stopMockeryPlayback(): void {
  playbackQueue.length = 0;
  playbackActive = false;
  if (typeof window !== 'undefined') {
    clearPlaybackTimers();
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }
}

export function setTauntMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(TAUNT_MUTE_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
  if (muted) {
    stopMockeryPlayback();
  }
}

let tauntCtx: AudioContext | null = null;

function getTauntCtx(): AudioContext | null {
  if (typeof window === 'undefined' || isTauntMuted()) return null;
  try {
    if (!tauntCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      tauntCtx = new Ctx();
    }
    if (tauntCtx.state === 'suspended') {
      void tauntCtx.resume();
    }
    return tauntCtx;
  } catch {
    return null;
  }
}

function note(
  ctx: AudioContext,
  freq: number,
  duration: number,
  type: OscillatorType,
  volume: number,
  delay = 0,
  glideToFreq?: number
): void {
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (glideToFreq) {
    osc.frequency.exponentialRampToValueAtTime(glideToFreq, now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.025);
}

function playStinger(kind: MockeryStingerKind): void {
  const ctx = getTauntCtx();
  if (!ctx) return;
  try {
    switch (kind) {
      case 'countdown_hype':
        note(ctx, 523.25, 0.09, 'triangle', 0.08, 0);
        note(ctx, 659.25, 0.09, 'triangle', 0.08, 0.12);
        note(ctx, 783.99, 0.09, 'triangle', 0.085, 0.24);
        note(ctx, 1046.5, 0.22, 'triangle', 0.095, 0.36);
        break;
      case 'whistle':
        note(ctx, 1180, 0.11, 'sine', 0.065, 0, 1480);
        note(ctx, 1480, 0.15, 'sine', 0.065, 0.13, 1240);
        break;
      case 'horn':
        note(ctx, 370, 0.11, 'sawtooth', 0.055, 0);
        note(ctx, 370, 0.2, 'sawtooth', 0.065, 0.13);
        note(ctx, 554.37, 0.22, 'triangle', 0.06, 0.13);
        break;
      case 'powerup':
        note(ctx, 440, 0.08, 'triangle', 0.07, 0);
        note(ctx, 587.33, 0.08, 'triangle', 0.07, 0.07);
        note(ctx, 880, 0.16, 'triangle', 0.085, 0.14);
        break;
      case 'chuckle':
        note(ctx, 520, 0.07, 'sine', 0.065, 0, 620);
        note(ctx, 490, 0.07, 'sine', 0.065, 0.09, 590);
        note(ctx, 460, 0.08, 'sine', 0.065, 0.18, 560);
        break;
      case 'boing':
        note(ctx, 210, 0.24, 'sine', 0.09, 0, 660);
        break;
      case 'rimshot':
        note(ctx, 640, 0.05, 'square', 0.045, 0);
        note(ctx, 760, 0.05, 'square', 0.045, 0.08);
        note(ctx, 980, 0.14, 'triangle', 0.07, 0.16);
        break;
      case 'sad_trombone':
        note(ctx, 392, 0.14, 'sawtooth', 0.05, 0);
        note(ctx, 369.99, 0.14, 'sawtooth', 0.05, 0.15);
        note(ctx, 349.23, 0.14, 'sawtooth', 0.05, 0.3);
        note(ctx, 329.63, 0.28, 'sawtooth', 0.055, 0.45, 285);
        break;
      case 'urgent_chirp':
        note(ctx, 880, 0.065, 'triangle', 0.075, 0);
        note(ctx, 1174.66, 0.09, 'triangle', 0.08, 0.08);
        break;
      case 'gasp':
        note(ctx, 420, 0.16, 'sine', 0.065, 0, 960);
        break;
      case 'fanfare':
        note(ctx, 523.25, 0.1, 'triangle', 0.08, 0);
        note(ctx, 659.25, 0.1, 'triangle', 0.08, 0.09);
        note(ctx, 783.99, 0.1, 'triangle', 0.08, 0.18);
        note(ctx, 1046.5, 0.28, 'triangle', 0.095, 0.27);
        break;
    }
  } catch {
    // ignore WebAudio failures
  }
}

function pickVoice(langHint: 'sw' | 'en'): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  if (langHint === 'sw') {
    const sw = voices.find((v) => v.lang.toLowerCase().startsWith('sw'));
    if (sw) return sw;
  }
  const ke = voices.find((v) => v.lang.toLowerCase() === 'en-ke');
  if (ke) return ke;
  const en = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
  return en ?? voices[0] ?? null;
}

function drainQueue(): void {
  if (playbackActive || playbackQueue.length === 0) return;
  const clip = playbackQueue.shift();
  if (!clip) return;

  if (isTauntMuted()) {
    stopMockeryPlayback();
    return;
  }

  playbackActive = true;
  unlockDuelAudio();
  playStinger(clip.stinger);
  triggerHaptic('lock');

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    playbackActive = false;
    if (!isTauntMuted() && playbackQueue.length > 0) {
      schedulePlaybackTimer(drainQueue, 90);
    }
  };

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clip.spokenText);
      const voice = pickVoice(clip.langHint);
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = clip.langHint === 'sw' ? 'sw-KE' : 'en-KE';
      }
      utter.rate = 1.06;
      utter.pitch = clip.phase === 'post' ? 1.08 : 1.02;
      utter.volume = 0.95;
      utter.onend = finish;
      utter.onerror = finish;
      schedulePlaybackTimer(() => {
        if (!finished && !isTauntMuted()) {
          try {
            window.speechSynthesis.speak(utter);
          } catch {
            finish();
          }
        }
      }, 170);
      // Failsafe guard in case browser pauses speechSynthesis
      schedulePlaybackTimer(finish, 3400);
      return;
    } catch {
      // fall through to timer finish
    }
  }

  schedulePlaybackTimer(finish, 500);
}

/**
 * Plays a ready-made mockery clip (Web Audio stinger + Swahili/Sheng spoken voice).
 * Queued FIFO so overlapping taunts never clash cleanly.
 */
export function playMockeryClip(clip: MockeryClip): void {
  unlockDuelAudio();
  if (isTauntMuted()) return;
  if (playbackQueue.length >= 3) {
    playbackQueue.shift();
  }
  playbackQueue.push(clip);
  drainQueue();
}

export function playMockerySendConfirm(): void {
  unlockDuelAudio();
  if (isTauntMuted()) return;
  const ctx = getTauntCtx();
  if (ctx) {
    note(ctx, 740, 0.06, 'triangle', 0.05, 0);
    note(ctx, 987.77, 0.08, 'triangle', 0.05, 0.045);
  }
  triggerHaptic('tap');
}
