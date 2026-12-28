import { Bookmark, Globe, Maximize2, Music2, PictureInPicture2, Play, Video } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  classifySecretLink,
  getPlatformLabel,
  type SecretLinkAttachment,
} from '../../lib/secretRoomMedia';
import type { InRoomViewerPayload } from './InRoomMediaViewer';

interface SecretLinkCardProps {
  link: SecretLinkAttachment;
  onOpenViewer: (payload: InRoomViewerPayload) => void;
  onMinimizeToMini?: (payload: InRoomViewerPayload) => void;
  isSaved?: boolean;
  onToggleSaveLink?: (link: SecretLinkAttachment) => void;
  compact?: boolean;
}

export function SecretLinkCard({
  link,
  onOpenViewer,
  onMinimizeToMini,
  isSaved = false,
  onToggleSaveLink,
  compact = false,
}: SecretLinkCardProps) {
  const [inlinePlaying, setInlinePlaying] = useState(false);

  const isInlineEmbed = Boolean(link.embedUrl);
  const isDirectVideo = link.platform === 'direct_video' && Boolean(link.directMediaUrl);
  const isDirectAudio = link.platform === 'direct_audio' && Boolean(link.directMediaUrl);
  const platformLabel = getPlatformLabel(link.platform);

  const embedHeightClass =
    link.platform === 'tiktok' || link.platform === 'instagram'
      ? 'h-[470px]'
      : link.platform === 'twitter' || link.platform === 'reddit'
        ? 'h-[400px]'
        : link.platform === 'spotify' ||
            link.platform === 'soundcloud' ||
            link.platform === 'audiomack' ||
            link.platform === 'apple_music'
          ? 'h-[190px]'
          : link.platform === 'gdrive'
            ? 'h-[360px]'
            : 'aspect-video';

  if (inlinePlaying && isInlineEmbed && link.embedUrl) {
    return (
      <div className="overflow-hidden rounded-2xl border border-white/12 bg-black">
        <div className="flex items-center justify-between gap-2 bg-[#161623] px-3 py-2 text-xs">
          <span className="truncate font-semibold text-white">
            {platformLabel} · {link.title}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            {onMinimizeToMini && (
              <button
                type="button"
                onClick={() => {
                  setInlinePlaying(false);
                  onMinimizeToMini({ kind: 'link', link });
                }}
                aria-label="Pop out to mini-player"
                title="Keep playing in Mini-Player"
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-amber-500/20 px-2 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/30 cursor-pointer"
              >
                <PictureInPicture2 size={12} />
                <span className="hidden sm:inline">Mini</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenViewer({ kind: 'link', link })}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-white/10 px-2.5 text-[11px] font-semibold text-white hover:bg-white/20 cursor-pointer"
            >
              <Maximize2 size={12} />
              <span>Theater</span>
            </button>
            <button
              type="button"
              onClick={() => setInlinePlaying(false)}
              className="min-h-[30px] rounded-lg px-2 text-[11px] font-semibold text-[#9898B0] hover:text-white cursor-pointer"
            >
              Collapse
            </button>
          </div>
        </div>
        <iframe
          src={link.embedUrl}
          title={link.title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
          allowFullScreen
          referrerPolicy="no-referrer"
          className={`w-full border-0 ${embedHeightClass}`}
        />
      </div>
    );
  }

  if (isDirectVideo && link.directMediaUrl) {
    return (
      <div
        onContextMenu={(e) => e.preventDefault()}
        className="overflow-hidden rounded-2xl border border-white/12 bg-black select-none"
      >
        <video
          src={link.directMediaUrl}
          controls
          controlsList="nodownload noremoteplayback"
          disableRemotePlayback
          playsInline
          preload="metadata"
          onContextMenu={(e) => e.preventDefault()}
          className={`w-full bg-black ${compact ? 'max-h-56' : 'max-h-96'}`}
        />
        <div className="flex items-center justify-between gap-2 bg-[#141420] px-3 py-2 text-xs">
          <span className="truncate text-[#C0C0D4]">{link.title}</span>
          <div className="flex shrink-0 items-center gap-1.5">
            {onMinimizeToMini && (
              <button
                type="button"
                onClick={() =>
                  onMinimizeToMini({
                    kind: 'video',
                    url: link.directMediaUrl!,
                    title: link.title,
                  })
                }
                aria-label="Play in mini-player"
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-amber-500/20 px-2 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/30 cursor-pointer"
              >
                <PictureInPicture2 size={12} />
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onOpenViewer({ kind: 'video', url: link.directMediaUrl!, title: link.title })
              }
              className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2.5 text-[11px] font-semibold text-white hover:bg-white/20 cursor-pointer"
            >
              <Maximize2 size={12} />
              <span>Expand</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isDirectAudio && link.directMediaUrl) {
    return (
      <div
        onContextMenu={(e) => e.preventDefault()}
        className="space-y-2 rounded-2xl border border-white/10 bg-[#171725] p-3 select-none"
      >
        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white">
          <div className="flex min-w-0 items-center gap-2">
            <Music2 size={15} className="text-amber-300 shrink-0" />
            <span className="truncate">{link.title}</span>
          </div>
          {onMinimizeToMini && (
            <button
              type="button"
              onClick={() =>
                onMinimizeToMini({
                  kind: 'audio',
                  url: link.directMediaUrl!,
                  title: link.title,
                })
              }
              aria-label="Play audio in mini-player"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/8 text-amber-300 hover:bg-white/16 cursor-pointer"
            >
              <PictureInPicture2 size={13} />
            </button>
          )}
        </div>
        <audio
          src={link.directMediaUrl}
          controls
          controlsList="nodownload noremoteplayback"
          preload="metadata"
          onContextMenu={(e) => e.preventDefault()}
          className="w-full h-9"
        />
      </div>
    );
  }

  if (link.platform === 'direct_image' && link.image) {
    return (
      <button
        type="button"
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => onOpenViewer({ kind: 'image', url: link.image!, title: link.title })}
        className="block w-full overflow-hidden rounded-2xl border border-white/10 bg-black cursor-pointer select-none"
      >
        <img
          src={link.image}
          alt={link.title}
          referrerPolicy="no-referrer"
          draggable={false}
          onDragStart={(e) => e.preventDefault()}
          onContextMenu={(e) => e.preventDefault()}
          className={`w-full object-cover ${compact ? 'max-h-52' : 'max-h-80'}`}
        />
      </button>
    );
  }

  const isMusicPlatform =
    link.platform === 'spotify' ||
    link.platform === 'soundcloud' ||
    link.platform === 'audiomack' ||
    link.platform === 'apple_music';

  return (
    <div className="overflow-hidden rounded-2xl border border-black/10 dark:border-white/12 bg-white/85 dark:bg-[#161624] transition-colors hover:border-amber-400/40">
      {link.image && !compact && (
        <div className="relative h-44 w-full overflow-hidden bg-black/40">
          <img
            src={link.image}
            alt={link.title}
            referrerPolicy="no-referrer"
            loading="lazy"
            className="h-full w-full object-cover"
          />
          {isInlineEmbed && (
            <button
              type="button"
              onClick={() => setInlinePlaying(true)}
              aria-label={`Play ${link.title} inside room`}
              className="absolute inset-0 flex items-center justify-center bg-black/35 hover:bg-black/25 transition-colors cursor-pointer"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-[#0D0D14] shadow-2xl">
                <Play size={22} className="ml-0.5 fill-current" />
              </span>
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5">
        <div className="min-w-[160px] flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6C6C84] dark:text-[#9898B0]">
            {isMusicPlatform ? (
              <Music2 size={13} className="text-amber-400 shrink-0" />
            ) : isInlineEmbed ? (
              <Video size={13} className="text-amber-400 shrink-0" />
            ) : (
              <Globe size={13} className="text-rose-400 shrink-0" />
            )}
            <span className="truncate">
              {platformLabel}
              {link.siteName && link.siteName.toLowerCase() !== platformLabel.toLowerCase()
                ? ` · ${link.siteName}`
                : ''}
            </span>
          </div>
          <p className="truncate text-sm font-semibold text-[#0D0D14] dark:text-white">
            {link.title}
          </p>
          {link.description && !compact && (
            <p className="line-clamp-2 text-xs text-[#4A4A5E] dark:text-[#B4B4C7]">
              {link.description}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onToggleSaveLink && (
            <button
              type="button"
              onClick={() => onToggleSaveLink(link)}
              aria-label={isSaved ? 'Remove saved link' : 'Save link to Quick Links'}
              title={isSaved ? 'Saved' : 'Save Quick Link'}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                isSaved
                  ? 'border-amber-400/50 bg-amber-500/20 text-amber-500 dark:text-amber-300'
                  : 'border-black/10 dark:border-white/12 bg-black/4 dark:bg-white/6 text-[#6C6C84] dark:text-[#A4A4BA] hover:text-amber-400'
              }`}
            >
              <Bookmark size={14} className={isSaved ? 'fill-current' : ''} />
            </button>
          )}
          {isInlineEmbed && onMinimizeToMini && (
            <button
              type="button"
              onClick={() => onMinimizeToMini({ kind: 'link', link })}
              aria-label="Play in mini-player"
              title="Open in floating Mini-Player"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/10 dark:border-white/12 bg-black/4 dark:bg-white/6 text-[#4A4A5E] dark:text-white/85 hover:text-amber-400 cursor-pointer"
            >
              <PictureInPicture2 size={14} />
            </button>
          )}
          {isInlineEmbed && (
            <button
              type="button"
              onClick={() => setInlinePlaying(true)}
              className="flex min-h-[36px] items-center gap-1.5 rounded-xl bg-amber-500/20 px-3 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/30 cursor-pointer whitespace-nowrap"
            >
              <Play size={13} className="fill-current" />
              <span>Play Inside</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenViewer({ kind: 'link', link })}
            className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/12 bg-black/4 dark:bg-white/8 px-3 text-xs font-semibold text-[#0D0D14] dark:text-white hover:bg-black/8 dark:hover:bg-white/14 cursor-pointer whitespace-nowrap"
          >
            <span>{isInlineEmbed ? 'Theater' : 'Open Inside'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function RichTextWithInRoomLinks({
  text,
  onOpenViewer,
}: {
  text: string;
  onOpenViewer: (payload: InRoomViewerPayload) => void;
}) {
  const parts: ReactNode[] = [];
  const regex = /https?:\/\/[^\s<>"'`]+/gi;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const start = match.index;
    const rawUrl = match[0].replace(/[),.;!?]+$/, '');
    if (start > lastIdx) {
      parts.push(text.slice(lastIdx, start));
    }
    const linkObj = classifySecretLink(rawUrl);
    parts.push(
      <button
        key={`${start}-${rawUrl}`}
        type="button"
        onClick={() => onOpenViewer({ kind: 'link', link: linkObj })}
        className="inline text-left font-semibold text-amber-500 dark:text-amber-300 underline decoration-amber-400/50 underline-offset-2 hover:text-amber-400 break-all cursor-pointer"
      >
        {rawUrl}
      </button>
    );
    lastIdx = start + rawUrl.length;
  }
  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }

  return <p className="whitespace-pre-wrap break-words text-[14.5px] leading-relaxed">{parts}</p>;
}
