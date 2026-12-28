import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Maximize2,
  Music2,
  PictureInPicture2,
  Video,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { getPlatformLabel } from '../../lib/secretRoomMedia';
import type { InRoomViewerPayload } from './InRoomMediaViewer';

interface FloatingMiniPlayerProps {
  payload: InRoomViewerPayload | null;
  onExpand: () => void;
  onClose: () => void;
}

export function FloatingMiniPlayer({ payload, onExpand, onClose }: FloatingMiniPlayerProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (!payload) return null;

  const isAudioOnly =
    payload.kind === 'audio' ||
    (payload.kind === 'link' &&
      (payload.link.platform === 'direct_audio' ||
        payload.link.platform === 'spotify' ||
        payload.link.platform === 'soundcloud' ||
        payload.link.platform === 'audiomack' ||
        payload.link.platform === 'apple_music'));

  const title =
    payload.kind === 'link'
      ? payload.link.title || payload.link.siteName
      : payload.title || 'Now Playing';

  const subtitle =
    payload.kind === 'link'
      ? getPlatformLabel(payload.link.platform)
      : payload.kind === 'audio'
        ? 'Audio Drop'
        : payload.kind === 'video'
          ? 'Video Clip'
          : 'Image';

  const isDirectMedia =
    payload.kind === 'image' ||
    payload.kind === 'video' ||
    payload.kind === 'audio' ||
    (payload.kind === 'link' &&
      (payload.link.platform === 'direct_video' ||
        payload.link.platform === 'direct_audio' ||
        payload.link.platform === 'direct_image'));

  const externalUrl = payload.kind === 'link' ? payload.link.url : payload.url;

  return (
    <aside
      aria-label="Floating mini-player"
      onContextMenu={(e) => e.preventDefault()}
      className="fixed bottom-[82px] right-3 left-3 sm:left-auto sm:right-5 sm:bottom-5 z-[60] sm:w-[348px] overflow-hidden rounded-2xl border border-white/15 bg-[#0F0F19]/95 text-[#F6F6FB] shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-all select-none"
    >
      {/* Top dock bar */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#161624]/95 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/18 text-amber-300">
            {isAudioOnly ? <Music2 size={14} /> : payload.kind === 'image' ? <PictureInPicture2 size={14} /> : <Video size={14} />}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">{title}</p>
            <p className="truncate text-[10px] text-[#9898B0]">{subtitle} · Mini-Player</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Show mini-player frame' : 'Minimize to bar'}
            title={collapsed ? 'Show frame' : 'Minimize to bar'}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/75 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            {collapsed ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          <button
            type="button"
            onClick={onExpand}
            aria-label="Expand to theater viewer"
            title="Expand to Theater"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/75 hover:bg-white/10 hover:text-amber-300 cursor-pointer"
          >
            <Maximize2 size={14} />
          </button>
          {!isDirectMedia && (
            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open original link"
              title="Open original"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white/75 hover:bg-white/10 hover:text-white"
            >
              <ExternalLink size={13} />
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mini-player"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/75 hover:bg-rose-500/80 hover:text-white cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Media body — kept mounted and only hidden visually with CSS so audio keeps playing when collapsed */}
      <div className={collapsed ? 'hidden' : 'bg-black'}>
        {payload.kind === 'video' && (
          <video
            src={payload.url}
            controls
            controlsList="nodownload noremoteplayback"
            disableRemotePlayback
            autoPlay
            playsInline
            onContextMenu={(e) => e.preventDefault()}
            className="max-h-[210px] w-full bg-black"
          />
        )}

        {payload.kind === 'audio' && (
          <div className="bg-[#12121D] p-3">
            <audio
              src={payload.url}
              controls
              controlsList="nodownload noremoteplayback"
              autoPlay
              onContextMenu={(e) => e.preventDefault()}
              className="w-full h-9"
            />
          </div>
        )}

        {payload.kind === 'image' && (
          <button
            type="button"
            onClick={onExpand}
            className="block w-full bg-black cursor-pointer"
          >
            <img
              src={payload.url}
              alt={title}
              referrerPolicy="no-referrer"
              draggable={false}
              onDragStart={(e) => e.preventDefault()}
              onContextMenu={(e) => e.preventDefault()}
              className="max-h-[200px] w-full object-contain"
            />
          </button>
        )}

        {payload.kind === 'link' && (
          <>
            {payload.link.directMediaUrl && payload.link.platform === 'direct_video' ? (
              <video
                src={payload.link.directMediaUrl}
                controls
                controlsList="nodownload noremoteplayback"
                disableRemotePlayback
                autoPlay
                playsInline
                onContextMenu={(e) => e.preventDefault()}
                className="max-h-[210px] w-full bg-black"
              />
            ) : payload.link.directMediaUrl && payload.link.platform === 'direct_audio' ? (
              <div className="bg-[#12121D] p-3">
                <audio
                  src={payload.link.directMediaUrl}
                  controls
                  controlsList="nodownload noremoteplayback"
                  autoPlay
                  onContextMenu={(e) => e.preventDefault()}
                  className="w-full h-9"
                />
              </div>
            ) : payload.link.embedUrl ? (
              <iframe
                src={payload.link.embedUrl}
                title={title}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
                allowFullScreen
                referrerPolicy="no-referrer"
                className={`w-full border-0 bg-black ${
                  payload.link.platform === 'spotify' ||
                  payload.link.platform === 'soundcloud' ||
                  payload.link.platform === 'audiomack' ||
                  payload.link.platform === 'apple_music'
                    ? 'h-[156px]'
                    : 'h-[196px]'
                }`}
              />
            ) : payload.link.platform === 'direct_image' && payload.link.image ? (
              <img
                src={payload.link.image}
                alt={title}
                referrerPolicy="no-referrer"
                draggable={false}
                onDragStart={(e) => e.preventDefault()}
                onContextMenu={(e) => e.preventDefault()}
                className="max-h-[200px] w-full object-contain bg-black"
              />
            ) : (
              <iframe
                src={payload.link.url}
                title={title}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
                referrerPolicy="no-referrer"
                className="h-[210px] w-full border-0 bg-white"
              />
            )}
          </>
        )}
      </div>
    </aside>
  );
}
