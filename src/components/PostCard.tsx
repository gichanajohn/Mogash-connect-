import {
  Bookmark,
  Heart,
  Languages,
  Loader2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Music,
  Pause,
  Pin,
  Play,
  Send,
  Users,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { usePostMusicMap } from '../hooks/useContentMusic';
import { useDataSaver } from '../hooks/useDataSaver';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useProfileStyle } from '../hooks/useProfileStyles';
import { useToast } from '../hooks/useToast';
import {
  getAudioPlaybackState,
  getGlobalMediaMuted,
  pauseCurrentMusic,
  setCurrentMusicVolume,
  setGlobalMediaMuted,
  startAudioSegment,
  stopAllMusic,
  subscribeAudioPlayback,
  subscribeGlobalMediaMuted,
} from '../lib/audioPreview';
import { parseEmbeddedFilter } from '../lib/filters';
import {
  parseEmbeddedAudioAttachment,
  resolveSongs,
  searchGlobalMusicCatalog,
  stripEmbeddedAudioTag,
  type ContentMusicAttachment,
} from '../lib/music';
import { translateTextWithAi, type TargetLang } from '../lib/aiEngine';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { formatTimeAgo } from '../lib/timeUtils';
import type { FeedPost, PostTagUser } from '../lib/types';
import { AvatarRing } from './AvatarRing';
import { MediaCarousel } from './MediaCarousel';
import { MusicChip } from './music/MusicChip';
import { SoundSheet } from './music/SoundSheet';
import { PostMenu } from './PostMenu';
import { PostReactionsBar } from './PostReactionsBar';
import { RichText } from './RichText';
import { ShareSheet } from './ShareSheet';
import { VerifiedBadge } from './VerifiedBadge';

interface PostCardProps {
  post: FeedPost;
  musicAttachment?: ContentMusicAttachment | null;
  onMusicUpdated?: (postId: string) => void;
  onMusicRemoved?: (postId: string) => void;
  onToggleLike: (postId: string) => void;
  onToggleSave?: (postId: string) => void;
  onOpenComments: (post: FeedPost) => void;
  onPostUpdated?: (postId: string, patch: Partial<FeedPost>) => void;
  onDeletePost?: (postId: string) => void;
  onUserBlocked?: (blockedUserId: string) => void;
  onNotInterested?: (postId: string) => void;
}

export const PostCard = memo(function PostCard({
  post,
  musicAttachment,
  onMusicUpdated,
  onMusicRemoved,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onPostUpdated,
  onDeletePost,
  onUserBlocked,
  onNotInterested,
}: PostCardProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { dataSaver } = useDataSaver();
  const { showToast } = useToast();
  const authorStyle = useProfileStyle(post.user_id);

  // If caller already batched post_music, pass [] to avoid extra query
  const {
    musicMap: fallbackMusicMap,
    refreshPostMusic: fallbackRefreshMusic,
    removePostMusicLocal: fallbackRemoveMusic,
  } = usePostMusicMap(musicAttachment === undefined ? [post.id] : []);

  const embeddedMusic = useMemo(
    () => parseEmbeddedAudioAttachment(post.id, post.caption),
    [post.id, post.caption]
  );
  const resolvedRemoteMusic =
    musicAttachment !== undefined ? musicAttachment : (fallbackMusicMap[post.id] ?? null);
  const effectiveMusic = resolvedRemoteMusic ?? embeddedMusic;

  const [menuOpen, setMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [soundSheetOpen, setSoundSheetOpen] = useState(false);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [taggedUsers, setTaggedUsers] = useState<PostTagUser[]>([]);
  const [tagsModalOpen, setTagsModalOpen] = useState(false);
  const [translateMenuOpen, setTranslateMenuOpen] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translatedText, setTranslatedText] = useState<string | null>(null);
  const [translatedLang, setTranslatedLang] = useState<TargetLang | null>(null);

  useEscapeKey(tagsModalOpen, () => setTagsModalOpen(false));

  useEffect(() => {
    setTranslateMenuOpen(false);
    setTranslatedText(null);
    setTranslatedLang(null);
    setCaptionExpanded(false);
  }, [post.id, post.caption]);

  // Legacy [audio:title|artist|url] fallback ONLY when 3rd field is an actual audio URL
  const legacyAudioMatch = post.caption?.match(/\[audio:([^|\]]*)\|([^|\]]*)\|([^|\]]+)\]/);
  const matchedLegacyUrl = legacyAudioMatch?.[3]?.trim() || '';
  const hasValidLegacyTagUrl = /^https?:\/\//i.test(matchedLegacyUrl) || matchedLegacyUrl.startsWith('/');
  const legacySongTitle = !effectiveMusic
    ? post.audio_title || (hasValidLegacyTagUrl ? legacyAudioMatch?.[1] || null : null)
    : null;
  const legacySongArtist = !effectiveMusic
    ? post.audio_artist || (hasValidLegacyTagUrl ? legacyAudioMatch?.[2] || null : null)
    : null;
  const legacySongUrl = !effectiveMusic
    ? post.audio_url || (hasValidLegacyTagUrl ? matchedLegacyUrl : null)
    : null;
  const displayCaption = stripEmbeddedAudioTag(post.caption) || null;

  const articleRef = useRef<HTMLElement | null>(null);
  const mediaContainerRef = useRef<HTMLDivElement | null>(null);
  const videoPlayingRef = useRef(false);
  const userStartedVideoRef = useRef(false);
  const isImageVisibleRef = useRef(false);
  const userPausedHereRef = useRef(false);

  const [playback, setPlayback] = useState(() => getAudioPlaybackState());
  const [globalMuted, setGlobalMuted] = useState(() => getGlobalMediaMuted());
  const [unavailableAudio, setUnavailableAudio] = useState(false);

  const musicKey = `post-${post.id}`;
  const musicKeyRef = useRef(musicKey);
  musicKeyRef.current = musicKey;
  const fallbackPreviewUrlRef = useRef<string | null>(null);
  const hasVideo = Boolean(
    post.is_reel ||
      post.media_type === 'video' ||
      (Array.isArray(post.media) && post.media.some((m) => m.kind === 'video'))
  );

  useEffect(() => {
    setUnavailableAudio(false);
    fallbackPreviewUrlRef.current = null;
  }, [effectiveMusic?.song_id]);

  useEffect(() => {
    const unsubAudio = subscribeAudioPlayback(setPlayback);
    const unsubMute = subscribeGlobalMediaMuted(setGlobalMuted);
    return () => {
      unsubAudio();
      unsubMute();
    };
  }, []);

  // Only stop audio when this PostCard actually unmounts (never on re-renders)
  useEffect(() => {
    return () => {
      if (getAudioPlaybackState().activeKey === musicKeyRef.current) {
        stopAllMusic();
      }
    };
  }, []);

  // Silently pre-warm previewUrl in memory (NO autoplay) so tapping Play fires synchronously inside the user gesture
  useEffect(() => {
    if (!effectiveMusic?.song_id || hasVideo || dataSaver) return;
    let cancelled = false;
    const query = `${effectiveMusic.title} ${effectiveMusic.artist_name}`.trim();
    resolveSongs([effectiveMusic.song_id], false)
      .then(async ({ tracksById }) => {
        if (cancelled) return;
        const resolved = tracksById[effectiveMusic.song_id]?.previewUrl;
        if (resolved) {
          fallbackPreviewUrlRef.current = resolved;
          return;
        }
        if (query) {
          const matches = await searchGlobalMusicCatalog({ q: query, region: 'kenya', limit: 3 });
          if (!cancelled) {
            fallbackPreviewUrlRef.current = matches.find((t) => Boolean(t.previewUrl))?.previewUrl ?? null;
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [dataSaver, effectiveMusic?.artist_name, effectiveMusic?.song_id, effectiveMusic?.title, hasVideo]);

  // Stop manually started song automatically only after the post enters view and then genuinely scrolls offscreen
  const hasAttachedMusic = Boolean(effectiveMusic || legacySongUrl);
  useEffect(() => {
    const el = mediaContainerRef.current ?? articleRef.current;
    if (!el || !hasAttachedMusic) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        const ratio = entry?.intersectionRatio ?? 0;
        const reached = Boolean(entry?.isIntersecting && ratio >= 0.35);
        const passed = !entry?.isIntersecting || ratio < 0.08;

        if (reached) {
          isImageVisibleRef.current = true;
        } else if (passed && isImageVisibleRef.current) {
          isImageVisibleRef.current = false;
          userPausedHereRef.current = false;
          if (getAudioPlaybackState().activeKey === musicKey) {
            stopAllMusic();
          }
        }
      },
      { threshold: [0, 0.08, 0.35] }
    );

    observer.observe(el);
    return () => {
      isImageVisibleRef.current = false;
      observer.disconnect();
    };
  }, [hasAttachedMusic, musicKey]);

  const isMine = user?.id === post.user_id;

  // Fetch tagged users on this post if remote post
  useEffect(() => {
    if (
      !isSupabaseConfigured ||
      post.id.startsWith('seed-') ||
      post.id.startsWith('local-') ||
      post.id.startsWith('b0000000-')
    ) {
      return;
    }
    let cancelled = false;
    supabase
      .from('post_tags')
      .select('user_id, profiles:user_id(username, display_name, avatar_url, is_verified)')
      .eq('post_id', post.id)
      .then(({ data, error }) => {
        if (cancelled || error || !data) return;
        const mapped: PostTagUser[] = [];
        for (const row of data as Array<Record<string, unknown>>) {
          const rawProf = row.profiles as
            | Record<string, unknown>
            | Array<Record<string, unknown>>
            | null
            | undefined;
          const prof = Array.isArray(rawProf) ? rawProf[0] : rawProf;
          if (!prof?.username) continue;
          mapped.push({
            user_id: String(row.user_id),
            username: String(prof.username),
            display_name: prof.display_name ? String(prof.display_name) : undefined,
            avatar_url: prof.avatar_url ? String(prof.avatar_url) : null,
            is_verified: Boolean(prof.is_verified),
          });
        }
        setTaggedUsers(mapped);
      });

    return () => {
      cancelled = true;
    };
  }, [post.id]);

  const startSoundstripeAudio = useCallback(
    async (explicitUserUnmute = false, forceRefresh = false) => {
      if (!effectiveMusic) return;
      if (unavailableAudio) setUnavailableAudio(false);
      const mutedArg = hasVideo ? (explicitUserUnmute ? false : getGlobalMediaMuted()) : false;
      const fallbackQuery = `${effectiveMusic.title} ${effectiveMusic.artist_name}`.trim();
      const ok = await startAudioSegment({
        key: musicKey,
        previewUrl: post.audio_url ?? fallbackPreviewUrlRef.current ?? null,
        songId: effectiveMusic.song_id,
        fallbackQuery: fallbackQuery || undefined,
        startSec: effectiveMusic.start_sec,
        clipSec: effectiveMusic.clip_sec,
        volume: effectiveMusic.music_volume > 0 ? effectiveMusic.music_volume : 1,
        muted: mutedArg,
        loop: true,
        maxPreviewSec: hasVideo ? 90 : 30,
        forceRefresh,
        onError: () => {
          setUnavailableAudio(true);
          if (explicitUserUnmute) {
            showToast('Could not load song preview. Tap again to retry.', 'error');
          }
        },
      });
      if (!ok && explicitUserUnmute && getAudioPlaybackState().blockedKey === musicKey) {
        showToast('Tap Play song on the image to allow sound.', 'info');
      }
    },
    [effectiveMusic, hasVideo, musicKey, post.audio_url, showToast, unavailableAudio]
  );

  const handleChipTogglePlay = async () => {
    if (!effectiveMusic) return;

    if (hasVideo) {
      const nextMuted = !globalMuted;
      setGlobalMediaMuted(nextMuted);
      if (nextMuted) {
        setCurrentMusicVolume(effectiveMusic.music_volume, true);
      } else if (videoPlayingRef.current) {
        if (getAudioPlaybackState().activeKey === musicKey) {
          setCurrentMusicVolume(effectiveMusic.music_volume, false);
        } else {
          await startSoundstripeAudio(true, unavailableAudio);
        }
      } else {
        await startSoundstripeAudio(true, unavailableAudio);
      }
      return;
    }

    const activePlaying = playback.activeKey === musicKey && playback.playing;
    if (activePlaying) {
      userPausedHereRef.current = true;
      pauseCurrentMusic();
    } else {
      userPausedHereRef.current = false;
      await startSoundstripeAudio(true, unavailableAudio);
    }
  };

  const handleVideoPlayStateChange = useCallback(
    (playing: boolean) => {
      videoPlayingRef.current = playing;
      if (!effectiveMusic || unavailableAudio) return;
      if (playing) {
        if (dataSaver && !userStartedVideoRef.current) return;
        if (!getGlobalMediaMuted()) {
          void startSoundstripeAudio(false);
        }
      } else if (getAudioPlaybackState().activeKey === musicKey) {
        pauseCurrentMusic();
      }
    },
    [dataSaver, effectiveMusic, musicKey, startSoundstripeAudio, unavailableAudio]
  );

  const handleVideoMuteChange = useCallback(
    (nextMuted: boolean) => {
      if (!effectiveMusic || unavailableAudio) return;
      if (nextMuted) {
        if (getAudioPlaybackState().activeKey === musicKey) {
          setCurrentMusicVolume(effectiveMusic.music_volume, true);
        }
      } else if (videoPlayingRef.current) {
        if (getAudioPlaybackState().activeKey === musicKey && getAudioPlaybackState().playing) {
          setCurrentMusicVolume(effectiveMusic.music_volume, false);
        } else {
          void startSoundstripeAudio(true);
        }
      }
    },
    [effectiveMusic, musicKey, startSoundstripeAudio, unavailableAudio]
  );

  const handleVideoLoopRestart = useCallback(() => {
    if (!effectiveMusic || unavailableAudio) return;
    if (videoPlayingRef.current && !getGlobalMediaMuted()) {
      void startSoundstripeAudio(false);
    }
  }, [effectiveMusic, startSoundstripeAudio, unavailableAudio]);

  const legacyAudioPlaying =
    Boolean(legacySongUrl) && playback.activeKey === musicKey && playback.playing;

  const toggleLegacySongPlayback = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!legacySongUrl) return;

    if (legacyAudioPlaying) {
      userPausedHereRef.current = true;
      pauseCurrentMusic();
    } else {
      userPausedHereRef.current = false;
      await startAudioSegment({
        key: musicKey,
        previewUrl: legacySongUrl,
        startSec: 0,
        clipSec: 120,
        volume: 1,
        muted: false,
        loop: true,
        maxPreviewSec: 120,
      });
    }
  };

  const openProfile = () => {
    navigate(`/profile/${post.user_id}`);
  };

  const shouldTruncate = Boolean(
    displayCaption &&
      !captionExpanded &&
      (displayCaption.length > 105 || displayCaption.split('\n').length > 2)
  );

  const showSoundstripeChip = Boolean(effectiveMusic);
  const chipPlaying = hasVideo
    ? playback.activeKey === musicKey && playback.playing && !globalMuted
    : playback.activeKey === musicKey && playback.playing;
  const chipLoading = playback.loadingKey === musicKey;

  return (
    <article
      ref={articleRef}
      className="border-b border-black/6 dark:border-white/8 bg-white dark:bg-[#0B0B12]"
    >

      {/* Post Header */}
      <div className="flex items-center justify-between px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            onClick={openProfile}
            className="flex min-h-[44px] min-w-0 items-center gap-3 text-left cursor-pointer"
          >
            <AvatarRing
              src={post.avatar_url}
              name={post.display_name || post.username}
              size="sm"
              ringStyle={authorStyle.ring_style}
              fallbackBrandRing
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1 flex-wrap">
                <p className="truncate text-sm font-bold leading-tight text-[#111118] dark:text-[#F5F5FA]">
                  {post.username}
                </p>
                {post.is_verified && <VerifiedBadge size={14} />}
                {post.pinned && (
                  <Pin size={12} className="ml-1 text-[#EC4899] shrink-0" aria-label="Pinned" />
                )}
                {post.is_boosted && (
                  <span className="ml-1 inline-flex shrink-0 items-center rounded-full bg-gradient-to-r from-[#7C3AED]/15 to-[#EC4899]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#EC4899]">
                    🚀 Boosted
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1 text-xs text-[#76768C] dark:text-[#9898B0]">
                {post.location ? (
                  <span
                    role="link"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/explore?q=${encodeURIComponent(post.location!)}`);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        navigate(`/explore?q=${encodeURIComponent(post.location!)}`);
                      }
                    }}
                    className="inline-flex items-center gap-0.5 truncate max-w-[175px] font-medium text-[#525266] dark:text-[#B4B4C7] hover:text-[#EC4899] transition-colors cursor-pointer"
                  >
                    <MapPin size={10} className="shrink-0 text-[#EC4899]" />
                    <span className="truncate">{post.location}</span>
                  </span>
                ) : post.county ? (
                  <span
                    role="link"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/explore?q=${encodeURIComponent(post.county!)}`);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        navigate(`/explore?q=${encodeURIComponent(post.county!)}`);
                      }
                    }}
                    className="truncate hover:text-[#EC4899] transition-colors cursor-pointer"
                  >
                    {post.county}
                  </span>
                ) : null}
                {(post.location || post.county) && <span aria-hidden="true">·</span>}
                <time
                  dateTime={post.created_at}
                  title={new Date(post.created_at).toLocaleString()}
                  className="tabular-nums"
                >
                  {formatTimeAgo(post.created_at)}
                </time>
              </div>
            </div>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Post options"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
        >
          <MoreHorizontal size={20} />
        </button>
      </div>

      {/* Tagged people line */}
      {taggedUsers.length > 0 && (
        <div className="px-4 pb-2 -mt-1">
          <button
            type="button"
            onClick={() => setTagsModalOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#76768C] dark:text-[#9898B0] hover:text-[#111118] dark:hover:text-white cursor-pointer"
          >
            <Users size={12} className="text-[#EC4899]" />
            <span>
              with{' '}
              <span className="font-semibold text-[#111118] dark:text-[#E8E8F2]">
                @{taggedUsers[0].username}
                {taggedUsers.length > 1 ? `, @${taggedUsers[1].username}` : ''}
                {taggedUsers.length > 2 ? ` +${taggedUsers.length - 2} more` : ''}
              </span>
            </span>
          </button>
        </div>
      )}

      {/* Soundstripe Music Chip OR Legacy Music Badge */}
      {showSoundstripeChip && effectiveMusic ? (
        <div className="px-4 pb-2">
          <MusicChip
            title={effectiveMusic.title}
            artist={effectiveMusic.artist_name}
            playing={chipPlaying}
            loading={chipLoading}
            showPlayButton
            variant="surface"
            onTogglePlay={handleChipTogglePlay}
            onOpenSoundSheet={() => setSoundSheetOpen(true)}
          />
        </div>
      ) : (
        legacySongTitle && (
          <div className="px-4 pb-2">
            <button
              type="button"
              onClick={toggleLegacySongPlayback}
              className="inline-flex items-center gap-2 rounded-full border border-black/8 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.06] px-3 py-1 text-xs font-semibold text-[#111118] dark:text-[#F5F5FA] hover:border-[#EC4899]/50 transition-colors cursor-pointer"
            >
              <Music
                size={13}
                className={legacyAudioPlaying ? 'text-[#EC4899] animate-pulse' : 'text-[#76768C]'}
              />
              <span className="truncate max-w-[210px]">
                {legacySongArtist} · {legacySongTitle}
              </span>

              {legacyAudioPlaying ? (
                <span className="flex gap-0.5 items-end h-3 ml-1">
                  <span className="w-0.5 bg-[#EC4899] animate-pulse h-full" />
                  <span className="w-0.5 bg-[#EC4899] animate-pulse h-2/3" />
                  <span className="w-0.5 bg-[#EC4899] animate-pulse h-4/5" />
                </span>
              ) : (
                <span className="text-[10px] text-[#76768C] uppercase font-bold ml-1">
                  Tap to Play
                </span>
              )}
            </button>
          </div>
        )
      )}

      {/* Media Carousel (Single or Multi-Slide Image/Video) */}
      <div ref={mediaContainerRef} className="relative">
        <MediaCarousel
          media={post.media}
          fallbackUrl={post.media_url}
          fallbackType={post.media_type}
          altText={displayCaption || `Post by ${post.username}`}
          videoFilter={parseEmbeddedFilter(post.caption)}
          videoOriginalVolume={showSoundstripeChip && effectiveMusic ? effectiveMusic.original_volume : 1}
          onVideoPlayStateChange={handleVideoPlayStateChange}
          onVideoLoopRestart={handleVideoLoopRestart}
          onMuteStateChange={handleVideoMuteChange}
          onUserDataSaverStart={() => {
            userStartedVideoRef.current = true;
          }}
          onDoubleTapLike={() => {
            if (!post.liked_by_me) {
              onToggleLike(post.id);
            }
          }}
        />
        {!hasVideo && (effectiveMusic || legacySongUrl) && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (effectiveMusic) {
                  void handleChipTogglePlay();
                } else {
                  void toggleLegacySongPlayback(e);
                }
              }}
              aria-label={chipPlaying || legacyAudioPlaying ? 'Pause image music' : 'Play image music'}
              className={`absolute bottom-3 right-3 z-10 inline-flex h-10 min-w-[40px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-white shadow-md backdrop-blur-md transition-all cursor-pointer ${
                chipPlaying || legacyAudioPlaying
                  ? 'bg-[#EC4899]/92 hover:bg-[#EC4899]'
                  : 'bg-black/68 hover:bg-black/85 border border-white/15'
              }`}
            >
              {chipLoading ? (
                <Music size={14} className="animate-pulse text-white" />
              ) : chipPlaying || legacyAudioPlaying ? (
                <Pause size={14} className="fill-white" />
              ) : (
                <Play size={14} className="ml-0.5 fill-white" />
              )}
              <span className="max-w-[120px] truncate">
                {chipLoading
                  ? 'Loading...'
                  : chipPlaying || legacyAudioPlaying
                  ? 'Playing'
                  : unavailableAudio
                  ? 'Retry'
                  : 'Play song'}
              </span>
            </button>

            {(chipPlaying || legacyAudioPlaying) && playback.activeKey === musicKey && (
              <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-10 h-[3px] bg-black/30">
                <div
                  className="h-full bg-[#EC4899] transition-all duration-150 ease-linear"
                  style={{ width: `${Math.round((playback.progress || 0) * 100)}%` }}
                />
              </div>
            )}
          </>
        )}
      </div>

      {/* Actions Row */}
      <div className="px-4 pt-2 pb-4 space-y-1.5">
        <div className="flex items-center justify-between -ml-2">
          <div className="flex items-center gap-1">
            <motion.button
              type="button"
              whileTap={{ scale: 0.84 }}
              onClick={() => onToggleLike(post.id)}
              aria-label={post.liked_by_me ? 'Unlike post' : 'Like post'}
              aria-pressed={post.liked_by_me}
              className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
            >
              <Heart
                size={23}
                className={
                  post.liked_by_me
                    ? 'fill-[#EC4899] text-[#EC4899] transition-colors'
                    : 'text-[#111118] dark:text-[#F5F5FA]'
                }
              />
            </motion.button>

            <button
              type="button"
              onClick={() => onOpenComments(post)}
              aria-label="Open comments"
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#111118] dark:text-[#F5F5FA] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
            >
              <MessageCircle size={22} />
            </button>

            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label="Share post"
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#111118] dark:text-[#F5F5FA] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
            >
              <Send size={21} />
            </button>
          </div>

          <div className="flex items-center gap-1 -mr-2">
            {legacySongUrl && (
              <button
                type="button"
                onClick={toggleLegacySongPlayback}
                aria-label="Toggle song"
                className="flex h-11 items-center gap-1 px-2 text-xs font-semibold text-[#EC4899] hover:opacity-80 cursor-pointer"
              >
                {legacyAudioPlaying ? <Pause size={15} /> : <Play size={15} />}
                <span>{legacyAudioPlaying ? 'Pause' : 'Music'}</span>
              </button>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.85 }}
              onClick={() => onToggleSave?.(post.id)}
              aria-label={post.saved_by_me ? 'Unsave post' : 'Save post'}
              aria-pressed={Boolean(post.saved_by_me)}
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#111118] dark:text-[#F5F5FA] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
            >
              <Bookmark
                size={22}
                className={
                  post.saved_by_me
                    ? 'fill-[#111118] text-[#111118] dark:fill-white dark:text-white'
                    : ''
                }
              />
            </motion.button>
          </div>
        </div>

        {/* Likes count */}
        <p className="text-sm font-bold tabular-nums text-[#111118] dark:text-white">
          {post.hide_likes && !isMine
            ? 'Liked by others'
            : `${Number(post.likes_count ?? 0).toLocaleString()} ${post.likes_count === 1 ? 'like' : 'likes'}`}
        </p>

        {/* Quick Emoji Reaction Bar */}
        <PostReactionsBar postId={post.id} />

        {/* Caption with 2-line "more" truncation + tappable #hashtags & @mentions + inline AI translate */}
        {displayCaption && (
          <div className="space-y-1 text-sm leading-snug text-[#111118] dark:text-[#E8E8F2] break-words">
            <p className={shouldTruncate && !translatedText ? 'line-clamp-2' : ''}>
              <button
                type="button"
                onClick={openProfile}
                className="mr-1.5 inline-flex items-center gap-1 font-bold hover:underline cursor-pointer align-baseline"
              >
                <span>{post.username}</span>
                {post.is_verified && <VerifiedBadge size={12} />}
              </button>
              <RichText text={translatedText ?? displayCaption} />
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {shouldTruncate && !translatedText && (
                <button
                  type="button"
                  aria-expanded={captionExpanded}
                  onClick={() => setCaptionExpanded(true)}
                  className="text-xs font-semibold text-[#76768C] dark:text-[#9898B0] hover:text-[#111118] dark:hover:text-white cursor-pointer"
                >
                  more
                </button>
              )}

              {displayCaption.trim().length >= 8 && (
                translatedText ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTranslatedText(null);
                      setTranslatedLang(null);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7C3AED] dark:text-[#C4B5FD] hover:underline cursor-pointer"
                  >
                    <Languages size={11} />
                    <span>
                      Translated to {translatedLang === 'sw' ? 'Swahili' : translatedLang === 'sheng' ? 'Sheng' : 'English'} · See original
                    </span>
                  </button>
                ) : translateMenuOpen ? (
                  <div className="inline-flex items-center gap-1.5 text-[11px]">
                    {translating ? (
                      <span className="inline-flex items-center gap-1 text-[#76768C]">
                        <Loader2 size={11} className="animate-spin" /> Translating...
                      </span>
                    ) : (
                      <>
                        {(
                          [
                            { id: 'en', label: 'EN' },
                            { id: 'sw', label: 'Swahili' },
                            { id: 'sheng', label: 'Sheng' },
                          ] as Array<{ id: TargetLang; label: string }>
                        ).map((lang) => (
                          <button
                            key={lang.id}
                            type="button"
                            onClick={async () => {
                              setTranslating(true);
                              try {
                                const res = await translateTextWithAi({
                                  text: displayCaption,
                                  targetLang: lang.id,
                                });
                                setTranslatedText(res.translated);
                                setTranslatedLang(lang.id);
                                setTranslateMenuOpen(false);
                              } catch (err) {
                                showToast(
                                  err instanceof Error ? err.message : 'Translation unavailable right now.',
                                  'error'
                                );
                              } finally {
                                setTranslating(false);
                              }
                            }}
                            className="rounded-full border border-[#7C3AED]/30 bg-[#7C3AED]/10 px-2 py-0.5 font-bold text-[#7C3AED] dark:text-[#C4B5FD] hover:bg-[#7C3AED]/20 cursor-pointer"
                          >
                            {lang.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setTranslateMenuOpen(false)}
                          className="text-[#76768C] hover:text-[#111118] dark:hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTranslateMenuOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#76768C] dark:text-[#9898B0] hover:text-[#7C3AED] dark:hover:text-[#C4B5FD] cursor-pointer"
                  >
                    <Languages size={11} />
                    <span>Translate</span>
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {/* Comments link */}
        {post.comments_off ? (
          <p className="pt-0.5 text-xs text-[#76768C] dark:text-[#9898B0]">
            Comments are turned off for this post
          </p>
        ) : (
          <button
            type="button"
            onClick={() => onOpenComments(post)}
            className="pt-0.5 text-xs font-medium text-[#76768C] dark:text-[#9898B0] hover:text-[#111118] dark:hover:text-white cursor-pointer"
          >
            {post.comments_count > 0
              ? `View all ${post.comments_count} ${post.comments_count === 1 ? 'comment' : 'comments'}`
              : 'Add a comment...'}
          </button>
        )}
      </div>

      {/* Tagged People Sheet */}
      {tagsModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="In this post"
          onClick={() => setTagsModalOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] rounded-t-3xl sm:rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] p-5 space-y-3 shadow-2xl pb-safe"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">In this post</h3>
              <button
                type="button"
                onClick={() => setTagsModalOpen(false)}
                aria-label="Close tagged people"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-1.5">
              {taggedUsers.map((person) => (
                <button
                  key={person.user_id}
                  type="button"
                  onClick={() => {
                    setTagsModalOpen(false);
                    navigate(`/profile/${person.user_id}`);
                  }}
                  className="flex min-h-[48px] w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
                >
                  <AvatarRing
                    src={person.avatar_url}
                    name={person.display_name || person.username}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-sm font-bold truncate">
                      <span className="truncate">@{person.username}</span>
                      {person.is_verified && <VerifiedBadge size={13} />}
                    </p>
                    {person.display_name && (
                      <p className="text-xs text-[#76768C] dark:text-[#9898B0] truncate">
                        {person.display_name}
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Three-dot PostMenu */}
      {menuOpen && (
        <PostMenu
          post={post}
          musicAttachment={effectiveMusic}
          onMusicUpdated={onMusicUpdated ?? fallbackRefreshMusic}
          onMusicRemoved={onMusicRemoved ?? fallbackRemoveMusic}
          onClose={() => setMenuOpen(false)}
          onToggleSave={onToggleSave}
          onPostUpdated={onPostUpdated}
          onDeletePost={onDeletePost}
          onUserBlocked={onUserBlocked}
          onNotInterested={onNotInterested}
        />
      )}

      {/* Share Sheet */}
      {shareOpen && <ShareSheet post={post} onClose={() => setShareOpen(false)} />}

      {/* Sound Details Sheet */}
      {soundSheetOpen && effectiveMusic && (
        <SoundSheet
          songId={effectiveMusic.song_id}
          initialTitle={effectiveMusic.title}
          initialArtist={effectiveMusic.artist_name}
          initialDurationSec={effectiveMusic.duration_sec}
          onClose={() => setSoundSheetOpen(false)}
        />
      )}
    </article>
  );
});
