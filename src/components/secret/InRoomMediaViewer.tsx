import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Film,
  Globe,
  PictureInPicture2,
  RefreshCw,
  Repeat,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { copyTextSafe } from '../../lib/clipboard';
import type { SecretSavedLinkItem } from '../../lib/secretRoom';
import { getPlatformLabel, type SecretLinkAttachment } from '../../lib/secretRoomMedia';

export type InRoomViewerPayload =
  | {
      kind: 'video';
      url: string;
      title?: string;
    }
  | {
      kind: 'audio';
      url: string;
      title?: string;
    }
  | {
      kind: 'image';
      url: string;
      title?: string;
    }
  | {
      kind: 'link';
      link: SecretLinkAttachment;
    };

interface InRoomMediaViewerProps {
  payload: InRoomViewerPayload | null;
  onClose: () => void;
  queue?: InRoomViewerPayload[];
  queueIndex?: number;
  onSelectQueueIndex?: (idx: number) => void;
  onMinimizeToMini?: (payload: InRoomViewerPayload) => void;
  savedLinks?: SecretSavedLinkItem[];
  onToggleSaveLink?: (link: SecretLinkAttachment) => void;
  recentItems?: InRoomViewerPayload[];
  onSelectRecent?: (payload: InRoomViewerPayload) => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;

export function InRoomMediaViewer({
  payload,
  onClose,
  queue = [],
  queueIndex = -1,
  onSelectQueueIndex,
  onMinimizeToMini,
  savedLinks = [],
  onToggleSaveLink,
  recentItems = [],
  onSelectRecent,
}: InRoomMediaViewerProps) {
  const [copied, setCopied] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);
  const [viewMode, setViewMode] = useState<'embed' | 'reader'>('embed');
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [showRecent, setShowRecent] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const hasQueue = queue.length > 1 && queueIndex >= 0 && Boolean(onSelectQueueIndex);
  const canPrev = hasQueue && queueIndex > 0;
  const canNext = hasQueue && queueIndex < queue.length - 1;

  useEffect(() => {
    if (!payload) return;
    setCopied(false);
    setIframeKey((n) => n + 1);
    setShowRecent(false);
    if (payload.kind === 'link') {
      setViewMode(payload.link.frameable === false && !payload.link.embedUrl ? 'reader' : 'embed');
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && canPrev && onSelectQueueIndex) {
        onSelectQueueIndex(queueIndex - 1);
      } else if (e.key === 'ArrowRight' && canNext && onSelectQueueIndex) {
        onSelectQueueIndex(queueIndex + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canNext, canPrev, onClose, onSelectQueueIndex, payload, queueIndex]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
      videoRef.current.loop = loopEnabled;
    }
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.loop = loopEnabled;
    }
  }, [loopEnabled, payload, playbackRate]);

  if (!payload) return null;

  const targetUrl = payload.kind === 'link' ? payload.link.url : payload.url;
  const headerTitle =
    payload.kind === 'link'
      ? payload.link.title || payload.link.siteName
      : payload.title || 'In-Room Viewer';
  const headerMeta =
    payload.kind === 'link'
      ? `${getPlatformLabel(payload.link.platform)} · ${targetUrl}`
      : targetUrl;

  const isDirectHostedMedia =
    payload.kind === 'image' ||
    payload.kind === 'video' ||
    payload.kind === 'audio' ||
    (payload.kind === 'link' &&
      (payload.link.platform === 'direct_video' ||
        payload.link.platform === 'direct_audio' ||
        payload.link.platform === 'direct_image'));

  const isNativeMedia =
    payload.kind === 'video' ||
    payload.kind === 'audio' ||
    (payload.kind === 'link' &&
      (payload.link.platform === 'direct_video' || payload.link.platform === 'direct_audio'));

  const isCurrentLinkSaved =
    payload.kind === 'link' && savedLinks.some((item) => item.url === payload.link.url);

  const handleCopy = async () => {
    const ok = await copyTextSafe(targetUrl);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(next);
  };

  const getPayloadLabel = (item: InRoomViewerPayload) =>
    item.kind === 'link' ? item.link.title || item.link.siteName : item.title || item.kind;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="In-room media and link viewer"
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 backdrop-blur-md p-2 sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[92dvh] max-h-[880px] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0D0D14] text-[#F6F6FB] shadow-2xl"
      >
        {/* Top Control Bar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#13131F] px-3.5 py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/8 text-amber-300">
              {payload.kind === 'link' && payload.link.platform === 'webpage' ? (
                <Globe size={17} />
              ) : (
                <Film size={17} />
              )}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate text-xs sm:text-sm font-semibold text-white">{headerTitle}</p>
                {hasQueue && (
                  <span className="shrink-0 text-[11px] font-semibold text-amber-300 tabular-nums">
                    {queueIndex + 1} / {queue.length}
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] text-[#9898B0]">{headerMeta}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isNativeMedia && (
              <>
                <button
                  type="button"
                  onClick={cycleSpeed}
                  aria-label="Change playback speed"
                  title="Playback speed"
                  className="flex h-9 min-w-[46px] items-center justify-center rounded-xl border border-white/12 bg-white/6 px-2 text-xs font-bold text-amber-300 hover:bg-white/12 tabular-nums cursor-pointer"
                >
                  {playbackRate}×
                </button>
                <button
                  type="button"
                  onClick={() => setLoopEnabled((l) => !l)}
                  aria-label={loopEnabled ? 'Disable loop' : 'Enable loop'}
                  title="Loop playback"
                  className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                    loopEnabled
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                      : 'border-white/10 bg-white/5 text-white/75 hover:bg-white/12'
                  }`}
                >
                  <Repeat size={14} />
                </button>
              </>
            )}

            {payload.kind === 'link' && payload.link.platform === 'webpage' && (
              <button
                type="button"
                onClick={() => setViewMode((m) => (m === 'embed' ? 'reader' : 'embed'))}
                className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/6 px-2.5 text-xs font-semibold text-white/90 hover:bg-white/12 cursor-pointer whitespace-nowrap"
              >
                <Eye size={14} />
                <span className="hidden sm:inline">
                  {viewMode === 'embed' ? 'Reader View' : 'Live Page'}
                </span>
              </button>
            )}

            {payload.kind === 'link' && onToggleSaveLink && (
              <button
                type="button"
                onClick={() => onToggleSaveLink(payload.link)}
                aria-label={isCurrentLinkSaved ? 'Remove link bookmark' : 'Bookmark link in room'}
                title={isCurrentLinkSaved ? 'Saved in Quick Links' : 'Save to Quick Links'}
                className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                  isCurrentLinkSaved
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                    : 'border-white/10 bg-white/5 text-white/80 hover:bg-white/12'
                }`}
              >
                <Bookmark size={14} className={isCurrentLinkSaved ? 'fill-current' : ''} />
              </button>
            )}

            {recentItems.length > 1 && onSelectRecent && (
              <button
                type="button"
                onClick={() => setShowRecent((s) => !s)}
                aria-label="Recent items this session"
                title="Recent in viewer"
                className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                  showRecent
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                    : 'border-white/10 bg-white/5 text-white/80 hover:bg-white/12'
                }`}
              >
                <Clock size={14} />
              </button>
            )}

            {onMinimizeToMini && (
              <button
                type="button"
                onClick={() => onMinimizeToMini(payload)}
                aria-label="Minimize to floating mini-player"
                title="Pop out to Mini-Player"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/85 hover:bg-amber-500/20 hover:text-amber-300 cursor-pointer"
              >
                <PictureInPicture2 size={15} />
              </button>
            )}

            {payload.kind === 'link' && (
              <button
                type="button"
                onClick={() => setIframeKey((n) => n + 1)}
                aria-label="Reload page inside room"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/80 hover:bg-white/12 cursor-pointer"
              >
                <RefreshCw size={14} />
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label="Copy URL"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/80 hover:bg-white/12 cursor-pointer"
            >
              {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
            </button>

            {!isDirectHostedMedia && (
              <a
                href={targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open in browser tab"
                title="Open externally if site blocks embedding"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/80 hover:bg-white/12"
              >
                <ExternalLink size={14} />
              </a>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close in-room viewer"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/12 text-white hover:bg-rose-500/80 transition-colors cursor-pointer"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Optional Recent Session Switcher Bar */}
        {showRecent && recentItems.length > 0 && onSelectRecent && (
          <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-white/10 bg-[#10101A] px-3.5 py-2">
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-[#9898B0]">
              Recent
            </span>
            {recentItems.map((item, idx) => {
              const itemUrl = item.kind === 'link' ? item.link.url : item.url;
              const active = itemUrl === targetUrl;
              return (
                <button
                  key={`${itemUrl}-${idx}`}
                  type="button"
                  onClick={() => {
                    onSelectRecent(item);
                    setShowRecent(false);
                  }}
                  className={`shrink-0 max-w-[200px] truncate rounded-lg border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                    active
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                      : 'border-white/10 bg-white/5 text-white/80 hover:bg-white/12'
                  }`}
                >
                  {getPayloadLabel(item)}
                </button>
              );
            })}
          </div>
        )}

        {/* Viewer Stage — downloads, drag-save, and context menu disabled */}
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="relative flex flex-1 items-center justify-center overflow-auto bg-[#07070C] select-none"
        >
          {hasQueue && canPrev && onSelectQueueIndex && (
            <button
              type="button"
              onClick={() => onSelectQueueIndex(queueIndex - 1)}
              aria-label="Previous item in queue"
              className="absolute left-3 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/70 text-white hover:bg-black/90 cursor-pointer"
            >
              <ChevronLeft size={22} />
            </button>
          )}
          {hasQueue && canNext && onSelectQueueIndex && (
            <button
              type="button"
              onClick={() => onSelectQueueIndex(queueIndex + 1)}
              aria-label="Next item in queue"
              className="absolute right-3 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/70 text-white hover:bg-black/90 cursor-pointer"
            >
              <ChevronRight size={22} />
            </button>
          )}

          {payload.kind === 'image' && (
            <img
              src={payload.url}
              alt={headerTitle}
              referrerPolicy="no-referrer"
              draggable={false}
              onDragStart={(e) => e.preventDefault()}
              onContextMenu={(e) => e.preventDefault()}
              className="max-h-full max-w-full object-contain select-none"
            />
          )}

          {payload.kind === 'video' && (
            <video
              ref={videoRef}
              src={payload.url}
              controls
              controlsList="nodownload noremoteplayback"
              disableRemotePlayback
              autoPlay
              playsInline
              loop={loopEnabled}
              onContextMenu={(e) => e.preventDefault()}
              className="max-h-full w-full max-w-4xl rounded-xl bg-black"
            />
          )}

          {payload.kind === 'audio' && (
            <div className="w-full max-w-md space-y-4 rounded-3xl border border-white/12 bg-[#141420] p-6 text-center mx-4">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-300">
                <Film size={28} />
              </div>
              <p className="text-sm font-semibold text-white break-words">{headerTitle}</p>
              <audio
                ref={audioRef}
                src={payload.url}
                controls
                controlsList="nodownload noremoteplayback"
                autoPlay
                loop={loopEnabled}
                onContextMenu={(e) => e.preventDefault()}
                className="w-full"
              />
            </div>
          )}

          {payload.kind === 'link' && (
            <>
              {payload.link.directMediaUrl && payload.link.platform === 'direct_video' ? (
                <video
                  ref={videoRef}
                  src={payload.link.directMediaUrl}
                  controls
                  controlsList="nodownload noremoteplayback"
                  disableRemotePlayback
                  autoPlay
                  playsInline
                  loop={loopEnabled}
                  onContextMenu={(e) => e.preventDefault()}
                  className="max-h-full w-full max-w-4xl rounded-xl bg-black"
                />
              ) : payload.link.directMediaUrl && payload.link.platform === 'direct_audio' ? (
                <div className="w-full max-w-md space-y-4 rounded-3xl border border-white/12 bg-[#141420] p-6 text-center mx-4">
                  <p className="text-sm font-semibold text-white">{payload.link.title}</p>
                  <audio
                    ref={audioRef}
                    src={payload.link.directMediaUrl}
                    controls
                    controlsList="nodownload noremoteplayback"
                    autoPlay
                    loop={loopEnabled}
                    onContextMenu={(e) => e.preventDefault()}
                    className="w-full"
                  />
                </div>
              ) : payload.link.platform === 'direct_image' && payload.link.image ? (
                <img
                  src={payload.link.image}
                  alt={payload.link.title}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onDragStart={(e) => e.preventDefault()}
                  onContextMenu={(e) => e.preventDefault()}
                  className="max-h-full max-w-full object-contain select-none"
                />
              ) : payload.link.embedUrl ? (
                <iframe
                  key={iframeKey}
                  src={payload.link.embedUrl}
                  title={payload.link.title}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
                  allowFullScreen
                  referrerPolicy="no-referrer"
                  className="h-full w-full border-0 bg-black"
                />
              ) : viewMode === 'reader' ? (
                <div className="m-auto w-full max-w-xl p-6">
                  <div className="overflow-hidden rounded-3xl border border-white/12 bg-[#151521] shadow-xl">
                    {payload.link.image && (
                      <img
                        src={payload.link.image}
                        alt={payload.link.title}
                        referrerPolicy="no-referrer"
                        className="h-56 w-full object-cover"
                      />
                    )}
                    <div className="space-y-3 p-6">
                      <p className="text-xs font-medium text-amber-300">{payload.link.siteName}</p>
                      <h3 className="font-display text-xl font-bold text-white leading-snug">
                        {payload.link.title}
                      </h3>
                      {payload.link.description && (
                        <p className="text-sm leading-relaxed text-[#B4B4C7]">
                          {payload.link.description}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2.5 pt-2">
                        <button
                          type="button"
                          onClick={() => setViewMode('embed')}
                          className="min-h-[42px] rounded-xl bg-white px-4 text-xs font-bold text-[#0D0D14] hover:bg-white/90 cursor-pointer"
                        >
                          Try Live Embed Inside Room
                        </button>
                        <a
                          href={payload.link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/6 px-4 text-xs font-semibold text-white hover:bg-white/12"
                        >
                          <ExternalLink size={14} />
                          <span>Open Original Page</span>
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="relative h-full w-full flex flex-col">
                  <iframe
                    key={iframeKey}
                    src={payload.link.url}
                    title={payload.link.title}
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
                    referrerPolicy="no-referrer"
                    className="h-full w-full flex-1 border-0 bg-white"
                  />
                  <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-[#12121C] px-4 py-2 text-[11px] text-[#9898B0]">
                    <span>If a website blocks in-frame display, switch to Reader View or open externally.</span>
                    <button
                      type="button"
                      onClick={() => setViewMode('reader')}
                      className="shrink-0 font-semibold text-amber-300 hover:underline cursor-pointer"
                    >
                      Reader View
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

