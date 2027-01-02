import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  Bookmark,
  Camera,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Heart,
  Loader2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Music,
  Pause,
  Play,
  Repeat1,
  Scissors,
  Send,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { BottomNav } from '../components/BottomNav';
import { CommentsSheet } from '../components/CommentsSheet';
import { MobileShell } from '../components/MobileShell';
import { MusicChip } from '../components/music/MusicChip';
import { SoundSheet } from '../components/music/SoundSheet';
import { PostMenu } from '../components/PostMenu';
import { RichText } from '../components/RichText';
import { ShareSheet } from '../components/ShareSheet';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../hooks/useAuth';
import { usePostMusicMap } from '../hooks/useContentMusic';
import { useDataSaver } from '../hooks/useDataSaver';
import { shouldUseAmbientContain } from '../lib/cameraFraming';
import {
  cancelFollowRequestRpc,
  followUserRpc,
  getFriendlyFollowError,
  unfollowUser,
} from '../hooks/useFollow';
import { useToast } from '../hooks/useToast';
import {
  getGlobalMediaMuted,
  setGlobalMediaMuted,
  stopAllMusic,
  subscribeGlobalMediaMuted,
} from '../lib/audioPreview';
import { FilterOverlayLayer } from '../components/media/FilterStrip';
import { computeFilterValues, parseEmbeddedFilter } from '../lib/filters';
import { parseSocialEmbed } from '../lib/socialEmbeds';
import { deleteMedia } from '../lib/mediaDelete';
import {
  parseEmbeddedAudioAttachment,
  resolveSongs,
  stripEmbeddedAudioTag,
  type ContentMusicAttachment,
} from '../lib/music';
import { CURATED_REELS } from '../lib/reelsData';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { FeedPost, FollowRelationStatus } from '../lib/types';

interface ReelFeedEntry extends FeedPost {
  videoUrl: string;
  posterUrl?: string;
  audioTitle?: string;
  audioArtist?: string;
  audioCoverUrl?: string;
  audioUrl?: string;
  isFollowing?: boolean;
}

const REELS_PAGE_SIZE = 8;

const REEL_SELECT =
  'id, user_id, class_id, media_url, media, caption, location, is_reel, comments_off, hide_likes, pinned, is_verified, saved_by_me, created_at, username, display_name, avatar_url, county, likes_count, comments_count, liked_by_me';

function formatCount(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 10_000) return `${(num / 1_000).toFixed(0)}K`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toString();
}

function mapSeedReels(): ReelFeedEntry[] {
  let localReels: ReelFeedEntry[] = [];
  try {
    const raw = localStorage.getItem('theophilux_user_reels');
    if (raw) {
      const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
      localReels = parsed.map((r) => ({
        id: String(r.id),
        user_id: String(r.userId ?? 'local'),
        media_url: String(r.videoUrl ?? ''),
        videoUrl: String(r.videoUrl ?? ''),
        caption: String(r.caption ?? ''),
        location: r.county ? String(r.county) : null,
        is_reel: true,
        created_at: new Date().toISOString(),
        username: String(r.username ?? 'you'),
        display_name: String(r.displayName ?? 'You'),
        avatar_url: r.avatarUrl ? String(r.avatarUrl) : null,
        county: r.county ? String(r.county) : null,
        likes_count: Number(r.likesCount ?? 0),
        comments_count: Number(r.commentsCount ?? 0),
        liked_by_me: Boolean(r.likedByMe),
        saved_by_me: Boolean(r.savedByMe),
        audioTitle: r.audioTitle ? String(r.audioTitle) : 'Original Audio',
        audioArtist: r.audioArtist ? String(r.audioArtist) : 'You',
        audioCoverUrl: r.audioCoverUrl ? String(r.audioCoverUrl) : undefined,
        audioUrl: r.audioUrl ? String(r.audioUrl) : undefined,
      }));
    }
  } catch {}

  const curated: ReelFeedEntry[] = CURATED_REELS.map((r) => ({
    id: r.id,
    user_id: r.userId,
    media_url: r.posterUrl || r.videoUrl,
    videoUrl: r.videoUrl,
    posterUrl: r.posterUrl,
    caption: r.caption,
    location: r.county || 'Nairobi',
    is_reel: true,
    is_verified: r.isVerified,
    created_at: new Date().toISOString(),
    username: r.username,
    display_name: r.displayName,
    avatar_url: r.avatarUrl,
    county: r.county || null,
    likes_count: r.likesCount,
    comments_count: r.commentsCount,
    liked_by_me: r.likedByMe,
    saved_by_me: r.savedByMe,
    isFollowing: r.isFollowing,
    audioTitle: r.audioTitle,
    audioArtist: r.audioArtist,
    audioCoverUrl: r.audioCoverUrl,
    audioUrl: r.audioUrl,
  }));

  return [...localReels, ...curated];
}

function mapSupabaseReel(p: FeedPost): ReelFeedEntry {
  const firstVideo =
    Array.isArray(p.media) && p.media.length > 0
      ? p.media.find((m) => m.kind === 'video')?.url || p.media[0].url
      : p.media_url;

  return {
    ...p,
    videoUrl: firstVideo,
    posterUrl: p.media_url !== firstVideo ? p.media_url : undefined,
    audioTitle: `Original Audio · @${p.username}`,
    audioArtist: p.display_name || p.username,
    audioCoverUrl: p.avatar_url || undefined,
  };
}

function ReelSlide({
  reel,
  musicAttachment,
  isActive,
  isNextPreload,
  isOnlyReel,
  autoScroll,
  modalPaused,
  dataSaver,
  muted,
  followStatus,
  currentUserId,
  onToggleAutoScroll,
  onVideoEnded,
  onToggleMute,
  onToggleLike,
  onToggleSave,
  onToggleFollow,
  onOpenComments,
  onOpenShare,
  onOpenMenu,
  onOpenSoundSheet,
}: {
  reel: ReelFeedEntry;
  musicAttachment?: ContentMusicAttachment | null;
  isActive: boolean;
  isNextPreload: boolean;
  isOnlyReel: boolean;
  autoScroll: boolean;
  modalPaused: boolean;
  dataSaver: boolean;
  muted: boolean;
  followStatus: FollowRelationStatus;
  currentUserId?: string;
  onToggleAutoScroll: () => void;
  onVideoEnded: (id: string) => void;
  onToggleMute: () => void;
  onToggleLike: (id: string) => void;
  onToggleSave: (id: string) => void;
  onToggleFollow: (userId: string) => void;
  onOpenComments: (reel: ReelFeedEntry) => void;
  onOpenShare: (reel: ReelFeedEntry) => void;
  onOpenMenu: (reel: ReelFeedEntry) => void;
  onOpenSoundSheet: (attachment: ContentMusicAttachment) => void;
}) {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const prevVidTimeRef = useRef(0);
  const retriedExpiredRef = useRef(false);
  const hasEndedRef = useRef(false);

  const [pausedByUser, setPausedByUser] = useState(false);
  const [userStartedInDataSaver, setUserStartedInDataSaver] = useState(false);
  const [progress, setProgress] = useState(0);
  const [expandedCaption, setExpandedCaption] = useState(false);
  const [showPlayPauseIcon, setShowPlayPauseIcon] = useState<'play' | 'pause' | null>(null);
  const [heartAnim, setHeartAnim] = useState<{ x: number; y: number; id: number } | null>(null);
  const [resolvedAudioUrl, setResolvedAudioUrl] = useState<string | null>(null);
  const [musicUnavailable, setMusicUnavailable] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [useAmbientFit, setUseAmbientFit] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 1.5 | 2>(1);
  const lastTapRef = useRef(0);
  const singleTapTimerRef = useRef<number | null>(null);
  const heartTimerRef = useRef<number | null>(null);
  const iconTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      if (heartTimerRef.current) window.clearTimeout(heartTimerRef.current);
      if (iconTimerRef.current) window.clearTimeout(iconTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (v) v.playbackRate = playbackSpeed;
  }, [playbackSpeed]);

  useEffect(() => {
    setVideoFailed(false);
  }, [reel.videoUrl]);

  const socialEmbed = useMemo(() => parseSocialEmbed(reel.videoUrl), [reel.videoUrl]);
  const shouldPlay =
    !socialEmbed && isActive && !modalPaused && !pausedByUser && (!dataSaver || userStartedInDataSaver);
  const hasSoundstripe = Boolean(musicAttachment && !musicUnavailable);
  const activeAudioSrc = hasSoundstripe ? resolvedAudioUrl : reel.audioUrl || null;

  useEffect(() => {
    setResolvedAudioUrl(null);
    setMusicUnavailable(false);
    retriedExpiredRef.current = false;
  }, [musicAttachment?.song_id]);

  // Resolve fresh Soundstripe previewUrl for active reel (and next reel if not Data Saver)
  useEffect(() => {
    if (!musicAttachment || musicUnavailable) return;
    const allowFetch = isActive || (isNextPreload && !dataSaver);
    if (!allowFetch) return;
    if (dataSaver && isActive && !userStartedInDataSaver && muted) return;

    let cancelled = false;
    resolveSongs([musicAttachment.song_id], false)
      .then(({ tracksById, missingIds }) => {
        if (cancelled) return;
        const found = tracksById[musicAttachment.song_id];
        if (!found?.previewUrl || missingIds.includes(musicAttachment.song_id)) {
          setMusicUnavailable(true);
          setResolvedAudioUrl(null);
          return;
        }
        setResolvedAudioUrl(found.previewUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setMusicUnavailable(true);
          setResolvedAudioUrl(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    dataSaver,
    isActive,
    isNextPreload,
    musicAttachment,
    musicUnavailable,
    muted,
    userStartedInDataSaver,
  ]);

  // Pause audio if page becomes hidden
  useEffect(() => {
    if (!isActive) return;
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        audioRef.current?.pause();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [isActive]);

  // Autoplay when active (unless Data Saver pauses autoplay until tapped)
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;

    if (shouldPlay) {
      vid.muted = muted;
      vid.volume = hasSoundstripe && musicAttachment ? musicAttachment.original_volume : 1.0;
      Promise.resolve(vid.play()).catch(() => {
        vid.muted = true;
        Promise.resolve(vid.play()).catch(() => {});
      });
    } else {
      vid.pause();
    }

    const aud = audioRef.current;
    if (aud && activeAudioSrc) {
      aud.muted = muted;
      aud.volume = hasSoundstripe && musicAttachment ? musicAttachment.music_volume : 1.0;
      if (shouldPlay && !muted) {
        if (hasSoundstripe && musicAttachment) {
          const clipEnd = musicAttachment.start_sec + musicAttachment.clip_sec;
          if (aud.currentTime < musicAttachment.start_sec || aud.currentTime >= clipEnd) {
            try {
              aud.currentTime = musicAttachment.start_sec;
            } catch {
              // metadata not loaded yet; onLoadedMetadata handles it
            }
          }
        }
        Promise.resolve(aud.play()).catch(() => {});
      } else {
        aud.pause();
      }
    }
  }, [activeAudioSrc, hasSoundstripe, musicAttachment, muted, shouldPlay]);

  useEffect(() => {
    if (!isActive) {
      setPausedByUser(false);
      setUserStartedInDataSaver(false);
      setExpandedCaption(false);
      setProgress(0);
      prevVidTimeRef.current = 0;
      hasEndedRef.current = false;
      if (videoRef.current) {
        videoRef.current.pause();
        try {
          videoRef.current.currentTime = 0;
        } catch {
          // ignore if metadata not loaded
        }
      }
      if (audioRef.current) {
        audioRef.current.pause();
        try {
          audioRef.current.currentTime =
            hasSoundstripe && musicAttachment ? musicAttachment.start_sec : 0;
        } catch {
          // ignore if metadata not loaded
        }
      }
    } else {
      hasEndedRef.current = false;
    }
  }, [hasSoundstripe, isActive, musicAttachment]);

  const handleScreenTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      lastTapRef.current = 0;
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      setHeartAnim({ x: e.clientX - rect.left, y: e.clientY - rect.top, id: now });
      if (heartTimerRef.current) window.clearTimeout(heartTimerRef.current);
      heartTimerRef.current = window.setTimeout(() => setHeartAnim(null), 820);

      if (!reel.liked_by_me) {
        onToggleLike(reel.id);
      }

      confetti({
        particleCount: 20,
        spread: 42,
        origin: { x: e.clientX / window.innerWidth, y: e.clientY / window.innerHeight },
        colors: ['#EC4899', '#EF4444', '#7C3AED'],
      });
    } else {
      lastTapRef.current = now;
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = window.setTimeout(() => {
        singleTapTimerRef.current = null;
        if (lastTapRef.current !== 0) {
          if (dataSaver && !userStartedInDataSaver) {
            setUserStartedInDataSaver(true);
            setPausedByUser(false);
            setShowPlayPauseIcon('play');
            if (iconTimerRef.current) window.clearTimeout(iconTimerRef.current);
            iconTimerRef.current = window.setTimeout(() => setShowPlayPauseIcon(null), 550);
            return;
          }
          setPausedByUser((prev) => {
            const nextPaused = !prev;
            setShowPlayPauseIcon(nextPaused ? 'pause' : 'play');
            if (iconTimerRef.current) window.clearTimeout(iconTimerRef.current);
            iconTimerRef.current = window.setTimeout(() => setShowPlayPauseIcon(null), 550);
            return nextPaused;
          });
        }
      }, 280);
    }
  };

  const isMine = currentUserId === reel.user_id;
  const shouldLoopVideo = !autoScroll || isOnlyReel || modalPaused;
  const preloadMode =
    dataSaver && !isActive && !isNextPreload
      ? 'none'
      : isNextPreload && !dataSaver
      ? 'auto'
      : 'metadata';

  return (
    <section className="relative h-full w-full shrink-0 snap-start overflow-hidden bg-black">
      <div onClick={handleScreenTap} className="relative h-full w-full cursor-pointer">
        {socialEmbed ? (
          <div className="relative flex h-full w-full items-center justify-center bg-black pt-14 pb-28">
            <iframe
              src={socialEmbed.embedUrl}
              title={reel.caption || `${socialEmbed.label} Reel`}
              loading={isActive || isNextPreload ? 'eager' : 'lazy'}
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
              referrerPolicy="strict-origin-when-cross-origin"
              className="h-full w-full max-w-[420px] rounded-2xl border-0 bg-black"
            />
            <a
              href={socialEmbed.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="absolute left-3 top-16 z-20 inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-[10.5px] font-bold text-white backdrop-blur-md hover:bg-black/85"
            >
              <ExternalLink size={11} />
              <span>{socialEmbed.label}</span>
            </a>
          </div>
        ) : videoFailed ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#15151F] text-white/70">
            <Play size={30} className="opacity-60" />
            <span className="text-sm font-semibold">Video unavailable</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setVideoFailed(false);
              }}
              className="mt-1 rounded-full border border-white/20 px-4 py-1.5 text-xs font-bold text-white hover:bg-white/10 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : (
          (() => {
            const parsedReelFilter = parseEmbeddedFilter(reel.caption);
            const computedReelFilter = parsedReelFilter
              ? computeFilterValues(parsedReelFilter)
              : null;
            return (
              <>
                {useAmbientFit && reel.posterUrl && (
                  <img
                    src={reel.posterUrl}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full scale-115 object-cover blur-2xl opacity-55"
                  />
                )}
                <video
                  ref={videoRef}
                  src={reel.videoUrl}
                  poster={reel.posterUrl}
                  preload={preloadMode}
                  playsInline
                  loop={shouldLoopVideo}
                  muted={muted}
                  style={computedReelFilter ? { filter: computedReelFilter.cssFilter } : undefined}
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    setUseAmbientFit(
                      shouldUseAmbientContain(v.videoWidth, v.videoHeight, 9 / 16, 1.38)
                    );
                  }}
                  onError={() => {
                    console.warn('REEL_VIDEO_FAILED', reel.videoUrl);
                    setVideoFailed(true);
                  }}
                  onTimeUpdate={(e) => {
                    const v = e.currentTarget;
                    if (v.duration) setProgress((v.currentTime / v.duration) * 100);
                    if (hasSoundstripe && musicAttachment && audioRef.current) {
                      if (prevVidTimeRef.current > 2 && v.currentTime < 0.5) {
                        audioRef.current.currentTime = musicAttachment.start_sec;
                      }
                    }
                    prevVidTimeRef.current = v.currentTime;
                  }}
                  onEnded={() => {
                    if (!isActive || modalPaused || pausedByUser || !autoScroll || isOnlyReel) {
                      return;
                    }
                    if (hasEndedRef.current) return;
                    hasEndedRef.current = true;
                    setProgress(100);
                    onVideoEnded(reel.id);
                  }}
                  className={`relative h-full w-full ${
                    useAmbientFit ? 'object-contain' : 'object-cover object-[50%_28%]'
                  }`}
                />
                {computedReelFilter && (
                  <FilterOverlayLayer
                    overlay={computedReelFilter.overlay}
                    overlayOpacity={computedReelFilter.overlayOpacity}
                    fade={computedReelFilter.fade}
                    vignette={computedReelFilter.vignette}
                    coolTintOpacity={computedReelFilter.coolTintOpacity}
                    warmTintOpacity={computedReelFilter.warmTintOpacity}
                  />
                )}
              </>
            );
          })()
        )}

        {activeAudioSrc && (
          <audio
            ref={audioRef}
            src={activeAudioSrc}
            preload="none"
            controlsList="nodownload"
            playsInline
            loop={!hasSoundstripe}
            muted={muted}
            onLoadedMetadata={(e) => {
              if (hasSoundstripe && musicAttachment) {
                e.currentTarget.currentTime = musicAttachment.start_sec;
              }
            }}
            onTimeUpdate={(e) => {
              if (!hasSoundstripe || !musicAttachment) return;
              const endSec = musicAttachment.start_sec + musicAttachment.clip_sec;
              if (e.currentTarget.currentTime >= endSec - 0.08) {
                e.currentTarget.currentTime = musicAttachment.start_sec;
                Promise.resolve(e.currentTarget.play()).catch(() => {});
              }
            }}
            onEnded={(e) => {
              if (!hasSoundstripe || !musicAttachment) return;
              e.currentTarget.currentTime = musicAttachment.start_sec;
              Promise.resolve(e.currentTarget.play()).catch(() => {});
            }}
            onError={async () => {
              if (!hasSoundstripe || !musicAttachment) return;
              if (!retriedExpiredRef.current) {
                retriedExpiredRef.current = true;
                try {
                  const { tracksById } = await resolveSongs([musicAttachment.song_id], true);
                  const fresh = tracksById[musicAttachment.song_id]?.previewUrl;
                  if (fresh) {
                    setResolvedAudioUrl(fresh);
                    return;
                  }
                } catch {
                  // fall through
                }
              }
              setMusicUnavailable(true);
              setResolvedAudioUrl(null);
            }}
          />
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/85" />

        {!socialEmbed && dataSaver && !userStartedInDataSaver && isActive && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/35">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-md">
              <Play size={30} className="ml-0.5 fill-white" />
            </div>
            <span className="rounded-full bg-black/65 px-3 py-1 text-[11px] font-bold text-white/90">
              Data Saver · Tap to play
            </span>
          </div>
        )}

        {/* Play/Pause feedback */}
        <AnimatePresence>
          {showPlayPauseIcon && (
            <motion.div
              initial={{ scale: 0.65, opacity: 0 }}
              animate={{ scale: 1.05, opacity: 1 }}
              exit={{ scale: 0.85, opacity: 0 }}
              className="pointer-events-none absolute left-1/2 top-1/2 flex h-20 w-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md"
            >
              {showPlayPauseIcon === 'play' ? (
                <Play size={34} className="ml-1 fill-white" />
              ) : (
                <Pause size={34} className="fill-white" />
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Double-tap heart */}
        <AnimatePresence>
          {heartAnim && (
            <motion.div
              key={heartAnim.id}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: [0, 1.35, 1], opacity: [0, 1, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.8 }}
              style={{ left: heartAnim.x - 46, top: heartAnim.y - 46 }}
              className="pointer-events-none absolute z-30 text-rose-500 drop-shadow-2xl"
            >
              <Heart size={92} className="fill-current" />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Auto-scroll, Speed & Mute Controls */}
        <div className="absolute right-4 top-16 z-20 flex items-center gap-2">
          {!socialEmbed && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleAutoScroll();
              }}
              aria-pressed={autoScroll}
              aria-label={
                autoScroll
                  ? 'Auto-scroll is on: moves to next video when finished'
                  : 'Loop is on: repeats current video'
              }
              title={autoScroll ? 'Auto-scroll next video (ON)' : 'Loop current video (ON)'}
              className={`flex h-9 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold backdrop-blur-md border transition-colors cursor-pointer ${
                autoScroll
                  ? 'bg-[#EC4899]/85 border-[#EC4899]/60 text-white'
                  : 'bg-black/55 border-white/15 text-white/85 hover:bg-black/75'
              }`}
            >
              {autoScroll ? <SkipForward size={13} /> : <Repeat1 size={13} />}
              <span>{autoScroll ? 'Auto' : 'Loop'}</span>
            </button>
          )}
          {!socialEmbed && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPlaybackSpeed((s) => (s === 1 ? 1.5 : s === 1.5 ? 2 : 1));
              }}
              aria-label={`Playback speed ${playbackSpeed}x`}
              className="flex h-9 min-w-[38px] items-center justify-center rounded-full bg-black/55 px-2 text-[11px] font-bold text-white backdrop-blur-md border border-white/15 tabular-nums cursor-pointer"
            >
              {playbackSpeed}×
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md border border-white/15 cursor-pointer"
          >
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} className="text-[#EC4899]" />}
          </button>
        </div>

        {/* Bottom-left metadata */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-5 left-4 right-20 z-20 space-y-2 text-left text-white"
        >
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate(`/profile/${reel.user_id}`)}
              className="flex items-center gap-2 cursor-pointer"
            >
              <Avatar
                src={reel.avatar_url}
                name={reel.display_name || reel.username}
                size="md"
                ring
              />
              <span className="flex items-center gap-1 font-display text-sm font-bold">
                <span>@{reel.username}</span>
                {reel.is_verified && <VerifiedBadge size={13} />}
              </span>
            </button>

            {!isMine && (
              <button
                type="button"
                onClick={() => onToggleFollow(reel.user_id)}
                className={`min-h-[30px] rounded-lg px-3 text-xs font-bold transition-colors cursor-pointer ${
                  followStatus === 'following' || followStatus === 'requested'
                    ? 'border border-white/35 bg-black/40 text-white/85'
                    : 'border border-white/80 bg-white/15 text-white hover:bg-white hover:text-black'
                }`}
              >
                {followStatus === 'requested'
                  ? 'Requested'
                  : followStatus === 'following'
                  ? 'Following'
                  : 'Follow'}
              </button>
            )}
          </div>

          {(() => {
            const cleanReelCaption = stripEmbeddedAudioTag(reel.caption);
            if (!cleanReelCaption) return null;
            return (
              <div className="text-sm leading-snug text-white/95">
                <p className={expandedCaption ? 'whitespace-pre-line' : 'line-clamp-2'}>
                  <RichText text={cleanReelCaption} />
                </p>
                {cleanReelCaption.length > 80 && (
                  <button
                    type="button"
                    onClick={() => setExpandedCaption((p) => !p)}
                    className="text-xs font-semibold text-white/70 hover:text-white cursor-pointer"
                  >
                    {expandedCaption ? 'less' : 'more'}
                  </button>
                )}
              </div>
            );
          })()}

          <div className="flex flex-wrap items-center gap-2.5 text-xs text-white/85">
            {reel.location && (
              <button
                type="button"
                onClick={() => navigate(`/explore?q=${encodeURIComponent(reel.location!)}`)}
                className="inline-flex items-center gap-1 hover:text-[#EC4899] transition-colors cursor-pointer"
              >
                <MapPin size={12} className="text-[#EC4899]" />
                <span>{reel.location}</span>
              </button>
            )}
            {hasSoundstripe && musicAttachment ? (
              <MusicChip
                title={musicAttachment.title}
                artist={musicAttachment.artist_name}
                playing={shouldPlay && !muted}
                showPlayButton={false}
                variant="overlay"
                onOpenSoundSheet={() => onOpenSoundSheet(musicAttachment)}
              />
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <Music size={12} className="text-[#EC4899]" />
                <span className="truncate max-w-[190px]">
                  {reel.audioTitle || `Original Audio · @${reel.username}`}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Right rail controls */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-3 bottom-6 z-20 flex flex-col items-center gap-3.5 text-white"
        >
          <button
            type="button"
            onClick={() => onToggleLike(reel.id)}
            aria-label="Like reel"
            className="flex flex-col items-center gap-0.5 cursor-pointer"
          >
            <motion.div whileTap={{ scale: 1.25 }} className="flex h-11 w-11 items-center justify-center">
              <Heart
                size={28}
                className={reel.liked_by_me ? 'fill-[#EC4899] text-[#EC4899]' : 'text-white'}
              />
            </motion.div>
            <span className="text-[11px] font-bold tabular-nums drop-shadow">
              {reel.hide_likes && !isMine ? 'Likes' : formatCount(reel.likes_count)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenComments(reel)}
            aria-label="Comments"
            className="flex flex-col items-center gap-0.5 cursor-pointer"
          >
            <div className="flex h-11 w-11 items-center justify-center">
              <MessageCircle size={27} />
            </div>
            <span className="text-[11px] font-bold tabular-nums drop-shadow">
              {formatCount(reel.comments_count)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenShare(reel)}
            aria-label="Share reel"
            className="flex h-11 w-11 items-center justify-center cursor-pointer"
          >
            <Send size={25} />
          </button>

          <button
            type="button"
            onClick={() => onToggleSave(reel.id)}
            aria-label={reel.saved_by_me ? 'Unsave reel' : 'Save reel'}
            className="flex h-11 w-11 items-center justify-center cursor-pointer"
          >
            <Bookmark
              size={25}
              className={reel.saved_by_me ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-white'}
            />
          </button>

          {!socialEmbed && (
            <button
              type="button"
              onClick={() => navigate(`/studio?remix=${encodeURIComponent(reel.id)}`)}
              aria-label="Duet or Remix in Studio"
              className="flex flex-col items-center gap-0.5 cursor-pointer"
            >
              <div className="flex h-11 w-11 items-center justify-center">
                <Scissors size={23} />
              </div>
              <span className="text-[10.5px] font-bold drop-shadow">Duet</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenMenu(reel)}
            aria-label="More options"
            className="flex h-11 w-11 items-center justify-center cursor-pointer"
          >
            <MoreHorizontal size={22} />
          </button>
        </div>

        {/* Interactive bottom playback scrubber */}
        <div
          onClick={(e) => {
            e.stopPropagation();
            const v = videoRef.current;
            if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            v.currentTime = ratio * v.duration;
            setProgress(ratio * 100);
          }}
          className="absolute bottom-0 left-0 right-0 z-20 flex h-5 items-end cursor-pointer"
        >
          <div className="h-[3px] w-full bg-white/20">
            <div
              className="h-full bg-brand-gradient transition-all duration-100 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

export function Reels() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { showToast } = useToast();

  const [reels, setReels] = useState<ReelFeedEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const { dataSaver } = useDataSaver();
  const [muted, setMuted] = useState(() => getGlobalMediaMuted());
  const [autoScroll, setAutoScroll] = useState(() => {
    try {
      const saved = localStorage.getItem('tc_reels_auto_scroll');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });

  const [followStateMap, setFollowStateMap] = useState<Record<string, FollowRelationStatus>>({});
  const [activeCommentsPost, setActiveCommentsPost] = useState<FeedPost | null>(null);
  const [sharePost, setSharePost] = useState<FeedPost | null>(null);
  const [menuPost, setMenuPost] = useState<FeedPost | null>(null);
  const [activeSound, setActiveSound] = useState<ContentMusicAttachment | null>(null);
  const [feedTab, setFeedTab] = useState<'for_you' | 'following'>('for_you');

  const visibleReels = useMemo(() => {
    if (feedTab === 'for_you') return reels;
    return reels.filter(
      (r) => followStateMap[r.user_id] === 'following' || r.isFollowing
    );
  }, [feedTab, followStateMap, reels]);

  const reelIds = useMemo(() => reels.map((r) => r.id), [reels]);
  const { musicMap, refreshPostMusic, removePostMusicLocal } = usePostMusicMap(reelIds);

  useEffect(() => {
    const unsub = subscribeGlobalMediaMuted(setMuted);
    return () => {
      unsub();
      stopAllMusic();
    };
  }, []);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const skipRef = useRef(0);
  const programmaticScrollRef = useRef<{ target: number; timer: number | null }>({
    target: -1,
    timer: null,
  });
  const pendingAdvanceRef = useRef(false);

  useEffect(() => {
    return () => {
      if (programmaticScrollRef.current.timer) {
        window.clearTimeout(programmaticScrollRef.current.timer);
      }
    };
  }, []);

  const fetchReelsPage = useCallback(
    async (skip: number, append: boolean) => {
      if (!isSupabaseConfigured) {
        setReels(mapSeedReels());
        setLoading(false);
        setHasMore(false);
        return;
      }

      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const [{ data, error }, followsRes] = await Promise.all([
          supabase
            .from('feed_posts')
            .select(REEL_SELECT)
            .eq('is_reel', true)
            .order('created_at', { ascending: false })
            .range(skip, skip + REELS_PAGE_SIZE - 1),
          !append && userId
            ? supabase.from('follows').select('following_id').eq('follower_id', userId)
            : Promise.resolve({ data: null }),
        ]);

        if (error) throw error;

        if (!append && followsRes.data) {
          const map: Record<string, FollowRelationStatus> = {};
          for (const row of followsRes.data as Array<{ following_id: string }>) {
            map[String(row.following_id)] = 'following';
          }
          setFollowStateMap(map);
        }

        const remoteRows = ((data ?? []) as FeedPost[]).map(mapSupabaseReel);
        setHasMore(remoteRows.length === REELS_PAGE_SIZE);
        skipRef.current = skip + remoteRows.length;

        if (!append) {
          if (remoteRows.length > 0) {
            setReels(remoteRows);
          } else {
            setReels(mapSeedReels());
            setHasMore(false);
          }
        } else if (remoteRows.length > 0) {
          setReels((prev) => {
            const seen = new Set(prev.map((r) => r.id));
            return [...prev, ...remoteRows.filter((r) => !seen.has(r.id))];
          });
        }
      } catch {
        if (!append) setReels(mapSeedReels());
        setHasMore(false);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    fetchReelsPage(0, false);
  }, [fetchReelsPage]);

  const scrollToReelIndex = useCallback(
    (targetIdx: number) => {
      const el = containerRef.current;
      if (!el || visibleReels.length === 0) return;
      const clamped = Math.max(0, Math.min(visibleReels.length - 1, targetIdx));
      if (programmaticScrollRef.current.timer) {
        window.clearTimeout(programmaticScrollRef.current.timer);
      }
      programmaticScrollRef.current.target = clamped;
      programmaticScrollRef.current.timer = window.setTimeout(() => {
        programmaticScrollRef.current.target = -1;
        programmaticScrollRef.current.timer = null;
      }, 750);
      setActiveIndex(clamped);
      el.scrollTo({ top: clamped * el.clientHeight, behavior: 'smooth' });
      if (feedTab === 'for_you' && clamped >= visibleReels.length - 3 && hasMore && !loadingMore) {
        void fetchReelsPage(skipRef.current, true);
      }
    },
    [feedTab, fetchReelsPage, hasMore, loadingMore, visibleReels.length]
  );

  // If user reached the last loaded reel while more were fetching, auto-advance once appended
  useEffect(() => {
    if (!pendingAdvanceRef.current || loadingMore) return;
    pendingAdvanceRef.current = false;
    if (activeIndex < visibleReels.length - 1) {
      scrollToReelIndex(activeIndex + 1);
    } else if (visibleReels.length > 1) {
      scrollToReelIndex(0);
    }
  }, [activeIndex, loadingMore, scrollToReelIndex, visibleReels.length]);

  const handleToggleAutoScroll = useCallback(() => {
    setAutoScroll((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('tc_reels_auto_scroll', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      showToast(
        next ? 'Auto-scroll ON · Next video plays automatically' : 'Loop ON · Current video repeats',
        'info'
      );
      return next;
    });
  }, [showToast]);

  const handleVideoEnded = useCallback(
    (endedReelId: string) => {
      if (!autoScroll) return;
      if (activeSound || menuPost || activeCommentsPost || sharePost) return;
      const idx = visibleReels.findIndex((r) => r.id === endedReelId);
      if (idx === -1 || idx !== activeIndex) return;

      if (idx < visibleReels.length - 1) {
        scrollToReelIndex(idx + 1);
      } else if (feedTab === 'for_you' && hasMore) {
        pendingAdvanceRef.current = true;
        if (!loadingMore) {
          void fetchReelsPage(skipRef.current, true);
        }
      } else if (visibleReels.length > 1) {
        scrollToReelIndex(0);
      }
    },
    [
      activeCommentsPost,
      activeIndex,
      activeSound,
      autoScroll,
      feedTab,
      fetchReelsPage,
      hasMore,
      loadingMore,
      menuPost,
      scrollToReelIndex,
      sharePost,
      visibleReels,
    ]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (activeSound || menuPost || activeCommentsPost || sharePost) return;

      if (e.key === 'ArrowDown' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        scrollToReelIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        scrollToReelIndex(activeIndex - 1);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setGlobalMediaMuted(!muted);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeCommentsPost, activeIndex, activeSound, menuPost, muted, scrollToReelIndex, sharePost]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el || el.clientHeight === 0) return;
    const idx = Math.round(el.scrollTop / el.clientHeight);
    if (programmaticScrollRef.current.target !== -1) {
      if (idx === programmaticScrollRef.current.target) {
        if (programmaticScrollRef.current.timer) {
          window.clearTimeout(programmaticScrollRef.current.timer);
          programmaticScrollRef.current.timer = null;
        }
        programmaticScrollRef.current.target = -1;
      }
      return;
    }
    if (idx !== activeIndex && idx >= 0 && idx < visibleReels.length) {
      pendingAdvanceRef.current = false;
      setActiveIndex(idx);
      if (feedTab === 'for_you' && idx >= visibleReels.length - 3 && hasMore && !loadingMore) {
        void fetchReelsPage(skipRef.current, true);
      }
    }
  };

  const handleToggleLike = async (reelId: string) => {
    const target = reels.find((r) => r.id === reelId);
    if (!target) return;
    const nextLiked = !target.liked_by_me;
    const delta = nextLiked ? 1 : -1;

    setReels((prev) =>
      prev.map((r) =>
        r.id === reelId
          ? { ...r, liked_by_me: nextLiked, likes_count: Math.max(0, r.likes_count + delta) }
          : r
      )
    );

    if (!user || !isSupabaseConfigured || reelId.startsWith('reel-') || reelId.startsWith('user-reel-')) {
      return;
    }

    try {
      if (nextLiked) {
        const { error } = await supabase.from('post_likes').insert({ post_id: reelId, user_id: user.id });
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('post_likes')
          .delete()
          .eq('post_id', reelId)
          .eq('user_id', user.id);
        if (error) throw error;
      }
    } catch {
      setReels((prev) =>
        prev.map((r) =>
          r.id === reelId
            ? { ...r, liked_by_me: target.liked_by_me, likes_count: target.likes_count }
            : r
        )
      );
      showToast('Could not update like right now.', 'error');
    }
  };

  const handleToggleSave = async (reelId: string) => {
    const target = reels.find((r) => r.id === reelId);
    if (!target) return;
    const nextSaved = !target.saved_by_me;

    setReels((prev) =>
      prev.map((r) => (r.id === reelId ? { ...r, saved_by_me: nextSaved } : r))
    );

    if (!user || !isSupabaseConfigured || reelId.startsWith('reel-') || reelId.startsWith('user-reel-')) {
      showToast(nextSaved ? 'Saved to bookmarks 🔖' : 'Removed from saved', 'info');
      return;
    }

    try {
      if (nextSaved) {
        await supabase.from('saved_posts').insert({ user_id: user.id, post_id: reelId });
        showToast('Saved to bookmarks 🔖', 'success');
      } else {
        await supabase.from('saved_posts').delete().eq('user_id', user.id).eq('post_id', reelId);
        showToast('Removed from saved', 'info');
      }
    } catch {
      setReels((prev) =>
        prev.map((r) => (r.id === reelId ? { ...r, saved_by_me: target.saved_by_me } : r))
      );
    }
  };

  const handleToggleFollow = async (targetUserId: string) => {
    const curr: FollowRelationStatus = followStateMap[targetUserId] ?? 'none';
    if (!user || !isSupabaseConfigured || targetUserId.startsWith('seed')) {
      setFollowStateMap((prev) => ({
        ...prev,
        [targetUserId]: curr === 'following' ? 'none' : 'following',
      }));
      return;
    }

    try {
      if (curr === 'requested') {
        setFollowStateMap((prev) => ({ ...prev, [targetUserId]: 'none' }));
        await cancelFollowRequestRpc(targetUserId);
      } else if (curr === 'following') {
        setFollowStateMap((prev) => ({ ...prev, [targetUserId]: 'none' }));
        await unfollowUser(user.id, targetUserId);
      } else {
        setFollowStateMap((prev) => ({ ...prev, [targetUserId]: 'following' }));
        const nextStatus = await followUserRpc(targetUserId);
        setFollowStateMap((prev) => ({ ...prev, [targetUserId]: nextStatus }));
      }
    } catch (err) {
      setFollowStateMap((prev) => ({ ...prev, [targetUserId]: curr }));
      showToast(getFriendlyFollowError(err), 'error');
    }
  };

  return (
    <MobileShell desktopWidth="full">
      <div className="relative h-dvh sm:h-[calc(100dvh-2rem)] md:my-4 md:mx-auto md:max-w-[460px] md:rounded-3xl md:border md:border-white/10 md:shadow-2xl w-full overflow-hidden bg-black text-white pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))] md:pb-0">
        {/* Top Bar Overlay */}
        <header className="pointer-events-none absolute top-0 left-0 right-0 z-30 flex h-14 items-center justify-between px-4 bg-gradient-to-b from-black/75 via-black/30 to-transparent">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/home'))}
              aria-label="Back"
              className="flex h-11 w-11 items-center justify-center rounded-full text-white hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft size={20} />
            </button>
          </div>
          <div className="pointer-events-auto flex items-center gap-4 text-sm font-bold">
            <button
              type="button"
              onClick={() => {
                setFeedTab('for_you');
                setActiveIndex(0);
                containerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
              }}
              className={`relative py-1 whitespace-nowrap cursor-pointer ${
                feedTab === 'for_you' ? 'text-white' : 'text-white/55 hover:text-white/85'
              }`}
            >
              For You
              {feedTab === 'for_you' && (
                <span className="absolute bottom-0 left-1/2 h-0.5 w-5 -translate-x-1/2 rounded-full bg-[#EC4899]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setFeedTab('following');
                setActiveIndex(0);
                containerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
              }}
              className={`relative py-1 whitespace-nowrap cursor-pointer ${
                feedTab === 'following' ? 'text-white' : 'text-white/55 hover:text-white/85'
              }`}
            >
              Following
              {feedTab === 'following' && (
                <span className="absolute bottom-0 left-1/2 h-0.5 w-5 -translate-x-1/2 rounded-full bg-[#EC4899]" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('/studio')}
            aria-label="Open Video Studio"
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full bg-white/15 backdrop-blur-md text-white hover:bg-white/25 cursor-pointer"
          >
            <Camera size={19} />
          </button>
        </header>

        {loading ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#EC4899]" />
          </div>
        ) : visibleReels.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <p className="text-sm font-semibold text-white/80">
              No Reels from accounts you follow yet.
            </p>
            <button
              type="button"
              onClick={() => setFeedTab('for_you')}
              className="min-h-[40px] rounded-xl bg-[#EC4899] px-4 text-xs font-bold text-white cursor-pointer"
            >
              Switch to For You
            </button>
          </div>
        ) : (
          <div
            ref={containerRef}
            onScroll={handleScroll}
            className="no-scrollbar h-full w-full snap-y snap-mandatory overflow-y-auto"
          >
            {visibleReels.map((reel, idx) => (
              <ReelSlide
                key={reel.id}
                reel={reel}
                musicAttachment={
                  musicMap[reel.id] ?? parseEmbeddedAudioAttachment(reel.id, reel.caption)
                }
                isActive={idx === activeIndex}
                isNextPreload={idx === activeIndex + 1}
                isOnlyReel={visibleReels.length <= 1 && !hasMore}
                autoScroll={autoScroll}
                modalPaused={Boolean(activeSound || menuPost || activeCommentsPost || sharePost)}
                dataSaver={dataSaver}
                muted={muted}
                followStatus={
                  followStateMap[reel.user_id] ?? (reel.isFollowing ? 'following' : 'none')
                }
                currentUserId={user?.id}
                onToggleAutoScroll={handleToggleAutoScroll}
                onVideoEnded={handleVideoEnded}
                onToggleMute={() => setGlobalMediaMuted(!muted)}
                onToggleLike={handleToggleLike}
                onToggleSave={handleToggleSave}
                onToggleFollow={handleToggleFollow}
                onOpenComments={(r) => setActiveCommentsPost(r)}
                onOpenShare={(r) => setSharePost(r)}
                onOpenMenu={(r) => setMenuPost(r)}
                onOpenSoundSheet={(att) => setActiveSound(att)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Desktop Theater Up/Down Navigation Controls */}
      {visibleReels.length > 1 && (
        <div className="hidden md:flex fixed right-6 top-1/2 -translate-y-1/2 z-30 flex-col items-center gap-2.5">
          <button
            type="button"
            disabled={activeIndex <= 0}
            onClick={() => scrollToReelIndex(activeIndex - 1)}
            aria-label="Previous reel"
            title="Previous reel (↑ or K)"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white backdrop-blur-md hover:bg-black/85 disabled:opacity-30 transition-all cursor-pointer"
          >
            <ChevronUp size={22} />
          </button>
          <span className="rounded-full bg-black/60 px-2.5 py-0.5 text-[10.5px] font-bold text-white/85 tabular-nums backdrop-blur-sm">
            {activeIndex + 1}/{visibleReels.length}
          </span>
          <button
            type="button"
            disabled={activeIndex >= visibleReels.length - 1}
            onClick={() => scrollToReelIndex(activeIndex + 1)}
            aria-label="Next reel"
            title="Next reel (↓ or J)"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white backdrop-blur-md hover:bg-black/85 disabled:opacity-30 transition-all cursor-pointer"
          >
            <ChevronDown size={22} />
          </button>
        </div>
      )}

      <AnimatePresence>
        {activeCommentsPost && (
          <CommentsSheet
            post={activeCommentsPost}
            onClose={() => setActiveCommentsPost(null)}
            onCommentCountChange={(postId, delta) =>
              setReels((prev) =>
                prev.map((r) =>
                  r.id === postId
                    ? { ...r, comments_count: Math.max(0, r.comments_count + delta) }
                    : r
                )
              )
            }
          />
        )}
      </AnimatePresence>

      {sharePost && <ShareSheet post={sharePost} onClose={() => setSharePost(null)} />}

      {menuPost && (
        <PostMenu
          post={menuPost}
          musicAttachment={
            musicMap[menuPost.id] ?? parseEmbeddedAudioAttachment(menuPost.id, menuPost.caption)
          }
          onMusicUpdated={refreshPostMusic}
          onMusicRemoved={removePostMusicLocal}
          onClose={() => setMenuPost(null)}
          onToggleSave={handleToggleSave}
          onPostUpdated={(id, patch) =>
            setReels((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
          }
          onDeletePost={async (id) => {
            const targetReel = reels.find((r) => r.id === id);
            setReels((prev) => prev.filter((r) => r.id !== id));
            if (user && isSupabaseConfigured && !id.startsWith('reel-')) {
              const { error: delErr } = await supabase
                .from('posts')
                .delete()
                .eq('id', id)
                .eq('user_id', user.id);
              if (!delErr) {
                if (targetReel) {
                  void deleteMedia([
                    targetReel.videoUrl,
                    targetReel.posterUrl,
                    targetReel.media_url,
                    ...(targetReel.media?.map((m) => m.url) ?? []),
                  ]);
                }
                showToast('Reel deleted', 'info');
              }
            }
          }}
          onUserBlocked={(blockedId) =>
            setReels((prev) => prev.filter((r) => r.user_id !== blockedId))
          }
          onNotInterested={(id) => {
            try {
              const raw = localStorage.getItem('tc_hidden_post_ids');
              const list = raw ? (JSON.parse(raw) as string[]) : [];
              if (!list.includes(id)) {
                localStorage.setItem('tc_hidden_post_ids', JSON.stringify([...list, id].slice(-150)));
              }
            } catch {
              // ignore storage errors
            }
            setReels((prev) => prev.filter((r) => r.id !== id));
          }}
        />
      )}

      {activeSound && (
        <SoundSheet
          songId={activeSound.song_id}
          initialTitle={activeSound.title}
          initialArtist={activeSound.artist_name}
          initialDurationSec={activeSound.duration_sec}
          onClose={() => setActiveSound(null)}
        />
      )}

      <BottomNav />
    </MobileShell>
  );
}
