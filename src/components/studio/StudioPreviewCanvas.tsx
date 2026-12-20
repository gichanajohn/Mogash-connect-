import { Film, Plus } from 'lucide-react';
import {
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { FilterOverlayLayer } from '../media/FilterStrip';
import {
  computeFilterValues,
  isFilterActive,
  type ActiveFilterState,
} from '../../lib/filters';
import {
  STUDIO_ASPECT_RATIOS,
  findActiveClipAtTime,
  type StudioAspectRatio,
  type StudioBgStyle,
  type StudioClip,
  type StudioDuetLayout,
  type StudioEffect,
  type StudioPipLayer,
  type StudioStickerLayer,
  type StudioTextLayer,
  type TimelineClipOffset,
} from '../../lib/studio';

interface StudioPreviewCanvasProps {
  offsets: TimelineClipOffset[];
  currentTimeSec: number;
  isPlaying: boolean;
  muted: boolean;
  originalVolume: number;
  filter: ActiveFilterState;
  aspectRatio: StudioAspectRatio;
  bgStyle: StudioBgStyle;
  effect: StudioEffect;
  textLayers: StudioTextLayer[];
  stickerLayers: StudioStickerLayer[];
  pipLayers: StudioPipLayer[];
  selectedTextId: string | null;
  selectedStickerId: string | null;
  selectedPipId: string | null;
  remixClip?: StudioClip | null;
  duetLayout: StudioDuetLayout;
  addYoursPrompt?: string;
  onSelectText: (id: string | null) => void;
  onSelectSticker: (id: string | null) => void;
  onSelectPip: (id: string | null) => void;
  onMoveText: (id: string, x: number, y: number) => void;
  onMoveSticker: (id: string, x: number, y: number) => void;
  onMovePip: (id: string, x: number, y: number) => void;
  onAddMediaClick: () => void;
}

function getTextLayerStyle(layer: StudioTextLayer): React.CSSProperties {
  const base: React.CSSProperties = {
    fontSize: `${layer.fontSize}px`,
    lineHeight: 1.2,
    color: layer.style === 'karaoke' ? '#FFFFFF' : layer.color,
    fontWeight: layer.style === 'headline' || layer.style === 'karaoke' ? 800 : 700,
  };

  if (layer.style === 'boxed') {
    base.background = 'rgba(15, 15, 22, 0.82)';
    base.padding = '6px 14px';
    base.borderRadius = '10px';
  } else if (layer.style === 'karaoke') {
    base.background = 'rgba(236, 72, 153, 0.92)';
    base.padding = '6px 14px';
    base.borderRadius = '10px';
  } else if (layer.style === 'neon') {
    const glow = layer.color === '#FFFFFF' ? '#EC4899' : layer.color;
    base.textShadow = `0 0 10px ${glow}, 0 0 22px ${glow}`;
  } else if (layer.style === 'outline' || layer.style === 'headline') {
    base.WebkitTextStroke = '1.5px rgba(0,0,0,0.9)';
    base.paintOrder = 'stroke fill';
    base.textShadow = '0 2px 10px rgba(0,0,0,0.65)';
  } else {
    base.textShadow = '0 2px 10px rgba(0,0,0,0.75)';
  }

  return base;
}

function getTextMotionStyle(layer: StudioTextLayer, currentTimeSec: number): React.CSSProperties {
  const age = Math.max(0, currentTimeSec - layer.startSec);
  const remaining = Math.max(0, layer.endSec - currentTimeSec);

  if (layer.motion === 'pop') {
    const t = Math.min(1, age / 0.18);
    const scale = t < 0.7 ? 0.65 + (t / 0.7) * 0.45 : 1.1 - ((t - 0.7) / 0.3) * 0.1;
    return { transform: `translate(-50%, -50%) scale(${scale.toFixed(3)})`, opacity: Math.min(1, age / 0.08) };
  }
  if (layer.motion === 'slide') {
    const t = Math.min(1, age / 0.24);
    const ease = 1 - Math.pow(1 - t, 3);
    const ty = (1 - ease) * 28;
    return { transform: `translate(-50%, calc(-50% + ${ty.toFixed(1)}px))`, opacity: ease };
  }
  if (layer.motion === 'fade') {
    const op = Math.min(1, age / 0.25, remaining < 0.2 ? remaining / 0.2 : 1);
    return { transform: 'translate(-50%, -50%)', opacity: op };
  }
  if (layer.motion === 'pulse') {
    const scale = 1 + Math.sin(age * 6) * 0.04;
    return { transform: `translate(-50%, -50%) scale(${scale.toFixed(3)})` };
  }
  return { transform: 'translate(-50%, -50%)' };
}

function getClipMotionTransform(
  clip: StudioClip,
  localTimeSec: number,
  durationSec: number
): string {
  const progress = Math.max(0, Math.min(1, durationSec > 0 ? localTimeSec / durationSec : 0));
  const parts: string[] = [];

  if (clip.motion === 'zoom-in') {
    parts.push(`scale(${(1 + progress * 0.16).toFixed(3)})`);
  } else if (clip.motion === 'zoom-out') {
    parts.push(`scale(${(1.16 - progress * 0.16).toFixed(3)})`);
  } else if (clip.motion === 'pan-left') {
    parts.push(`scale(1.14) translateX(${(4 - progress * 8).toFixed(2)}%)`);
  } else if (clip.motion === 'pan-right') {
    parts.push(`scale(1.14) translateX(${(-4 + progress * 8).toFixed(2)}%)`);
  }

  if (clip.rotation) {
    parts.push(`rotate(${clip.rotation}deg)`);
  }
  if (clip.flipX) {
    parts.push('scaleX(-1)');
  }

  return parts.join(' ');
}

function getBgClass(bgStyle: StudioBgStyle): string {
  if (bgStyle === 'dark-grad') return 'bg-gradient-to-br from-[#1A1632] via-[#0B0B14] to-[#050508]';
  if (bgStyle === 'pink-grad') return 'bg-gradient-to-br from-[#3B0F28] via-[#1B102E] to-[#09090D]';
  return 'bg-[#050508]';
}

export function StudioPreviewCanvas({
  offsets,
  currentTimeSec,
  isPlaying,
  muted,
  originalVolume,
  filter,
  aspectRatio,
  bgStyle,
  effect,
  textLayers,
  stickerLayers,
  pipLayers,
  selectedTextId,
  selectedStickerId,
  selectedPipId,
  remixClip,
  duetLayout,
  addYoursPrompt,
  onSelectText,
  onSelectSticker,
  onSelectPip,
  onMoveText,
  onMoveSticker,
  onMovePip,
  onAddMediaClick,
}: StudioPreviewCanvasProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const remixVideoRef = useRef<HTMLVideoElement | null>(null);
  const dragRef = useRef<{ type: 'text' | 'sticker' | 'pip'; id: string } | null>(null);

  const active = findActiveClipAtTime(offsets, currentTimeSec);
  const activeClip = active?.item.clip ?? null;
  const activeDurationSec = active?.item.durationSec ?? 1;
  const localTimeSec = active?.localTimeSec ?? 0;
  const sourceTimeSec = active?.sourceTimeSec ?? 0;

  const filterActive = isFilterActive(filter);
  const computedFilter = filterActive ? computeFilterValues(filter) : null;

  const ratioMeta =
    STUDIO_ASPECT_RATIOS.find((r) => r.id === aspectRatio) ?? STUDIO_ASPECT_RATIOS[0];

  // Sync active clip video element
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !activeClip || activeClip.kind !== 'video') return;
    v.muted = muted;
    v.volume = Math.max(0, Math.min(1, originalVolume * activeClip.volume));
    v.playbackRate = Math.max(0.5, Math.min(2, activeClip.speed || 1));

    if (Math.abs(v.currentTime - sourceTimeSec) > 0.35) {
      try {
        v.currentTime = sourceTimeSec;
      } catch {
        // ignore seek before ready
      }
    }

    if (isPlaying) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [activeClip, isPlaying, muted, originalVolume, sourceTimeSec]);

  // Sync remix video when in Duet mode
  useEffect(() => {
    const rv = remixVideoRef.current;
    if (!rv || !remixClip || duetLayout === 'none') return;
    rv.muted = muted || originalVolume <= 0.05;
    rv.volume = Math.max(0, Math.min(1, originalVolume * 0.8));
    if (Math.abs(rv.currentTime - currentTimeSec) > 0.45 && Number.isFinite(rv.duration) && rv.duration > 0) {
      try {
        rv.currentTime = currentTimeSec % rv.duration;
      } catch {
        // ignore
      }
    }
    if (isPlaying) {
      rv.play().catch(() => {});
    } else {
      rv.pause();
    }
  }, [currentTimeSec, duetLayout, isPlaying, muted, originalVolume, remixClip]);

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(8, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100));
    if (dragRef.current.type === 'text') {
      onMoveText(dragRef.current.id, x, y);
    } else if (dragRef.current.type === 'sticker') {
      onMoveSticker(dragRef.current.id, x, y);
    } else {
      onMovePip(dragRef.current.id, x, y);
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  // Visual transition style during first 0.35s of clip
  let clipVisualStyle: React.CSSProperties = {};
  let showFlash = false;
  let flashOpacity = 0;

  if (activeClip) {
    const transDur = 0.35;
    const t = activeClip.transitionIn === 'none' ? 1 : Math.min(1, localTimeSec / transDur);
    if (activeClip.transitionIn === 'fade') {
      clipVisualStyle = { opacity: t };
    } else if (activeClip.transitionIn === 'slide') {
      clipVisualStyle = {
        transform: `translateX(${((1 - t) * 24).toFixed(1)}%)`,
        opacity: Math.max(0.3, t),
      };
    } else if (activeClip.transitionIn === 'zoom') {
      clipVisualStyle = { transform: `scale(${(1.16 - t * 0.16).toFixed(3)})` };
    } else if (activeClip.transitionIn === 'flash' && localTimeSec < 0.22) {
      showFlash = true;
      flashOpacity = (1 - localTimeSec / 0.22) * 0.85;
    }
  }

  // Combine filter CSS with effect CSS
  let extraFilterCss = '';
  let shakeStyle: React.CSSProperties | undefined;
  if (effect === 'bw-pulse') {
    const pulse = 0.55 + Math.sin(currentTimeSec * 4) * 0.45;
    extraFilterCss = `grayscale(${(pulse * 0.95).toFixed(2)}) contrast(1.18)`;
  } else if (effect === 'glow') {
    extraFilterCss = 'brightness(1.08) saturate(1.16)';
  } else if (effect === 'shake' && isPlaying) {
    const sx = Math.sin(currentTimeSec * 42) * 3.5;
    const sy = Math.cos(currentTimeSec * 37) * 2.5;
    shakeStyle = { transform: `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(1.03)` };
  }

  const combinedFilter = [computedFilter?.cssFilter, extraFilterCss]
    .filter(Boolean)
    .join(' ') || undefined;

  const mediaMotionTransform = activeClip
    ? getClipMotionTransform(activeClip, localTimeSec, activeDurationSec)
    : undefined;

  const visibleTexts = textLayers.filter(
    (t) => currentTimeSec >= t.startSec && currentTimeSec <= t.endSec
  );
  const visibleStickers = stickerLayers.filter(
    (s) => currentTimeSec >= s.startSec && currentTimeSec <= s.endSec
  );
  const visiblePips = pipLayers.filter(
    (p) => currentTimeSec >= p.startSec && currentTimeSec <= p.endSec
  );

  const isDuet = Boolean(remixClip && duetLayout !== 'none');
  const stageSizeClass =
    aspectRatio === '16:9'
      ? 'w-full max-w-[540px] max-h-[50dvh]'
      : 'h-full max-h-[50dvh] sm:max-h-[60dvh] w-auto max-w-full';

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onClick={() => {
        onSelectText(null);
        onSelectSticker(null);
        onSelectPip(null);
      }}
      className={`relative ${ratioMeta.cssClass} ${stageSizeClass} overflow-hidden rounded-2xl border border-white/10 ${getBgClass(bgStyle)} shadow-2xl select-none touch-none`}
    >
      {/* Blurred Ambient Backdrop for Soft Blur background style */}
      {bgStyle === 'blur' && activeClip && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <img
            src={activeClip.thumbnailUrl || activeClip.url}
            alt=""
            aria-hidden="true"
            className="h-full w-full scale-110 object-cover blur-2xl opacity-50"
          />
        </div>
      )}

      {!activeClip ? (
        <button
          type="button"
          onClick={onAddMediaClick}
          className="relative z-10 flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center text-white/75 hover:bg-white/[0.03] transition-colors cursor-pointer"
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/8 text-[#EC4899]">
            <Film size={26} />
          </span>
          <div className="space-y-1">
            <p className="text-sm font-bold text-white">Add clips to start editing</p>
            <p className="text-xs text-white/50">
              Select videos or photos to stack, trim, and mix with music
            </p>
          </div>
          <span className="mt-1 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#EC4899] px-4 text-xs font-bold text-white">
            <Plus size={15} />
            <span>Add Clips</span>
          </span>
        </button>
      ) : (
        <div
          className={`relative z-10 h-full w-full ${
            isDuet
              ? duetLayout === 'side-by-side'
                ? 'grid grid-cols-2'
                : 'grid grid-rows-2'
              : ''
          }`}
          style={shakeStyle}
        >
          {/* Main Creator Clip */}
          <div
            className="relative h-full w-full overflow-hidden"
            style={{
              ...clipVisualStyle,
              filter: combinedFilter,
            }}
          >
            {activeClip.kind === 'video' ? (
              <video
                key={activeClip.id}
                ref={videoRef}
                src={activeClip.url}
                poster={activeClip.thumbnailUrl}
                playsInline
                preload="auto"
                style={{ transform: mediaMotionTransform }}
                className={`h-full w-full pointer-events-none transition-transform duration-75 ${
                  bgStyle === 'blur' ? 'object-contain' : 'object-cover'
                }`}
              />
            ) : (
              <img
                key={activeClip.id}
                src={activeClip.url}
                alt={activeClip.name}
                referrerPolicy="no-referrer"
                draggable={false}
                style={{ transform: mediaMotionTransform }}
                className={`h-full w-full pointer-events-none transition-transform duration-75 ${
                  bgStyle === 'blur' ? 'object-contain' : 'object-cover'
                }`}
              />
            )}
          </div>

          {/* Optional Duet / Remix Video Panel */}
          {isDuet && remixClip && (
            <div className="relative h-full w-full overflow-hidden border-white/15 bg-black">
              {remixClip.kind === 'video' ? (
                <video
                  ref={remixVideoRef}
                  src={remixClip.url}
                  poster={remixClip.thumbnailUrl}
                  playsInline
                  loop
                  preload="auto"
                  className="h-full w-full object-cover pointer-events-none"
                />
              ) : (
                <img
                  src={remixClip.url}
                  alt="Remix source"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover pointer-events-none"
                />
              )}
              <span className="pointer-events-none absolute bottom-2 right-2 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white/85">
                Duet
              </span>
            </div>
          )}

          {/* Filter Overlay Layer */}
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

          {/* Visual FX Overlays */}
          {effect === 'vhs' && (
            <div
              className="pointer-events-none absolute inset-0 z-10 opacity-45"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(0deg, rgba(255,255,255,0.08) 0px, rgba(255,255,255,0.08) 1px, transparent 1px, transparent 4px)',
              }}
            >
              <span className="absolute top-2.5 left-3 font-mono text-[10px] font-bold tracking-widest text-white/80 drop-shadow">
                REC ● PLAY
              </span>
            </div>
          )}

          {effect === 'rgb' && (
            <div
              className="pointer-events-none absolute inset-0 z-10 mix-blend-screen opacity-55"
              style={{
                boxShadow: 'inset 6px 0 0 rgba(255,0,90,0.45), inset -6px 0 0 rgba(0,235,255,0.45)',
              }}
            />
          )}

          {effect === 'glow' && (
            <div
              className="pointer-events-none absolute inset-0 z-10"
              style={{
                background:
                  'radial-gradient(circle at 50% 45%, rgba(255,255,255,0.18) 0%, rgba(236,72,153,0.14) 55%, transparent 100%)',
                mixBlendMode: 'screen',
              }}
            />
          )}

          {effect === 'cinema' && (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between">
              <div className="h-[11%] w-full bg-black" />
              <div className="h-[11%] w-full bg-black" />
            </div>
          )}

          {/* Flash Transition */}
          {showFlash && (
            <div
              className="pointer-events-none absolute inset-0 z-20 bg-white"
              style={{ opacity: flashOpacity }}
            />
          )}
        </div>
      )}

      {/* Draggable Picture-in-Picture (PiP) Overlay Layers */}
      {visiblePips.map((pip) => {
        const selected = selectedPipId === pip.id;
        return (
          <div
            key={pip.id}
            onPointerDown={(e) => {
              e.stopPropagation();
              onSelectPip(pip.id);
              onSelectText(null);
              onSelectSticker(null);
              dragRef.current = { type: 'pip', id: pip.id };
              (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
            }}
            onClick={(e) => e.stopPropagation()}
            style={{
              left: `${pip.x}%`,
              top: `${pip.y}%`,
              width: `${pip.sizePct}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className={`absolute z-20 aspect-[4/5] overflow-hidden bg-black shadow-2xl cursor-grab active:cursor-grabbing ${
              pip.rounded ? 'rounded-2xl' : 'rounded-sm'
            } ${
              selected
                ? 'ring-2 ring-[#EC4899]'
                : 'ring-1 ring-white/30'
            }`}
          >
            {pip.kind === 'video' ? (
              <video
                src={pip.url}
                autoPlay={isPlaying}
                muted
                loop
                playsInline
                className="h-full w-full object-cover pointer-events-none"
              />
            ) : (
              <img
                src={pip.url}
                alt={pip.name}
                draggable={false}
                className="h-full w-full object-cover pointer-events-none"
              />
            )}
          </div>
        );
      })}

      {/* Optional Add Yours Prompt Tag */}
      {addYoursPrompt && (
        <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex justify-start">
          <div className="rounded-lg bg-black/60 backdrop-blur-sm px-2.5 py-1 text-[10.5px] font-semibold text-white/95 border border-white/15 truncate max-w-[85%]">
            Add Yours · {addYoursPrompt}
          </div>
        </div>
      )}

      {/* Sticker Overlays */}
      {visibleStickers.map((sticker) => {
        const selected = selectedStickerId === sticker.id;
        return (
          <div
            key={sticker.id}
            onPointerDown={(e) => {
              e.stopPropagation();
              onSelectSticker(sticker.id);
              onSelectText(null);
              onSelectPip(null);
              dragRef.current = { type: 'sticker', id: sticker.id };
              (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
            }}
            onClick={(e) => e.stopPropagation()}
            style={{
              left: `${sticker.x}%`,
              top: `${sticker.y}%`,
              fontSize: `${sticker.size}px`,
              transform: 'translate(-50%, -50%)',
            }}
            className={`absolute z-25 cursor-grab active:cursor-grabbing leading-none ${
              selected ? 'ring-2 ring-[#EC4899] rounded-lg p-1' : ''
            }`}
          >
            {sticker.emoji}
          </div>
        );
      })}

      {/* Text & Caption Overlays */}
      {visibleTexts.map((layer) => {
        const selected = selectedTextId === layer.id;
        return (
          <div
            key={layer.id}
            onPointerDown={(e) => {
              e.stopPropagation();
              onSelectText(layer.id);
              onSelectSticker(null);
              onSelectPip(null);
              dragRef.current = { type: 'text', id: layer.id };
              (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
            }}
            onClick={(e) => e.stopPropagation()}
            style={{
              left: `${layer.x}%`,
              top: `${layer.y}%`,
              ...getTextMotionStyle(layer, currentTimeSec),
              ...getTextLayerStyle(layer),
            }}
            className={`absolute z-30 max-w-[86%] text-center whitespace-pre-wrap break-words cursor-grab active:cursor-grabbing ${
              selected ? 'outline-2 outline-dashed outline-[#EC4899] outline-offset-4 rounded-md' : ''
            }`}
          >
            {layer.text}
          </div>
        );
      })}
    </div>
  );
}
