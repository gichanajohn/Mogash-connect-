import {
  ArrowUp,
  Clapperboard,
  Flame,
  Gamepad2,
  Heart,
  ImagePlus,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Send,
  Store,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { BottomNav } from '../components/BottomNav';
import { CommentsSheet } from '../components/CommentsSheet';
import { GradientButton } from '../components/GradientButton';
import { HomePulseCard } from '../components/HomePulseCard';
import { HomeRightRail } from '../components/HomeRightRail';
import { LiveTournamentBanner } from '../components/LiveTournamentBanner';
import { Logo } from '../components/Logo';
import { MobileShell } from '../components/MobileShell';
import { PostCard } from '../components/PostCard';
import { StoriesRow } from '../components/StoriesRow';
import { StoryViewer } from '../components/StoryViewer';
import { useAuth } from '../hooks/useAuth';
import { usePostMusicMap } from '../hooks/useContentMusic';
import {
  getSavedFeedTab,
  saveFeedTab,
  useFeed,
  type FeedTab,
} from '../hooks/useFeed';
import { getBadgeCounts, subscribeBadgeCounts } from '../lib/cache';
import type { FeedPost, StoryGroup } from '../lib/types';

export function Home() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [badges, setBadges] = useState(() => getBadgeCounts());
  const unreadCount = badges.unreadNotifications;
  const totalUnread = badges.unreadChats;
  const userCounty = profile?.county?.trim() || null;

  useEffect(() => {
    setBadges(getBadgeCounts());
    return subscribeBadgeCounts(setBadges);
  }, []);

  const [tab, setTab] = useState<FeedTab>(() => getSavedFeedTab());
  const {
    posts,
    loading,
    loadingMore,
    refreshing,
    hasMore,
    error,
    hasNewPosts,
    newPostsCount,
    refresh,
    loadMore,
    toggleLike,
    toggleSave,
    updatePostLocal,
    hidePostLocal,
    deletePost,
    removePostsByUser,
    incrementCommentCount,
  } = useFeed(tab);

  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 700);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleSelectTab = (nextTab: FeedTab) => {
    if (nextTab === tab) {
      if (window.scrollY > 120) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (!refreshing) {
        void refresh();
        setStoriesRefreshTick((n) => n + 1);
      }
      return;
    }
    setTab(nextTab);
    saveFeedTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleManualRefresh = () => {
    if (refreshing) return;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void refresh();
    setStoriesRefreshTick((n) => n + 1);
  };

  const [storyViewerState, setStoryViewerState] = useState<{
    groups: StoryGroup[];
    startIndex: number;
  } | null>(null);
  const [storiesRefreshTick, setStoriesRefreshTick] = useState(0);
  const [activeCommentsPost, setActiveCommentsPost] = useState<FeedPost | null>(null);
  const postIds = useMemo(() => posts.map((p) => p.id), [posts]);
  const { musicMap, refreshPostMusic, removePostMusicLocal } = usePostMusicMap(postIds);

  useEffect(() => {
    const onStoriesRefresh = () => setStoriesRefreshTick((n) => n + 1);
    window.addEventListener('tc:stories-refresh', onStoriesRefresh);
    return () => window.removeEventListener('tc:stories-refresh', onStoriesRefresh);
  }, []);

  const touchStartYRef = useRef<number | null>(null);
  const [pullDistance, setPullDistance] = useState(0);

  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMore();
        }
      },
      { rootMargin: '260px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadMore, loading]);

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (window.scrollY <= 2) {
      touchStartYRef.current = e.touches[0].clientY;
    } else {
      touchStartYRef.current = null;
    }
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null || refreshing) return;
    const dy = e.touches[0].clientY - touchStartYRef.current;
    if (dy > 0 && window.scrollY <= 2) {
      setPullDistance(Math.min(76, dy * 0.45));
    } else {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = () => {
    if (pullDistance >= 52 && !refreshing) {
      refresh();
      setStoriesRefreshTick((n) => n + 1);
    }
    touchStartYRef.current = null;
    setPullDistance(0);
  };

  const handleTapNewPosts = async () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await refresh();
  };

  return (
    <MobileShell withBottomNavPadding desktopWidth="wide">
      <div className="flex flex-1 justify-center xl:gap-6">
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="flex flex-1 flex-col min-w-0 max-w-full md:max-w-[720px] lg:max-w-[740px] xl:max-w-[680px]"
        >
        {/* Sticky Top Bar (Instagram Style) */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b glass-hd px-4">
          <div
            className="flex items-center gap-1 cursor-pointer md:hidden"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            <Logo size="sm" />
          </div>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="hidden md:flex items-center font-display text-lg font-extrabold tracking-tight text-[#111118] dark:text-white cursor-pointer"
          >
            Home
          </button>

          <div className="hidden md:flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('tc:open-command'))}
              className="flex xl:hidden items-center gap-2 rounded-full border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-3 py-1.5 text-xs font-semibold text-[#76768C] dark:text-[#9898B0] hover:border-[#EC4899]/50 cursor-pointer"
            >
              <Search size={13} />
              <span>Quick jump</span>
              <kbd className="rounded bg-black/5 dark:bg-white/10 px-1 py-0.5 font-mono text-[10px]">
                Ctrl K
              </kbd>
            </button>
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              aria-label="Refresh feed"
              title="Refresh feed"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#111118] dark:hover:text-white transition-colors disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw size={17} className={refreshing ? 'animate-spin text-[#EC4899]' : ''} />
            </button>
          </div>

          <div className="flex items-center gap-0.5 md:hidden">
            {/* Quick Jump to Games & 1v1 Duels */}
            <button
              type="button"
              onClick={() => navigate('/challenges?tab=games')}
              aria-label="Games and duels"
              className="flex h-10 w-10 items-center justify-center rounded-full text-[#111118] dark:text-[#F5F5FA] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Gamepad2 size={21} />
            </button>

            {/* Notifications Heart with Realtime Unread Badge */}
            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label="Notifications"
              className="relative flex h-11 w-11 items-center justify-center rounded-full text-[#111118] dark:text-[#F5F5FA] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Heart size={23} />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9.5px] font-bold leading-none text-white shadow-sm tabular-nums">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {/* Direct Messages */}
            <button
              type="button"
              onClick={() => navigate('/chats')}
              aria-label="Direct messages"
              className="relative flex h-11 w-11 items-center justify-center rounded-full text-[#111118] dark:text-[#F5F5FA] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Send size={22} className="-rotate-12" />
              {totalUnread > 0 && (
                <span className="absolute top-1.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-gradient px-1 text-[9.5px] font-bold leading-none text-white shadow-sm tabular-nums">
                  {totalUnread > 99 ? '99+' : totalUnread}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Realtime "New posts ↑" Floating Pill */}
        <AnimatePresence>
          {hasNewPosts && (
            <motion.button
              type="button"
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              onClick={handleTapNewPosts}
              className="fixed top-16 left-1/2 md:left-[calc(50%+112px)] lg:left-[calc(50%+128px)] xl:left-[calc(50%+136px)] z-30 flex min-h-[38px] -translate-x-1/2 items-center gap-1.5 rounded-full bg-brand-gradient px-4 py-1.5 text-xs font-bold text-white shadow-brand-glow cursor-pointer tabular-nums"
            >
              <ArrowUp size={14} strokeWidth={2.6} />
              <span>{newPostsCount > 1 ? `${newPostsCount} new posts` : 'New post'}</span>
            </motion.button>
          )}
        </AnimatePresence>

        {/* Pull-to-refresh visual indicator */}
        {(pullDistance > 8 || refreshing) && (
          <div
            style={{ height: refreshing ? 44 : pullDistance }}
            className="flex items-center justify-center overflow-hidden text-xs font-medium text-[#EC4899] transition-all"
          >
            <Loader2 size={18} className="animate-spin mr-2" />
            <span>{refreshing ? 'Refreshing feed...' : 'Release to refresh'}</span>
          </div>
        )}

        {/* Stories Row */}
        <StoriesRow
          refreshTrigger={storiesRefreshTick}
          onOpenStories={(groups, startIndex) =>
            setStoryViewerState({ groups, startIndex })
          }
        />

        {/* Quick Composer Bar */}
        <div className="px-4 pt-3 pb-1">
          <div className="flex items-center gap-2.5 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-2.5">
            <button
              type="button"
              onClick={() => navigate('/profile')}
              aria-label="Open your profile"
              className="shrink-0 cursor-pointer"
            >
              <Avatar
                src={profile?.avatar_url}
                name={profile?.display_name || profile?.username || 'You'}
                size="sm"
              />
            </button>
            <button
              type="button"
              onClick={() => navigate('/add')}
              className="min-h-[38px] flex-1 truncate rounded-full bg-black/[0.04] dark:bg-white/[0.06] px-4 text-left text-xs sm:text-sm font-medium text-[#76768C] dark:text-[#9898B0] hover:bg-black/[0.07] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
            >
              {userCounty ? `What's popping in ${userCounty.split(' ')[0]}?` : "Share what's on your mind..."}
            </button>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/add')}
                aria-label="Post a photo"
                title="Post photo"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#EC4899] hover:bg-[#EC4899]/10 transition-colors cursor-pointer"
              >
                <ImagePlus size={18} />
              </button>
              <button
                type="button"
                onClick={() => navigate('/studio')}
                aria-label="Create a reel"
                title="Create reel"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#7C3AED] hover:bg-[#7C3AED]/10 transition-colors cursor-pointer"
              >
                <Clapperboard size={18} />
              </button>
              <button
                type="button"
                onClick={() => navigate('/mtaa')}
                aria-label="Open Mtaa Hub"
                title="Mtaa Hub"
                className="flex xl:hidden h-9 w-9 items-center justify-center rounded-full text-amber-500 hover:bg-amber-500/10 transition-colors cursor-pointer"
              >
                <Store size={18} />
              </button>
            </div>
          </div>
        </div>

        {/* Real-time Live Now Strip & Daily Community Prompt */}
        <HomePulseCard />

        {/* Live Super Tournament Banner */}
        <LiveTournamentBanner />

        {/* Feed Tabs: For You | Following | Trending | My County */}
        <div
          role="tablist"
          aria-label="Feed filter"
          className="sticky top-14 z-20 grid grid-cols-4 border-b glass-hd"
        >
          {(
            [
              { id: 'for_you', label: 'For You', icon: null },
              { id: 'following', label: 'Following', icon: null },
              { id: 'trending', label: 'Trending', icon: Flame },
              { id: 'county', label: userCounty ? userCounty.split(' ')[0] : 'Local', icon: MapPin },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectTab(item.id)}
                className={`relative flex min-h-[46px] items-center justify-center gap-1 px-1 text-xs sm:text-sm font-semibold transition-colors cursor-pointer truncate whitespace-nowrap ${
                  active
                    ? 'text-[#111118] dark:text-white'
                    : 'text-[#76768C] dark:text-[#8E8EA8] hover:text-[#111118] dark:hover:text-white'
                }`}
              >
                {Icon && <Icon size={13} className={active ? 'text-[#EC4899] shrink-0' : 'shrink-0 opacity-75'} />}
                <span className="truncate">{item.label}</span>
                {active && (
                  <motion.span
                    layoutId="home-feed-tab-indicator"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-full bg-brand-gradient"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Feed Body */}
        <main className="flex-1">
          {loading ? (
            <div className="divide-y divide-black/6 dark:divide-white/8">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="p-4 space-y-3 animate-pulse bg-white dark:bg-[#0B0B12]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-full bg-black/8 dark:bg-white/10" />
                      <div className="space-y-1.5">
                        <div className="h-3 w-28 rounded bg-black/8 dark:bg-white/10" />
                        <div className="h-2.5 w-20 rounded bg-black/6 dark:bg-white/8" />
                      </div>
                    </div>
                    <div className="h-5 w-5 rounded-full bg-black/6 dark:bg-white/8" />
                  </div>
                  <div className="aspect-[4/5] w-full rounded-2xl bg-black/8 dark:bg-white/8" />
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex gap-3">
                      <div className="h-6 w-6 rounded-full bg-black/8 dark:bg-white/10" />
                      <div className="h-6 w-6 rounded-full bg-black/8 dark:bg-white/10" />
                      <div className="h-6 w-6 rounded-full bg-black/8 dark:bg-white/10" />
                    </div>
                    <div className="h-6 w-6 rounded-full bg-black/8 dark:bg-white/10" />
                  </div>
                  <div className="h-3 w-24 rounded bg-black/8 dark:bg-white/10" />
                  <div className="h-3 w-3/4 rounded bg-black/6 dark:bg-white/8" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="m-5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center space-y-3">
              <p className="text-sm text-rose-500 dark:text-rose-200">{error}</p>
              <GradientButton variant="secondary" fullWidth={false} onClick={refresh}>
                <span className="inline-flex items-center gap-1.5">
                  <RefreshCw size={15} />
                  <span>Retry</span>
                </span>
              </GradientButton>
            </div>
          ) : posts.length === 0 ? (
            <div className="m-5 rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-8 text-center space-y-4">
              <p className="font-display text-lg font-bold">
                {tab === 'following'
                  ? 'Follow some Theophilux friends to fill your feed 🔥'
                  : tab === 'county'
                    ? userCounty
                      ? `Be the first to post from ${userCounty} 📍`
                      : 'Set your county to unlock your local feed 📍'
                    : tab === 'trending'
                      ? 'Trending moments will show up here soon 🔥'
                      : 'No posts yet — drop the first vibe ✨'}
              </p>
              <p className="text-sm text-[#525266] dark:text-[#B4B4C7]">
                {tab === 'following'
                  ? 'Explore friends across all 47 counties and follow them to see their posts here.'
                  : tab === 'county'
                    ? userCounty
                      ? 'Share a moment around your area and put your county on the map.'
                      : 'Add your county in Settings so you see nearby posts and creators.'
                    : 'Snap a photo or share a moment with the squad.'}
              </p>
              <div className="pt-1 flex justify-center">
                <GradientButton
                  fullWidth={false}
                  onClick={() =>
                    navigate(
                      tab === 'following'
                        ? '/explore'
                        : tab === 'county' && !userCounty
                          ? '/settings'
                          : '/add'
                    )
                  }
                >
                  {tab === 'following'
                    ? 'Explore friends'
                    : tab === 'county' && !userCounty
                      ? 'Set my county'
                      : 'Create post'}
                </GradientButton>
              </div>
            </div>
          ) : (
            <div>
              {posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  musicAttachment={musicMap[post.id] ?? null}
                  onMusicUpdated={refreshPostMusic}
                  onMusicRemoved={removePostMusicLocal}
                  onToggleLike={toggleLike}
                  onToggleSave={toggleSave}
                  onOpenComments={setActiveCommentsPost}
                  onPostUpdated={updatePostLocal}
                  onDeletePost={deletePost}
                  onUserBlocked={removePostsByUser}
                  onNotInterested={hidePostLocal}
                />
              ))}

              <div ref={sentinelRef} className="py-6 flex flex-col items-center justify-center gap-2">
                {loadingMore ? (
                  <Loader2 className="h-5 w-5 animate-spin text-[#EC4899]" />
                ) : hasMore ? (
                  <button
                    type="button"
                    onClick={() => void loadMore()}
                    className="rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-4 py-2 text-xs font-semibold text-[#525266] dark:text-[#B4B4C7] hover:border-[#EC4899]/50 hover:text-[#111118] dark:hover:text-white transition-colors cursor-pointer"
                  >
                    Load more posts
                  </button>
                ) : (
                  <div className="text-center space-y-2">
                    <p className="text-xs font-medium text-[#76768C] dark:text-[#8E8EA8]">
                      You&apos;re all caught up
                    </p>
                    <button
                      type="button"
                      onClick={handleManualRefresh}
                      className="text-xs font-bold text-[#EC4899] hover:underline cursor-pointer"
                    >
                      Check for new posts
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
        </div>

        <HomeRightRail />
      </div>

      {/* Floating Back-to-Top Button */}
      <AnimatePresence>
        {showScrollTop && !storyViewerState && !activeCommentsPost && (
          <motion.button
            type="button"
            initial={{ opacity: 0, scale: 0.85, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: 12 }}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="Scroll back to top"
            className="fixed right-4 bottom-20 md:bottom-6 xl:right-8 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-black/10 dark:border-white/15 bg-white/95 dark:bg-[#15151F]/95 text-[#111118] dark:text-white shadow-lg backdrop-blur-md hover:border-[#EC4899]/60 transition-colors cursor-pointer"
          >
            <ArrowUp size={18} />
          </motion.button>
        )}
      </AnimatePresence>

      {!storyViewerState && <BottomNav />}

      {storyViewerState && (
        <StoryViewer
          groups={storyViewerState.groups}
          initialGroupIndex={storyViewerState.startIndex}
          onClose={() => {
            setStoryViewerState(null);
            setStoriesRefreshTick((n) => n + 1);
          }}
          onStoryDeleted={() => setStoriesRefreshTick((n) => n + 1)}
        />
      )}

      <AnimatePresence>
        {activeCommentsPost && (
          <CommentsSheet
            post={activeCommentsPost}
            onClose={() => setActiveCommentsPost(null)}
            onCommentCountChange={incrementCommentCount}
          />
        )}
      </AnimatePresence>
    </MobileShell>
  );
}
