import { Loader2, Pause, Play, RotateCcw, Scissors } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  extractVideoThumbnails,
  formatTrimTime,
  trimVideoSegment,
} from '../../lib/videoTrim';

interface ReelTrimmerProps {
  videoUrl: string;
  durationSec: number;
  videoRef?: RefObject<HTMLVideoElement | null>;
  maxClipSec?: number;
  playbackSpeed?: number;
  onTrimApplied: (trimmedBlob: Blob, startSec: number, endSec: number) => void;
  onTrimError?: (message: string) => void;
}

export function ReelTrimmer({
  videoUrl,
  durationSec: fallbackDuration,
  videoRef,
  maxClipSec = 60,
  playbackSpeed = 1,
  onTrimApplied,
  onTrimError,
}: ReelTrimmerProps) {
  const [frames, setFrames] = useState<string[]>([]);
  const [loadingFrames, setLoadingFrames] = useState(true);
  const [duration, setDuration] = useState(Math.max(1, fallbackDuration || 1));
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(Math.min(maxClipSec, Math.max(1, fallbackDuration || 1)));
  const [playheadSec, setPlayheadSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [trimming, setTrimming] = useState(false);
  const [trimPct, setTrimPct] = useState(0);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<'start' | 'end' | 'playhead' | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadingFrames(true);
    extractVideoThumbnails(videoUrl, 9, 88).then(({ frames: extracted, durationSec }) => {
      if (cancelled) return;
      const realDur = durationSec > 0 ? durationSec : Math.max(1, fallbackDuration || 1);
      setDuration(realDur);
      setFrames(extracted);
      setStartSec(0);
      setEndSec(Math.min(maxClipSec, realDur));
      setPlayheadSec(0);
      setLoadingFrames(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fallbackDuration, maxClipSec, videoUrl]);

  // Keep preview video synced inside [startSec, endSec]
  useEffect(() => {
    const vid = videoRef?.current;
    if (!vid) return;
    const onTimeUpdate = () => {
      const t = vid.currentTime;
      setPlayheadSec(t);
      if (t >= endSec - 0.05) {
        vid.currentTime = startSec;
      }
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    vid.addEventListener('timeupdate', onTimeUpdate);
    vid.addEventListener('play', onPlay);
    vid.addEventListener('pause', onPause);
    return () => {
      vid.removeEventListener('timeupdate', onTimeUpdate);
      vid.removeEventListener('play', onPlay);
      vid.removeEventListener('pause', onPause);
    };
  }, [endSec, startSec, videoRef]);

  const clientXToSec = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * duration;
  };

  const handlePointerDown = (
    e: ReactPointerEvent<HTMLElement>,
    handle: 'start' | 'end' | 'playhead'
  ) => {
    e.stopPropagation();
    draggingRef.current = handle;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const sec = clientXToSec(e.clientX);
    applyDragSec(handle, sec);
  };

  const applyDragSec = (handle: 'start' | 'end' | 'playhead', sec: number) => {
    const minGap = Math.min(1, duration);
    if (handle === 'start') {
      const next = Math.max(0, Math.min(sec, endSec - minGap));
      setStartSec(next);
      setPlayheadSec(next);
      if (videoRef?.current) videoRef.current.currentTime = next;
    } else if (handle === 'end') {
      const next = Math.min(duration, Math.max(sec, startSec + minGap));
      setEndSec(next);
      if (videoRef?.current && videoRef.current.currentTime > next) {
        videoRef.current.currentTime = Math.max(startSec, next - 0.1);
      }
    } else {
      const clamped = Math.max(startSec, Math.min(sec, endSec));
      setPlayheadSec(clamped);
      if (videoRef?.current) videoRef.current.currentTime = clamped;
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    applyDragSec(draggingRef.current, clientXToSec(e.clientX));
  };

  const handlePointerUp = () => {
    draggingRef.current = null;
  };

  const togglePlayPreview = () => {
    const vid = videoRef?.current;
    if (!vid) return;
    if (vid.paused) {
      if (vid.currentTime < startSec || vid.currentTime >= endSec - 0.1) {
        vid.currentTime = startSec;
      }
      vid.playbackRate = playbackSpeed;
      void vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  };

  const handleApplyTrim = async () => {
    if (trimming) return;
    setTrimming(true);
    setTrimPct(0);
    try {
      const blob = await trimVideoSegment({
        videoUrl,
        startSec,
        endSec,
        playbackRate: playbackSpeed,
        onProgress: setTrimPct,
      });
      onTrimApplied(blob, startSec, endSec);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not trim this clip on this browser.';
      onTrimError?.(message);
    } finally {
      setTrimming(false);
    }
  };

  const startPct = (startSec / duration) * 100;
  const endPct = (endSec / duration) * 100;
  const playheadPct = Math.max(0, Math.min(100, (playheadSec / duration) * 100));
  const selectedLen = Math.max(0, endSec - startSec);
  const hasChange = startSec > 0.15 || endSec < duration - 0.15;

  return (
    <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3.5 space-y-3">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Scissors size={14} className="text-[#EC4899]" />
          <span className="text-xs font-extrabold text-[#111118] dark:text-white">
            Trim Video
          </span>
          <span className="text-[11px] font-bold text-[#EC4899] tabular-nums">
            {formatTrimTime(selectedLen)}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={togglePlayPreview}
            aria-label={isPlaying ? 'Pause trim preview' : 'Play trim preview'}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/6 dark:bg-white/10 text-[#111118] dark:text-white cursor-pointer"
          >
            {isPlaying ? <Pause size={13} /> : <Play size={13} className="ml-0.5" />}
          </button>
          {hasChange && (
            <button
              type="button"
              onClick={() => {
                setStartSec(0);
                setEndSec(Math.min(maxClipSec, duration));
                if (videoRef?.current) videoRef.current.currentTime = 0;
              }}
              aria-label="Reset trim"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/6 dark:bg-white/10 text-[#525266] dark:text-[#B4B4C7] cursor-pointer"
            >
              <RotateCcw size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Filmstrip Scrubber */}
      <div
        ref={trackRef}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerDown={(e) => handlePointerDown(e, 'playhead')}
        className="relative h-14 w-full select-none overflow-hidden rounded-xl bg-black/90 touch-none cursor-pointer"
      >
        {/* Frames */}
        <div className="flex h-full w-full">
          {loadingFrames ? (
            <div className="flex h-full w-full items-center justify-center gap-2 text-[11px] text-white/60">
              <Loader2 size={14} className="animate-spin text-[#EC4899]" />
              <span>Building filmstrip...</span>
            </div>
          ) : frames.length > 0 ? (
            frames.map((src, idx) => (
              <img
                key={idx}
                src={src}
                alt=""
                draggable={false}
                className="h-full flex-1 object-cover pointer-events-none"
              />
            ))
          ) : (
            <div className="h-full w-full bg-gradient-to-r from-[#2D144D] via-[#4C1D95] to-[#BE185D] opacity-60" />
          )}
        </div>

        {/* Dim Out-of-Range Regions */}
        <div
          style={{ width: `${startPct}%` }}
          className="pointer-events-none absolute inset-y-0 left-0 bg-black/70"
        />
        <div
          style={{ width: `${Math.max(0, 100 - endPct)}%` }}
          className="pointer-events-none absolute inset-y-0 right-0 bg-black/70"
        />

        {/* Selected Range Border */}
        <div
          style={{ left: `${startPct}%`, right: `${Math.max(0, 100 - endPct)}%` }}
          className="pointer-events-none absolute inset-y-0 border-y-2 border-[#EC4899]"
        />

        {/* Left Handle */}
        <div
          onPointerDown={(e) => handlePointerDown(e, 'start')}
          style={{ left: `${startPct}%` }}
          className="absolute inset-y-0 z-20 -ml-2 flex w-4 items-center justify-center rounded-l-md bg-[#EC4899] cursor-ew-resize"
        >
          <span className="h-5 w-1 rounded-full bg-white/95" />
        </div>

        {/* Right Handle */}
        <div
          onPointerDown={(e) => handlePointerDown(e, 'end')}
          style={{ left: `${endPct}%` }}
          className="absolute inset-y-0 z-20 -ml-2 flex w-4 items-center justify-center rounded-r-md bg-[#EC4899] cursor-ew-resize"
        >
          <span className="h-5 w-1 rounded-full bg-white/95" />
        </div>

        {/* Live Playhead */}
        <div
          style={{ left: `${playheadPct}%` }}
          className="pointer-events-none absolute inset-y-0 z-10 w-[2px] -ml-[1px] bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
        />
      </div>

      {/* Time Readout + Apply Trim */}
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#76768C] dark:text-[#9898B0] tabular-nums">
        <span>In {formatTrimTime(startSec)}</span>
        {hasChange ? (
          <button
            type="button"
            disabled={trimming}
            onClick={() => void handleApplyTrim()}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-brand-gradient px-3.5 text-[11px] font-extrabold text-white shadow cursor-pointer disabled:opacity-60"
          >
            {trimming ? (
              <>
                <Loader2 size={12} className="animate-spin" />
                <span>Trimming {trimPct}%</span>
              </>
            ) : (
              <>
                <Scissors size={12} />
                <span>Apply Trim</span>
              </>
            )}
          </button>
        ) : (
          <span className="text-[10.5px] opacity-75">Drag edges to cut clip</span>
        )}
        <span>Out {formatTrimTime(endSec)}</span>
      </div>
    </div>
  );
}
