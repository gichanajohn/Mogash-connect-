import { Check, Loader2, MicOff, Plus, UserPlus, VideoOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CAMERA_ZOOM_DEFAULT,
  computeSmartMediaFit,
} from '../../lib/cameraFraming';
import { computeFilterValues, DEFAULT_ADJUSTMENTS } from '../../lib/filters';
import { computeLiveBeautyCss, type LiveBeautyState } from '../../lib/liveBeauty';
import { Avatar } from '../Avatar';
import { FilterOverlayLayer } from '../media/FilterStrip';

/**
 * Mount once at the root of the Live screen so CSS `filter: url(#...)`
 * applies real-time 8K/4K edge micro-sharpening cleanly across any tile.
 */
export function LiveHdFilterDefs() {
  return (
    <svg
      aria-hidden="true"
      width="0"
      height="0"
      className="pointer-events-none absolute h-0 w-0 overflow-hidden"
    >
      <defs>
        <filter id="live-hd-4k-crisp" colorInterpolationFilters="sRGB">
          <feConvolveMatrix
            order="3"
            preserveAlpha="true"
            kernelMatrix="0 -0.18 0 -0.18 1.72 -0.18 0 -0.18 0"
          />
        </filter>
        <filter id="live-hd-8k-crisp" colorInterpolationFilters="sRGB">
          <feConvolveMatrix
            order="3"
            preserveAlpha="true"
            kernelMatrix="0 -0.32 0 -0.32 2.28 -0.32 0 -0.32 0"
          />
        </filter>
      </defs>
    </svg>
  );
}

interface LiveVideoTileProps {
  stream: MediaStream | null;
  displayName: string;
  avatarUrl: string | null;
  userId?: string;
  label?: string;
  isHost?: boolean;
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
  showFollowPlus?: boolean;
  isFollowed?: boolean;
  followBusy?: boolean;
  onQuickFollow?: (userId: string) => void;
}

export function LiveVideoTile({
  stream,
  displayName,
  avatarUrl,
  userId,
  label,
  isHost = false,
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
  showFollowPlus = false,
  isFollowed = false,
  followBusy = false,
  onQuickFollow,
}: LiveVideoTileProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ambientVideoRef = useRef<HTMLVideoElement | null>(null);
  const [videoSize, setVideoSize] = useState({ w: 0, h: 0 });
  const [boxSize, setBoxSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    let cleanupUnlock: (() => void) | null = null;
    const el = videoRef.current;
    if (el) {
      if (el.srcObject !== stream) el.srcObject = stream;
      if (stream) {
        el.play().catch(() => {
          // If browser autoplay policy blocks unmuted audio on direct room load,
          // start muted immediately so live video is always visible, then unmute on tap
          if (!el.muted) {
            el.muted = true;
            void el.play().catch(() => {});
            const unlockAudio = () => {
              if (!isLocal && !mutedAudio && videoRef.current) {
                videoRef.current.muted = false;
                void videoRef.current.play().catch(() => {});
              }
              window.removeEventListener('pointerdown', unlockAudio);
              window.removeEventListener('keydown', unlockAudio);
              cleanupUnlock = null;
            };
            window.addEventListener('pointerdown', unlockAudio, { once: true });
            window.addEventListener('keydown', unlockAudio, { once: true });
            cleanupUnlock = () => {
              window.removeEventListener('pointerdown', unlockAudio);
              window.removeEventListener('keydown', unlockAudio);
            };
          }
        });
      }
    }
    const amb = ambientVideoRef.current;
    if (amb) {
      if (amb.srcObject !== stream) amb.srcObject = stream;
      if (stream) Promise.resolve(amb.play()).catch(() => {});
    }
    if (!stream) {
      setVideoSize({ w: 0, h: 0 });
    }
    return () => {
      cleanupUnlock?.();
    };
  }, [isLocal, mutedAudio, stream]);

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

  const hdClarityScore = Math.max(
    computedFilter?.hdClarity ?? 0,
    computedBeauty.clarityLevel
  );
  const sharpenUrl =
    hdClarityScore >= 72
      ? 'url(#live-hd-8k-crisp)'
      : hdClarityScore >= 35
      ? 'url(#live-hd-4k-crisp)'
      : '';

  const combinedFilter =
    [
      computedFilter?.cssFilter && computedFilter.cssFilter !== 'none'
        ? computedFilter.cssFilter
        : '',
      computedBeauty.filterParts,
      sharpenUrl,
    ]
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

  const canFollowHere = Boolean(showFollowPlus && userId && onQuickFollow && !isLocal);

  return (
    <div
      ref={containerRef}
      data-live-slot="true"
      data-live-host={isHost ? 'true' : 'false'}
      data-live-mirrored={mirrored ? 'true' : 'false'}
      data-live-rounded={roundedClass ? 'true' : 'false'}
      data-live-name={label || displayName}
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
          filter: `${
            [
              computedFilter?.cssFilter && computedFilter.cssFilter !== 'none'
                ? computedFilter.cssFilter
                : '',
              computedBeauty.filterParts,
            ]
              .filter(Boolean)
              .join(' ')
          } blur(26px) brightness(0.62)`,
          transform: mirrored ? 'scaleX(-1) scale(1.16)' : 'scale(1.16)',
        }}
        className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
          hasLiveVideoTrack && smartFit.useAmbientBackdrop ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <video
        ref={videoRef}
        data-live-main="true"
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
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-[#1E1433] via-[#12121D] to-[#0B0B12] text-white px-2 text-center">
          <div className="relative">
            <Avatar src={avatarUrl} name={displayName} size={compact ? 'sm' : 'lg'} ring />
            {connecting && (
              <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/75">
                <Loader2 size={11} className="animate-spin text-[#EC4899]" />
              </span>
            )}
          </div>
          {!compact && <p className="text-sm font-bold">{displayName}</p>}
          <p className="inline-flex items-center gap-1 text-[10px] text-white/65">
            {connecting ? (
              <span>{compact ? 'Joining...' : 'Connecting live video...'}</span>
            ) : (
              <>
                <VideoOff size={11} />
                <span>{compact ? 'Cam off' : 'Camera off'}</span>
              </>
            )}
          </p>
        </div>
      )}

      {/* Compact Participant Badge + TikTok Direct '+' Follow Button */}
      {(label || micOff || canFollowHere) && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute left-1.5 bottom-1.5 z-20 inline-flex max-w-[calc(100%-12px)] items-center gap-1 rounded-full bg-black/68 py-0.5 pl-2 pr-1 text-[10px] font-bold text-white backdrop-blur-md shadow"
        >
          {label && (
            <span className={`${compact ? 'max-w-[78px]' : 'max-w-[120px]'} truncate`}>
              {label}
            </span>
          )}
          {micOff && <MicOff size={10} className="shrink-0 text-rose-400" />}
          {canFollowHere && (
            <button
              type="button"
              disabled={followBusy || isFollowed}
              onClick={(e) => {
                e.stopPropagation();
                if (userId && onQuickFollow && !isFollowed) {
                  onQuickFollow(userId);
                }
              }}
              aria-label={isFollowed ? `Following ${displayName}` : `Follow ${displayName}`}
              title={isFollowed ? 'Following' : `Follow ${displayName}`}
              className={`ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-all cursor-pointer ${
                isFollowed
                  ? 'bg-emerald-500 text-white'
                  : 'bg-gradient-to-tr from-[#FE2C55] to-[#EC4899] text-white hover:scale-110 active:scale-95 shadow-[0_0_8px_rgba(254,44,85,0.65)]'
              }`}
            >
              {followBusy ? (
                <Loader2 size={10} className="animate-spin" />
              ) : isFollowed ? (
                <Check size={11} strokeWidth={3} />
              ) : (
                <Plus size={12} strokeWidth={3} />
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface LiveEmptyGuestSlotProps {
  seatNumber: number;
  isHost: boolean;
  requested?: boolean;
  onAction: () => void;
  roundedClass?: string;
}

export function LiveEmptyGuestSlot({
  seatNumber,
  isHost,
  requested = false,
  onAction,
  roundedClass = 'rounded-2xl',
}: LiveEmptyGuestSlotProps) {
  return (
    <button
      type="button"
      data-live-slot="true"
      data-live-empty="true"
      data-live-rounded={roundedClass ? 'true' : 'false'}
      data-live-name={`Seat ${seatNumber}`}
      onClick={(e) => {
        e.stopPropagation();
        onAction();
      }}
      className={`group flex h-full w-full flex-col items-center justify-center gap-1 border border-dashed border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-white/70 transition-colors cursor-pointer ${roundedClass}`}
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 group-hover:bg-[#EC4899] group-hover:text-white transition-colors">
        <UserPlus size={14} />
      </span>
      <span className="text-[10px] font-bold tracking-tight">
        {isHost ? `Invite #${seatNumber}` : requested ? 'Requested' : `Join #${seatNumber}`}
      </span>
    </button>
  );
}
