import { getCachedTrack, resolveSongs, searchGlobalMusicCatalog } from './music';

export interface AudioPlaybackState {
  activeKey: string | null;
  playing: boolean;
  progress: number; // 0..1 within active clip
  loadingKey: string | null;
  blockedKey?: string | null;
  durationSec?: number | null;
}

type StateListener = (state: AudioPlaybackState) => void;
type MuteListener = (muted: boolean) => void;

// Shared global media mute preference: starts muted until user taps unmute once
let globalMuted = true;
const muteListeners = new Set<MuteListener>();

export function getGlobalMediaMuted(): boolean {
  return globalMuted;
}

export function setGlobalMediaMuted(muted: boolean) {
  if (globalMuted === muted) return;
  globalMuted = muted;
  if (sharedAudio) {
    sharedAudio.muted = muted;
  }
  muteListeners.forEach((fn) => fn(globalMuted));
}

export function subscribeGlobalMediaMuted(listener: MuteListener): () => void {
  muteListeners.add(listener);
  return () => {
    muteListeners.delete(listener);
  };
}

let sharedAudio: HTMLAudioElement | null = null;
let currentState: AudioPlaybackState = {
  activeKey: null,
  playing: false,
  progress: 0,
  loadingKey: null,
  blockedKey: null,
  durationSec: null,
};

interface ActivePlaybackMeta {
  key: string;
  songId?: string;
  fallbackQuery?: string;
  startSec: number;
  clipSec: number;
  loop: boolean;
  retriedExpired: boolean;
  retriedFallback: boolean;
  onError?: () => void;
  onEnded?: () => void;
}

let activeMeta: ActivePlaybackMeta | null = null;
let lifecycleBound = false;
let gestureUnlockerBound = false;
const stateListeners = new Set<StateListener>();

function emitState() {
  stateListeners.forEach((fn) => fn({ ...currentState }));
}

function bindGlobalGestureUnlocker() {
  if (gestureUnlockerBound || typeof document === 'undefined') return;
  gestureUnlockerBound = true;

  const tryUnlock = () => {
    const audio = sharedAudio;
    if (!audio) return;
    if (currentState.blockedKey && activeMeta && currentState.activeKey === activeMeta.key && audio.paused) {
      audio.muted = false;
      Promise.resolve(audio.play())
        .then(() => {
          currentState = { ...currentState, blockedKey: null };
          emitState();
        })
        .catch(() => {});
    }
  };

  document.addEventListener('pointerdown', tryUnlock, { passive: true, capture: true });
  document.addEventListener('touchend', tryUnlock, { passive: true, capture: true });
  document.addEventListener('click', tryUnlock, { passive: true, capture: true });
  document.addEventListener('keydown', tryUnlock, { passive: true, capture: true });
}

function getAudioElement(): HTMLAudioElement {
  if (sharedAudio) return sharedAudio;
  const audio = document.createElement('audio');
  audio.preload = 'none';
  audio.setAttribute('controlsList', 'nodownload');
  audio.setAttribute('playsinline', 'true');
  audio.muted = globalMuted;

  audio.addEventListener('timeupdate', () => {
    if (!activeMeta) return;
    const endSec = activeMeta.startSec + activeMeta.clipSec;
    const elapsed = Math.max(0, audio.currentTime - activeMeta.startSec);
    const pct = Math.min(1, elapsed / Math.max(1, activeMeta.clipSec));
    currentState = {
      ...currentState,
      progress: pct,
    };
    emitState();

    if (audio.currentTime >= endSec - 0.08) {
      if (activeMeta.loop) {
        audio.currentTime = activeMeta.startSec;
        Promise.resolve(audio.play()).catch(() => {});
      } else {
        const endedCb = activeMeta.onEnded;
        stopAllMusic();
        endedCb?.();
      }
    }
  });

  audio.addEventListener('ended', () => {
    if (!activeMeta) return;
    if (activeMeta.loop) {
      audio.currentTime = activeMeta.startSec;
      Promise.resolve(audio.play()).catch(() => {});
    } else {
      const endedCb = activeMeta.onEnded;
      stopAllMusic();
      endedCb?.();
    }
  });

  audio.addEventListener('pause', () => {
    if (activeMeta) {
      currentState = { ...currentState, playing: false };
      emitState();
    }
  });

  audio.addEventListener('loadedmetadata', () => {
    if (!activeMeta) return;
    const rawDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null;
    if (rawDur) {
      currentState = { ...currentState, durationSec: rawDur };
      emitState();
      if (activeMeta.startSec >= rawDur - 1.5) {
        activeMeta.startSec = 0;
      }
    }
    const maxSafeStart = rawDur ? Math.max(0, rawDur - 0.5) : activeMeta.startSec;
    const target = Math.max(0, Math.min(activeMeta.startSec, maxSafeStart));
    if (target > 0.25 && Math.abs(audio.currentTime - target) > 0.5) {
      try {
        audio.currentTime = target;
      } catch {
        // ignore seek errors before buffered
      }
    }
  });

  audio.addEventListener('play', () => {
    if (activeMeta) {
      currentState = { ...currentState, playing: true, loadingKey: null, blockedKey: null };
      emitState();
    }
  });

  async function attemptRecovery(audioEl: HTMLAudioElement, meta: ActivePlaybackMeta): Promise<boolean> {
    if (activeMeta?.key !== meta.key) return false;

    // 1. If previewUrl expired, refresh once via lookup and retry
    if (meta.songId && !meta.retriedExpired) {
      meta.retriedExpired = true;
      try {
        const { tracksById } = await resolveSongs([meta.songId], true);
        const freshUrl = tracksById[meta.songId]?.previewUrl;
        if (freshUrl && activeMeta?.key === meta.key) {
          audioEl.src = freshUrl;
          await audioEl.play();
          return true;
        }
      } catch {
        // fall through to search fallback
      }
    }

    // 2. If ID lookup still failed, search live catalog by title + artist
    if (meta.fallbackQuery && !meta.retriedFallback) {
      meta.retriedFallback = true;
      try {
        const matches = await searchGlobalMusicCatalog({ q: meta.fallbackQuery, region: 'kenya', limit: 5 });
        const playable = matches.find((t) => Boolean(t.previewUrl));
        if (playable?.previewUrl && activeMeta?.key === meta.key) {
          audioEl.src = playable.previewUrl;
          await audioEl.play();
          return true;
        }
      } catch {
        // fall through to clean stop
      }
    }

    return false;
  }

  audio.addEventListener('error', async () => {
    const meta = activeMeta;
    if (!meta) return;

    if (await attemptRecovery(audio, meta)) {
      return;
    }

    const errCb = meta.onError;
    stopAllMusic();
    errCb?.();
  });

  if (!lifecycleBound && typeof document !== 'undefined') {
    lifecycleBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        stopAllMusic();
      }
    });
    window.addEventListener('pagehide', () => {
      stopAllMusic();
    });
  }

  bindGlobalGestureUnlocker();
  sharedAudio = audio;
  return audio;
}

export function getAudioPlaybackState(): AudioPlaybackState {
  return { ...currentState };
}

export function subscribeAudioPlayback(listener: StateListener): () => void {
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

export function stopAllMusic() {
  activeMeta = null;
  if (sharedAudio) {
    try {
      sharedAudio.pause();
      sharedAudio.removeAttribute('src');
      sharedAudio.load();
    } catch {
      // ignore cleanup failures
    }
  }
  currentState = {
    activeKey: null,
    playing: false,
    progress: 0,
    loadingKey: null,
    blockedKey: null,
    durationSec: null,
  };
  emitState();
}

export function pauseCurrentMusic() {
  if (!sharedAudio || !activeMeta) return;
  try {
    sharedAudio.pause();
  } catch {
    // ignore
  }
  currentState = { ...currentState, playing: false, blockedKey: null };
  emitState();
}

export function seekCurrentMusic(key: string, startSec: number, clipSec?: number): boolean {
  if (!sharedAudio || !activeMeta || activeMeta.key !== key) return false;
  const clampedStart = Math.max(0, startSec);
  activeMeta.startSec = clampedStart;
  if (typeof clipSec === 'number' && clipSec > 0) {
    activeMeta.clipSec = clipSec;
  }
  try {
    sharedAudio.currentTime = clampedStart;
    currentState = { ...currentState, progress: 0 };
    emitState();
    if (sharedAudio.paused) {
      Promise.resolve(sharedAudio.play()).catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

export function setCurrentMusicVolume(volume: number, muted?: boolean) {
  if (!sharedAudio) return;
  sharedAudio.volume = Math.min(1, Math.max(0, volume));
  if (typeof muted === 'boolean') {
    sharedAudio.muted = muted;
  }
}

export async function startAudioSegment(options: {
  key: string;
  previewUrl: string | null;
  songId?: string;
  fallbackQuery?: string;
  startSec?: number;
  clipSec?: number;
  volume?: number;
  muted?: boolean;
  loop?: boolean;
  maxPreviewSec?: number;
  forceRefresh?: boolean;
  onError?: () => void;
  onEnded?: () => void;
}): Promise<boolean> {
  const {
    key,
    previewUrl,
    songId,
    fallbackQuery,
    startSec = 0,
    clipSec = 30,
    volume = 1,
    muted,
    loop = false,
    maxPreviewSec = 30,
    forceRefresh = false,
    onError,
    onEnded,
  } = options;

  const audio = getAudioElement();
  const effectiveClipSec = Math.max(1, Math.min(clipSec, maxPreviewSec));

  let resolvedUrl =
    previewUrl || (!forceRefresh && songId ? getCachedTrack(songId)?.previewUrl ?? null : null);

  if (!resolvedUrl && songId) {
    currentState = {
      activeKey: key,
      playing: false,
      progress: 0,
      loadingKey: key,
      blockedKey: null,
    };
    emitState();
    try {
      const { tracksById } = await resolveSongs([songId], forceRefresh);
      resolvedUrl = tracksById[songId]?.previewUrl ?? null;
    } catch {
      resolvedUrl = null;
    }
    if (!resolvedUrl && fallbackQuery) {
      try {
        const matches = await searchGlobalMusicCatalog({ q: fallbackQuery, region: 'kenya', limit: 5 });
        resolvedUrl = matches.find((t) => Boolean(t.previewUrl))?.previewUrl ?? null;
      } catch {
        resolvedUrl = null;
      }
    }
    if (currentState.activeKey !== key) {
      return false;
    }
  }

  if (!resolvedUrl && fallbackQuery) {
    try {
      const matches = await searchGlobalMusicCatalog({ q: fallbackQuery, region: 'kenya', limit: 5 });
      resolvedUrl = matches.find((t) => Boolean(t.previewUrl))?.previewUrl ?? null;
    } catch {
      resolvedUrl = null;
    }
  }

  if (!resolvedUrl) {
    if (currentState.activeKey === key) {
      stopAllMusic();
    }
    onError?.();
    return false;
  }

  // Stop previous track cleanly if switching
  if (activeMeta && activeMeta.key !== key) {
    try {
      audio.pause();
    } catch {
      // ignore
    }
  }

  activeMeta = {
    key,
    songId,
    fallbackQuery,
    startSec: Math.max(0, startSec),
    clipSec: effectiveClipSec,
    loop,
    retriedExpired: false,
    retriedFallback: false,
    onError,
    onEnded,
  };

  const isSameSrc = Boolean(audio.src && audio.src === resolvedUrl);
  const existingDuration =
    isSameSrc && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null;

  currentState = {
    activeKey: key,
    playing: false,
    progress: 0,
    loadingKey: isSameSrc ? null : key,
    blockedKey: null,
    durationSec: existingDuration,
  };
  emitState();

  try {
    if (!isSameSrc) {
      audio.src = resolvedUrl;
    }
    audio.volume = Math.min(1, Math.max(0, volume));
    audio.muted = typeof muted === 'boolean' ? muted : globalMuted;

    const targetStart = Math.max(0, startSec);
    if (audio.readyState >= 1 && targetStart > 0.2) {
      const maxSafe = Number.isFinite(audio.duration) && audio.duration > 0 ? Math.max(0, audio.duration - 0.5) : targetStart;
      try {
        audio.currentTime = Math.min(targetStart, maxSafe);
      } catch {
        // loadedmetadata handler will apply startSec once ready
      }
    }

    await audio.play();
    if (activeMeta?.key === key) {
      currentState = { ...currentState, blockedKey: null, loadingKey: null, playing: true };
      emitState();
    }
    return true;
  } catch (err) {
    const isNotAllowed = err instanceof DOMException && err.name === 'NotAllowedError';
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    const meta = activeMeta;
    if (meta?.key === key) {
      if (isNotAllowed) {
        currentState = {
          ...currentState,
          playing: false,
          loadingKey: null,
          blockedKey: key,
        };
        emitState();
      } else if (!isAbort) {
        // Try refreshing the song URL or searching by title + artist before giving up
        if (!meta.retriedExpired && meta.songId) {
          meta.retriedExpired = true;
          try {
            const { tracksById } = await resolveSongs([meta.songId], true);
            const freshUrl = tracksById[meta.songId]?.previewUrl;
            if (freshUrl && activeMeta?.key === key) {
              audio.src = freshUrl;
              await audio.play();
              return true;
            }
          } catch {
            // fall through to catalog search
          }
        }
        if (!meta.retriedFallback && meta.fallbackQuery) {
          meta.retriedFallback = true;
          try {
            const matches = await searchGlobalMusicCatalog({ q: meta.fallbackQuery, region: 'kenya', limit: 5 });
            const playable = matches.find((t) => Boolean(t.previewUrl));
            if (playable?.previewUrl && activeMeta?.key === key) {
              audio.src = playable.previewUrl;
              await audio.play();
              return true;
            }
          } catch {
            // fall through
          }
        }
        if (activeMeta?.key === key) {
          const errCb = meta.onError;
          stopAllMusic();
          errCb?.();
        }
      } else {
        currentState = {
          ...currentState,
          playing: false,
          loadingKey: null,
        };
        emitState();
      }
    }
    return false;
  }
}
