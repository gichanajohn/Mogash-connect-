import { Loader2, MicOff, VideoOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CAMERA_ZOOM_DEFAULT,
  computeSmartMediaFit,
} from '../../lib/cameraFraming';
import { computeFilterValues, DEFAULT_ADJUSTMENTS } from '../../lib/filters';
import { computeLiveBeautyCss, type LiveBeautyState } from '../../lib/liveBeauty';
import { Avatar } from '../Avatar';
import { FilterOverlayLayer } from '../media/FilterStrip';

interface LiveVideoTileProps {
  stream: MediaStream | null;
  displayName: string;
  avatarUrl: string | null;
  label?: string;
  isLocal?: boolean;
  mirrored?: boolean;
  mutedAudio?: boolean;
  camOff?: boolean;
  micOff?: boolean;
  filterId?: string;
  beauty?: LiveBeautyState | null;
  connecting?: boolean;
  compact?: boolean;
  roundedClass?: string;
}

export function LiveVideoTile({
  stream,
  displayName,
  avatarUrl,
  label,
  isLocal = false,
  mirrored = false,
  mutedAudio = false,
  camOff = false,
  micOff = false,
  filterId = 'normal',
  beauty = null,
  connecting = false,
  compact = false,
  roundedClass = '',
}: LiveVideoTileProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ambientVideoRef = useRef<HTMLVideoElement | null>(null);
  const [videoSize, setVideoSize] = useState({ w: 0, h: 0 });
  const [boxSize, setBoxSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = videoRef.current;
    if (el) {
      if (el.srcObject !== stream) el.srcObject = stream;
      if (stream) Promise.resolve(el.play()).catch(() => {});
    }
    const amb = ambientVideoRef.current;
    if (amb) {
      if (amb.srcObject !== stream) amb.srcObject = stream;
      if (stream) Promise.resolve(amb.play()).catch(() => {});
    }
    if (!stream) {
      setVideoSize({ w: 0, h: 0 });
    }
  }, [stream]);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBoxSize({ w: rect.width, h: rect.height });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const computedFilter = useMemo(() => {
    if (!filterId || filterId === 'normal') return null;
    return computeFilterValues({
      presetId: filterId,
      intensity: 100,
      adjustments: DEFAULT_ADJUSTMENTS,
    });
  }, [filterId]);

  const computedBeauty = useMemo(() => computeLiveBeautyCss(beauty), [beauty]);

  const combinedFilter = [computedFilter?.cssFilter, computedBeauty.filterParts]
    .filter(Boolean)
    .join(' ') || undefined;

  const hasLiveVideoTrack = Boolean(
    stream &&
      !camOff &&
      stream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled)
  );

  const smartFit = useMemo(
    () =>
      computeSmartMediaFit(
        videoSize.w,
        videoSize.h,
        boxSize.w,
        boxSize.h,
        beauty?.zoom ?? CAMERA_ZOOM_DEFAULT
      ),
    [beauty?.zoom, boxSize.h, boxSize.w, videoSize.h, videoSize.w]
  );

  const videoTransform = [
    mirrored ? 'scaleX(-1)' : '',
    Math.abs(smartFit.scale - 1) > 0.005 ? `scale(${smartFit.scale})` : '',
  ]
    .filter(Boolean)
    .join(' ') || undefined;

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden bg-[#101018] ${roundedClass}`}
    >
      {/* Ambient blurred fill when showing wide/middle uncropped sensor framing */}
      <video
        ref={ambientVideoRef}
        autoPlay
        playsInline
        muted
        aria-hidden="true"
        style={{
          filter: `${combinedFilter ? `${combinedFilter} ` : ''}blur(26px) brightness(0.62)`,
          transform: mirrored ? 'scaleX(-1) scale(1.16)' : 'scale(1.16)',
        }}
        className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
          hasLiveVideoTrack && smartFit.useAmbientBackdrop ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isLocal || mutedAudio}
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
          filter: combinedFilter,
          objectFit: smartFit.objectFit,
          objectPosition: smartFit.objectPosition,
          transform: videoTransform,
        }}
        className={`relative h-full w-full transition-[opacity,transform] duration-200 ${
          hasLiveVideoTrack ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Beauty Soft-Focus Radiance Layer */}
      {hasLiveVideoTrack && computedBeauty.softGlowOpacity > 0 && (
        <div
          aria-hidden="true"
          style={{
            opacity: computedBeauty.softGlowOpacity,
            background:
              'radial-gradient(ellipse at 50% 42%, rgba(255,248,244,0.65) 0%, rgba(255,228,236,0.22) 55%, transparent 100%)',
            mixBlendMode: 'soft-light',
          }}
          className="pointer-events-none absolute inset-0"
        />
      )}

      {/* Beauty Rosy Blush Wash */}
      {hasLiveVideoTrack && computedBeauty.rosyOpacity > 0 && (
        <div
          aria-hidden="true"
          style={{
            opacity: computedBeauty.rosyOpacity,
            background:
              'radial-gradient(circle at 35% 48%, rgba(251,113,133,0.45), transparent 45%), radial-gradient(circle at 65% 48%, rgba(251,113,133,0.45), transparent 45%)',
            mixBlendMode: 'screen',
          }}
          className="pointer-events-none absolute inset-0"
        />
      )}

      {/* Beauty Contour Vignette */}
      {hasLiveVideoTrack && computedBeauty.vignetteOpacity > 0 && (
        <div
          aria-hidden="true"
          style={{
            opacity: computedBeauty.vignetteOpacity,
            background:
              'radial-gradient(circle at 50% 45%, transparent 52%, rgba(10,8,16,0.68) 100%)',
          }}
          className="pointer-events-none absolute inset-0"
        />
      )}

      {/* Color Filter Overlay Layer */}
      {hasLiveVideoTrack && computedFilter && (
        <FilterOverlayLayer
          overlay={computedFilter.overlay}
          overlayOpacity={computedFilter.overlayOpacity}
          fade={computedFilter.fade}
          vignette={computedFilter.vignette}
          coolTintOpacity={computedFilter.coolTintOpacity}
          warmTintOpacity={computedFilter.warmTintOpacity}
        />
      )}

      {/* Virtual Ring-Light Glow Frame */}
      {hasLiveVideoTrack && computedBeauty.ringGlowCss !== 'none' && (
        <div
          aria-hidden="true"
          style={{
            boxShadow: computedBeauty.ringGlowCss,
            borderColor: computedBeauty.ringBorderColor,
          }}
          className={`pointer-events-none absolute inset-0 border-2 ${roundedClass}`}
        />
      )}

      {/* Fallback avatar when camera is off or stream is connecting */}
      {!hasLiveVideoTrack && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#1E1433] via-[#12121D] to-[#0B0B12] text-white px-2 text-center">
          <div className="relative">
            <Avatar src={avatarUrl} name={displayName} size={compact ? 'md' : 'lg'} ring />
            {connecting && (
              <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/75">
                <Loader2 size={13} className="animate-spin text-[#EC4899]" />
              </span>
            )}
          </div>
          {!compact && <p className="text-sm font-bold">{displayName}</p>}
          <p className="inline-flex items-center gap-1 text-[11px] text-white/65">
            {connecting ? (
              <span>{compact ? 'Connecting...' : 'Connecting live video...'}</span>
            ) : (
              <>
                <VideoOff size={12} />
                <span>{compact ? 'Off' : 'Camera off'}</span>
              </>
            )}
          </p>
        </div>
      )}

      {/* Optional compact corner name badge */}
      {(label || micOff) && (
        <div className="pointer-events-none absolute left-2 bottom-2 z-10 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
          {label && <span className="max-w-[120px] truncate">{label}</span>}
          {micOff && <MicOff size={11} className="text-rose-400" />}
        </div>
      )}
    </div>
  );
}
