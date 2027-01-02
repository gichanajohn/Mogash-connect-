import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getCachedOffline,
  isLikelyNetworkError,
  isOfflineNow,
  setCached,
} from '../lib/cache';
import { CURATED_FEED_POSTS } from '../lib/feedSeedData';
import { deleteMedia } from '../lib/mediaDelete';
import {
  enqueueOfflineAction,
  getPendingLikesMap,
  getPendingSavesMap,
} from '../lib/offlineQueue';
import { getAllSeedFeedPosts } from '../lib/seedUsers200';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { FeedPost } from '../lib/types';
import { useAuth } from './useAuth';
import { requestProfileStyles } from './useProfileStyles';
import { useToast } from './useToast';

export type FeedTab = 'for_you' | 'following' | 'trending' | 'county';

const PAGE_SIZE = 10;
const SMART_POOL_SIZE = 36;
const FEED_CACHE_SIZE = 25;
const HIDDEN_POSTS_KEY = 'tc_hidden_post_ids';
const FEED_TAB_KEY = 'tc_home_feed_tab';

export function getSavedFeedTab(): FeedTab {
  try {
    const raw = localStorage.getItem(FEED_TAB_KEY);
    if (raw === 'for_you' || raw === 'following' || raw === 'trending' || raw === 'county') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'for_you';
}

export function saveFeedTab(nextTab: FeedTab): void {
  try {
    localStorage.setItem(FEED_TAB_KEY, nextTab);
  } catch {
    // ignore storage errors
  }
}

function getHiddenPostIds(): Set<string> {
  try {
    const raw = localStorage.getItem(HIDDEN_POSTS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function persistHiddenPostId(postId: string): void {
  try {
    const current = getHiddenPostIds();
    current.add(postId);
    const trimmed = Array.from(current).slice(-150);
    localStorage.setItem(HIDDEN_POSTS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage errors
  }
}

const FEED_POST_SELECT =
  'id, user_id, class_id, media_url, media, caption, location, is_reel, comments_off, hide_likes, pinned, is_verified, saved_by_me, created_at, username, display_name, avatar_url, county, likes_count, comments_count, liked_by_me';

function getLocalFeedPosts(): FeedPost[] {
  try {
    const raw = localStorage.getItem('theophilux_user_posts');
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function scorePostForRanking(
  post: FeedPost,
  mode: FeedTab,
  viewerCounty: string | null
): number {
  const likes = Math.max(0, Number(post.likes_count ?? 0));
  const comments = Math.max(0, Number(post.comments_count ?? 0));
  const engagement = likes * 2 + comments * 4;

  const createdMs = new Date(post.created_at).getTime();
  const ageHours = Number.isFinite(createdMs)
    ? Math.max(0, (Date.now() - createdMs) / 3_600_000)
    : 72;

  if (mode === 'trending') {
    const freshTrending = engagement / Math.pow(ageHours + 6, 0.35);
    return freshTrending * 10 + (post.is_verified ? 6 : 0) + (post.is_boosted ? 12 : 0);
  }

  // Exponential-style recency decay keeps fresh drops near the top while letting viral posts shine
  const recencyScore = 100 / Math.pow(ageHours + 2, 0.72);
  const engagementBoost = Math.log1p(engagement) * 18;
  const countyBoost =
    viewerCounty &&
    post.county &&
    post.county.trim().toLowerCase() === viewerCounty.trim().toLowerCase()
      ? 14
      : 0;
  const verifiedBoost = post.is_verified ? 6 : 0;
  const boostedBonus = post.is_boosted ? 22 : 0;

  return recencyScore + engagementBoost + countyBoost + verifiedBoost + boostedBonus;
}

function rankWithDiversity(
  items: FeedPost[],
  mode: FeedTab,
  viewerCounty: string | null
): FeedPost[] {
  if (mode === 'following' || mode === 'county') return items;

  const scored = items.map((post) => ({
    post,
    score: scorePostForRanking(post, mode, viewerCounty),
  }));
  scored.sort((a, b) => b.score - a.score);

  if (mode === 'trending') return scored.map((s) => s.post);

  // Soft diversity pass: prevent one creator from dominating the top fold
  const result: FeedPost[] = [];
  const deferred: FeedPost[] = [];
  const creatorCount = new Map<string, number>();

  for (const { post } of scored) {
    const count = creatorCount.get(post.user_id) ?? 0;
    if (count < 2 || post.is_boosted) {
      result.push(post);
      creatorCount.set(post.user_id, count + 1);
    } else {
      deferred.push(post);
    }
  }
  return [...result, ...deferred];
}

export function useFeed(tab: FeedTab) {
  const { user, profile } = useAuth();
  const userId = user?.id ?? null;
  const viewerCounty = profile?.county?.trim() || null;
  const { showToast } = useToast();

  const applyPendingOverlays = useCallback((items: FeedPost[], uid: string): FeedPost[] => {
    const pendingLikes = getPendingLikesMap(uid);
    const pendingSaves = getPendingSavesMap(uid);
    if (pendingLikes.size === 0 && pendingSaves.size === 0) return items;
    return items.map((p) => {
      let next = p;
      if (pendingLikes.has(p.id)) {
        const wantLiked = pendingLikes.get(p.id)!;
        if (Boolean(p.liked_by_me) !== wantLiked) {
          next = {
            ...next,
            liked_by_me: wantLiked,
            likes_count: Math.max(0, (next.likes_count ?? 0) + (wantLiked ? 1 : -1)),
          };
        }
      }
      if (pendingSaves.has(p.id)) {
        const wantSaved = pendingSaves.get(p.id)!;
        if (Boolean(p.saved_by_me) !== wantSaved) {
          next = { ...next, saved_by_me: wantSaved };
        }
      }
      return next;
    });
  }, []);

  const cachedInit = userId
    ? getCachedOffline<FeedPost[]>(`feed_${userId}_${tab}`)
    : null;

  const [posts, setPosts] = useState<FeedPost[]>(() => {
    const hidden = getHiddenPostIds();
    const filtered = (cachedInit ?? []).filter((p) => !hidden.has(p.id));
    return userId ? applyPendingOverlays(filtered, userId) : filtered;
  });
  const [loading, setLoading] = useState(!cachedInit);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newPostsCount, setNewPostsCount] = useState(0);

  const nextOffsetRef = useRef(0);
  const postsRef = useRef<FeedPost[]>([]);
  const blockedIdsRef = useRef<Set<string>>(new Set());
  const followingIdsRef = useRef<Set<string>>(new Set());
  postsRef.current = posts;

  const fetchPage = useCallback(
    async (offset: number, mode: 'initial' | 'more' | 'refresh') => {
      const hiddenIds = getHiddenPostIds();

      if (!isSupabaseConfigured || !userId) {
        const localPosts = getLocalFeedPosts();
        const seedFallback = getAllSeedFeedPosts().slice(0, 30);
        const allFallback = [...localPosts, ...CURATED_FEED_POSTS, ...seedFallback].filter(
          (p) => !hiddenIds.has(p.id)
        );
        setPosts(rankWithDiversity(allFallback, tab, viewerCounty));
        setLoading(false);
        setRefreshing(false);
        setHasMore(false);
        return;
      }

      const cachedFeed =
        mode === 'initial'
          ? getCachedOffline<FeedPost[]>(`feed_${userId}_${tab}`)
          : null;

      if (mode === 'initial') {
        const filteredCached = applyPendingOverlays(
          cachedFeed?.filter((p) => !hiddenIds.has(p.id)) ?? [],
          userId
        );
        if (filteredCached.length > 0) {
          setPosts(filteredCached);
          setLoading(false);
        } else if (postsRef.current.length === 0) {
          setLoading(true);
        }
      }
      if (isOfflineNow()) {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
        return;
      }
      if (mode === 'more') setLoadingMore(true);
      if (mode === 'refresh') setRefreshing(true);
      if (mode !== 'more') setError(null);

      try {
        const [{ data: blockRows }, followingRes] = await Promise.all([
          supabase.from('blocks').select('blocked_id').eq('blocker_id', userId),
          tab === 'following'
            ? supabase.from('follows').select('following_id').eq('follower_id', userId)
            : Promise.resolve({ data: null, error: null }),
        ]);

        const blockedIds = new Set((blockRows ?? []).map((b) => String(b.blocked_id)));
        blockedIdsRef.current = blockedIds;

        let query = supabase
          .from('feed_posts')
          .select(FEED_POST_SELECT);

        if (tab === 'trending') {
          query = query
            .order('likes_count', { ascending: false })
            .order('created_at', { ascending: false });
        } else {
          query = query.order('created_at', { ascending: false });
        }

        if (tab === 'following') {
          const followingIds = (followingRes.data ?? []).map((f) => String(f.following_id));
          followingIdsRef.current = new Set(followingIds);
          const allowedIds = Array.from(new Set([userId, ...followingIds])).filter(
            (id) => !blockedIds.has(id)
          );
          if (allowedIds.length === 0) {
            setPosts([]);
            setHasMore(false);
            return;
          }
          query = query.in('user_id', allowedIds);
        } else if (tab === 'county') {
          if (!viewerCounty) {
            setPosts([]);
            setHasMore(false);
            return;
          }
          query = query.ilike('county', viewerCounty);
        }

        const isSmartInitial = offset === 0 && (tab === 'for_you' || tab === 'trending');
        const batchSize = isSmartInitial ? SMART_POOL_SIZE : PAGE_SIZE;
        const from = offset;
        const to = from + batchSize - 1;

        const [{ data, error: fetchError }, boostedRes] = await Promise.all([
          query.range(from, to),
          offset === 0 && tab === 'for_you'
            ? supabase.rpc('boosted_posts', { lim: 3 })
            : Promise.resolve({ data: null, error: null }),
        ]);

        if (fetchError) {
          throw fetchError;
        }

        const rawRows = (data ?? []) as FeedPost[];
        const cleanRows = rawRows.filter(
          (row) => !blockedIds.has(row.user_id) && !hiddenIds.has(row.id)
        );

        const boostedRows: FeedPost[] =
          !boostedRes.error && Array.isArray(boostedRes.data)
            ? (boostedRes.data as FeedPost[])
                .filter((row) => !blockedIds.has(row.user_id) && !hiddenIds.has(row.id))
                .map((row) => ({ ...row, is_boosted: true }))
            : [];

        setHasMore(rawRows.length >= batchSize);
        nextOffsetRef.current = from + rawRows.length;

        const localPosts = (tab === 'county' ? [] : getLocalFeedPosts()).filter(
          (p) => !hiddenIds.has(p.id)
        );

        if (mode === 'more') {
          requestProfileStyles(cleanRows.map((p) => p.user_id));
          setPosts((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const next = [...prev];
            for (const item of cleanRows) {
              if (!seen.has(item.id)) next.push(item);
            }
            return next;
          });
        } else {
          let combined = [...localPosts, ...boostedRows, ...cleanRows];
          if (combined.length === 0 && tab !== 'county' && tab !== 'following') {
            combined = [...CURATED_FEED_POSTS, ...getAllSeedFeedPosts().slice(0, 24)].filter(
              (p) => !hiddenIds.has(p.id)
            );
          }
          const seen = new Set<string>();
          const deduped: FeedPost[] = [];
          for (const item of combined) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              deduped.push(item);
            }
          }
          const ranked = applyPendingOverlays(
            rankWithDiversity(deduped, tab, viewerCounty),
            userId
          );
          requestProfileStyles(ranked.map((p) => p.user_id));
          setPosts(ranked);
          setCached(`feed_${userId}_${tab}`, ranked.slice(0, FEED_CACHE_SIZE));
          setNewPostsCount(0);
        }
      } catch {
        if (mode === 'more') {
          showToast('Could not load more posts right now.', 'error');
        } else if (tab === 'county' || tab === 'following') {
          if (postsRef.current.length === 0) {
            setError('Could not load posts right now. Check your connection and try again.');
          } else {
            showToast('Could not refresh feed right now.', 'error');
          }
        } else if (postsRef.current.length === 0) {
          const localPosts = getLocalFeedPosts().filter((p) => !hiddenIds.has(p.id));
          const fallback = [...localPosts, ...CURATED_FEED_POSTS, ...getAllSeedFeedPosts().slice(0, 24)].filter(
            (p) => !hiddenIds.has(p.id)
          );
          setPosts(fallback);
          setError(null);
        } else {
          showToast('Could not refresh feed right now.', 'error');
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [applyPendingOverlays, tab, userId, viewerCounty, showToast]
  );

  useEffect(() => {
    nextOffsetRef.current = 0;
    setHasMore(true);
    setNewPostsCount(0);
    fetchPage(0, 'initial');
  }, [fetchPage]);

  useEffect(() => {
    if (!isSupabaseConfigured || !userId) return;

    const uniqueId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const channel = supabase
      .channel(`feed-posts-${tab}-${userId}-${uniqueId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'posts' },
        (payload) => {
          const row = payload.new as Record<string, unknown> | undefined;
          const newId = row?.id ? String(row.id) : null;
          const authorId = row?.user_id ? String(row.user_id) : null;
          if (!newId || authorId === userId) return;
          if (authorId && blockedIdsRef.current.has(authorId)) return;
          if (tab === 'following' && authorId && !followingIdsRef.current.has(authorId)) return;
          if (tab === 'county') return;
          const alreadyExists = postsRef.current.some((p) => p.id === newId);
          if (!alreadyExists && !getHiddenPostIds().has(newId)) {
            setNewPostsCount((n) => n + 1);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [tab, userId]);

  const refresh = useCallback(async () => {
    await fetchPage(0, 'refresh');
  }, [fetchPage]);

  useEffect(() => {
    const onFeedRefresh = () => {
      void fetchPage(0, 'refresh');
    };
    window.addEventListener('tc:feed-refresh', onFeedRefresh);
    return () => window.removeEventListener('tc:feed-refresh', onFeedRefresh);
  }, [fetchPage]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || refreshing || !hasMore) return;
    await fetchPage(nextOffsetRef.current, 'more');
  }, [fetchPage, hasMore, loading, loadingMore, refreshing]);

  const toggleLike = useCallback(
    async (postId: string) => {
      const target = postsRef.current.find((p) => p.id === postId);
      if (!target) return;

      const nextLiked = !target.liked_by_me;
      const delta = nextLiked ? 1 : -1;

      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                liked_by_me: nextLiked,
                likes_count: Math.max(0, (p.likes_count ?? 0) + delta),
              }
            : p
        )
      );

      if (!user || !isSupabaseConfigured || postId.startsWith('seed-') || postId.startsWith('local-')) {
        return;
      }

      if (isOfflineNow()) {
        enqueueOfflineAction({
          userId: user.id,
          type: 'like',
          postId,
          liked: nextLiked,
        });
        return;
      }

      try {
        if (nextLiked) {
          const { error: likeErr } = await supabase
            .from('post_likes')
            .insert({ post_id: postId, user_id: user.id });
          if (likeErr) throw likeErr;
        } else {
          const { error: unlikeErr } = await supabase
            .from('post_likes')
            .delete()
            .eq('post_id', postId)
            .eq('user_id', user.id);
          if (unlikeErr) throw unlikeErr;
        }
      } catch (err) {
        const msg = String((err as { message?: string; code?: string })?.message ?? '');
        const code = String((err as { code?: string })?.code ?? '');
        if (postId.startsWith('b0000000-') && (code === '23503' || msg.toLowerCase().includes('foreign key'))) {
          return;
        }
        if (isLikelyNetworkError(err)) {
          enqueueOfflineAction({
            userId: user.id,
            type: 'like',
            postId,
            liked: nextLiked,
          });
          showToast('Saved offline — will sync when online 📡', 'info');
          return;
        }
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? {
                  ...p,
                  liked_by_me: target.liked_by_me,
                  likes_count: target.likes_count,
                }
              : p
          )
        );
        showToast('Could not update like right now. Try again!', 'error');
      }
    },
    [user, showToast]
  );

  const toggleSave = useCallback(
    async (postId: string) => {
      const target = postsRef.current.find((p) => p.id === postId);
      if (!target) return;

      const nextSaved = !target.saved_by_me;
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, saved_by_me: nextSaved } : p))
      );

      if (!user || !isSupabaseConfigured || postId.startsWith('seed-') || postId.startsWith('local-')) {
        showToast(nextSaved ? 'Saved to bookmarks 🔖' : 'Removed from saved', 'info');
        return;
      }

      if (isOfflineNow()) {
        enqueueOfflineAction({
          userId: user.id,
          type: 'save',
          postId,
          saved: nextSaved,
        });
        showToast(nextSaved ? 'Saved offline — will sync 🔖' : 'Removed offline — will sync', 'info');
        return;
      }

      try {
        if (nextSaved) {
          const { error: saveErr } = await supabase
            .from('saved_posts')
            .insert({ user_id: user.id, post_id: postId });
          if (saveErr && !String(saveErr.message).toLowerCase().includes('duplicate')) {
            throw saveErr;
          }
          showToast('Saved to bookmarks 🔖', 'success');
        } else {
          const { error: unsaveErr } = await supabase
            .from('saved_posts')
            .delete()
            .eq('user_id', user.id)
            .eq('post_id', postId);
          if (unsaveErr) throw unsaveErr;
          showToast('Removed from saved', 'info');
        }
      } catch (err) {
        const msg = String((err as { message?: string; code?: string })?.message ?? '');
        const code = String((err as { code?: string })?.code ?? '');
        if (postId.startsWith('b0000000-') && (code === '23503' || msg.toLowerCase().includes('foreign key'))) {
          showToast(nextSaved ? 'Saved to bookmarks 🔖' : 'Removed from saved', 'info');
          return;
        }
        if (isLikelyNetworkError(err)) {
          enqueueOfflineAction({
            userId: user.id,
            type: 'save',
            postId,
            saved: nextSaved,
          });
          showToast('Saved offline — will sync when online 📡', 'info');
          return;
        }
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId ? { ...p, saved_by_me: target.saved_by_me } : p
          )
        );
        showToast('Could not update saved state right now.', 'error');
      }
    },
    [showToast, user]
  );

  const updatePostLocal = useCallback((postId: string, patch: Partial<FeedPost>) => {
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...patch } : p)));
  }, []);

  const hidePostLocal = useCallback((postId: string) => {
    persistHiddenPostId(postId);
    setPosts((prev) => prev.filter((p) => p.id !== postId));
  }, []);

  const deletePost = useCallback(
    async (postId: string) => {
      const prevPosts = postsRef.current;
      const targetPost = prevPosts.find((p) => p.id === postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));

      if (postId.startsWith('local-')) {
        try {
          const raw = localStorage.getItem('theophilux_user_posts');
          if (raw) {
            const list = JSON.parse(raw);
            const filtered = list.filter((p: FeedPost) => p.id !== postId);
            localStorage.setItem('theophilux_user_posts', JSON.stringify(filtered));
          }
        } catch {}
        showToast('Post deleted', 'info');
        return;
      }

      if (!user || !isSupabaseConfigured) {
        showToast('Post deleted', 'info');
        return;
      }

      try {
        const { error: delErr } = await supabase
          .from('posts')
          .delete()
          .eq('id', postId)
          .eq('user_id', user.id);
        if (delErr) throw delErr;
        if (targetPost) {
          void deleteMedia([
            targetPost.media_url,
            ...(targetPost.media?.map((m) => m.url) ?? []),
          ]);
        }
        showToast('Post deleted', 'info');
      } catch {
        setPosts(prevPosts);
        showToast('Could not delete that post right now.', 'error');
      }
    },
    [user, showToast]
  );

  const removePostsByUser = useCallback((blockedUserId: string) => {
    setPosts((prev) => prev.filter((p) => p.user_id !== blockedUserId));
  }, []);

  const incrementCommentCount = useCallback((postId: string, delta: number) => {
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? { ...p, comments_count: Math.max(0, (p.comments_count ?? 0) + delta) }
          : p
      )
    );
  }, []);

  return {
    posts,
    loading,
    loadingMore,
    refreshing,
    hasMore,
    error,
    hasNewPosts: newPostsCount > 0,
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
  };
}
