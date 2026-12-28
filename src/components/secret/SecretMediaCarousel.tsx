import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Maximize2,
  Music2,
  PictureInPicture2,
} from 'lucide-react';
import { useState } from 'react';
import type { SecretMediaAttachment } from '../../lib/secretRoomMedia';
import type { InRoomViewerPayload } from './InRoomMediaViewer';

interface SecretMediaCarouselProps {
  items: SecretMediaAttachment[];
  isSpoiler?: boolean;
  onOpenViewer: (payload: InRoomViewerPayload, queue?: InRoomViewerPayload[], queueIndex?: number) => void;
  onMinimizeToMini?: (payload: InRoomViewerPayload) => void;
}

export function SecretMediaCarousel({
  items,
  isSpoiler = false,
  onOpenViewer,
  onMinimizeToMini,
}: SecretMediaCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [revealed, setRevealed] = useState(!isSpoiler);

  if (items.length === 0) return null;

  const safeIndex = Math.min(activeIndex, items.length - 1);
  const current = items[safeIndex];

  const queue: InRoomViewerPayload[] = items.map((item) => ({
    kind: item.kind === 'video' ? 'video' : item.kind === 'audio' ? 'audio' : 'image',
    url: item.url,
    title: item.name,
  }));

  const currentPayload = queue[safeIndex];

  if (!revealed) {
    return (
      <div className="relative overflow-hidden rounded-2xl border border-black/10 dark:border-white/12 bg-[#141421] p-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/8 text-amber-300">
          <EyeOff size={22} />
        </div>
        <p className="text-sm font-semibold text-white">Sensitive / Discreet Media</p>
        <p className="mt-1 text-xs text-[#9E9EB6]">
          {items.length} {items.length === 1 ? 'item hidden' : 'items hidden'} behind blur
        </p>
        <button
          type="button"
          onClick={() => setRevealed(true)}
          className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-amber-500 px-5 text-xs font-bold text-[#0D0D14] hover:bg-amber-400 cursor-pointer"
        >
          <Eye size={14} />
          <span>Tap to reveal</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        onContextMenu={(e) => e.preventDefault()}
        className="relative overflow-hidden rounded-2xl border border-black/10 dark:border-white/12 bg-black select-none"
      >
        {current.kind === 'image' && (
          <button
            type="button"
            onClick={() => onOpenViewer(currentPayload, queue, safeIndex)}
            className="block w-full cursor-pointer"
          >
            <img
              src={current.url}
              alt={current.name || 'Secret room media'}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              draggable={false}
              onDragStart={(e) => e.preventDefault()}
              onContextMenu={(e) => e.preventDefault()}
              className="max-h-[440px] w-full object-contain bg-black select-none"
            />
          </button>
        )}

        {current.kind === 'video' && (
          <video
            src={current.url}
            controls
            controlsList="nodownload noremoteplayback"
            disableRemotePlayback
            playsInline
            preload="metadata"
            onContextMenu={(e) => e.preventDefault()}
            className="max-h-[440px] w-full bg-black"
          />
        )}

        {current.kind === 'audio' && (
          <div className="flex flex-col gap-2.5 bg-[#151523] p-4">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white">
              <div className="flex min-w-0 items-center gap-2">
                <Music2 size={16} className="text-amber-300 shrink-0" />
                <span className="truncate">{current.name || 'Voice / Audio Drop'}</span>
              </div>
              {onMinimizeToMini && (
                <button
                  type="button"
                  onClick={() => onMinimizeToMini(currentPayload)}
                  aria-label="Play audio in mini-player"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-amber-300 hover:bg-white/20 cursor-pointer"
                >
                  <PictureInPicture2 size={14} />
                </button>
              )}
            </div>
            <audio
              src={current.url}
              controls
              controlsList="nodownload noremoteplayback"
              preload="metadata"
              onContextMenu={(e) => e.preventDefault()}
              className="w-full h-9"
            />
          </div>
        )}

        {/* Top-left slide counter */}
        {items.length > 1 && (
          <div className="pointer-events-none absolute left-2.5 top-2.5 rounded-lg bg-black/70 px-2 py-1 text-[11px] font-bold text-white tabular-nums">
            {safeIndex + 1} / {items.length}
          </div>
        )}

        {/* Top-right action overlay */}
        <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5">
          {isSpoiler && (
            <button
              type="button"
              onClick={() => setRevealed(false)}
              aria-label="Hide media behind blur"
              className="flex h-8 items-center gap-1 rounded-lg bg-black/70 px-2.5 text-[11px] font-semibold text-white hover:bg-black/90 cursor-pointer"
            >
              <EyeOff size={12} />
              <span className="hidden sm:inline">Hide</span>
            </button>
          )}
          {onMinimizeToMini && (current.kind === 'video' || current.kind === 'image') && (
            <button
              type="button"
              onClick={() => onMinimizeToMini(currentPayload)}
              aria-label="Open in mini-player"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/70 text-amber-300 hover:bg-black/90 cursor-pointer"
            >
              <PictureInPicture2 size={13} />
            </button>
          )}
          {current.kind !== 'audio' && (
            <button
              type="button"
              onClick={() => onOpenViewer(currentPayload, queue, safeIndex)}
              aria-label="Open in theater viewer"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/70 text-white hover:bg-black/90 cursor-pointer"
            >
              <Maximize2 size={13} />
            </button>
          )}
        </div>

        {/* Prev / Next arrows for multi-media */}
        {items.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => setActiveIndex((i) => (i - 1 + items.length) % items.length)}
              aria-label="Previous attachment"
              className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black/90 cursor-pointer"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              onClick={() => setActiveIndex((i) => (i + 1) % items.length)}
              aria-label="Next attachment"
              className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black/90 cursor-pointer"
            >
              <ChevronRight size={18} />
            </button>
          </>
        )}
      </div>

      {/* Thumbnail strip when 3+ items */}
      {items.length >= 3 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {items.map((item, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={item.id || `${item.url}-${idx}`}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border-2 transition-opacity cursor-pointer ${
                  active ? 'border-amber-400 opacity-100' : 'border-transparent opacity-60 hover:opacity-90'
                }`}
              >
                {item.kind === 'image' ? (
                  <img
                    src={item.url}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : item.kind === 'video' ? (
                  <div className="flex h-full w-full items-center justify-center bg-[#181826] text-[10px] font-bold text-amber-300">
                    VID
                  </div>
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[#181826] text-amber-300">
                    <Music2 size={14} />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
