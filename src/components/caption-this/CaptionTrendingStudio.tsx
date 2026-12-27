import {
  Flame,
  Loader2,
  PlusCircle,
  RefreshCw,
  Share2,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  CAPTION_TRENDING_CATEGORIES,
  fetchTrendingCaptionItems,
  type CaptionTrendingCategoryId,
  type CaptionTrendingItem,
} from '../../lib/captionTrending';
import type { ShareCardPayload } from '../../lib/captionShareCard';

interface CaptionTrendingStudioProps {
  currentDisplayName?: string;
  hasAdminAccess?: boolean;
  onUseForShare: (payload: ShareCardPayload, challengeId: string) => void;
  onUseAsCompetition?: (item: CaptionTrendingItem) => void;
}

const CAPTION_VIBES = ['Savage', 'Wholesome', 'POV', 'Plot Twist', 'Relatable'];

export function CaptionTrendingStudio({
  currentDisplayName,
  hasAdminAccess,
  onUseForShare,
  onUseAsCompetition,
}: CaptionTrendingStudioProps) {
  const [categoryId, setCategoryId] = useState<CaptionTrendingCategoryId>('all');
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [items, setItems] = useState<CaptionTrendingItem[]>([]);
  const [selected, setSelected] = useState<CaptionTrendingItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [vibe, setVibe] = useState<string>('POV');
  const [failedIds, setFailedIds] = useState<Record<string, true>>({});

  const loadItems = useCallback(async (cat: CaptionTrendingCategoryId, seed: number) => {
    setLoading(true);
    try {
      const next = await fetchTrendingCaptionItems(cat, { limit: 12, shuffleSeed: seed });
      setItems(next);
      setFailedIds({});
      setSelected((prev) => {
        if (prev && next.some((item) => item.id === prev.id)) return prev;
        return next[0] ?? null;
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadItems(categoryId, shuffleSeed);
  }, [categoryId, loadItems, shuffleSeed]);

  const activeCategory =
    CAPTION_TRENDING_CATEGORIES.find((c) => c.id === categoryId) ??
    CAPTION_TRENDING_CATEGORIES[0];

  const handleShareCaption = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !draft.trim()) return;
    onUseForShare(
      {
        gameName: 'CAPTION THIS!',
        challengeTitle: `${selected.categoryLabel} · ${selected.title}`,
        imageUrl: selected.imageUrl,
        captionText: draft.trim(),
        displayName: currentDisplayName || 'Creator',
      },
      selected.id
    );
  };

  const visibleItems = items.filter((item) => !failedIds[item.id]);

  return (
    <div className="space-y-6">
      {/* Studio Banner */}
      <section className="rounded-3xl border border-[#FBBF24]/25 bg-gradient-to-r from-[#0D1B38] via-[#13264D] to-[#0D1B38] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FBBF24]">
              <Flame size={14} />
              <span>TRENDING CAPTION STUDIO</span>
            </p>
            <h2 className="font-display text-2xl font-extrabold text-white">
              Caption the hottest moments right now
            </h2>
            <p className="text-sm text-slate-300">
              Animals, reaction faces, power tools, sports, food, cars, music &amp; everyday chaos —
              ready to caption and share as a crisp card.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => setShuffleSeed((s) => s + 1)}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#F59E0B] px-4 text-sm font-bold text-[#061024] hover:bg-[#FBBF24] cursor-pointer disabled:opacity-60"
          >
            {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            <span>Shuffle Trending</span>
          </button>
        </div>
      </section>

      {/* Category Chips */}
      <div className="flex flex-wrap gap-1.5">
        {CAPTION_TRENDING_CATEGORIES.map((cat) => {
          const active = cat.id === categoryId;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setCategoryId(cat.id);
                setDraft('');
              }}
              className={`min-h-[40px] rounded-xl border px-3.5 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'border-[#FBBF24] bg-[#F59E0B] text-[#061024]'
                  : 'border-white/10 bg-[#0D1B38] text-slate-200 hover:border-[#FBBF24]/50'
              }`}
            >
              {cat.emoji} {cat.label}
            </button>
          );
        })}
      </div>

      {/* Featured Quick-Caption Stage */}
      {selected && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 rounded-3xl border border-white/10 bg-[#0D1B38] p-4 sm:p-5 items-stretch">
          <div className="lg:col-span-7 overflow-hidden rounded-2xl bg-[#061024] relative min-h-[260px] flex items-center justify-center">
            <img
              src={selected.imageUrl}
              alt={selected.title}
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedIds((prev) => ({
                  ...prev,
                  [selected.id]: true,
                }))
              }
              className="max-h-[440px] w-full object-contain"
            />
            <span className="absolute left-3 top-3 rounded-lg bg-[#061024]/80 px-2.5 py-1 text-[11px] font-bold text-[#FBBF24] backdrop-blur-sm">
              {selected.categoryLabel}
            </span>
          </div>

          <form
            onSubmit={handleShareCaption}
            className="lg:col-span-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <div>
                <p className="text-xs font-semibold text-[#FBBF24]">{activeCategory.tagline}</p>
                <h3 className="font-display text-xl font-extrabold text-white mt-0.5 line-clamp-2">
                  {selected.title}
                </h3>
                <p className="text-xs text-slate-300 mt-1">{selected.prompt}</p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CAPTION_VIBES.map((tag) => {
                  const label = tag.trim();
                  const active = vibe === label;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setVibe(label)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold capitalize cursor-pointer ${
                        active
                          ? 'bg-[#FBBF24]/20 text-[#FBBF24] border border-[#FBBF24]/50'
                          : 'bg-[#061024] text-slate-300 border border-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <textarea
                rows={4}
                maxLength={220}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`Write your ${vibe.toLowerCase()} caption here…`}
                className="w-full rounded-2xl border border-white/15 bg-[#061024] px-4 py-3 text-sm text-white placeholder:text-slate-400 focus:border-[#FBBF24] focus:outline-none resize-none"
              />
              <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                <span>Source: {selected.sourceLabel}</span>
                <span>{draft.length} / 220</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="submit"
                disabled={!draft.trim()}
                className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#F59E0B] px-4 text-sm font-bold text-[#061024] hover:bg-[#FBBF24] cursor-pointer disabled:opacity-45"
              >
                <Share2 size={15} />
                <span>Create Share Card</span>
              </button>
              {hasAdminAccess && onUseAsCompetition && (
                <button
                  type="button"
                  onClick={() => onUseAsCompetition(selected)}
                  className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#FBBF24]/45 bg-[#112247] px-4 text-xs font-bold text-[#FBBF24] hover:bg-[#172B57] cursor-pointer"
                >
                  <PlusCircle size={15} />
                  <span>Use in Admin</span>
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      {/* Trending Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
            <Sparkles size={16} className="text-[#FBBF24]" />
            <span>
              {activeCategory.emoji} {activeCategory.label} Feed ({visibleItems.length})
            </span>
          </h3>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 animate-pulse">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="aspect-[4/3] rounded-2xl bg-[#0D1B38]" />
            ))}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#0D1B38] p-8 text-center space-y-3">
            <p className="text-sm text-slate-300">
              Could not load trending photos for this category right now.
            </p>
            <button
              type="button"
              onClick={() => setShuffleSeed((s) => s + 1)}
              className="min-h-[42px] rounded-xl bg-[#F59E0B] px-5 text-xs font-bold text-[#061024] cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {visibleItems.map((item) => {
              const isSelected = selected?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelected(item);
                    setDraft('');
                    window.scrollTo({ top: 120, behavior: 'smooth' });
                  }}
                  className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#FBBF24] bg-[#13264D] ring-1 ring-[#FBBF24]/50'
                      : 'border-white/10 bg-[#0D1B38] hover:border-[#FBBF24]/50'
                  }`}
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#061024]">
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedIds((prev) => ({
                          ...prev,
                          [item.id]: true,
                        }))
                      }
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-2.5 space-y-0.5">
                    <p className="text-[10.5px] font-bold text-[#FBBF24] truncate">
                      {item.categoryLabel}
                    </p>
                    <p className="text-xs font-bold text-white line-clamp-1">{item.title}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
