import {
  ArrowLeft,
  Clock,
  Film,
  Hash,
  Heart,
  Layers,
  Loader2,
  MessageCircle,
  Play,
  RefreshCw,
  Search as SearchIcon,
  Store,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AvatarRing } from '../components/AvatarRing';
import { BottomNav } from '../components/BottomNav';
import { CommentsSheet } from '../components/CommentsSheet';
import { MobileShell } from '../components/MobileShell';
import { PostCard } from '../components/PostCard';
import { TitleChip } from '../components/TitleChip';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../hooks/useAuth';
import { usePostMusicMap } from '../hooks/useContentMusic';
import {
  cancelFollowRequestRpc,
  followUserRpc,
  getFriendlyFollowError,
  unfollowUser,
} from '../hooks/useFollow';
import { seedProfileStyles } from '../hooks/useProfileStyles';
import { useToast } from '../hooks/useToast';
import { stripEmbeddedAudioTag } from '../lib/music';
import { getAllSeedFeedPosts, getSeedPeopleDirectory } from '../lib/seedUsers200';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  FeedPost,
  FollowRelationStatus,
  HashtagItem,
  PersonSummary,
  RingStyle,
} from '../lib/types';

type SearchTab = 'top' | 'posts' | 'accounts' | 'tags';
const PAGE_SIZE = 18;
const RECENT_SEARCHES_KEY = 'tc_explore_recent_searches';
const HIDDEN_POSTS_KEY = 'tc_hidden_post_ids';

function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean).slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (clean.length < 2) return readRecentSearches();
  const next = [clean, ...readRecentSearches().filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

function readHiddenPostIds(): Set<string> {
  try {
    const raw = localStorage.getItem(HIDDEN_POSTS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function persistHiddenPost(postId: string): void {
  try {
    const current = readHiddenPostIds();
    current.add(postId);
    localStorage.setItem(HIDDEN_POSTS_KEY, JSON.stringify(Array.from(current).slice(-150)));
  } catch {
    // ignore storage errors
  }
}

export function Explore() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { showToast } = useToast();

  const urlQuery = searchParams.get('q') ?? '';
  const [query, setQuery] = useState(urlQuery);
  const [tab, setTab] = useState<SearchTab>('top');
  const [recentSearches, setRecentSearches] = useState<string[]>(() => readRecentSearches());

  useEffect(() => {
    setQuery(urlQuery);
  }, [urlQuery]);

  // Idle Explore state
  const [trendingTags, setTrendingTags] = useState<HashtagItem[]>([]);
  const [explorePosts, setExplorePosts] = useState<FeedPost[]>([]);
  const [exploreFilter, setExploreFilter] = useState<'all' | 'reels' | 'photos' | 'popular' | 'boosted'>('all');
  const [exploreLoading, setExploreLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const skipRef = useRef(0);

  const filteredExplorePosts = useMemo(() => {
    const withIdx = explorePosts.map((post, idx) => ({ post, idx }));
    const filtered = withIdx.filter(({ post }) => {
      const isVid =
        post.is_reel ||
        (Array.isArray(post.media) && post.media[0]?.kind === 'video') ||
        post.media_url.includes('video');
      if (exploreFilter === 'reels') return isVid;
      if (exploreFilter === 'photos') return !isVid;
      if (exploreFilter === 'boosted') return Boolean(post.is_boosted);
      return true;
    });
    if (exploreFilter === 'popular') {
      return [...filtered].sort(
        (a, b) =>
          (b.post.likes_count + b.post.comments_count * 2) -
          (a.post.likes_count + a.post.comments_count * 2)
      );
    }
    return filtered;
  }, [exploreFilter, explorePosts]);

  // Search results state
  const [searching, setSearching] = useState(false);
  const [postResults, setPostResults] = useState<FeedPost[]>([]);
  const [accountResults, setAccountResults] = useState<PersonSummary[]>([]);
  const [tagResults, setTagResults] = useState<HashtagItem[]>([]);
  const [followStateMap, setFollowStateMap] = useState<Record<string, FollowRelationStatus>>({});
  const [followBusyMap, setFollowBusyMap] = useState<Record<string, boolean>>({});

  // Scrollable post viewer modal
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [viewerSource, setViewerSource] = useState<'explore' | 'search'>('explore');
  const [activeCommentsPost, setActiveCommentsPost] = useState<FeedPost | null>(null);
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const boostedIdsRef = useRef<Set<string>>(new Set());
  const viewerPosts = useMemo(
    () => (viewerSource === 'search' ? postResults : explorePosts),
    [explorePosts, postResults, viewerSource]
  );
  const explorePostIds = useMemo(
    () => (viewerIndex !== null ? viewerPosts.map((p) => p.id) : []),
    [viewerIndex, viewerPosts]
  );
  const { musicMap, refreshPostMusic, removePostMusicLocal } = usePostMusicMap(explorePostIds);

  const fetchTrendingAndExplore = useCallback(async (skip: number, append: boolean) => {
    if (!isSupabaseConfigured) {
      if (!append) {
        setExplorePosts(getAllSeedFeedPosts().slice(0, 30));
        setTrendingTags([
          { tag: 'KenyaVibes', uses: 142 },
          { tag: '254', uses: 118 },
          { tag: 'CampusLife', uses: 96 },
          { tag: 'Gengetone', uses: 84 },
          { tag: 'NyamaChoma', uses: 67 },
          { tag: 'TechKE', uses: 52 },
        ]);
      }
      setExploreLoading(false);
      setHasMore(false);
      return;
    }

    if (append) setLoadingMore(true);
    else setExploreLoading(true);

    try {
      const [tagsRes, postsRes, boostedRes] = await Promise.all([
        !append
          ? supabase.rpc('trending_hashtags', { lim: 15 })
          : Promise.resolve({ data: null, error: null }),
        supabase.rpc('explore_posts', { lim: PAGE_SIZE, skip }),
        !append
          ? supabase.rpc('boosted_posts', { lim: 20 })
          : Promise.resolve({ data: null, error: null }),
      ]);

      if (!append && !boostedRes.error && Array.isArray(boostedRes.data)) {
        boostedIdsRef.current = new Set(
          (boostedRes.data as Array<{ id: string }>).map((b) => String(b.id))
        );
      }

      if (!append && !tagsRes.error && Array.isArray(tagsRes.data) && tagsRes.data.length > 0) {
        setTrendingTags(
          (tagsRes.data as Array<Record<string, unknown>>).map((r) => ({
            tag: String(r.tag ?? ''),
            uses: Number(r.uses ?? 0),
          }))
        );
      } else if (!append) {
        setTrendingTags([
          { tag: 'KenyaVibes', uses: 142 },
          { tag: '254', uses: 118 },
          { tag: 'CampusLife', uses: 96 },
          { tag: 'Gengetone', uses: 84 },
          { tag: 'NyamaChoma', uses: 67 },
          { tag: 'TechKE', uses: 52 },
        ]);
      }

      if (!postsRes.error && Array.isArray(postsRes.data) && postsRes.data.length > 0) {
        const hiddenIds = readHiddenPostIds();
        const rows = (postsRes.data as FeedPost[])
          .filter((p) => !hiddenIds.has(p.id))
          .map((p) => ({
            ...p,
            is_boosted: p.is_boosted || boostedIdsRef.current.has(p.id),
          }));
        setHasMore((postsRes.data as FeedPost[]).length === PAGE_SIZE);
        skipRef.current = skip + (postsRes.data as FeedPost[]).length;
        setExplorePosts((prev) => {
          if (!append) return rows;
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...rows.filter((p) => !seen.has(p.id))];
        });
      } else {
        if (!append) {
          setExplorePosts(getAllSeedFeedPosts().slice(0, 30));
        }
        setHasMore(false);
      }
    } catch {
      if (!append) {
        setExplorePosts(getAllSeedFeedPosts().slice(0, 30));
      }
      setHasMore(false);
    } finally {
      setExploreLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    fetchTrendingAndExplore(0, false);
  }, [fetchTrendingAndExplore]);

  // Infinite scroll sentinel
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (query.trim().length > 0 || !hasMore || exploreLoading || loadingMore) return;
    const el = sentinelRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          fetchTrendingAndExplore(skipRef.current, true);
        }
      },
      { rootMargin: '250px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [exploreLoading, fetchTrendingAndExplore, hasMore, loadingMore, query]);

  // Search posts, accounts & tags when typing
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setPostResults([]);
      setAccountResults([]);
      setTagResults([]);
      setSearching(false);
      return;
    }

    const filterPostsLocally = (pool: FeedPost[], term: string): FeedPost[] => {
      const qLower = term.replace(/^#|^@/, '').toLowerCase();
      return pool.filter(
        (p) =>
          stripEmbeddedAudioTag(p.caption).toLowerCase().includes(qLower) ||
          p.username.toLowerCase().includes(qLower) ||
          p.display_name.toLowerCase().includes(qLower) ||
          (p.location || '').toLowerCase().includes(qLower) ||
          (p.county || '').toLowerCase().includes(qLower)
      );
    };

    if (!isSupabaseConfigured) {
      const cleanLower = trimmed.replace(/^#|^@/, '').toLowerCase();
      setPostResults(filterPostsLocally(getAllSeedFeedPosts(), trimmed).slice(0, 30));
      setAccountResults(
        getSeedPeopleDirectory()
          .filter(
            (p) =>
              p.username.toLowerCase().includes(cleanLower) ||
              p.display_name.toLowerCase().includes(cleanLower) ||
              (p.county || '').toLowerCase().includes(cleanLower)
          )
          .slice(0, 25)
      );
      setTagResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);

    const timer = window.setTimeout(async () => {
      try {
        const clean = trimmed.replace(/^#|^@/, '').replace(/[%_]/g, '');
        const [postsSearchRes, accRes, dirRes, tagRes, followsRes] = await Promise.all([
          supabase
            .from('feed_posts')
            .select(
              'id, user_id, class_id, media_url, media, caption, location, is_reel, comments_off, hide_likes, pinned, is_verified, saved_by_me, created_at, username, display_name, avatar_url, county, likes_count, comments_count, liked_by_me'
            )
            .or(
              `caption.ilike.%${clean}%,username.ilike.%${clean}%,display_name.ilike.%${clean}%,location.ilike.%${clean}%,county.ilike.%${clean}%`
            )
            .order('created_at', { ascending: false })
            .limit(30),
          supabase
            .from('profiles')
            .select('id, username, display_name, avatar_url, county, is_verified, ring_style, custom_title')
            .or(`username.ilike.%${clean}%,display_name.ilike.%${clean}%`)
            .limit(25),
          supabase.rpc('people_directory'),
          supabase.rpc('search_hashtags', { q: clean }),
          user
            ? supabase.from('follows').select('following_id').eq('follower_id', user.id)
            : Promise.resolve({ data: [] }),
        ]);

        if (cancelled) return;

        const matchedPosts =
          !postsSearchRes.error && Array.isArray(postsSearchRes.data) && postsSearchRes.data.length > 0
            ? (postsSearchRes.data as FeedPost[]).map((p) => ({
                ...p,
                is_boosted: p.is_boosted || boostedIdsRef.current.has(p.id),
              }))
            : filterPostsLocally(explorePosts, trimmed).slice(0, 30);
        setPostResults(matchedPosts);

        const spotlightMap = new Map<string, boolean>();
        if (!dirRes.error && Array.isArray(dirRes.data)) {
          for (const d of dirRes.data as Array<Record<string, unknown>>) {
            const did = String(d.id ?? d.user_id ?? '');
            if (did && d.is_spotlight) spotlightMap.set(did, true);
          }
        }

        const fMap: Record<string, FollowRelationStatus> = {};
        for (const row of (followsRes.data ?? []) as Array<{ following_id: string }>) {
          fMap[String(row.following_id)] = 'following';
        }
        setFollowStateMap((prev) => ({ ...fMap, ...prev }));

        const accounts = ((accRes.data ?? []) as PersonSummary[])
          .filter((p) => p.id !== user?.id)
          .map((p) => ({
            ...p,
            ring_style: (p.ring_style as RingStyle | null) ?? null,
            is_spotlight: spotlightMap.get(p.id) ?? Boolean(p.is_spotlight),
          }));

        // Spotlighted & verified accounts first; fallback to 200-seed local match if DB has no results
        const cleanLower = clean.toLowerCase();
        const finalAccounts =
          accounts.length > 0
            ? accounts
            : getSeedPeopleDirectory()
                .filter(
                  (p) =>
                    p.username.toLowerCase().includes(cleanLower) ||
                    p.display_name.toLowerCase().includes(cleanLower) ||
                    (p.county || '').toLowerCase().includes(cleanLower)
                )
                .slice(0, 25);

        seedProfileStyles(
          finalAccounts.map((a) => ({
            id: a.id,
            ring_style: a.ring_style,
            custom_title: a.custom_title,
          }))
        );

        finalAccounts.sort(
          (a, b) =>
            Number(Boolean(b.is_spotlight)) - Number(Boolean(a.is_spotlight)) ||
            Number(Boolean(b.is_verified)) - Number(Boolean(a.is_verified))
        );
        setAccountResults(finalAccounts);

        const tags = (!tagRes.error && Array.isArray(tagRes.data)
          ? (tagRes.data as Array<Record<string, unknown>>).map((r) => ({
              tag: String(r.tag ?? ''),
              uses: Number(r.uses ?? 0),
            }))
          : []);
        setTagResults(tags);
      } catch {
        if (!cancelled) {
          const cleanLower = trimmed.replace(/^#|^@/, '').toLowerCase();
          setPostResults(filterPostsLocally(getAllSeedFeedPosts(), trimmed).slice(0, 30));
          setAccountResults(
            getSeedPeopleDirectory()
              .filter(
                (p) =>
                  p.username.toLowerCase().includes(cleanLower) ||
                  p.display_name.toLowerCase().includes(cleanLower) ||
                  (p.county || '').toLowerCase().includes(cleanLower)
              )
              .slice(0, 25)
          );
          setTagResults([]);
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [explorePosts, query, user]);

  // Scroll viewer to tapped post & close on Escape
  useEffect(() => {
    if (viewerIndex === null) return;
    const timer = window.setTimeout(() => {
      const target = document.getElementById(`explore-viewer-post-${viewerIndex}`);
      target?.scrollIntoView({ behavior: 'auto', block: 'start' });
    }, 30);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !activeCommentsPost) {
        setViewerIndex(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeCommentsPost, viewerIndex]);

  const handleToggleFollow = async (targetId: string) => {
    if (!user || !isSupabaseConfigured || followBusyMap[targetId]) return;
    const curr: FollowRelationStatus = followStateMap[targetId] ?? 'none';

    setFollowBusyMap((prev) => ({ ...prev, [targetId]: true }));
    try {
      if (curr === 'requested') {
        setFollowStateMap((prev) => ({ ...prev, [targetId]: 'none' }));
        await cancelFollowRequestRpc(targetId);
      } else if (curr === 'following') {
        setFollowStateMap((prev) => ({ ...prev, [targetId]: 'none' }));
        await unfollowUser(user.id, targetId);
      } else {
        setFollowStateMap((prev) => ({ ...prev, [targetId]: 'following' }));
        const nextStatus = await followUserRpc(targetId);
        setFollowStateMap((prev) => ({ ...prev, [targetId]: nextStatus }));
      }
    } catch (err) {
      setFollowStateMap((prev) => ({ ...prev, [targetId]: curr }));
      showToast(getFriendlyFollowError(err), 'error');
    } finally {
      setFollowBusyMap((prev) => ({ ...prev, [targetId]: false }));
    }
  };

  const handleToggleLike = async (postId: string) => {
    const target =
      explorePosts.find((p) => p.id === postId) || postResults.find((p) => p.id === postId);
    if (!target || !user || !isSupabaseConfigured) return;
    const nextLiked = !target.liked_by_me;
    const delta = nextLiked ? 1 : -1;

    const applyLike = (list: FeedPost[]) =>
      list.map((p) =>
        p.id === postId
          ? { ...p, liked_by_me: nextLiked, likes_count: Math.max(0, p.likes_count + delta) }
          : p
      );
    setExplorePosts(applyLike);
    setPostResults(applyLike);

    try {
      if (nextLiked) {
        await supabase.from('post_likes').insert({ post_id: postId, user_id: user.id });
      } else {
        await supabase
          .from('post_likes')
          .delete()
          .eq('post_id', postId)
          .eq('user_id', user.id);
      }
    } catch {
      const revertLike = (list: FeedPost[]) =>
        list.map((p) =>
          p.id === postId
            ? { ...p, liked_by_me: target.liked_by_me, likes_count: target.likes_count }
            : p
        );
      setExplorePosts(revertLike);
      setPostResults(revertLike);
    }
  };

  const handleToggleSave = async (postId: string) => {
    const target =
      explorePosts.find((p) => p.id === postId) || postResults.find((p) => p.id === postId);
    if (!target || !user || !isSupabaseConfigured) return;
    const nextSaved = !target.saved_by_me;

    const applySave = (list: FeedPost[]) =>
      list.map((p) => (p.id === postId ? { ...p, saved_by_me: nextSaved } : p));
    setExplorePosts(applySave);
    setPostResults(applySave);

    try {
      if (nextSaved) {
        await supabase.from('saved_posts').insert({ user_id: user.id, post_id: postId });
        showToast('Saved to bookmarks 🔖', 'success');
      } else {
        await supabase
          .from('saved_posts')
          .delete()
          .eq('user_id', user.id)
          .eq('post_id', postId);
        showToast('Removed from saved', 'info');
      }
    } catch {
      const revertSave = (list: FeedPost[]) =>
        list.map((p) => (p.id === postId ? { ...p, saved_by_me: target.saved_by_me } : p));
      setExplorePosts(revertSave);
      setPostResults(revertSave);
    }
  };

  const isTyping = query.trim().length > 0;

  return (
    <MobileShell withBottomNavPadding desktopWidth="wide">
      <div className="flex flex-1 flex-col">
        {/* Top Search Header */}
        <header className="sticky top-0 z-30 border-b border-black/6 dark:border-white/8 bg-[#F6F6FA]/95 dark:bg-[#0B0B12]/95 px-4 pt-3 pb-0 backdrop-blur-md">
          <div className="flex items-center gap-2 pb-2.5">
            <div className="relative flex flex-1 items-center rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-3">
              <SearchIcon size={16} className="text-[#76768C] shrink-0" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && query.trim().length >= 2) {
                    const saved = saveRecentSearch(query);
                    setRecentSearches(saved);
                    setSearchParams({ q: query.trim() }, { replace: true });
                  }
                }}
                placeholder="Search posts, counties, people, or #tags..."
                aria-label="Search posts, counties, people, or tags"
                className="w-full min-h-[42px] bg-transparent px-2.5 text-sm text-[#111118] dark:text-[#F5F5FA] placeholder:text-[#76768C] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    if (searchParams.has('q')) setSearchParams({}, { replace: true });
                  }}
                  aria-label="Clear search"
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[#76768C] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {!isTyping && (
              <button
                type="button"
                onClick={() => void fetchTrendingAndExplore(0, false)}
                disabled={exploreLoading}
                aria-label="Refresh explore"
                title="Refresh explore"
                className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] text-[#525266] dark:text-[#B4B4C7] hover:border-[#EC4899]/50 cursor-pointer"
              >
                <RefreshCw size={17} className={exploreLoading ? 'animate-spin text-[#EC4899]' : ''} />
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate('/reels')}
              aria-label="Open Reels"
              title="Watch Reels"
              className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] text-[#EC4899] hover:border-[#EC4899]/50 cursor-pointer"
            >
              <Film size={19} />
            </button>
          </div>

          {/* Search Tabs */}
          <div role="tablist" className="grid grid-cols-4">
            {(
              [
                { id: 'top', label: 'Top', count: null },
                { id: 'posts', label: 'Posts', count: isTyping && !searching ? postResults.length : null },
                { id: 'accounts', label: 'Accounts', count: isTyping && !searching ? accountResults.length : null },
                { id: 'tags', label: 'Tags', count: isTyping && !searching ? tagResults.length : null },
              ] as const
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`relative flex min-h-[42px] items-center justify-center gap-1 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'text-[#111118] dark:text-white'
                      : 'text-[#76768C] dark:text-[#9898B0]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.count !== null && item.count > 0 && (
                    <span className="text-[10.5px] font-semibold text-[#76768C] dark:text-[#9898B0] tabular-nums">
                      {item.count}
                    </span>
                  )}
                  {active && (
                    <motion.span
                      layoutId="explore-search-tab-indicator"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      className="absolute bottom-0 left-5 right-5 h-[2.5px] rounded-full bg-brand-gradient"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </header>

        <main className="flex-1">
          {isTyping ? (
            <div className="p-4 space-y-4">
              {searching ? (
                <div className="space-y-3">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-14 animate-pulse rounded-2xl bg-black/6 dark:bg-white/8" />
                  ))}
                </div>
              ) : (
                <>
                  {/* Accounts Section */}
                  {(tab === 'top' || tab === 'accounts') && (
                    <section className="space-y-2">
                      {tab === 'top' && accountResults.length > 0 && (
                        <h2 className="text-xs font-bold uppercase tracking-wider text-[#76768C] dark:text-[#9898B0]">
                          Accounts
                        </h2>
                      )}
                      {accountResults.length === 0 ? (
                        tab === 'accounts' && (
                          <p className="py-10 text-center text-sm text-[#76768C] dark:text-[#9898B0]">
                            No accounts found for &ldquo;{query.trim()}&rdquo;
                          </p>
                        )
                      ) : (
                        <div className="space-y-2">
                          {(tab === 'top' ? accountResults.slice(0, 5) : accountResults).map(
                            (person) => {
                              const status: FollowRelationStatus =
                                followStateMap[person.id] ?? 'none';
                              return (
                                <div
                                  key={person.id}
                                  className="flex items-center justify-between gap-3 rounded-2xl border border-black/6 dark:border-white/8 bg-white dark:bg-[#15151F] p-2.5"
                                >
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/profile/${person.id}`)}
                                    className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                                  >
                                    <AvatarRing
                                      src={person.avatar_url}
                                      name={person.display_name || person.username}
                                      size="md"
                                      ringStyle={person.ring_style}
                                    />
                                    <div className="min-w-0 space-y-0.5">
                                      <p className="flex items-center gap-1 text-sm font-bold truncate">
                                        <span className="truncate">@{person.username}</span>
                                        {person.is_verified && <VerifiedBadge size={13} />}
                                        {person.is_spotlight && (
                                          <span className="ml-1 inline-flex shrink-0 items-center rounded-full bg-[#F59E0B]/18 px-2 py-0.5 text-[10px] font-extrabold text-[#D97706] dark:text-[#FBBF24]">
                                            🌟 Spotlight
                                          </span>
                                        )}
                                      </p>
                                      {person.custom_title && (
                                        <TitleChip title={person.custom_title} />
                                      )}
                                      <p className="text-xs text-[#76768C] dark:text-[#9898B0] truncate">
                                        {person.display_name}
                                        {person.county ? ` · ${person.county}` : ''}
                                      </p>
                                    </div>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={followBusyMap[person.id]}
                                    onClick={() => handleToggleFollow(person.id)}
                                    className={`flex min-h-[36px] shrink-0 items-center gap-1 rounded-full px-3.5 text-xs font-bold cursor-pointer ${
                                      status === 'following' || status === 'requested'
                                        ? 'border border-black/12 dark:border-white/15 bg-transparent'
                                        : 'bg-brand-gradient text-white shadow-sm'
                                    }`}
                                  >
                                    {status === 'requested' ? (
                                      <>
                                        <Clock size={13} />
                                        <span>Requested</span>
                                      </>
                                    ) : status === 'following' ? (
                                      <>
                                        <UserCheck size={13} />
                                        <span>Following</span>
                                      </>
                                    ) : (
                                      <>
                                        <UserPlus size={13} />
                                        <span>Follow</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              );
                            }
                          )}
                        </div>
                      )}
                    </section>
                  )}

                  {/* Tags Section */}
                  {(tab === 'top' || tab === 'tags') && (
                    <section className="space-y-2">
                      {tab === 'top' && tagResults.length > 0 && (
                        <h2 className="text-xs font-bold uppercase tracking-wider text-[#76768C] dark:text-[#9898B0]">
                          Tags
                        </h2>
                      )}
                      {tagResults.length === 0 ? (
                        tab === 'tags' && (
                          <p className="py-10 text-center text-sm text-[#76768C] dark:text-[#9898B0]">
                            No hashtags matching &ldquo;{query.trim()}&rdquo;
                          </p>
                        )
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {tagResults.map((t) => (
                            <button
                              key={t.tag}
                              type="button"
                              onClick={() => navigate(`/hashtag/${encodeURIComponent(t.tag)}`)}
                              className="flex min-h-[40px] items-center gap-2 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-3.5 py-2 text-xs font-bold hover:border-[#EC4899]/50 cursor-pointer"
                            >
                              <Hash size={14} className="text-[#EC4899]" />
                              <span>{t.tag}</span>
                              <span className="text-[11px] font-medium text-[#76768C] dark:text-[#9898B0] tabular-nums">
                                {t.uses} {t.uses === 1 ? 'post' : 'posts'}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </section>
                  )}

                  {/* Posts Section */}
                  {(tab === 'top' || tab === 'posts') && (
                    <section className="space-y-2">
                      {tab === 'top' && postResults.length > 0 && (
                        <h2 className="text-xs font-bold uppercase tracking-wider text-[#76768C] dark:text-[#9898B0]">
                          Posts
                        </h2>
                      )}
                      {postResults.length === 0 ? (
                        tab === 'posts' && (
                          <p className="py-10 text-center text-sm text-[#76768C] dark:text-[#9898B0]">
                            No posts found for &ldquo;{query.trim()}&rdquo;
                          </p>
                        )
                      ) : (
                        <div className="grid grid-cols-3 gap-1 overflow-hidden rounded-2xl">
                          {(tab === 'top' ? postResults.slice(0, 6) : postResults).map(
                            (post, idx) => {
                              const isMulti = Array.isArray(post.media) && post.media.length > 1;
                              const isVid =
                                post.is_reel ||
                                (Array.isArray(post.media) && post.media[0]?.kind === 'video') ||
                                post.media_url.includes('video');
                              return (
                                <button
                                  key={`search-post-${post.id}`}
                                  type="button"
                                  onClick={() => {
                                    setViewerSource('search');
                                    setViewerIndex(idx);
                                  }}
                                  className="group relative aspect-square overflow-hidden bg-black/10 dark:bg-white/5 cursor-pointer"
                                >
                                  <img
                                    src={post.media_url}
                                    alt={stripEmbeddedAudioTag(post.caption) || `Post by @${post.username}`}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                  />
                                  {(isMulti || isVid) && (
                                    <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
                                      {isVid ? (
                                        <Play size={12} className="fill-white ml-0.5" />
                                      ) : (
                                        <Layers size={12} />
                                      )}
                                    </span>
                                  )}
                                </button>
                              );
                            }
                          )}
                        </div>
                      )}
                    </section>
                  )}

                  {tab === 'top' &&
                    postResults.length === 0 &&
                    accountResults.length === 0 &&
                    tagResults.length === 0 && (
                      <p className="py-12 text-center text-sm text-[#76768C] dark:text-[#9898B0]">
                        Nothing matched &ldquo;{query.trim()}&rdquo;. Try another keyword!
                      </p>
                    )}
                </>
              )}
            </div>
          ) : (
            <div className="space-y-3 pt-3">
              {/* Recent Searches */}
              {recentSearches.length > 0 && (
                <div className="space-y-1.5 px-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#76768C] dark:text-[#9898B0]">
                      Recent searches
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRecentSearches([]);
                        try {
                          localStorage.removeItem(RECENT_SEARCHES_KEY);
                        } catch {
                          // ignore
                        }
                      }}
                      className="text-[11px] font-semibold text-[#EC4899] hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {recentSearches.map((term) => (
                      <div
                        key={term}
                        className="inline-flex shrink-0 items-center rounded-full border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => setQuery(term)}
                          className="flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 font-medium text-[#111118] dark:text-[#E8E8F2] hover:text-[#EC4899] cursor-pointer"
                        >
                          <Clock size={11} className="text-[#76768C]" />
                          <span>{term}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${term}`}
                          onClick={() => {
                            const next = recentSearches.filter((t) => t !== term);
                            setRecentSearches(next);
                            try {
                              localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
                            } catch {
                              // ignore
                            }
                          }}
                          className="pr-2 pl-0.5 py-1.5 text-[#76768C] hover:text-[#111118] dark:hover:text-white cursor-pointer"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Trending Hashtags + People & Mtaa Hub shortcuts */}
              <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4 pb-1">
                <button
                  type="button"
                  onClick={() => navigate('/people')}
                  className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/12 px-3.5 text-xs font-extrabold text-[#D97706] dark:text-[#FBBF24] hover:border-[#F59E0B] cursor-pointer"
                >
                  <span>🌟 People</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/mtaa')}
                  className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 hover:border-emerald-500 cursor-pointer"
                >
                  <Store size={13} />
                  <span>Mtaa Hub</span>
                </button>
                {trendingTags.map((t) => (
                  <button
                    key={t.tag}
                    type="button"
                    onClick={() => navigate(`/hashtag/${encodeURIComponent(t.tag)}`)}
                    className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-3.5 text-xs font-bold hover:border-[#EC4899]/60 cursor-pointer"
                  >
                    <span className="text-[#EC4899]">#</span>
                    <span>{t.tag}</span>
                    <span className="text-[10.5px] font-medium text-[#76768C] dark:text-[#9898B0] tabular-nums">
                      {t.uses}
                    </span>
                  </button>
                ))}
              </div>

              {/* Quick Explore Filter Chips */}
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-4">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'popular', label: 'Most Liked' },
                    { id: 'reels', label: 'Reels' },
                    { id: 'photos', label: 'Photos' },
                    { id: 'boosted', label: 'Boosted' },
                  ] as const
                ).map((chip) => {
                  const active = exploreFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setExploreFilter(chip.id)}
                      className={`shrink-0 min-h-[34px] rounded-full px-3.5 text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#111118] dark:bg-white text-white dark:text-[#111118]'
                          : 'border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] text-[#525266] dark:text-[#B4B4C7] hover:border-[#EC4899]/50'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              {/* Explore Grid */}
              {exploreLoading ? (
                <div className="grid grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-1">
                  {Array.from({ length: 15 }).map((_, i) => (
                    <div
                      key={i}
                      className="aspect-square animate-pulse bg-black/8 dark:bg-white/8"
                    />
                  ))}
                </div>
              ) : filteredExplorePosts.length === 0 ? (
                <div className="m-5 rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-8 text-center space-y-2">
                  <p className="font-display text-base font-bold">
                    {exploreFilter === 'all' ? 'Explore is warming up 🔥' : 'No matching posts in this filter yet'}
                  </p>
                  <p className="text-xs text-[#76768C] dark:text-[#9898B0]">
                    {exploreFilter === 'all'
                      ? 'Share posts with #hashtags to see trending moments here.'
                      : 'Switch back to All to browse everything trending.'}
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-0.5 md:gap-1">
                    {filteredExplorePosts.map(({ post, idx }) => {
                      const isMulti = Array.isArray(post.media) && post.media.length > 1;
                      const isVid =
                        post.is_reel ||
                        (Array.isArray(post.media) && post.media[0]?.kind === 'video') ||
                        post.media_url.includes('video');

                      return (
                        <button
                          key={post.id}
                          type="button"
                          onClick={() => {
                            setViewerSource('explore');
                            setViewerIndex(idx);
                          }}
                          className="group relative aspect-square overflow-hidden bg-black/10 dark:bg-white/5 cursor-pointer"
                        >
                          <img
                            src={post.media_url}
                            alt={stripEmbeddedAudioTag(post.caption) || `Post by @${post.username}`}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                          <div className="hidden md:flex absolute inset-0 items-center justify-center gap-4 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity text-xs font-extrabold text-white">
                            <span className="flex items-center gap-1 tabular-nums">
                              <Heart size={15} className="fill-white" />
                              {post.likes_count}
                            </span>
                            <span className="flex items-center gap-1 tabular-nums">
                              <MessageCircle size={15} className="fill-white" />
                              {post.comments_count}
                            </span>
                          </div>
                          {post.is_boosted && (
                            <span className="absolute left-1.5 top-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[9.5px] font-extrabold text-white backdrop-blur-sm">
                              🚀 Boosted
                            </span>
                          )}
                          {(isMulti || isVid) && (
                            <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
                              {isVid ? (
                                <Play size={12} className="fill-white ml-0.5" />
                              ) : (
                                <Layers size={12} />
                              )}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div ref={sentinelRef} className="py-5 flex items-center justify-center">
                    {loadingMore && <Loader2 className="h-5 w-5 animate-spin text-[#EC4899]" />}
                  </div>
                </>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Scrollable Post Viewer Modal */}
      {viewerIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Explore posts"
          className="fixed inset-0 z-40 flex flex-col bg-[#F6F6FA] dark:bg-[#0B0B12]"
        >
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-black/6 dark:border-white/8 px-4">
            <button
              type="button"
              onClick={() => setViewerIndex(null)}
              aria-label="Close viewer"
              className="flex h-11 w-11 -ml-2 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft size={20} />
            </button>
            <h2 className="font-display text-base font-bold">Explore</h2>
            <div className="w-11" aria-hidden="true" />
          </header>

          <div ref={viewerRef} className="flex-1 overflow-y-auto pb-10">
            {viewerPosts.map((post, idx) => (
              <div key={post.id} id={`explore-viewer-post-${idx}`}>
                <PostCard
                  post={post}
                  musicAttachment={musicMap[post.id] ?? null}
                  onMusicUpdated={refreshPostMusic}
                  onMusicRemoved={removePostMusicLocal}
                  onToggleLike={handleToggleLike}
                  onToggleSave={handleToggleSave}
                  onOpenComments={setActiveCommentsPost}
                  onPostUpdated={(id, patch) => {
                    setExplorePosts((prev) =>
                      prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
                    );
                    setPostResults((prev) =>
                      prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
                    );
                  }}
                  onDeletePost={(id) => {
                    setExplorePosts((prev) => prev.filter((p) => p.id !== id));
                    setPostResults((prev) => prev.filter((p) => p.id !== id));
                  }}
                  onUserBlocked={(blockedId) => {
                    setExplorePosts((prev) => prev.filter((p) => p.user_id !== blockedId));
                    setPostResults((prev) => prev.filter((p) => p.user_id !== blockedId));
                  }}
                  onNotInterested={(id) => {
                    persistHiddenPost(id);
                    setExplorePosts((prev) => prev.filter((p) => p.id !== id));
                    setPostResults((prev) => prev.filter((p) => p.id !== id));
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <AnimatePresence>
        {activeCommentsPost && (
          <CommentsSheet
            post={activeCommentsPost}
            onClose={() => setActiveCommentsPost(null)}
            onCommentCountChange={(postId, delta) => {
              const applyDelta = (list: FeedPost[]) =>
                list.map((p) =>
                  p.id === postId
                    ? { ...p, comments_count: Math.max(0, p.comments_count + delta) }
                    : p
                );
              setExplorePosts(applyDelta);
              setPostResults(applyDelta);
            }}
          />
        )}
      </AnimatePresence>

      <BottomNav />
    </MobileShell>
  );
}
