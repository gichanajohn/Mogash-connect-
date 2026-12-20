import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Music,
  Pause,
  Play,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  pauseCurrentMusic,
  seekCurrentMusic,
  setCurrentMusicVolume,
  startAudioSegment,
  stopAllMusic,
  subscribeAudioPlayback,
} from '../../lib/audioPreview';
import {
  formatMusicTime,
  type MusicSelectionDraft,
  type SoundstripeTrack,
} from '../../lib/music';

interface TrimStepProps {
  track: SoundstripeTrack;
  maxClipSec: number; // e.g. 15 for stories, 30 for photos, min(90, videoDur) for videos/reels
  hasOriginalAudio: boolean;
  initialStartSec?: number;
  initialClipSec?: number;
  initialMusicVolume?: number;
  initialOriginalVolume?: number;
  canRemove?: boolean;
  onBack: () => void;
  onRemove?: () => void;
  onConfirm: (selection: MusicSelectionDraft) => void;
}

const CLIP_DURATION_PRESETS = [5, 10, 15, 20, 30, 45, 60, 90];

function buildWaveformBars(seedStr: string, count: number): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const bars: number[] = [];
  for (let i = 0; i < count; i += 1) {
    hash = Math.imul(hash ^ (i + 17), 1664525) + 1013904223;
    const rand = ((hash >>> 0) % 1000) / 1000;
    const pos = i / Math.max(1, count - 1);
    const contour = 0.52 + 0.35 * Math.sin(pos * Math.PI * 3.2) + 0.13 * Math.cos(pos * Math.PI * 7.5);
    const height = Math.max(0.2, Math.min(0.96, contour * 0.65 + rand * 0.38));
    bars.push(height);
  }
  return bars;
}

export function TrimStep({
  track,
  maxClipSec,
  hasOriginalAudio,
  initialStartSec = 0,
  initialClipSec,
  initialMusicVolume = 1,
  initialOriginalVolume = 0.5,
  canRemove = false,
  onBack,
  onRemove,
  onConfirm,
}: TrimStepProps) {
  const [loadedDurationSec, setLoadedDurationSec] = useState(() =>
    Math.max(5, Math.floor(track.durationSec || 30))
  );

  useEffect(() => {
    setLoadedDurationSec(Math.max(5, Math.floor(track.durationSec || 30)));
  }, [track.durationSec, track.id]);

  const maxAllowedClip = useMemo(() => {
    return Math.max(5, Math.min(loadedDurationSec, Math.round(maxClipSec || 30)));
  }, [loadedDurationSec, maxClipSec]);

  const durationOptions = useMemo(() => {
    const opts = CLIP_DURATION_PRESETS.filter((d) => d <= maxAllowedClip);
    if (!opts.includes(maxAllowedClip)) {
      opts.push(maxAllowedClip);
      opts.sort((a, b) => a - b);
    }
    return opts;
  }, [maxAllowedClip]);

  const [targetClipSec, setTargetClipSec] = useState<number>(() => {
    if (typeof initialClipSec === 'number' && initialClipSec > 0) {
      return Math.min(maxAllowedClip, Math.max(5, Math.round(initialClipSec)));
    }
    if (maxAllowedClip <= 15) return maxAllowedClip;
    // Default 30s previews to 15s so the user always gets an immediate scrollable range
    if (loadedDurationSec <= 35) return Math.min(15, maxAllowedClip);
    return Math.min(30, maxAllowedClip);
  });

  // Keep targetClipSec valid if loadedDurationSec or maxAllowedClip narrows
  useEffect(() => {
    setTargetClipSec((prev) => Math.min(maxAllowedClip, Math.max(5, prev)));
  }, [maxAllowedClip]);

  const isFullLengthWindow = targetClipSec >= loadedDurationSec;
  const maxStartSec = useMemo(() => {
    if (isFullLengthWindow) {
      return Math.max(0, loadedDurationSec - Math.min(5, loadedDurationSec));
    }
    return Math.max(0, loadedDurationSec - targetClipSec);
  }, [isFullLengthWindow, loadedDurationSec, targetClipSec]);

  const [startSec, setStartSec] = useState(() =>
    Math.min(maxStartSec, Math.max(0, Math.floor(initialStartSec)))
  );

  useEffect(() => {
    setStartSec((prev) => Math.min(maxStartSec, Math.max(0, prev)));
  }, [maxStartSec]);

  const effectiveClipSec = useMemo(() => {
    const remaining = Math.max(1, loadedDurationSec - startSec);
    if (isFullLengthWindow) {
      return Math.max(Math.min(5, remaining), Math.min(targetClipSec, remaining));
    }
    return Math.min(targetClipSec, remaining);
  }, [isFullLengthWindow, loadedDurationSec, startSec, targetClipSec]);

  const [musicVolume, setMusicVolume] = useState(initialMusicVolume);
  const [originalVolume, setOriginalVolume] = useState(initialOriginalVolume);
  const [playback, setPlayback] = useState({ playing: false, progress: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const previewKey = `trim-${track.id}`;
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(340);
  const programmaticScrollRef = useRef(false);
  const seekTimerRef = useRef<number | null>(null);
  const scrollClearTimerRef = useRef<number | null>(null);
  const startSecRef = useRef(startSec);
  const effectiveClipRef = useRef(effectiveClipSec);
  const musicVolRef = useRef(musicVolume);
  const isPlayingRef = useRef(false);

  startSecRef.current = startSec;
  effectiveClipRef.current = effectiveClipSec;
  musicVolRef.current = musicVolume;
  isPlayingRef.current = playback.playing;

  // Measure scrubber viewport width
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) setContainerWidth(w);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Subscribe to shared audio playback state & real audio duration
  useEffect(() => {
    return subscribeAudioPlayback((st) => {
      if (st.activeKey === previewKey) {
        setPlayback({ playing: st.playing, progress: st.progress });
        if (typeof st.durationSec === 'number' && st.durationSec >= 5) {
          const rounded = Math.round(st.durationSec);
          setLoadedDurationSec((prev) => (Math.abs(rounded - prev) >= 2 ? rounded : prev));
        }
      } else {
        setPlayback({ playing: false, progress: 0 });
      }
    });
  }, [previewKey]);

  // Auto-preview selected clip on mount and stop cleanly on unmount
  useEffect(() => {
    void startAudioSegment({
      key: previewKey,
      previewUrl: track.previewUrl,
      songId: track.id,
      startSec: startSecRef.current,
      clipSec: effectiveClipRef.current,
      volume: musicVolRef.current,
      muted: false,
      loop: true,
      maxPreviewSec: 90,
    });

    return () => {
      if (seekTimerRef.current) window.clearTimeout(seekTimerRef.current);
      if (scrollClearTimerRef.current) window.clearTimeout(scrollClearTimerRef.current);
      stopAllMusic();
    };
  }, [previewKey, track.id, track.previewUrl]);

  // Scrubber scale geometry
  const pxPerSec = useMemo(() => {
    const desiredWindowPx = Math.min(210, Math.max(132, containerWidth * 0.54));
    return Math.min(34, Math.max(8, desiredWindowPx / Math.max(5, targetClipSec)));
  }, [containerWidth, targetClipSec]);

  const windowWidthPx = useMemo(
    () => Math.round(effectiveClipSec * pxPerSec),
    [effectiveClipSec, pxPerSec]
  );

  const sidePadPx = useMemo(
    () => Math.max(24, Math.round((containerWidth - windowWidthPx) / 2)),
    [containerWidth, windowWidthPx]
  );

  const totalWaveWidthPx = useMemo(
    () => Math.round(loadedDurationSec * pxPerSec),
    [loadedDurationSec, pxPerSec]
  );

  const waveformBars = useMemo(() => {
    const count = Math.max(40, Math.min(260, loadedDurationSec * 2));
    return buildWaveformBars(`${track.id}:${track.title}`, count);
  }, [loadedDurationSec, track.id, track.title]);

  const commitAudioAt = useCallback(
    (sec: number, clipLen: number, forcePlay = false) => {
      if (isPlayingRef.current) {
        const sought = seekCurrentMusic(previewKey, sec, clipLen);
        if (sought) return;
      }
      if (!forcePlay && !isPlayingRef.current) return;
      void startAudioSegment({
        key: previewKey,
        previewUrl: track.previewUrl,
        songId: track.id,
        startSec: sec,
        clipSec: clipLen,
        volume: musicVolRef.current,
        muted: false,
        loop: true,
        maxPreviewSec: 90,
      });
    },
    [previewKey, track.id, track.previewUrl]
  );

  const scrollScrollerToSec = useCallback(
    (sec: number, smooth: boolean) => {
      const el = scrollerRef.current;
      if (!el) return;
      const clamped = Math.min(maxStartSec, Math.max(0, sec));
      programmaticScrollRef.current = true;
      if (scrollClearTimerRef.current) window.clearTimeout(scrollClearTimerRef.current);
      el.scrollTo({
        left: clamped * pxPerSec,
        behavior: smooth ? 'smooth' : 'auto',
      });
      scrollClearTimerRef.current = window.setTimeout(
        () => {
          programmaticScrollRef.current = false;
        },
        smooth ? 280 : 60
      );
    },
    [maxStartSec, pxPerSec]
  );

  // Sync scroll position on mount and when scale/duration preset changes
  useEffect(() => {
    scrollScrollerToSec(startSecRef.current, false);
  }, [pxPerSec, maxStartSec, scrollScrollerToSec]);

  const scheduleAudioSeek = useCallback(
    (nextStart: number, nextClip: number) => {
      if (seekTimerRef.current) window.clearTimeout(seekTimerRef.current);
      seekTimerRef.current = window.setTimeout(() => {
        commitAudioAt(nextStart, nextClip, true);
      }, 140);
    },
    [commitAudioAt]
  );

  const handleScrollerScroll = () => {
    const el = scrollerRef.current;
    if (!el || programmaticScrollRef.current) return;
    const rawSec = el.scrollLeft / pxPerSec;
    const nextStart = Math.min(maxStartSec, Math.max(0, Math.round(rawSec)));
    setStartSec(nextStart);
    const nextClip = isFullLengthWindow
      ? Math.max(Math.min(5, loadedDurationSec - nextStart), Math.min(targetClipSec, loadedDurationSec - nextStart))
      : Math.min(targetClipSec, Math.max(1, loadedDurationSec - nextStart));
    scheduleAudioSeek(nextStart, nextClip);
  };

  // Mouse drag-to-scroll + click-to-jump on desktop
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = scrollerRef.current;
    if (!el) return;

    const startX = e.clientX;
    const initialScrollLeft = el.scrollLeft;
    let moved = false;
    setIsDragging(true);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (Math.abs(dx) > 3) {
        moved = true;
      }
      el.scrollLeft = initialScrollLeft - dx;
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setIsDragging(false);

      if (!moved) {
        const rect = el.getBoundingClientRect();
        const clickXInContent = ev.clientX - rect.left + el.scrollLeft - sidePadPx;
        const clickedSec = Math.round(clickXInContent / pxPerSec);
        const clamped = Math.min(maxStartSec, Math.max(0, clickedSec));
        setStartSec(clamped);
        scrollScrollerToSec(clamped, true);
        const nextClip = isFullLengthWindow
          ? Math.max(Math.min(5, loadedDurationSec - clamped), Math.min(targetClipSec, loadedDurationSec - clamped))
          : Math.min(targetClipSec, Math.max(1, loadedDurationSec - clamped));
        commitAudioAt(clamped, nextClip, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollerRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  const nudgeStart = (deltaSec: number) => {
    const nextStart = Math.min(maxStartSec, Math.max(0, startSec + deltaSec));
    setStartSec(nextStart);
    scrollScrollerToSec(nextStart, true);
    const nextClip = isFullLengthWindow
      ? Math.max(Math.min(5, loadedDurationSec - nextStart), Math.min(targetClipSec, loadedDurationSec - nextStart))
      : Math.min(targetClipSec, Math.max(1, loadedDurationSec - nextStart));
    commitAudioAt(nextStart, nextClip, true);
  };

  const handleSelectDuration = (nextDuration: number) => {
    setTargetClipSec(nextDuration);
    const nextIsFull = nextDuration >= loadedDurationSec;
    const nextMaxStart = nextIsFull
      ? Math.max(0, loadedDurationSec - Math.min(5, loadedDurationSec))
      : Math.max(0, loadedDurationSec - nextDuration);
    const clampedStart = Math.min(nextMaxStart, startSec);
    setStartSec(clampedStart);
    const nextClip = nextIsFull
      ? Math.max(Math.min(5, loadedDurationSec - clampedStart), Math.min(nextDuration, loadedDurationSec - clampedStart))
      : Math.min(nextDuration, Math.max(1, loadedDurationSec - clampedStart));
    commitAudioAt(clampedStart, nextClip, isPlayingRef.current);
  };

  const handleTogglePlay = () => {
    if (playback.playing) {
      pauseCurrentMusic();
      return;
    }
    commitAudioAt(startSec, effectiveClipSec, true);
  };

  const handleMusicVolumeChange = (val: number) => {
    setMusicVolume(val);
    setCurrentMusicVolume(val, false);
  };

  const tickMarks = useMemo(() => {
    const step = loadedDurationSec <= 40 ? 5 : loadedDurationSec <= 90 ? 15 : 30;
    const marks: number[] = [];
    for (let s = 0; s <= loadedDurationSec; s += step) {
      marks.push(s);
    }
    return marks;
  }, [loadedDurationSec]);

  return (
    <div className="flex flex-1 flex-col overflow-y-auto px-5 py-4 space-y-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            stopAllMusic();
            onBack();
          }}
          className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-bold text-[#525266] dark:text-[#B4B4C7] hover:text-[#111118] dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft size={16} />
          <span>Change song</span>
        </button>

        <div className="text-right text-xs font-bold tabular-nums text-[#EC4899]">
          {formatMusicTime(startSec)} – {formatMusicTime(startSec + effectiveClipSec)} ·{' '}
          {effectiveClipSec}s
        </div>
      </div>

      {/* Selected Track Summary */}
      <div className="flex items-center gap-3.5 rounded-2xl border border-black/8 dark:border-white/10 bg-[#F6F6FA] dark:bg-[#0B0B12] p-3.5">
        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-brand-gradient flex items-center justify-center text-white">
          {track.artwork ? (
            <img
              src={track.artwork}
              alt={track.artist}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            <Music size={22} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-[#111118] dark:text-white">
            {track.title}
          </p>
          <p className="truncate text-xs text-[#525266] dark:text-[#B4B4C7]">{track.artist}</p>
        </div>
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={playback.playing ? 'Pause snippet' : 'Play snippet'}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-white shadow-brand-glow cursor-pointer"
        >
          {playback.playing ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
        </button>
      </div>

      {/* Scrollable Song Clip Scrubber */}
      <div className="space-y-3 rounded-2xl border border-black/8 dark:border-white/10 bg-[#F6F6FA] dark:bg-[#0B0B12] p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-[#111118] dark:text-white">
              Scroll to pick your clip
            </p>
            <p className="text-[11px] text-[#76768C] dark:text-[#9898B0]">
              Swipe or drag the waveform left and right
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={startSec <= 0}
              onClick={() => nudgeStart(-1)}
              aria-label="Move clip earlier by 1 second"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] text-[#111118] dark:text-white disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              disabled={startSec >= maxStartSec}
              onClick={() => nudgeStart(1)}
              aria-label="Move clip later by 1 second"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] text-[#111118] dark:text-white disabled:opacity-35 cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {/* Clip Length Segmented Control */}
        {durationOptions.length > 1 && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#76768C] dark:text-[#9898B0] whitespace-nowrap">
              Clip length
            </span>
            <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl bg-black/[0.05] dark:bg-white/[0.06] p-1">
              {durationOptions.map((sec) => {
                const active = targetClipSec === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => handleSelectDuration(sec)}
                    className={`min-h-[30px] shrink-0 whitespace-nowrap rounded-lg px-2.5 text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#1F1F2E] text-[#EC4899] shadow-sm'
                        : 'text-[#525266] dark:text-[#B4B4C7] hover:text-[#111118] dark:hover:text-white'
                    }`}
                  >
                    {sec}s
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Interactive Horizontal Waveform Timeline */}
        <div className="relative select-none overflow-hidden rounded-xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F]">
          {/* Fixed Center Active Window Frame */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-1.5 left-1/2 z-10 -translate-x-1/2 rounded-xl border-2 border-[#EC4899] bg-[#EC4899]/[0.07]"
            style={{ width: `${windowWidthPx}px` }}
          >
            {/* Left & Right Grip Handles */}
            <div className="absolute -left-[5px] top-1/2 h-6 w-1.5 -translate-y-1/2 rounded-full bg-[#EC4899]" />
            <div className="absolute -right-[5px] top-1/2 h-6 w-1.5 -translate-y-1/2 rounded-full bg-[#EC4899]" />

            {/* Live Playhead */}
            {playback.playing && (
              <div
                className="absolute inset-y-1 w-0.5 rounded-full bg-[#7C3AED] shadow-[0_0_8px_rgba(124,58,237,0.75)] transition-[left] duration-75"
                style={{ left: `${Math.round(playback.progress * 100)}%` }}
              />
            )}
          </div>

          {/* Left & Right Subtle Edge Fade Scrims */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-gradient-to-r from-white dark:from-[#15151F] to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-white dark:from-[#15151F] to-transparent"
          />

          {/* Scrollable Bars Track */}
          <div
            ref={scrollerRef}
            tabIndex={0}
            role="slider"
            aria-label="Scroll song to choose clip start"
            aria-valuemin={0}
            aria-valuemax={maxStartSec}
            aria-valuenow={startSec}
            onScroll={handleScrollerScroll}
            onPointerDown={handlePointerDown}
            onWheel={handleWheel}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                nudgeStart(-1);
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                nudgeStart(1);
              }
            }}
            className={`no-scrollbar flex items-center overflow-x-auto touch-pan-x py-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899] ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <div style={{ width: `${sidePadPx}px`, flexShrink: 0 }} />

            <div
              className="relative flex shrink-0 flex-col justify-between"
              style={{ width: `${totalWaveWidthPx}px` }}
            >
              {/* Waveform Bars */}
              <div className="flex h-16 items-center justify-between gap-[2px]">
                {waveformBars.map((amp, idx) => {
                  const barSec = (idx / waveformBars.length) * loadedDurationSec;
                  const insideClip = barSec >= startSec && barSec <= startSec + effectiveClipSec;
                  const playedThreshold = startSec + playback.progress * effectiveClipSec;
                  const isPlayed = playback.playing && insideClip && barSec <= playedThreshold;

                  return (
                    <span
                      key={idx}
                      className={`block flex-1 rounded-full transition-colors duration-100 ${
                        isPlayed
                          ? 'bg-[#7C3AED]'
                          : insideClip
                          ? 'bg-[#EC4899]'
                          : 'bg-black/15 dark:bg-white/20'
                      }`}
                      style={{ height: `${Math.round(amp * 100)}%` }}
                    />
                  );
                })}
              </div>

              {/* Time Ruler Markers */}
              <div className="relative mt-1.5 h-4 text-[10px] font-medium text-[#76768C] dark:text-[#9898B0] tabular-nums">
                {tickMarks.map((sec) => {
                  const leftPx = sec * pxPerSec;
                  const isEnd = sec === loadedDurationSec;
                  return (
                    <span
                      key={sec}
                      className={`absolute top-0 ${isEnd ? '-translate-x-full' : sec > 0 ? '-translate-x-1/2' : ''}`}
                      style={{ left: `${leftPx}px` }}
                    >
                      {formatMusicTime(sec)}
                    </span>
                  );
                })}
              </div>
            </div>

            <div style={{ width: `${sidePadPx}px`, flexShrink: 0 }} />
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] font-medium text-[#76768C] dark:text-[#9898B0] tabular-nums">
          <span>Starts at {formatMusicTime(startSec)}</span>
          <span>Ends at {formatMusicTime(startSec + effectiveClipSec)} / {formatMusicTime(loadedDurationSec)}</span>
        </div>
      </div>

      {/* Volume Mixing */}
      <div className="space-y-4 rounded-2xl border border-black/8 dark:border-white/10 bg-[#F6F6FA] dark:bg-[#0B0B12] p-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="flex items-center gap-1.5">
              <Music size={14} className="text-[#EC4899]" />
              <span>Music volume</span>
            </span>
            <span className="tabular-nums text-[#76768C] dark:text-[#9898B0]">
              {Math.round(musicVolume * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={musicVolume}
            onChange={(e) => handleMusicVolumeChange(Number(e.target.value))}
            aria-label="Music volume"
            className="w-full accent-[#EC4899] cursor-pointer"
          />
        </div>

        {hasOriginalAudio && (
          <div className="space-y-1.5 pt-2 border-t border-black/6 dark:border-white/8">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-1.5">
                {originalVolume === 0 ? (
                  <VolumeX size={14} className="text-[#76768C]" />
                ) : (
                  <Volume2 size={14} className="text-[#7C3AED]" />
                )}
                <span>Original sound</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOriginalVolume(originalVolume === 0 ? 0.5 : 0)}
                  className="rounded-full border border-black/10 dark:border-white/15 px-2.5 py-0.5 text-[11px] font-bold cursor-pointer"
                >
                  {originalVolume === 0 ? 'Unmute' : 'Mute'}
                </button>
                <span className="tabular-nums text-[#76768C] dark:text-[#9898B0]">
                  {Math.round(originalVolume * 100)}%
                </span>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={originalVolume}
              onChange={(e) => setOriginalVolume(Number(e.target.value))}
              aria-label="Original sound volume"
              className="w-full accent-[#7C3AED] cursor-pointer"
            />
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="space-y-2.5 pt-1">
        <button
          type="button"
          onClick={() => {
            stopAllMusic();
            onConfirm({
              track,
              start_sec: startSec,
              clip_sec: effectiveClipSec,
              music_volume: musicVolume,
              original_volume: hasOriginalAudio ? originalVolume : 0,
            });
          }}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-brand-gradient px-5 text-sm font-bold text-white shadow-brand-glow cursor-pointer"
        >
          <Check size={16} />
          <span>Done</span>
        </button>

        {canRemove && onRemove && (
          <button
            type="button"
            onClick={() => {
              stopAllMusic();
              onRemove();
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 text-xs font-bold text-rose-500 hover:bg-rose-500/15 cursor-pointer"
          >
            <Trash2 size={14} />
            <span>Remove music</span>
          </button>
        )}
      </div>
    </div>
  );
}
