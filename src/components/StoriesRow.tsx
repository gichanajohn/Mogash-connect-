import { ChevronLeft, ChevronRight, Plus, Star } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useLiveLobby } from '../hooks/useLiveLobby';
import { isFounderIdentity, requestSuperProgressBatch, useSuperProgress } from '../hooks/useSuperPerks';
import { getSuperPerkById } from '../lib/superPerks';
import { getSeedStoryGroups } from '../lib/seedUsers200';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { StoryAudience, StoryGroup, StoryItem } from '../lib/types';
import { Avatar } from './Avatar';
import { StoryCreator } from './stories/StoryCreator';

const VIEWED_STORAGE_KEY = 'tc_viewed_stories';

export function getViewedStoryIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(VIEWED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function markStoryAsViewed(storyId: string) {
  if (typeof window === 'undefined') return;
  const current = getViewedStoryIds();
  if (current.has(storyId)) return;
  current.add(storyId);
  const trimmed = Array.from(current).slice(-300);
  try {
    window.localStorage.setItem(VIEWED_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota/access errors
  }
}

interface StoriesRowProps {
  onOpenStories: (groups: StoryGroup[], startGroupIndex: number) => void;
  refreshTrigger?: number;
}

export function StoriesRow({ onOpenStories, refreshTrigger = 0 }: StoriesRowProps) {
  const navigate = useNavigate();
  const { user, profile, isOwner } = useAuth();
  const { activeLives } = useLiveLobby();
  const userId = user?.id ?? null;
  const mySuper = useSuperProgress(userId, {
    isFounder: isFounderIdentity({
      email: user?.email,
      username: profile?.username,
      isOwner,
    }),
  });
  const myStoryPerk = getSuperPerkById(mySuper?.active_story_frame);

  const [myStories, setMyStories] = useState<StoryItem[]>([]);
  const [followingGroups, setFollowingGroups] = useState<StoryGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewedIds, setViewedIds] = useState<Set<string>>(() => getViewedStoryIds());
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const updateScrollButtons = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  const scrollStoriesBy = (dir: -1 | 1) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 260, behavior: 'smooth' });
  };

  const loadStories = useCallback(async () => {
    if (!userId || !isSupabaseConfigured) {
      if (mountedRef.current) {
        setFollowingGroups(getSeedStoryGroups().slice(0, 12));
        setLoading(false);
      }
      return;
    }

    try {
      const { data: storyRows, error: storiesError } = await supabase
        .from('stories_feed')
        .select(
          'id, user_id, media_url, caption, created_at, expires_at, audience, poll_question, poll_a, poll_b, username, display_name, avatar_url, is_verified, seen_by_me, views_count, my_reaction'
        )
        .order('created_at', { ascending: true });

      if (storiesError) throw storiesError;

      const localViewed = getViewedStoryIds();
      setViewedIds(localViewed);

      const rows = (storyRows ?? []) as Array<Record<string, unknown>>;
      const mapped: Array<
        StoryItem & {
          username: string;
          display_name: string;
          avatar_url: string | null;
          is_verified: boolean;
        }
      > = rows.map((r) => {
        const id = String(r.id);
        const serverSeen = Boolean(r.seen_by_me);
        return {
          id,
          user_id: String(r.user_id),
          media_url: String(r.media_url),
          caption: r.caption ? String(r.caption) : null,
          created_at: String(r.created_at),
          expires_at: String(r.expires_at),
          audience: (r.audience === 'close_friends' ? 'close_friends' : 'everyone') as StoryAudience,
          poll_question: r.poll_question ? String(r.poll_question) : null,
          poll_a: r.poll_a ? String(r.poll_a) : null,
          poll_b: r.poll_b ? String(r.poll_b) : null,
          seen_by_me: serverSeen || localViewed.has(id),
          views_count: Number(r.views_count ?? 0),
          my_reaction: r.my_reaction ? String(r.my_reaction) : null,
          username: String(r.username ?? 'user'),
          display_name: String(r.display_name ?? r.username ?? 'User'),
          avatar_url: r.avatar_url ? String(r.avatar_url) : null,
          is_verified: Boolean(r.is_verified),
        };
      });

      const mine = mapped.filter((s) => s.user_id === userId);
      setMyStories(mine);

      const groupsByUser = new Map<string, StoryGroup>();
      for (const item of mapped) {
        if (item.user_id === userId) continue;
        const existing = groupsByUser.get(item.user_id);
        const isUnseen = !item.seen_by_me;
        const isCloseFriendsUnseen = isUnseen && item.audience === 'close_friends';

        if (!existing) {
          groupsByUser.set(item.user_id, {
            user_id: item.user_id,
            username: item.username,
            display_name: item.display_name,
            avatar_url: item.avatar_url,
            is_verified: item.is_verified,
            stories: [item],
            hasUnviewed: isUnseen,
            hasCloseFriendsUnviewed: isCloseFriendsUnseen,
          });
        } else {
          existing.stories.push(item);
          if (isUnseen) existing.hasUnviewed = true;
          if (isCloseFriendsUnseen) existing.hasCloseFriendsUnviewed = true;
        }
      }

      const sortedGroups = Array.from(groupsByUser.values()).sort(
        (a, b) => Number(b.hasUnviewed) - Number(a.hasUnviewed)
      );

      if (!mountedRef.current) return;
      requestSuperProgressBatch(sortedGroups.map((g) => g.user_id));
      setFollowingGroups(
        sortedGroups.length > 0 ? sortedGroups : getSeedStoryGroups().slice(0, 12)
      );
    } catch {
      if (!mountedRef.current) return;
      setFollowingGroups((prev) => (prev.length > 0 ? prev : getSeedStoryGroups().slice(0, 12)));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadStories();
  }, [loadStories, refreshTrigger]);

  useEffect(() => {
    const id = window.setTimeout(updateScrollButtons, 80);
    window.addEventListener('resize', updateScrollButtons);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('resize', updateScrollButtons);
    };
  }, [loading, followingGroups.length, activeLives.length, updateScrollButtons]);

  const openViewerForGroup = (clickedIndex: number) => {
    const myHasUnviewed = myStories.some((s) => !s.seen_by_me && !viewedIds.has(s.id));
    const myGroup: StoryGroup | null =
      myStories.length > 0 && user
        ? {
            user_id: user.id,
            username: profile?.username || 'you',
            display_name: profile?.display_name || 'Your story',
            avatar_url: profile?.avatar_url ?? null,
            is_verified: Boolean(profile?.is_verified),
            stories: myStories,
            hasUnviewed: myHasUnviewed,
            hasCloseFriendsUnviewed: myStories.some(
              (s) => s.audience === 'close_friends' && !s.seen_by_me && !viewedIds.has(s.id)
            ),
          }
        : null;

    const allGroups = myGroup ? [myGroup, ...followingGroups] : [...followingGroups];
    onOpenStories(allGroups, clickedIndex);
  };

  const myName = profile?.display_name || user?.user_metadata?.display_name || 'You';
  const myHasUnviewed = myStories.some((s) => !s.seen_by_me && !viewedIds.has(s.id));
  const myHasCloseFriends = myStories.some((s) => s.audience === 'close_friends');

  return (
    <>
      <section
        aria-label="Stories"
        className="group/stories relative border-b border-black/6 dark:border-white/8"
      >
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => scrollStoriesBy(-1)}
            aria-label="Scroll stories left"
            className="hidden md:flex absolute left-2 top-1/2 -translate-y-1/2 z-10 h-8 w-8 items-center justify-center rounded-full border border-black/10 dark:border-white/15 bg-white/92 dark:bg-[#1A1A26]/92 text-[#111118] dark:text-white shadow-md backdrop-blur-sm opacity-90 hover:opacity-100 transition-opacity cursor-pointer"
          >
            <ChevronLeft size={16} />
          </button>
        )}
        {canScrollRight && (
          <button
            type="button"
            onClick={() => scrollStoriesBy(1)}
            aria-label="Scroll stories right"
            className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 z-10 h-8 w-8 items-center justify-center rounded-full border border-black/10 dark:border-white/15 bg-white/92 dark:bg-[#1A1A26]/92 text-[#111118] dark:text-white shadow-md backdrop-blur-sm opacity-90 hover:opacity-100 transition-opacity cursor-pointer"
          >
            <ChevronRight size={16} />
          </button>
        )}
        <div
          ref={scrollContainerRef}
          onScroll={updateScrollButtons}
          className="overflow-x-auto no-scrollbar py-3 px-4"
        >
        <div className="flex items-start gap-3.5">
          {/* Your story bubble */}
          <div className="flex w-16 shrink-0 flex-col items-center gap-1.5">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  if (myStories.length > 0) {
                    openViewerForGroup(0);
                  } else {
                    setCreatorOpen(true);
                  }
                }}
                className={`flex h-16 w-16 items-center justify-center rounded-full p-[2.5px] transition-transform active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899] ${
                  myStories.length > 0
                    ? myStoryPerk?.storyRingClass
                      ? myStoryPerk.storyRingClass
                      : myHasCloseFriends
                        ? 'bg-gradient-to-tr from-emerald-400 via-green-500 to-teal-400 shadow-sm'
                        : myHasUnviewed
                          ? 'bg-brand-gradient shadow-brand-glow'
                          : 'bg-black/20 dark:bg-white/20'
                    : myStoryPerk?.storyRingClass ?? 'bg-black/10 dark:bg-white/12'
                }`}
                aria-label={myStories.length > 0 ? 'View your story' : 'Add to your story'}
              >
                <div className="h-full w-full overflow-hidden rounded-full ring-2 ring-[#F6F6FA] dark:ring-[#0B0B12]">
                  <Avatar
                    src={profile?.avatar_url}
                    name={myName}
                    size="md"
                    className="!h-full !w-full"
                  />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCreatorOpen(true)}
                aria-label="Add a new story"
                className="absolute -right-0.5 -bottom-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#F6F6FA] dark:border-[#0B0B12] bg-brand-gradient text-white shadow-sm cursor-pointer active:scale-90"
              >
                <Plus size={13} strokeWidth={3} />
              </button>
            </div>

            <span className="w-full truncate text-center text-[11px] font-medium text-[#525266] dark:text-[#B4B4C7]">
              Your story
            </span>
          </div>

          {/* Active Live Broadcasts */}
          {activeLives
            .filter((live) => live.hostId !== userId)
            .map((live) => (
              <button
                key={live.roomId}
                type="button"
                onClick={() => navigate(`/live/${live.roomId}`)}
                aria-label={`Watch ${live.hostDisplayName} live`}
                className="flex w-16 shrink-0 flex-col items-center gap-1.5 cursor-pointer group focus-visible:outline-none"
              >
                <div className="relative">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-tr from-[#F43F5E] via-[#EC4899] to-[#A855F7] p-[2.5px] shadow-[0_0_16px_rgba(244,63,94,0.4)] transition-transform group-active:scale-95 animate-pulse">
                    <div className="h-full w-full overflow-hidden rounded-full ring-2 ring-[#F6F6FA] dark:ring-[#0B0B12]">
                      <Avatar
                        src={live.hostAvatarUrl}
                        name={live.hostDisplayName || live.hostUsername}
                        size="md"
                        className="!h-full !w-full"
                      />
                    </div>
                  </div>
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-sm border-2 border-[#F6F6FA] dark:border-[#0B0B12] bg-gradient-to-r from-rose-500 to-pink-600 px-1.5 py-[1px] text-[8px] font-black tracking-wider text-white uppercase leading-none shadow-sm">
                    LIVE
                  </span>
                </div>
                <span className="w-full truncate text-center text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                  {live.hostUsername}
                </span>
              </button>
            ))}

          {/* Skeleton placeholders while loading */}
          {loading &&
            Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="flex w-16 shrink-0 flex-col items-center gap-1.5">
                <div className="h-16 w-16 animate-pulse rounded-full bg-black/8 dark:bg-white/8" />
                <div className="h-2.5 w-12 animate-pulse rounded bg-black/8 dark:bg-white/8" />
              </div>
            ))}

          {/* Following users' stories */}
          {!loading &&
            followingGroups.map((group, idx) => {
              const hasUnseen = group.stories.some((s) => !s.seen_by_me && !viewedIds.has(s.id));
              const hasCloseFriendsUnseen = group.stories.some(
                (s) => s.audience === 'close_friends' && !s.seen_by_me && !viewedIds.has(s.id)
              );
              const groupIndex = myStories.length > 0 ? idx + 1 : idx;

              return (
                <StoryBubbleItem
                  key={group.user_id}
                  group={group}
                  hasUnseen={hasUnseen}
                  hasCloseFriendsUnseen={hasCloseFriendsUnseen}
                  onOpen={() => openViewerForGroup(groupIndex)}
                />
              );
            })}
        </div>
        </div>
      </section>

      <StoryCreator
        open={creatorOpen}
        onClose={() => setCreatorOpen(false)}
        onPublished={loadStories}
      />
    </>
  );
}

function StoryBubbleItem({
  group,
  hasUnseen,
  hasCloseFriendsUnseen,
  onOpen,
}: {
  group: StoryGroup;
  hasUnseen: boolean;
  hasCloseFriendsUnseen: boolean;
  onOpen: () => void;
}) {
  const superProgress = useSuperProgress(group.user_id, {
    isFounder: isFounderIdentity({ username: group.username }),
  });
  const superFrame = getSuperPerkById(superProgress?.active_story_frame);

  const ringClass = superFrame?.storyRingClass
    ? superFrame.storyRingClass
    : hasCloseFriendsUnseen
      ? 'bg-gradient-to-tr from-emerald-400 via-green-500 to-teal-400 shadow-sm'
      : hasUnseen
        ? 'bg-brand-gradient shadow-brand-glow'
        : 'bg-black/15 dark:bg-white/20';

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-16 shrink-0 flex-col items-center gap-1.5 cursor-pointer group focus-visible:outline-none"
    >
      <div className="relative">
        <div
          className={`flex h-16 w-16 items-center justify-center rounded-full p-[2.5px] transition-transform group-active:scale-95 ${ringClass}`}
        >
          <div className="h-full w-full overflow-hidden rounded-full ring-2 ring-[#F6F6FA] dark:ring-[#0B0B12]">
            <Avatar
              src={group.avatar_url}
              name={group.display_name || group.username}
              size="md"
              className="!h-full !w-full"
            />
          </div>
        </div>
        {superFrame ? (
          <span
            aria-label={`${superFrame.name} Super Story`}
            className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/80 text-[10px] shadow-md ring-1 ring-amber-300/70"
          >
            {superFrame.emoji}
          </span>
        ) : hasCloseFriendsUnseen ? (
          <span
            aria-label="Close friends story"
            className="absolute -right-0.5 -bottom-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#F6F6FA] dark:border-[#0B0B12] bg-emerald-500 text-white shadow-sm"
          >
            <Star size={10} className="fill-white" />
          </span>
        ) : null}
      </div>

      <span className="w-full truncate text-center text-[11px] font-medium text-[#111118] dark:text-[#E8E8F2]">
        {group.username}
      </span>
    </button>
  );
}
