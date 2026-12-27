import {
  Camera,
  Flashlight,
  Grid3X3,
  Mic,
  MicOff,
  RotateCcw,
  Square,
  Timer,
  Video,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CAMERA_ZOOM_DEFAULT,
  CAMERA_ZOOM_PRESETS,
  computeSmartMediaFit,
  getNaturalVideoConstraints,
  normalizeCameraHardwareZoom,
} from '../../lib/cameraFraming';
import {
  computeFilterValues,
  DEFAULT_ADJUSTMENTS,
  drawFilterOverlaysOnCanvas,
  PHOTO_FILTER_PRESETS,
} from '../../lib/filters';
import { compressCanvasToBudget } from '../../lib/imageUtils';
import { DEFAULT_FILTER_SAMPLE_SRC, FilterOverlayLayer } from './FilterStrip';

export interface InAppCameraCaptureResult {
  kind: 'photo' | 'video';
  file: File;
  filterId: string;
  durationSec?: number;
  speed?: number;
}

interface InAppCameraModalProps {
  open: boolean;
  onClose: () => void;
  initialMode?: 'photo' | 'video';
  allowModeSwitch?: boolean;
  maxDurationSec?: number;
  onCapture: (result: InAppCameraCaptureResult) => void;
}

const SPEED_OPTIONS = [0.5, 1, 1.5, 2] as const;
const DURATION_CAPS = [15, 30, 60] as const;
const TIMER_OPTIONS = [0, 3, 10] as const;

export function InAppCameraModal({
  open,
  onClose,
  initialMode = 'photo',
  allowModeSwitch = true,
  maxDurationSec = 60,
  onCapture,
}: InAppCameraModalProps) {
  const [mode, setMode] = useState<'photo' | 'video'>(initialMode);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [filterId, setFilterId] = useState('normal');
  const [gridOn, setGridOn] = useState(false);
  const [micEnabled, setMicEnabled] = useState(true);
  const [timerSec, setTimerSec] = useState<(typeof TIMER_OPTIONS)[number]>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [speed, setSpeed] = useState<(typeof SPEED_OPTIONS)[number]>(1);
  const [durationCap, setDurationCap] = useState<(typeof DURATION_CAPS)[number]>(
    maxDurationSec <= 15 ? 15 : maxDurationSec <= 30 ? 30 : 60
  );
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoom, setZoom] = useState<number>(CAMERA_ZOOM_DEFAULT);
  const [videoSize, setVideoSize] = useState({ w: 0, h: 0 });
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });

  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsedSec, setRecordElapsedSec] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [flashBurst, setFlashBurst] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ambientVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const recIntervalRef = useRef<number | null>(null);
  const recStartRef = useRef<number>(0);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode, open]);

  const stopStream = useCallback(() => {
    if (timerIntervalRef.current) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (recIntervalRef.current) {
      window.clearInterval(recIntervalRef.current);
      recIntervalRef.current = null;
    }
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {}
    }
    recorderRef.current = null;
    const s = streamRef.current;
    if (s) {
      s.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
    setIsRecording(false);
    setCountdown(null);
    setRecordElapsedSec(0);
  }, []);

  const startStream = useCallback(
    async (facing: 'user' | 'environment', wantAudio: boolean) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera is not supported in this browser.');
        return;
      }
      setCameraError(null);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {}
        });
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: getNaturalVideoConstraints(facing, { idealFps: 30, maxFps: 30 }),
          audio: wantAudio
            ? {
                echoCancellation: true,
                noiseSuppression: true,
              }
            : false,
        });
        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        void normalizeCameraHardwareZoom(videoTrack);
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as { torch?: boolean };
          setTorchSupported(Boolean(caps?.torch));
        } else {
          setTorchSupported(false);
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          Promise.resolve(videoRef.current.play()).catch(() => {});
        }
        if (ambientVideoRef.current) {
          ambientVideoRef.current.srcObject = stream;
          Promise.resolve(ambientVideoRef.current.play()).catch(() => {});
        }
      } catch {
        setCameraError('Allow camera access to shoot photos and videos right here.');
      }
    },
    []
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      setZoom(CAMERA_ZOOM_DEFAULT);
      setVideoSize({ w: 0, h: 0 });
      return;
    }
    void startStream(facingMode, mode === 'video' && micEnabled);
    return () => {
      stopStream();
    };
  }, [facingMode, micEnabled, mode, open, startStream, stopStream]);

  useEffect(() => {
    if (!open) return;
    const node = stageRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [open]);

  const smartFit = useMemo(
    () => computeSmartMediaFit(videoSize.w, videoSize.h, stageSize.w, stageSize.h, zoom),
    [stageSize.h, stageSize.w, videoSize.h, videoSize.w, zoom]
  );

  const computedFilter = useMemo(() => {
    if (!filterId || filterId === 'normal') return null;
    return computeFilterValues({
      presetId: filterId,
      intensity: 100,
      adjustments: DEFAULT_ADJUSTMENTS,
    });
  }, [filterId]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // ignore unsupported torch errors
    }
  };

  const capturePhotoNow = useCallback(async () => {
    const el = videoRef.current;
    if (!el || !el.videoWidth || capturing) return;
    setCapturing(true);
    setFlashBurst(true);
    window.setTimeout(() => setFlashBurst(false), 180);

    try {
      const vw = el.videoWidth;
      const vh = el.videoHeight;
      const maxDim = 1440;
      const scale = Math.max(vw, vh) > maxDim ? maxDim / Math.max(vw, vh) : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vw * scale);
      canvas.height = Math.round(vh * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      if (facingMode === 'user') {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      if (computedFilter?.cssFilter) {
        ctx.filter = computedFilter.cssFilter;
      }
      if (zoom > 1.01) {
        const cropW = vw / zoom;
        const cropH = vh / zoom;
        const sx = (vw - cropW) / 2;
        const sy = Math.max(0, (vh - cropH) * 0.35);
        ctx.drawImage(el, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
      } else {
        ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      }
      ctx.restore();

      if (computedFilter) {
        drawFilterOverlaysOnCanvas(
          ctx,
          { presetId: filterId, intensity: 100, adjustments: DEFAULT_ADJUSTMENTS },
          canvas.width,
          canvas.height
        );
      }

      const blob = await compressCanvasToBudget(canvas);
      const file = new File([blob], `camera-photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
      stopStream();
      onCapture({ kind: 'photo', file, filterId: 'normal' }); // already baked into image!
      onClose();
    } finally {
      setCapturing(false);
    }
  }, [capturing, computedFilter, facingMode, filterId, onCapture, onClose, stopStream, zoom]);

  const stopVideoRecording = useCallback(() => {
    if (recIntervalRef.current) {
      window.clearInterval(recIntervalRef.current);
      recIntervalRef.current = null;
    }
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {}
    }
  }, []);

  const startVideoRecordingNow = useCallback(() => {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') {
      setCameraError('Video recording is not supported in this browser.');
      return;
    }
    chunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm')
      ? 'video/webm'
      : '';
    const rec = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_800_000 })
      : new MediaRecorder(stream);

    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };

    rec.onstop = () => {
      const elapsed = Math.max(1, Math.round((Date.now() - recStartRef.current) / 1000));
      const chunks = chunksRef.current;
      chunksRef.current = [];
      recorderRef.current = null;
      setIsRecording(false);
      setRecordElapsedSec(0);
      if (chunks.length > 0) {
        const type = rec.mimeType || 'video/webm';
        const blob = new Blob(chunks, { type });
        const ext = type.includes('mp4') ? 'mp4' : 'webm';
        const file = new File([blob], `camera-reel-${Date.now()}.${ext}`, { type });
        stopStream();
        onCapture({
          kind: 'video',
          file,
          filterId,
          durationSec: elapsed,
          speed,
        });
        onClose();
      }
    };

    recStartRef.current = Date.now();
    rec.start(250);
    recorderRef.current = rec;
    setIsRecording(true);
    setRecordElapsedSec(0);

    recIntervalRef.current = window.setInterval(() => {
      const sec = (Date.now() - recStartRef.current) / 1000;
      setRecordElapsedSec(sec);
      if (sec >= durationCap) {
        stopVideoRecording();
      }
    }, 100);
  }, [durationCap, filterId, onCapture, onClose, speed, stopStream, stopVideoRecording]);

  const handleShutterPress = () => {
    if (isRecording) {
      stopVideoRecording();
      return;
    }
    if (countdown !== null) {
      // Cancel pending countdown
      if (timerIntervalRef.current) {
        window.clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      setCountdown(null);
      return;
    }

    const executeAction = () => {
      if (mode === 'photo') void capturePhotoNow();
      else startVideoRecordingNow();
    };

    if (timerSec > 0) {
      let left = timerSec;
      setCountdown(left);
      timerIntervalRef.current = window.setInterval(() => {
        left -= 1;
        if (left <= 0) {
          if (timerIntervalRef.current) {
            window.clearInterval(timerIntervalRef.current);
            timerIntervalRef.current = null;
          }
          setCountdown(null);
          executeAction();
        } else {
          setCountdown(left);
        }
      }, 1000);
    } else {
      executeAction();
    }
  };

  if (!open) return null;

  const progressRatio = Math.min(1, recordElapsedSec / Math.max(1, durationCap));
  const ringRadius = 38;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - progressRatio);

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-black text-white">
      <div
        ref={stageRef}
        className="relative flex h-[100dvh] md:h-[calc(100dvh-2rem)] md:my-auto w-full max-w-[480px] md:max-w-[520px] md:rounded-3xl md:border md:border-white/12 md:shadow-2xl flex-col overflow-hidden bg-[#0B0B12]"
      >
        {/* Blurred ambient backdrop for wide / middle uncropped sensor framing */}
        <video
          ref={ambientVideoRef}
          autoPlay
          playsInline
          muted
          aria-hidden="true"
          style={{
            filter: `${computedFilter?.cssFilter ? `${computedFilter.cssFilter} ` : ''}blur(28px) brightness(0.58)`,
            transform: facingMode === 'user' ? 'scaleX(-1) scale(1.16)' : 'scale(1.16)',
          }}
          className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
            smartFit.useAmbientBackdrop ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Live Camera Viewfinder */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth > 0 && v.videoHeight > 0) {
              setVideoSize({ w: v.videoWidth, h: v.videoHeight });
            }
          }}
          onResize={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth > 0 && v.videoHeight > 0) {
              setVideoSize({ w: v.videoWidth, h: v.videoHeight });
            }
          }}
          style={{
            filter: computedFilter?.cssFilter,
            objectFit: smartFit.objectFit,
            objectPosition: smartFit.objectPosition,
            transform:
              [
                facingMode === 'user' ? 'scaleX(-1)' : '',
                Math.abs(smartFit.scale - 1) > 0.005 ? `scale(${smartFit.scale})` : '',
              ]
                .filter(Boolean)
                .join(' ') || undefined,
          }}
          className="absolute inset-0 h-full w-full transition-transform duration-150"
        />

        {/* Real-Time Filter Overlays */}
        {computedFilter && (
          <FilterOverlayLayer
            overlay={computedFilter.overlay}
            overlayOpacity={computedFilter.overlayOpacity}
            fade={computedFilter.fade}
            vignette={computedFilter.vignette}
            coolTintOpacity={computedFilter.coolTintOpacity}
            warmTintOpacity={computedFilter.warmTintOpacity}
          />
        )}

        {/* Rule of Thirds Grid */}
        {gridOn && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 grid grid-cols-3 grid-rows-3">
            {Array.from({ length: 9 }).map((_, idx) => (
              <div key={idx} className="border-[0.5px] border-white/25" />
            ))}
          </div>
        )}

        {/* Shutter Flash Feedback */}
        <AnimatePresence>
          {flashBurst && (
            <motion.div
              initial={{ opacity: 0.9 }}
              animate={{ opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-none absolute inset-0 z-40 bg-white"
            />
          )}
        </AnimatePresence>

        {/* Big Pulsing Countdown Overlay */}
        <AnimatePresence>
          {countdown !== null && (
            <motion.div
              key={countdown}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1.1, opacity: 1 }}
              exit={{ scale: 1.4, opacity: 0 }}
              transition={{ duration: 0.45 }}
              className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center"
            >
              <span className="font-display text-[110px] font-black text-white drop-shadow-[0_8px_30px_rgba(0,0,0,0.8)]">
                {countdown}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Top Bar */}
        <header className="relative z-30 flex items-center justify-between px-4 pt-4 pb-2 pt-safe">
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            aria-label="Close camera"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 backdrop-blur-md cursor-pointer"
          >
            <X size={20} />
          </button>

          {isRecording ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 text-xs font-extrabold tabular-nums shadow">
              <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
              {recordElapsedSec.toFixed(1)}s / {durationCap}s
            </span>
          ) : (
            <div className="flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 backdrop-blur-md">
              <span className="text-[11px] font-bold uppercase tracking-wider text-white/90">
                {PHOTO_FILTER_PRESETS.find((p) => p.id === filterId)?.name || 'Normal'}
              </span>
            </div>
          )}

          <button
            type="button"
            disabled={isRecording}
            onClick={() => setFacingMode((f) => (f === 'user' ? 'environment' : 'user'))}
            aria-label="Flip camera"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 backdrop-blur-md disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw size={18} />
          </button>
        </header>

        {/* Right Side Creative Rail */}
        <div className="absolute right-3 top-20 z-30 flex flex-col items-center gap-2.5">
          {torchSupported && (
            <button
              type="button"
              onClick={() => void handleToggleTorch()}
              aria-label="Toggle flash"
              className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                torchOn ? 'bg-amber-400 text-[#111118]' : 'bg-black/45 text-white'
              }`}
            >
              <Flashlight size={17} />
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              setTimerSec((t) => (t === 0 ? 3 : t === 3 ? 10 : 0))
            }
            aria-label="Cycle countdown timer"
            className={`relative flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
              timerSec > 0 ? 'bg-[#EC4899] text-white' : 'bg-black/45 text-white'
            }`}
          >
            <Timer size={17} />
            {timerSec > 0 && (
              <span className="absolute -bottom-1 rounded bg-white px-1 text-[8px] font-black text-[#111118]">
                {timerSec}s
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setGridOn((g) => !g)}
            aria-label="Toggle framing grid"
            className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
              gridOn ? 'bg-white text-[#111118]' : 'bg-black/45 text-white'
            }`}
          >
            <Grid3X3 size={17} />
          </button>
          {mode === 'video' && (
            <button
              type="button"
              disabled={isRecording}
              onClick={() => setMicEnabled((m) => !m)}
              aria-label={micEnabled ? 'Mute mic' : 'Unmute mic'}
              className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md disabled:opacity-40 cursor-pointer ${
                micEnabled ? 'bg-black/45 text-white' : 'bg-rose-600 text-white'
              }`}
            >
              {micEnabled ? <Mic size={17} /> : <MicOff size={17} />}
            </button>
          )}
        </div>

        {/* Camera Error Message */}
        {cameraError && (
          <div className="relative z-30 mx-5 my-auto rounded-2xl border border-rose-500/40 bg-black/75 p-4 text-center text-xs font-semibold text-rose-200">
            {cameraError}
          </div>
        )}

        {/* Bottom Studio Controls */}
        <div className="relative z-30 mt-auto pb-6 pb-safe space-y-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent pt-10 px-4">
          {/* Camera Zoom Selector (Middle Default = 1×) */}
          <div className="flex justify-center">
            <div className="inline-flex items-center gap-1 rounded-full bg-black/55 p-1 backdrop-blur-md">
              {CAMERA_ZOOM_PRESETS.map((preset) => {
                const active = Math.abs(zoom - preset.value) < 0.08;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    title={preset.title}
                    onClick={() => setZoom(preset.value)}
                    className={`min-h-[28px] rounded-full px-3 text-[11px] font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-[#111118]'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Speed & Duration Pills (Video mode) */}
          {mode === 'video' && !isRecording && (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 rounded-full bg-black/50 p-1 backdrop-blur-md">
                {SPEED_OPTIONS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setSpeed(sp)}
                    className={`min-h-[26px] rounded-full px-2.5 text-[10px] font-bold cursor-pointer ${
                      speed === sp ? 'bg-white text-[#111118]' : 'text-white/75'
                    }`}
                  >
                    {sp}×
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 rounded-full bg-black/50 p-1 backdrop-blur-md">
                {DURATION_CAPS.map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => setDurationCap(cap)}
                    className={`min-h-[26px] rounded-full px-2.5 text-[10px] font-bold cursor-pointer ${
                      durationCap === cap ? 'bg-[#EC4899] text-white' : 'text-white/75'
                    }`}
                  >
                    {cap}s
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Live Filter Carousel */}
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-0.5">
            {PHOTO_FILTER_PRESETS.map((preset) => {
              const active = filterId === preset.id;
              const thumbFilter =
                preset.id === 'normal'
                  ? undefined
                  : computeFilterValues({
                      presetId: preset.id,
                      intensity: 100,
                      adjustments: DEFAULT_ADJUSTMENTS,
                    }).cssFilter;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setFilterId(preset.id)}
                  className="flex shrink-0 flex-col items-center gap-1 cursor-pointer transition-transform active:scale-95"
                >
                  <span
                    style={{
                      background: active
                        ? 'linear-gradient(135deg, #EC4899, #F59E0B)'
                        : 'rgba(255,255,255,0.22)',
                    }}
                    className={`relative flex h-12 w-12 items-center justify-center rounded-full p-[2px] ${
                      active ? 'scale-105 shadow-[0_0_14px_rgba(236,72,153,0.5)]' : ''
                    }`}
                  >
                    <span className="relative h-full w-full overflow-hidden rounded-full bg-black">
                      <img
                        src={DEFAULT_FILTER_SAMPLE_SRC}
                        alt={preset.name}
                        referrerPolicy="no-referrer"
                        style={{ filter: thumbFilter }}
                        className="h-full w-full object-cover object-[50%_28%]"
                      />
                      {preset.overlay && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0"
                          style={{
                            background: preset.overlay.color,
                            mixBlendMode: preset.overlay.blendMode as React.CSSProperties['mixBlendMode'],
                            opacity: preset.overlay.opacity,
                          }}
                        />
                      )}
                      {preset.vignette && preset.vignette > 0.05 && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0"
                          style={{
                            background: `radial-gradient(circle, transparent 40%, rgba(0,0,0,${preset.vignette}) 100%)`,
                          }}
                        />
                      )}
                    </span>
                  </span>
                  <span
                    className={`text-[9.5px] font-bold ${
                      active ? 'text-[#EC4899]' : 'text-white/75'
                    }`}
                  >
                    {preset.name}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Shutter + Progress Ring */}
          <div className="flex flex-col items-center gap-3">
            <div className="relative flex h-[84px] w-[84px] items-center justify-center">
              {mode === 'video' && (
                <svg className="absolute inset-0 -rotate-90" width="84" height="84">
                  <circle
                    cx="42"
                    cy="42"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.3)"
                    strokeWidth="4"
                  />
                  <circle
                    cx="42"
                    cy="42"
                    r={ringRadius}
                    fill="none"
                    stroke="#EC4899"
                    strokeWidth="4"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={ringOffset}
                    strokeLinecap="round"
                  />
                </svg>
              )}

              <button
                type="button"
                disabled={Boolean(cameraError) || capturing}
                onClick={handleShutterPress}
                aria-label={
                  isRecording
                    ? 'Stop recording'
                    : mode === 'photo'
                    ? 'Take photo'
                    : 'Start recording'
                }
                className={`relative flex h-16 w-16 items-center justify-center rounded-full border-4 border-white transition-all active:scale-90 disabled:opacity-40 cursor-pointer ${
                  mode === 'video'
                    ? isRecording
                      ? 'bg-rose-600'
                      : 'bg-gradient-to-tr from-[#F43F5E] to-[#EC4899]'
                    : 'bg-white'
                }`}
              >
                {isRecording ? (
                  <Square size={22} className="fill-white text-white rounded-sm" />
                ) : mode === 'video' ? (
                  <Video size={22} className="text-white" />
                ) : (
                  <Camera size={22} className="text-[#111118]" />
                )}
              </button>
            </div>

            {/* Mode Switcher */}
            {allowModeSwitch && !isRecording && (
              <div className="flex items-center gap-6 text-xs font-extrabold uppercase tracking-wider">
                <button
                  type="button"
                  onClick={() => setMode('photo')}
                  className={`cursor-pointer ${
                    mode === 'photo' ? 'text-white' : 'text-white/45'
                  }`}
                >
                  Photo
                </button>
                <button
                  type="button"
                  onClick={() => setMode('video')}
                  className={`cursor-pointer ${
                    mode === 'video' ? 'text-[#EC4899]' : 'text-white/45'
                  }`}
                >
                  Video
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
