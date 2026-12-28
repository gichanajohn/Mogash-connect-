import {
  Bookmark,
  Film,
  Globe,
  Image as ImageIcon,
  Music2,
  PictureInPicture2,
  Play,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { SecretRoomPost, SecretSavedLinkItem } from '../../lib/secretRoom';
import {
  getPlatformLabel,
  isPlayableMediaLink,
  splitSecretMediaExtras,
  type SecretLinkAttachment,
} from '../../lib/secretRoomMedia';
import { formatTimeAgo } from '../../lib/timeUtils';
import type { InRoomViewerPayload } from './InRoomMediaViewer';

type VaultFilter = 'all' | 'videos' | 'audio' | 'links' | 'photos';

interface VaultItem {
  id: string;
  category: Exclude<VaultFilter, 'all'>;
  title: string;
  subtitle: string;
  thumbnail?: string;
  authorName: string;
  createdAt: string;
  isSpoiler: boolean;
  payload: InRoomViewerPayload;
  link?: SecretLinkAttachment;
}

interface SecretMediaVaultProps {
  posts: SecretRoomPost[];
  savedLinks: SecretSavedLinkItem[];
  onToggleSaveLink: (link: SecretLinkAttachment) => void;
  onOpenViewer: (payload: InRoomViewerPayload, queue?: InRoomViewerPayload[], queueIndex?: number) => void;
  onMinimizeToMini: (payload: InRoomViewerPayload) => void;
}

const FILTERS: { id: VaultFilter; label: string }[] = [
  { id: 'all', label: 'All Drops' },
  { id: 'videos', label: 'Videos' },
  { id: 'audio', label: 'Music & Voice' },
  { id: 'links', label: 'Links' },
  { id: 'photos', label: 'Photos' },
];

export function SecretMediaVault({
  posts,
  savedLinks,
  onToggleSaveLink,
  onOpenViewer,
  onMinimizeToMini,
}: SecretMediaVaultProps) {
  const [filter, setFilter] = useState<VaultFilter>('all');

  const items = useMemo<VaultItem[]>(() => {
    const out: VaultItem[] = [];
    for (const post of posts) {
      const { visualMedia, isSpoiler } = splitSecretMediaExtras(post.media_items);

      visualMedia.forEach((m, idx) => {
        if (m.kind === 'video') {
          out.push({
            id: `${post.id}-vid-${idx}`,
            category: 'videos',
            title: m.name || post.body.slice(0, 60) || 'Video Clip',
            subtitle: 'Uploaded video',
            authorName: post.author_name,
            createdAt: post.created_at,
            isSpoiler,
            payload: { kind: 'video', url: m.url, title: m.name || 'Secret Video' },
          });
        } else if (m.kind === 'audio') {
          out.push({
            id: `${post.id}-aud-${idx}`,
            category: 'audio',
            title: m.name || post.body.slice(0, 60) || 'Voice / Audio Drop',
            subtitle: 'Audio drop',
            authorName: post.author_name,
            createdAt: post.created_at,
            isSpoiler: false,
            payload: { kind: 'audio', url: m.url, title: m.name || 'Voice Drop' },
          });
        } else if (m.kind === 'image') {
          out.push({
            id: `${post.id}-img-${idx}`,
            category: 'photos',
            title: m.name || post.body.slice(0, 50) || 'Shared Photo',
            subtitle: 'Photo',
            thumbnail: m.url,
            authorName: post.author_name,
            createdAt: post.created_at,
            isSpoiler,
            payload: { kind: 'image', url: m.url, title: m.name || 'Secret Photo' },
          });
        }
      });

      post.links.forEach((link, idx) => {
        const isAudioPlatform =
          link.platform === 'direct_audio' ||
          link.platform === 'spotify' ||
          link.platform === 'soundcloud' ||
          link.platform === 'audiomack' ||
          link.platform === 'apple_music';
        const isVideoPlatform =
          link.platform === 'direct_video' ||
          link.platform === 'youtube' ||
          link.platform === 'vimeo' ||
          link.platform === 'tiktok' ||
          link.platform === 'twitch' ||
          link.platform === 'dailymotion' ||
          link.platform === 'streamable' ||
          link.platform === 'gdrive' ||
          link.platform === 'facebook';

        out.push({
          id: `${post.id}-lnk-${idx}`,
          category: isAudioPlatform
            ? 'audio'
            : isVideoPlatform
              ? 'videos'
              : link.platform === 'direct_image'
                ? 'photos'
                : 'links',
          title: link.title || link.siteName,
          subtitle: getPlatformLabel(link.platform),
          thumbnail: link.image,
          authorName: post.author_name,
          createdAt: post.created_at,
          isSpoiler,
          payload: { kind: 'link', link },
          link,
        });
      });
    }
    return out;
  }, [posts]);

  const filtered = useMemo(
    () => (filter === 'all' ? items : items.filter((item) => item.category === filter)),
    [filter, items]
  );

  const queue = useMemo(() => filtered.map((item) => item.payload), [filtered]);

  const counts = useMemo(() => {
    const c = { all: items.length, videos: 0, audio: 0, links: 0, photos: 0 };
    for (const item of items) c[item.category] += 1;
    return c;
  }, [items]);

  return (
    <section className="space-y-4">
      {/* Clean unboxed filter strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 dark:border-white/10 pb-2.5">
        <div className="flex items-center gap-1 overflow-x-auto">
          {FILTERS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`shrink-0 rounded-xl px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#0D0D14] text-white dark:bg-amber-500 dark:text-[#0D0D14]'
                    : 'text-[#5A5A70] dark:text-[#A4A4BA] hover:bg-black/5 dark:hover:bg-white/6'
                }`}
              >
                {tab.label} <span className="opacity-70 tabular-nums">{counts[tab.id]}</span>
              </button>
            );
          })}
        </div>

        {filtered.length > 0 && (
          <button
            type="button"
            onClick={() => onOpenViewer(queue[0], queue, 0)}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl bg-amber-500/18 px-3 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/28 cursor-pointer"
          >
            <Play size={12} className="fill-current" />
            <span>Play Queue</span>
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-black/10 dark:border-white/10 bg-white/80 dark:bg-[#13131F] p-10 text-center">
          <p className="text-sm font-semibold text-[#0D0D14] dark:text-white">
            Nothing in this vault category yet
          </p>
          <p className="mt-1 text-xs text-[#6C6C84] dark:text-[#9898B0]">
            Drop videos, music links, photos, or web URLs in the Lounge Wall and they will collect here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {filtered.map((item, idx) => {
            const isSaved = item.link
              ? savedLinks.some((s) => s.url === item.link!.url)
              : false;
            const canMini =
              item.category === 'videos' ||
              item.category === 'audio' ||
              (item.link ? isPlayableMediaLink(item.link) : false);

            return (
              <article
                key={item.id}
                className="group overflow-hidden rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#13131F] transition-colors hover:border-amber-400/45"
              >
                <button
                  type="button"
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={() => onOpenViewer(item.payload, queue, idx)}
                  className="relative flex h-36 w-full items-center justify-center overflow-hidden bg-[#181826] cursor-pointer select-none"
                >
                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      draggable={false}
                      onDragStart={(e) => e.preventDefault()}
                      onContextMenu={(e) => e.preventDefault()}
                      className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 ${
                        item.isSpoiler ? 'blur-xl' : ''
                      }`}
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-amber-300/85">
                      {item.category === 'audio' ? (
                        <Music2 size={28} />
                      ) : item.category === 'videos' ? (
                        <Film size={28} />
                      ) : item.category === 'photos' ? (
                        <ImageIcon size={28} />
                      ) : (
                        <Globe size={28} />
                      )}
                      <span className="text-[11px] font-medium text-[#A4A4BA]">{item.subtitle}</span>
                    </div>
                  )}
                  <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-90 group-hover:bg-black/40 transition-colors">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-[#0D0D14] shadow-lg">
                      <Play size={17} className="ml-0.5 fill-current" />
                    </span>
                  </span>
                </button>

                <div className="flex items-start justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#0D0D14] dark:text-white">
                      {item.title}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-[#6C6C84] dark:text-[#9898B0]">
                      {item.subtitle} · {item.authorName} · {formatTimeAgo(item.createdAt)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {item.link && (
                      <button
                        type="button"
                        onClick={() => onToggleSaveLink(item.link!)}
                        aria-label={isSaved ? 'Remove saved link' : 'Save link'}
                        className={`flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer ${
                          isSaved
                            ? 'bg-amber-500/20 text-amber-400'
                            : 'text-[#7C7C94] hover:bg-black/6 dark:hover:bg-white/8 hover:text-amber-400'
                        }`}
                      >
                        <Bookmark size={14} className={isSaved ? 'fill-current' : ''} />
                      </button>
                    )}
                    {canMini && (
                      <button
                        type="button"
                        onClick={() => onMinimizeToMini(item.payload)}
                        aria-label="Play in mini-player"
                        title="Play in Mini-Player"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7C7C94] hover:bg-amber-500/18 hover:text-amber-400 cursor-pointer"
                      >
                        <PictureInPicture2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
