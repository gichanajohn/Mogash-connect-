import {
  BarChart3,
  Film,
  Hash,
  Heart,
  Image as ImageIcon,
  Layers,
  MessageCircle,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useMemo } from 'react';
import type { FeedPost } from '../../lib/types';

interface CreatorInsightsPanelProps {
  posts: FeedPost[];
  onOpenPost: (postId: string) => void;
}

export function CreatorInsightsPanel({ posts, onOpenPost }: CreatorInsightsPanelProps) {
  const stats = useMemo(() => {
    const totalPosts = posts.length;
    let totalLikes = 0;
    let totalComments = 0;
    let photos = 0;
    let reels = 0;
    let carousels = 0;
    let topPost: FeedPost | null = null;
    let topScore = -1;
    const tagCounts = new Map<string, number>();

    for (const p of posts) {
      const likes = Math.max(0, Number(p.likes_count ?? 0));
      const comments = Math.max(0, Number(p.comments_count ?? 0));
      totalLikes += likes;
      totalComments += comments;

      const score = likes + comments * 2;
      if (score > topScore) {
        topScore = score;
        topPost = p;
      }

      const isMulti = Array.isArray(p.media) && p.media.length > 1;
      const isVid =
        Boolean(p.is_reel) ||
        (Array.isArray(p.media) && p.media[0]?.kind === 'video') ||
        p.media_url.includes('video');

      if (isVid) reels += 1;
      else if (isMulti) carousels += 1;
      else photos += 1;

      const matches = (p.caption || '').match(/#([a-zA-Z0-9_]{2,32})/g) ?? [];
      for (const raw of matches) {
        const clean = raw.slice(1).toLowerCase();
        tagCounts.set(clean, (tagCounts.get(clean) ?? 0) + 1);
      }
    }

    const avgEngagement =
      totalPosts > 0 ? Math.round(((totalLikes + totalComments) / totalPosts) * 10) / 10 : 0;

    const topHashtags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const bestFormat =
      reels >= photos && reels >= carousels
        ? 'Reels'
        : carousels >= photos && carousels >= reels
          ? 'Carousels'
          : 'Photos';

    return {
      totalPosts,
      totalLikes,
      totalComments,
      avgEngagement,
      topPost,
      photos,
      reels,
      carousels,
      topHashtags,
      bestFormat,
    };
  }, [posts]);

  if (stats.totalPosts === 0) {
    return (
      <div className="mx-4 mt-4 rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-8 text-center space-y-2">
        <BarChart3 className="mx-auto h-8 w-8 text-[#EC4899]" />
        <h3 className="font-display text-base font-bold text-[#111118] dark:text-white">
          Your Creator Insights start with your first post
        </h3>
        <p className="text-xs leading-relaxed text-[#76768C] dark:text-[#9898B0]">
          Once you share photos or reels, real engagement stats, top posts, and hashtag insights appear here.
        </p>
      </div>
    );
  }

  const formatRows = [
    { label: 'Photos', count: stats.photos, icon: ImageIcon, color: 'bg-[#7C3AED]' },
    { label: 'Reels', count: stats.reels, icon: Film, color: 'bg-[#EC4899]' },
    { label: 'Carousels', count: stats.carousels, icon: Layers, color: 'bg-[#F59E0B]' },
  ];

  return (
    <div className="p-4 space-y-4">
      {/* Real Summary KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3.5">
          <p className="text-[11px] font-semibold text-[#76768C] dark:text-[#9898B0]">Posts</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-[#111118] dark:text-white tabular-nums">
            {stats.totalPosts}
          </p>
        </div>
        <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3.5">
          <p className="flex items-center gap-1 text-[11px] font-semibold text-[#76768C] dark:text-[#9898B0]">
            <Heart size={11} className="text-rose-500" />
            <span>Total likes</span>
          </p>
          <p className="mt-1 font-display text-2xl font-extrabold text-[#111118] dark:text-white tabular-nums">
            {stats.totalLikes}
          </p>
        </div>
        <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3.5">
          <p className="flex items-center gap-1 text-[11px] font-semibold text-[#76768C] dark:text-[#9898B0]">
            <MessageCircle size={11} className="text-[#7C3AED]" />
            <span>Comments</span>
          </p>
          <p className="mt-1 font-display text-2xl font-extrabold text-[#111118] dark:text-white tabular-nums">
            {stats.totalComments}
          </p>
        </div>
        <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3.5">
          <p className="flex items-center gap-1 text-[11px] font-semibold text-[#76768C] dark:text-[#9898B0]">
            <TrendingUp size={11} className="text-emerald-500" />
            <span>Avg / post</span>
          </p>
          <p className="mt-1 font-display text-2xl font-extrabold text-[#111118] dark:text-white tabular-nums">
            {stats.avgEngagement}
          </p>
        </div>
      </div>

      {/* Top Performing Post */}
      {stats.topPost && (
        <button
          type="button"
          onClick={() => onOpenPost(stats.topPost!.id)}
          className="flex w-full items-center gap-3.5 rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3.5 text-left hover:border-[#EC4899]/50 transition-colors cursor-pointer"
        >
          <img
            src={stats.topPost.media_url}
            alt="Top performing post"
            referrerPolicy="no-referrer"
            className="h-16 w-16 shrink-0 rounded-2xl object-cover bg-black/10"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#EC4899]">
              <Sparkles size={12} />
              <span>Top post</span>
            </p>
            <p className="truncate text-sm font-bold text-[#111118] dark:text-white">
              {stats.topPost.caption?.trim() || 'Untitled post'}
            </p>
            <p className="text-xs text-[#76768C] dark:text-[#9898B0] tabular-nums">
              {stats.topPost.likes_count ?? 0} likes · {stats.topPost.comments_count ?? 0} comments
            </p>
          </div>
        </button>
      )}

      {/* Format Mix + Hashtags */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#111118] dark:text-white">
            Content Mix
          </h3>
          <div className="space-y-2.5">
            {formatRows.map(({ label, count, icon: Icon, color }) => {
              const pct = stats.totalPosts > 0 ? Math.round((count / stats.totalPosts) * 100) : 0;
              return (
                <div key={label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5 text-[#525266] dark:text-[#B4B4C7]">
                      <Icon size={13} />
                      <span>{label}</span>
                    </span>
                    <span className="text-[#111118] dark:text-white tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/10">
                    <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#111118] dark:text-white">
            Most Used Hashtags
          </h3>
          {stats.topHashtags.length === 0 ? (
            <p className="text-xs leading-relaxed text-[#76768C] dark:text-[#9898B0]">
              Add hashtags like <span className="font-semibold text-[#EC4899]">#254</span> or{' '}
              <span className="font-semibold text-[#EC4899]">#Nairobi</span> to boost discovery in Trending &amp; Explore.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {stats.topHashtags.map(([tag, count]) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-xl border border-black/8 dark:border-white/10 bg-black/4 dark:bg-white/6 px-2.5 py-1 text-xs font-semibold text-[#111118] dark:text-white"
                >
                  <Hash size={12} className="text-[#EC4899]" />
                  <span>{tag}</span>
                  <span className="text-[10px] text-[#76768C] dark:text-[#9898B0] tabular-nums">
                    ×{count}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <p className="px-1 text-xs text-[#76768C] dark:text-[#9898B0]">
        Tip: Your most posted format right now is <span className="font-bold text-[#111118] dark:text-white">{stats.bestFormat}</span>. Adding 2–3 relevant hashtags and a question in your caption usually doubles comments.
      </p>
    </div>
  );
}
