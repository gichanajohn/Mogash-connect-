import {
  ArrowLeft,
  Bookmark,
  Calendar,
  Flame,
  MapPin,
  Plus,
  Search,
  Shield,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MobileShell } from '../components/MobileShell';
import { MtaaComposerSheet, type MtaaEditTarget } from '../components/mtaa/MtaaComposerSheet';
import { MtaaDetailSheet } from '../components/mtaa/MtaaDetailSheet';
import { MtaaPriceSheet } from '../components/mtaa/MtaaPriceSheet';
import { useAuth } from '../hooks/useAuth';
import { useIsAdmin } from '../hooks/useIsAdmin';
import { useToast } from '../hooks/useToast';
import { useWallet } from '../hooks/useWallet';
import { getCachedOffline, isOfflineNow, setCached } from '../lib/cache';
import { KENYA_COUNTIES } from '../lib/kenyaCounties';
import {
  buildPriceGroupSummaries,
  computeSokoCategoryPriceStats,
  fetchMtaaHubFlag,
  formatEventCountdown,
  formatKes,
  formatKesCompact,
  getCachedMtaaHubFlag,
  getEventCategoryMeta,
  getListingCategoryMeta,
  getMtaaBadgeForStreak,
  getMtaaDisplayImage,
  getPreferredMtaaCounty,
  getPriceBoardCategoryMeta,
  getPriceDealLabel,
  isItemFeaturedActive,
  isPriceCheckListing,
  MTAA_BOOST_COST_GEMS,
  MTAA_EVENT_CATEGORIES,
  MTAA_LISTING_CATEGORIES,
  MTAA_PRICE_CATEGORIES,
  MTAA_PRICE_ITEM_PRESETS,
  MTAA_SHOWCASE_IMAGES,
  setPreferredMtaaCounty,
  subscribeMtaaHubFlag,
  type MtaaEvent,
  type MtaaItemType,
  type MtaaListing,
  type MtaaOwnerProfile,
  type MtaaPriceBoardCategoryId,
  type MtaaStreakState,
} from '../lib/mtaaHub';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { formatTimeAgo } from '../lib/timeUtils';

type HubTab = 'soko' | 'prices' | 'events' | 'mine';
type SokoSort = 'newest' | 'price_asc' | 'price_desc';
type EventSort = 'soonest' | 'popular';
type BudgetFilter = 'all' | 'under_1k' | '1k_5k' | '5k_20k' | '20k_plus';

export function MtaaHub() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, profile } = useAuth();
  const { isAdmin } = useIsAdmin();
  const { wallet } = useWallet();
  const { showToast } = useToast();

  const initialTab = (() => {
    const raw = searchParams.get('tab');
    return raw === 'events' || raw === 'mine' || raw === 'prices' ? raw : 'soko';
  })();

  const [hubEnabled, setHubEnabled] = useState<boolean>(() => getCachedMtaaHubFlag());
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [county, setCounty] = useState<string>(() =>
    getPreferredMtaaCounty(profile?.county && KENYA_COUNTIES.includes(profile.county) ? profile.county : 'ALL')
  );
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [priceCategoryFilter, setPriceCategoryFilter] = useState<MtaaPriceBoardCategoryId | 'all'>('all');
  const [budgetFilter, setBudgetFilter] = useState<BudgetFilter>('all');
  const [sokoSort, setSokoSort] = useState<SokoSort>('newest');
  const [eventSort, setEventSort] = useState<EventSort>('soonest');
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [negotiableOnly, setNegotiableOnly] = useState(false);
  const [freeOnly, setFreeOnly] = useState(false);
  const [query, setQuery] = useState('');

  const [listings, setListings] = useState<MtaaListing[]>(
    () => getCachedOffline<MtaaListing[]>('mtaa_listings_v1') ?? []
  );
  const [events, setEvents] = useState<MtaaEvent[]>(
    () => getCachedOffline<MtaaEvent[]>('mtaa_events_v1') ?? []
  );
  const [savedKeys, setSavedKeys] = useState<Set<string>>(() => new Set());
  const [streak, setStreak] = useState<MtaaStreakState>({
    current_streak: 0,
    best_streak: 0,
    last_active_day: null,
    weekly_xp_posts: 0,
  });
  const [loading, setLoading] = useState(
    () => !(getCachedOffline<MtaaListing[]>('mtaa_listings_v1')?.length)
  );
  const [migrationMissing, setMigrationMissing] = useState(false);

  const [composerOpen, setComposerOpen] = useState(false);
  const [composerKind, setComposerKind] = useState<MtaaItemType>('listing');
  const [priceSheetOpen, setPriceSheetOpen] = useState(false);
  const [pricePreset, setPricePreset] = useState<{
    itemName: string;
    category: MtaaPriceBoardCategoryId;
    unit: string;
  } | null>(null);
  const [editTarget, setEditTarget] = useState<MtaaEditTarget>(null);
  const [detailTarget, setDetailTarget] = useState<
    | { type: 'listing'; item: MtaaListing }
    | { type: 'event'; item: MtaaEvent }
    | null
  >(null);

  const deepLinkHandledRef = useRef(false);

  useEffect(() => {
    const unsub = subscribeMtaaHubFlag(setHubEnabled);
    void fetchMtaaHubFlag().then(setHubEnabled);
    return unsub;
  }, []);

  const handleCountyChange = (nextCounty: string) => {
    setCounty(nextCounty);
    setPreferredMtaaCounty(nextCounty);
  };

  const selectTab = (next: HubTab) => {
    setTab(next);
    setCategoryFilter('all');
    setPriceCategoryFilter('all');
    setBudgetFilter('all');
    setFeaturedOnly(false);
    setNegotiableOnly(false);
    setFreeOnly(false);
    setSearchParams(next === 'soko' ? {} : { tab: next }, { replace: true });
  };

  const openPriceSheet = (
    preset?: { itemName: string; category: MtaaPriceBoardCategoryId; unit: string } | null
  ) => {
    setPricePreset(preset ?? null);
    setPriceSheetOpen(true);
  };

  const openComposer = (kind: MtaaItemType) => {
    setEditTarget(null);
    setComposerKind(kind);
    setComposerOpen(true);
  };

  const openEditComposer = (target: NonNullable<MtaaEditTarget>) => {
    setEditTarget(target);
    setComposerKind(target.type);
    setComposerOpen(true);
  };

  const loadData = useCallback(async (silent = false) => {
    if (!isSupabaseConfigured || !user || isOfflineNow()) {
      setLoading(false);
      return;
    }

    if (!silent && !getCachedOffline<MtaaListing[]>('mtaa_listings_v1')?.length) {
      setLoading(true);
    }
    setMigrationMissing(false);
    try {
      const [listingsRes, eventsRes, savedRes, rsvpsRes, streakRes] = await Promise.all([
        supabase
          .from('mtaa_listings')
          .select('*')
          .in('status', ['active', 'pending_review', 'sold'])
          .order('is_featured', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(150),
        supabase
          .from('mtaa_events')
          .select('*')
          .in('status', ['active', 'pending_review'])
          .order('is_featured', { ascending: false })
          .order('starts_at', { ascending: true })
          .limit(150),
        supabase.from('mtaa_saved').select('item_type, item_id').eq('user_id', user.id),
        supabase.from('mtaa_rsvps').select('event_id, status').eq('user_id', user.id),
        supabase.from('mtaa_streaks').select('*').eq('user_id', user.id).maybeSingle(),
      ]);

      if (listingsRes.error?.code === '42P01' || eventsRes.error?.code === '42P01') {
        setMigrationMissing(true);
        setLoading(false);
        return;
      }

      const rawListings = (listingsRes.data ?? []) as MtaaListing[];
      const rawEvents = (eventsRes.data ?? []) as MtaaEvent[];
      const ownerIds = Array.from(
        new Set([...rawListings.map((l) => l.user_id), ...rawEvents.map((e) => e.user_id)])
      ).filter(Boolean);

      const ownerMap = new Map<string, MtaaOwnerProfile>();
      if (ownerIds.length > 0) {
        const { data: profilesData } = await supabase
          .from('profiles')
          .select('id, display_name, username, avatar_url, is_verified')
          .in('id', ownerIds);
        ((profilesData ?? []) as Array<Record<string, unknown>>).forEach((p) => {
          ownerMap.set(String(p.id), {
            id: String(p.id),
            display_name: String(p.display_name || p.username || 'Member'),
            username: String(p.username || 'member'),
            avatar_url: p.avatar_url ? String(p.avatar_url) : null,
            is_verified: Boolean(p.is_verified),
          });
        });
      }

      const rsvpMap = new Map<string, 'going' | 'interested'>();
      ((rsvpsRes.data ?? []) as Array<{ event_id: string; status: 'going' | 'interested' }>).forEach(
        (r) => rsvpMap.set(r.event_id, r.status)
      );

      const nextListings = rawListings.map((l) => ({
        ...l,
        tags: Array.isArray(l.tags) ? l.tags : [],
        owner: ownerMap.get(l.user_id),
      }));
      const nextEvents = rawEvents.map((ev) => ({
        ...ev,
        tags: Array.isArray(ev.tags) ? ev.tags : [],
        owner: ownerMap.get(ev.user_id),
        my_rsvp: rsvpMap.get(ev.id) ?? null,
      }));

      setListings(nextListings);
      setEvents(nextEvents);
      setCached('mtaa_listings_v1', nextListings);
      setCached('mtaa_events_v1', nextEvents);

      const nextSaved = new Set<string>();
      ((savedRes.data ?? []) as Array<{ item_type: string; item_id: string }>).forEach((s) =>
        nextSaved.add(`${s.item_type}:${s.item_id}`)
      );
      setSavedKeys(nextSaved);

      if (streakRes.data) {
        setStreak({
          current_streak: Number(streakRes.data.current_streak ?? 0) || 0,
          best_streak: Number(streakRes.data.best_streak ?? 0) || 0,
          last_active_day: streakRes.data.last_active_day
            ? String(streakRes.data.last_active_day)
            : null,
          weekly_xp_posts: Number(streakRes.data.weekly_xp_posts ?? 0) || 0,
        });
      }

      // Open shared deep-link item once after load
      const sharedItemId = searchParams.get('item');
      if (sharedItemId && !deepLinkHandledRef.current) {
        deepLinkHandledRef.current = true;
        const foundListing = nextListings.find((l) => l.id === sharedItemId);
        if (foundListing) {
          setDetailTarget({ type: 'listing', item: foundListing });
        } else {
          const foundEvent = nextEvents.find((ev) => ev.id === sharedItemId);
          if (foundEvent) setDetailTarget({ type: 'event', item: foundEvent });
        }
      }
    } catch {
      // keep existing state cleanly
    } finally {
      setLoading(false);
    }
  }, [searchParams, user]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  // Realtime sync for new drops, RSVPs, sold items, and featured pins
  useEffect(() => {
    if (!user || !isSupabaseConfigured || migrationMissing) return;
    const ch = supabase
      .channel('mtaa_hub_live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mtaa_listings' }, () => {
        void loadData(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mtaa_events' }, () => {
        void loadData(true);
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [loadData, migrationMissing, user]);

  // Record daily Mtaa streak visit gently once per mount
  useEffect(() => {
    if (!user || !isSupabaseConfigured || migrationMissing) return;
    void supabase.rpc('record_mtaa_activity').then(({ data }) => {
      if (data && typeof data === 'object') {
        const d = data as Partial<MtaaStreakState>;
        if (typeof d.current_streak === 'number') {
          setStreak((prev) => ({
            ...prev,
            current_streak: d.current_streak ?? prev.current_streak,
            best_streak: d.best_streak ?? prev.best_streak,
            last_active_day: d.last_active_day ?? prev.last_active_day,
          }));
        }
      }
    });
  }, [migrationMissing, user]);

  const handleToggleSave = async (type: MtaaItemType, id: string) => {
    if (!user || !isSupabaseConfigured) return;
    const key = `${type}:${id}`;
    const already = savedKeys.has(key);
    setSavedKeys((prev) => {
      const next = new Set(prev);
      if (already) next.delete(key);
      else next.add(key);
      return next;
    });

    try {
      if (already) {
        const { error } = await supabase
          .from('mtaa_saved')
          .delete()
          .eq('user_id', user.id)
          .eq('item_type', type)
          .eq('item_id', id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('mtaa_saved')
          .insert({ user_id: user.id, item_type: type, item_id: id });
        if (error) throw error;
      }
    } catch {
      setSavedKeys((prev) => {
        const next = new Set(prev);
        if (already) next.add(key);
        else next.delete(key);
        return next;
      });
      showToast('Could not update bookmark.', 'error');
    }
  };

  const normalizedQuery = query.trim().toLowerCase();

  const sokoCountyListings = useMemo(
    () =>
      listings
        .filter((l) => l.status === 'active' && !isPriceCheckListing(l))
        .filter((l) => county === 'ALL' || l.county === county),
    [county, listings]
  );

  const sokoPriceStats = useMemo(
    () => computeSokoCategoryPriceStats(sokoCountyListings),
    [sokoCountyListings]
  );

  const filteredListings = useMemo(() => {
    const out = sokoCountyListings
      .filter((l) => categoryFilter === 'all' || l.category === categoryFilter)
      .filter((l) => !featuredOnly || isItemFeaturedActive(l))
      .filter((l) => !negotiableOnly || l.negotiable)
      .filter((l) => {
        if (budgetFilter === 'under_1k') return l.price_kes > 0 && l.price_kes < 1000;
        if (budgetFilter === '1k_5k') return l.price_kes >= 1000 && l.price_kes <= 5000;
        if (budgetFilter === '5k_20k') return l.price_kes > 5000 && l.price_kes <= 20000;
        if (budgetFilter === '20k_plus') return l.price_kes > 20000;
        return true;
      })
      .filter(
        (l) =>
          !normalizedQuery ||
          l.title.toLowerCase().includes(normalizedQuery) ||
          l.description.toLowerCase().includes(normalizedQuery) ||
          l.estate.toLowerCase().includes(normalizedQuery) ||
          l.county.toLowerCase().includes(normalizedQuery) ||
          l.tags.some((t) => t.toLowerCase().includes(normalizedQuery))
      );

    return out.sort((a, b) => {
      const fa = isItemFeaturedActive(a) ? 1 : 0;
      const fb = isItemFeaturedActive(b) ? 1 : 0;
      if (fa !== fb) return fb - fa;
      if (sokoSort === 'price_asc') return a.price_kes - b.price_kes;
      if (sokoSort === 'price_desc') return b.price_kes - a.price_kes;
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });
  }, [
    budgetFilter,
    categoryFilter,
    featuredOnly,
    negotiableOnly,
    normalizedQuery,
    sokoCountyListings,
    sokoSort,
  ]);

  const priceGroups = useMemo(() => {
    const countyPriceRows = listings.filter(
      (l) => isPriceCheckListing(l) && (county === 'ALL' || l.county === county)
    );
    return buildPriceGroupSummaries(countyPriceRows)
      .filter((g) => priceCategoryFilter === 'all' || g.boardCategory === priceCategoryFilter)
      .filter(
        (g) =>
          !normalizedQuery ||
          g.itemName.toLowerCase().includes(normalizedQuery) ||
          g.reports.some(
            (r) =>
              r.spotName.toLowerCase().includes(normalizedQuery) ||
              r.listing.county.toLowerCase().includes(normalizedQuery)
          )
      );
  }, [county, listings, normalizedQuery, priceCategoryFilter]);

  const filteredEvents = useMemo(() => {
    const out = events
      .filter((ev) => ev.status === 'active')
      .filter((ev) => county === 'ALL' || ev.county === county)
      .filter((ev) => categoryFilter === 'all' || ev.category === categoryFilter)
      .filter((ev) => !featuredOnly || isItemFeaturedActive(ev))
      .filter((ev) => !freeOnly || ev.is_free)
      .filter(
        (ev) =>
          !normalizedQuery ||
          ev.title.toLowerCase().includes(normalizedQuery) ||
          ev.description.toLowerCase().includes(normalizedQuery) ||
          ev.venue.toLowerCase().includes(normalizedQuery) ||
          ev.county.toLowerCase().includes(normalizedQuery)
      );

    return out.sort((a, b) => {
      const fa = isItemFeaturedActive(a) ? 1 : 0;
      const fb = isItemFeaturedActive(b) ? 1 : 0;
      if (fa !== fb) return fb - fa;
      if (eventSort === 'popular') return b.rsvp_count - a.rsvp_count;
      return Date.parse(a.starts_at) - Date.parse(b.starts_at);
    });
  }, [categoryFilter, county, eventSort, events, featuredOnly, freeOnly, normalizedQuery]);

  const myListings = useMemo(
    () => listings.filter((l) => l.user_id === user?.id),
    [listings, user?.id]
  );
  const myEvents = useMemo(
    () => events.filter((ev) => ev.user_id === user?.id),
    [events, user?.id]
  );
  const myRsvps = useMemo(() => events.filter((ev) => Boolean(ev.my_rsvp)), [events]);
  const savedListings = useMemo(
    () => listings.filter((l) => savedKeys.has(`listing:${l.id}`)),
    [listings, savedKeys]
  );
  const savedEvents = useMemo(
    () => events.filter((ev) => savedKeys.has(`event:${ev.id}`)),
    [events, savedKeys]
  );
  const earnedBadges = useMemo(
    () =>
      getMtaaBadgeForStreak(
        streak.current_streak,
        myListings.length + myEvents.length,
        myRsvps.length
      ),
    [myEvents.length, myListings.length, myRsvps.length, streak.current_streak]
  );

  if (!hubEnabled && !isAdmin) {
    return (
      <MobileShell desktopWidth="wide">
        <div className="flex min-h-[75dvh] flex-col items-center justify-center px-6 text-center space-y-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-[#7C3AED]/10 text-[#7C3AED]">
            <Store size={30} />
          </div>
          <div className="space-y-1.5 max-w-sm">
            <h1 className="font-display text-2xl font-bold text-[#0D0D14] dark:text-white">
              Mtaa Hub is paused
            </h1>
            <p className="text-sm text-[#6C6C84] dark:text-[#8484A0]">
              Our team is freshening up Soko & Events. Check back shortly.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/home')}
            className="min-h-[46px] rounded-xl bg-brand-gradient px-6 text-sm font-bold text-white shadow-brand-glow cursor-pointer"
          >
            Back to Home
          </button>
        </div>
      </MobileShell>
    );
  }

  return (
    <MobileShell desktopWidth="wide">
      <div className="flex flex-1 flex-col pb-12">
        <header className="sticky top-0 z-30 border-b border-black/6 dark:border-white/8 glass-hd">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-4 md:px-6">
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/home'))}
                aria-label="Go back"
                className="flex h-11 w-11 -ml-2 shrink-0 items-center justify-center rounded-full text-[#4A4A5E] dark:text-[#C0C0D4] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <ArrowLeft size={20} />
              </button>
              <h1 className="font-display truncate text-base font-bold text-[#0D0D14] dark:text-white">
                Mtaa Hub
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <select
                aria-label="Filter by county"
                value={county}
                onChange={(e) => handleCountyChange(e.target.value)}
                className="min-h-[40px] max-w-[144px] rounded-xl border border-black/10 dark:border-white/12 bg-white/90 dark:bg-[#181826] px-2.5 text-xs font-semibold text-[#0D0D14] dark:text-white focus:border-[#EC4899] focus:outline-none cursor-pointer"
              >
                <option value="ALL">All Kenya</option>
                {KENYA_COUNTIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  if (tab === 'prices') openPriceSheet(null);
                  else openComposer(tab === 'events' ? 'event' : 'listing');
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-gradient px-3.5 text-xs font-bold text-white shadow-brand-glow whitespace-nowrap hover:brightness-105 cursor-pointer"
              >
                <Plus size={16} strokeWidth={2.6} />
                <span>{tab === 'events' ? 'Event' : tab === 'prices' ? 'Price' : 'Post'}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 md:px-6 pt-4 space-y-6">
          {!hubEnabled && isAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-800 dark:text-amber-200">
              <span>Mtaa Hub is currently hidden from members (Founder view).</span>
              <button
                type="button"
                onClick={() => navigate('/admin?tab=mtaa')}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-amber-600 px-3 text-xs font-bold text-white cursor-pointer"
              >
                <Shield size={13} />
                <span>Manage Switch</span>
              </button>
            </div>
          )}

          {migrationMissing && (
            <div className="rounded-2xl border border-[#7C3AED]/30 bg-[#7C3AED]/8 p-4 text-xs text-[#4A4A5E] dark:text-[#C0C0D4]">
              <strong className="text-[#0D0D14] dark:text-white">Database setup pending: </strong>
              Apply the Mtaa Hub SQL migration in Supabase to unlock live listings, RSVPs, XP rewards, and Gem boosts.
            </div>
          )}

          {/* Editorial Spotlight Hero */}
          {tab !== 'mine' && (
            <section className="relative overflow-hidden rounded-3xl surface-hd">
              <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
                <div className="flex flex-col justify-center gap-3 p-6 md:col-span-6 lg:col-span-5">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[#EC4899]">
                    {county === 'ALL' ? 'Across 47 Counties' : `${county} County`}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold leading-[1.1] text-[#0D0D14] dark:text-white">
                    Local finds, hustles & weekend plans.
                  </h2>
                  <p className="text-sm leading-relaxed text-[#4A4A5E] dark:text-[#C0C0D4]">
                    Buy and sell safely in KES, catch real mbogi hangouts near you, and earn XP on every drop.
                  </p>
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => openComposer('listing')}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand-gradient px-4 text-xs font-bold text-white shadow-brand-glow cursor-pointer"
                    >
                      <ShoppingBag size={15} />
                      <span>Post Item</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openPriceSheet(null)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-600/35 bg-emerald-600/10 px-4 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/15 cursor-pointer"
                    >
                      <Tag size={15} />
                      <span>Share Price</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openComposer('event')}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#181826] px-4 text-xs font-bold text-[#0D0D14] dark:text-white hover:border-[#EC4899]/40 cursor-pointer"
                    >
                      <Calendar size={15} />
                      <span>Host Event</span>
                    </button>
                  </div>
                </div>
                <div className="relative aspect-[16/9] md:aspect-auto md:col-span-6 lg:col-span-7 min-h-[200px] bg-[#ECECF4] dark:bg-[#181826]">
                  <img
                    src={MTAA_SHOWCASE_IMAGES.hero}
                    alt="Nairobi weekend pop-up market and creative hangout"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            </section>
          )}

          {/* Primary Navigation Tabs + Search & Sort */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-black/8 dark:border-white/8 pb-3">
            <div role="tablist" aria-label="Mtaa Hub sections" className="flex items-center gap-4 sm:gap-5 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'soko', label: `Soko (${filteredListings.length})` },
                  { id: 'prices', label: `Prices (${priceGroups.length})` },
                  { id: 'events', label: `Events (${filteredEvents.length})` },
                  { id: 'mine', label: 'My Hub' },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => selectTab(item.id)}
                    className={`relative min-h-[44px] px-1 text-sm font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'text-[#0D0D14] dark:text-white'
                        : 'text-[#6C6C84] dark:text-[#8484A0] hover:text-[#0D0D14] dark:hover:text-white'
                    }`}
                  >
                    <span>{item.label}</span>
                    {active && (
                      <span className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-full bg-brand-gradient" />
                    )}
                  </button>
                );
              })}
            </div>

            {tab !== 'mine' && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-1 sm:flex-none items-center rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] px-3 sm:w-64 focus-within:border-[#EC4899]">
                  <Search size={16} className="shrink-0 text-[#6C6C84]" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      tab === 'events'
                        ? 'Search events or venue…'
                        : tab === 'prices'
                          ? 'Search unga, gas, fare…'
                          : 'Search kicks, tech, area…'
                    }
                    className="w-full min-h-[40px] bg-transparent px-2 text-xs text-[#0D0D14] dark:text-white placeholder:text-[#6C6C84] focus:outline-none"
                  />
                </div>

                {tab === 'soko' ? (
                  <select
                    aria-label="Sort listings"
                    value={sokoSort}
                    onChange={(e) => setSokoSort(e.target.value as SokoSort)}
                    className="min-h-[42px] rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] px-2.5 text-xs font-semibold text-[#0D0D14] dark:text-white cursor-pointer"
                  >
                    <option value="newest">Newest</option>
                    <option value="price_asc">Lowest KES</option>
                    <option value="price_desc">Highest KES</option>
                  </select>
                ) : tab === 'events' ? (
                  <select
                    aria-label="Sort events"
                    value={eventSort}
                    onChange={(e) => setEventSort(e.target.value as EventSort)}
                    className="min-h-[42px] rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] px-2.5 text-xs font-semibold text-[#0D0D14] dark:text-white cursor-pointer"
                  >
                    <option value="soonest">Soonest</option>
                    <option value="popular">Most Popular</option>
                  </select>
                ) : (
                  <button
                    type="button"
                    onClick={() => openPriceSheet(null)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white cursor-pointer hover:bg-emerald-500"
                  >
                    <Tag size={14} />
                    <span>Report Price</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Single-line Category + Smart Quick Filters */}
          {tab !== 'mine' && tab !== 'prices' && (
            <div className="space-y-2.5">
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter('all');
                    setBudgetFilter('all');
                    setFeaturedOnly(false);
                    setNegotiableOnly(false);
                    setFreeOnly(false);
                  }}
                  className={`min-h-[40px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    categoryFilter === 'all' &&
                    budgetFilter === 'all' &&
                    !featuredOnly &&
                    !negotiableOnly &&
                    !freeOnly
                      ? 'border-[#0D0D14] bg-[#0D0D14] text-white dark:border-white dark:bg-white dark:text-[#0D0D14]'
                      : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] text-[#4A4A5E] dark:text-[#C0C0D4]'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setFeaturedOnly((p) => !p)}
                  className={`min-h-[40px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    featuredOnly
                      ? 'border-[#7C3AED] bg-[#7C3AED]/12 text-[#7C3AED] dark:text-violet-300'
                      : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] text-[#4A4A5E] dark:text-[#C0C0D4]'
                  }`}
                >
                  Featured
                </button>
                {tab === 'soko' ? (
                  <button
                    type="button"
                    onClick={() => setNegotiableOnly((p) => !p)}
                    className={`min-h-[40px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      negotiableOnly
                        ? 'border-[#EC4899] bg-[#EC4899]/12 text-[#EC4899]'
                        : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] text-[#4A4A5E] dark:text-[#C0C0D4]'
                    }`}
                  >
                    Negotiable
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setFreeOnly((p) => !p)}
                    className={`min-h-[40px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      freeOnly
                        ? 'border-emerald-600 bg-emerald-600/12 text-emerald-700 dark:text-emerald-300'
                        : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] text-[#4A4A5E] dark:text-[#C0C0D4]'
                    }`}
                  >
                    Free Only
                  </button>
                )}
                {(tab === 'soko' ? MTAA_LISTING_CATEGORIES : MTAA_EVENT_CATEGORIES).map((cat) => {
                  const active = categoryFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`min-h-[40px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'border-[#0D0D14] bg-[#0D0D14] text-white dark:border-white dark:bg-white dark:text-[#0D0D14]'
                          : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] text-[#4A4A5E] dark:text-[#C0C0D4]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {tab === 'soko' && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#6C6C84] dark:text-[#8484A0] pr-1 shrink-0">
                    Price
                  </span>
                  {(
                    [
                      { id: 'all', label: 'Any KES' },
                      { id: 'under_1k', label: 'Under 1K' },
                      { id: '1k_5k', label: '1K – 5K' },
                      { id: '5k_20k', label: '5K – 20K' },
                      { id: '20k_plus', label: '20K+' },
                    ] as const
                  ).map((opt) => {
                    const active = budgetFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBudgetFilter(opt.id)}
                        className={`min-h-[34px] shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                          active
                            ? 'border-emerald-600 bg-emerald-600/12 text-emerald-700 dark:text-emerald-300'
                            : 'border-black/8 dark:border-white/10 bg-white dark:bg-[#11111A] text-[#525266] dark:text-[#9898B0]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'prices' && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => setPriceCategoryFilter('all')}
                className={`min-h-[40px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  priceCategoryFilter === 'all'
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] text-[#4A4A5E] dark:text-[#C0C0D4]'
                }`}
              >
                All Prices
              </button>
              {MTAA_PRICE_CATEGORIES.map((cat) => {
                const active = priceCategoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setPriceCategoryFilter(cat.id)}
                    className={`min-h-[40px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      active
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] text-[#4A4A5E] dark:text-[#C0C0D4]'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* TAB 1: SOKO GRID */}
          {tab === 'soko' && (
            loading ? (
              <GridSkeleton />
            ) : filteredListings.length === 0 ? (
              <EmptyHubCard
                image={MTAA_SHOWCASE_IMAGES.streetwear}
                title={
                  county === 'ALL'
                    ? 'Be the first to drop something in Soko'
                    : `No matching listings in ${county}`
                }
                subtitle={
                  county !== 'ALL'
                    ? 'Switch to All Kenya to browse nationwide, or post your first local drop for +40 XP.'
                    : 'Post kicks, tech, food, or a side hustle. AI polishes your copy and you earn +40 XP.'
                }
                ctaLabel="Post Item"
                secondaryLabel={county !== 'ALL' ? 'Show All Kenya' : undefined}
                onSecondary={county !== 'ALL' ? () => handleCountyChange('ALL') : undefined}
                onAction={() => openComposer('listing')}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredListings.map((item) => {
                  const cat = getListingCategoryMeta(item.category);
                  const featured = isItemFeaturedActive(item);
                  const isSaved = savedKeys.has(`listing:${item.id}`);
                  return (
                    <article
                      key={item.id}
                      onClick={() => setDetailTarget({ type: 'listing', item })}
                      className="group flex flex-col overflow-hidden rounded-2xl surface-hd surface-hd-interactive cursor-pointer hover:-translate-y-0.5"
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#ECECF4] dark:bg-[#181826]">
                        <img
                          src={getMtaaDisplayImage('listing', item.category, item.image_url)}
                          alt={item.image_alt || item.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleSave('listing', item.id);
                          }}
                          aria-label={isSaved ? 'Remove bookmark' : 'Save listing'}
                          className="absolute top-2.5 right-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-white/85 dark:bg-[#0B0B12]/75 text-[#0D0D14] dark:text-white backdrop-blur-md cursor-pointer"
                        >
                          <Bookmark size={16} fill={isSaved ? '#EC4899' : 'none'} className={isSaved ? 'text-[#EC4899]' : ''} />
                        </button>
                      </div>
                      <div className="flex flex-1 flex-col p-4 gap-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#6C6C84] dark:text-[#8484A0] truncate">
                          {featured ? 'Featured · ' : item.is_showcase ? 'Showcase · ' : ''}
                          {cat.shortLabel} · {item.county}
                        </p>
                        <h3 className="font-display text-base font-semibold leading-snug text-[#0D0D14] dark:text-[#F6F6FB] line-clamp-1">
                          {item.title}
                        </h3>
                        <div className="mt-auto flex items-baseline justify-between gap-2 pt-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[15px] font-bold tabular-nums text-[#0D0D14] dark:text-white">
                              {formatKes(item.price_kes, item.negotiable)}
                            </span>
                            {(() => {
                              const deal = getPriceDealLabel(item.price_kes, sokoPriceStats[item.category]);
                              if (!deal) return null;
                              return (
                                <span
                                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                    deal.tone === 'great'
                                      ? 'bg-emerald-600/12 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-sky-600/12 text-sky-700 dark:text-sky-300'
                                  }`}
                                >
                                  {deal.label}
                                </span>
                              );
                            })()}
                          </div>
                          <span className="truncate text-[11px] text-[#6C6C84] dark:text-[#8484A0]">
                            {item.estate || item.county}
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          )}

          {/* TAB: LOCAL PRICE BOARD */}
          {tab === 'prices' && (
            <div className="space-y-6">
              {Object.keys(sokoPriceStats).length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-[#0D0D14] dark:text-white">
                      Live Soko Price Ranges
                    </h2>
                    <span className="text-[11px] text-[#6C6C84] dark:text-[#8484A0]">
                      {county === 'ALL' ? 'Across Kenya' : county}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {Object.values(sokoPriceStats).map((stat) => {
                      const cat = getListingCategoryMeta(stat.category);
                      return (
                        <button
                          key={stat.category}
                          type="button"
                          onClick={() => {
                            selectTab('soko');
                            setCategoryFilter(stat.category);
                          }}
                          className="rounded-2xl surface-hd p-4 text-left space-y-1.5 hover:border-[#EC4899]/40 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#0D0D14] dark:text-white">
                              {cat.label}
                            </span>
                            <span className="text-[11px] text-[#6C6C84] dark:text-[#8484A0] tabular-nums">
                              {stat.count} {stat.count === 1 ? 'listing' : 'listings'}
                            </span>
                          </div>
                          <p className="font-display text-lg font-extrabold tabular-nums text-[#0D0D14] dark:text-white">
                            Avg {formatKesCompact(stat.avgKes)}
                          </p>
                          <p className="text-[11px] tabular-nums text-[#6C6C84] dark:text-[#8484A0]">
                            Low {formatKesCompact(stat.minKes)} · High {formatKesCompact(stat.maxKes)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#0D0D14] dark:text-white">
                      Everyday Mtaa Prices
                    </h2>
                    <p className="text-xs text-[#6C6C84] dark:text-[#8484A0]">
                      Real prices reported by members in {county === 'ALL' ? 'Kenya' : county}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openPriceSheet(null)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white cursor-pointer hover:bg-emerald-500"
                  >
                    <Plus size={14} />
                    <span>Add Price</span>
                  </button>
                </div>

                {loading ? (
                  <GridSkeleton />
                ) : priceGroups.length === 0 ? (
                  <div className="rounded-3xl surface-hd p-6 space-y-4">
                    <div className="space-y-1">
                      <h3 className="font-display text-lg font-bold text-[#0D0D14] dark:text-white">
                        No prices reported yet in {county === 'ALL' ? 'Kenya' : county}
                      </h3>
                      <p className="text-sm text-[#6C6C84] dark:text-[#8484A0]">
                        Tap any item below to post the real price you spotted today so others can compare shops, markets, and fares.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {MTAA_PRICE_ITEM_PRESETS.filter(
                        (p) => priceCategoryFilter === 'all' || p.category === priceCategoryFilter
                      )
                        .slice(0, 12)
                        .map((preset) => (
                          <button
                            key={preset.name}
                            type="button"
                            onClick={() =>
                              openPriceSheet({
                                itemName: preset.name,
                                category: preset.category,
                                unit: preset.unit,
                              })
                            }
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3 text-xs font-semibold text-[#0D0D14] dark:text-white hover:border-emerald-500/60 cursor-pointer"
                          >
                            <Plus size={12} className="text-emerald-600 dark:text-emerald-400" />
                            <span>{preset.name}</span>
                            <span className="text-[#6C6C84] font-normal">({preset.unit})</span>
                          </button>
                        ))}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {priceGroups.map((group) => {
                      const catMeta = getPriceBoardCategoryMeta(group.boardCategory);
                      return (
                        <article key={group.key} className="rounded-2xl surface-hd p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-0.5">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                                {catMeta.shortLabel} · {group.unit}
                              </p>
                              <h3 className="font-display text-base font-bold text-[#0D0D14] dark:text-white truncate">
                                {group.itemName}
                              </h3>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                openPriceSheet({
                                  itemName: group.itemName,
                                  category: group.boardCategory,
                                  unit: group.unit,
                                })
                              }
                              className="shrink-0 rounded-lg border border-emerald-600/35 bg-emerald-600/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer hover:bg-emerald-600/15"
                            >
                              + Update
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F4F4F9] dark:bg-[#181826] p-2.5 text-center">
                            <div>
                              <p className="text-[10px] font-semibold uppercase text-[#6C6C84] dark:text-[#8484A0]">
                                Lowest
                              </p>
                              <p className="text-xs font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                                {formatKes(group.minKes)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold uppercase text-[#6C6C84] dark:text-[#8484A0]">
                                Average
                              </p>
                              <p className="text-xs font-extrabold tabular-nums text-[#0D0D14] dark:text-white">
                                {formatKes(group.avgKes)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold uppercase text-[#6C6C84] dark:text-[#8484A0]">
                                Highest
                              </p>
                              <p className="text-xs font-extrabold tabular-nums text-[#4A4A5E] dark:text-[#C0C0D4]">
                                {formatKes(group.maxKes)}
                              </p>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            {group.reports.slice(0, 4).map((rep) => (
                              <div
                                key={rep.listing.id}
                                className="flex items-center justify-between gap-2 text-xs border-b border-black/5 dark:border-white/5 pb-1.5 last:border-b-0 last:pb-0"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-[#0D0D14] dark:text-white">
                                    {rep.spotName}
                                  </p>
                                  <p className="truncate text-[11px] text-[#6C6C84] dark:text-[#8484A0]">
                                    {rep.listing.county} · {formatTimeAgo(rep.listing.created_at)}
                                    {rep.listing.owner?.display_name
                                      ? ` · ${rep.listing.owner.display_name}`
                                      : ''}
                                  </p>
                                </div>
                                <span className="shrink-0 font-bold tabular-nums text-[#0D0D14] dark:text-white">
                                  {formatKes(rep.listing.price_kes)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: EVENTS GRID */}
          {tab === 'events' && (
            loading ? (
              <GridSkeleton />
            ) : filteredEvents.length === 0 ? (
              <EmptyHubCard
                image={MTAA_SHOWCASE_IMAGES.event}
                title={
                  county === 'ALL'
                    ? 'Host the first hangout in Mtaa Hub'
                    : `No matching events in ${county}`
                }
                subtitle={
                  county !== 'ALL'
                    ? 'Browse events across Kenya, or kick off a local meetup and rally your mbogi.'
                    : 'Plan a rooftop meetup, pop-up market, campus talk, or 5-a-side match and rally your mbogi.'
                }
                ctaLabel="Host Event"
                secondaryLabel={county !== 'ALL' ? 'Show All Kenya' : undefined}
                onSecondary={county !== 'ALL' ? () => handleCountyChange('ALL') : undefined}
                onAction={() => openComposer('event')}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredEvents.map((ev) => {
                  const cat = getEventCategoryMeta(ev.category);
                  const featured = isItemFeaturedActive(ev);
                  const isSaved = savedKeys.has(`event:${ev.id}`);
                  return (
                    <article
                      key={ev.id}
                      onClick={() => setDetailTarget({ type: 'event', item: ev })}
                      className="group flex flex-col overflow-hidden rounded-2xl surface-hd surface-hd-interactive cursor-pointer hover:-translate-y-0.5"
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#ECECF4] dark:bg-[#181826]">
                        <img
                          src={getMtaaDisplayImage('event', ev.category, ev.image_url)}
                          alt={ev.image_alt || ev.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleSave('event', ev.id);
                          }}
                          aria-label={isSaved ? 'Remove bookmark' : 'Save event'}
                          className="absolute top-2.5 right-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-white/85 dark:bg-[#0B0B12]/75 text-[#0D0D14] dark:text-white backdrop-blur-md cursor-pointer"
                        >
                          <Bookmark size={16} fill={isSaved ? '#EC4899' : 'none'} className={isSaved ? 'text-[#EC4899]' : ''} />
                        </button>
                      </div>
                      <div className="flex flex-1 flex-col p-4 gap-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#6C6C84] dark:text-[#8484A0] truncate">
                          {featured ? 'Featured · ' : ev.is_showcase ? 'Showcase · ' : ''}
                          {cat.shortLabel} · {ev.county}
                        </p>
                        <h3 className="font-display text-base font-semibold leading-snug text-[#0D0D14] dark:text-[#F6F6FB] line-clamp-1">
                          {ev.title}
                        </h3>
                        <p className="flex items-center gap-1 text-xs text-[#6C6C84] dark:text-[#8484A0] truncate">
                          <MapPin size={12} className="shrink-0" />
                          <span className="truncate">{ev.venue || ev.county}</span>
                        </p>
                        <div className="mt-auto flex items-baseline justify-between gap-2 pt-2">
                          <span className="text-sm font-bold text-[#EC4899]">
                            {formatEventCountdown(ev.starts_at)}
                          </span>
                          <span className="text-xs font-semibold tabular-nums text-[#4A4A5E] dark:text-[#C0C0D4]">
                            {ev.is_free ? 'Free' : formatKes(ev.entry_fee_kes)} · {ev.rsvp_count} going
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          )}

          {/* TAB 3: MY HUB */}
          {tab === 'mine' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl surface-hd p-4 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6C6C84] dark:text-[#8484A0]">
                    <Flame size={15} className="text-[#F59E0B]" />
                    <span>Mtaa Streak</span>
                  </div>
                  <p className="font-display text-2xl font-extrabold tabular-nums text-[#0D0D14] dark:text-white">
                    {streak.current_streak}d
                  </p>
                </div>
                <div className="rounded-2xl surface-hd p-4 space-y-1">
                  <span className="text-xs font-semibold text-[#6C6C84] dark:text-[#8484A0]">
                    My Posts
                  </span>
                  <p className="font-display text-2xl font-extrabold tabular-nums text-[#0D0D14] dark:text-white">
                    {myListings.length + myEvents.length}
                  </p>
                </div>
                <div className="rounded-2xl surface-hd p-4 space-y-1">
                  <span className="text-xs font-semibold text-[#6C6C84] dark:text-[#8484A0]">
                    My RSVPs
                  </span>
                  <p className="font-display text-2xl font-extrabold tabular-nums text-[#0D0D14] dark:text-white">
                    {myRsvps.length}
                  </p>
                </div>
                <div className="rounded-2xl surface-hd p-4 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6C6C84] dark:text-[#8484A0]">
                    <Sparkles size={15} className="text-[#7C3AED]" />
                    <span>Boost Gems</span>
                  </div>
                  <p className="font-display text-2xl font-extrabold tabular-nums text-[#0D0D14] dark:text-white">
                    {wallet?.gems ?? 0}
                  </p>
                </div>
              </div>

              {earnedBadges.length > 0 && (
                <div className="rounded-2xl surface-hd p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#6C6C84] dark:text-[#8484A0]">
                    Earned Mtaa Milestones
                  </h3>
                  <p className="text-sm font-semibold text-[#0D0D14] dark:text-white">
                    {earnedBadges.join('  ·  ')}
                  </p>
                </div>
              )}

              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-[#0D0D14] dark:text-white">
                    Your Listings & Events
                  </h2>
                  <button
                    type="button"
                    onClick={() => openComposer('listing')}
                    className="min-h-[40px] rounded-xl bg-brand-gradient px-3.5 text-xs font-bold text-white cursor-pointer"
                  >
                    + New Post
                  </button>
                </div>

                {myListings.length === 0 && myEvents.length === 0 ? (
                  <p className="rounded-2xl surface-hd p-6 text-center text-sm text-[#6C6C84] dark:text-[#8484A0]">
                    Nothing posted yet, {profile?.display_name?.split(' ')[0] || 'champ'}. Post your first drop to earn +40 XP and boost locally for {MTAA_BOOST_COST_GEMS} Gems.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {myListings.map((item) => (
                      <button
                        key={`mine-l-${item.id}`}
                        type="button"
                        onClick={() => setDetailTarget({ type: 'listing', item })}
                        className="flex items-center gap-3 rounded-2xl surface-hd p-3 text-left cursor-pointer hover:border-[#EC4899]/40"
                      >
                        <img
                          src={getMtaaDisplayImage('listing', item.category, item.image_url)}
                          alt={item.title}
                          className="h-16 w-20 shrink-0 rounded-xl object-cover bg-[#ECECF4]"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#6C6C84]">
                            {item.status === 'pending_review' ? 'Pending Review' : item.status === 'sold' ? 'Sold' : isItemFeaturedActive(item) ? 'Featured' : 'Soko'}
                          </p>
                          <p className="truncate text-sm font-bold text-[#0D0D14] dark:text-white">
                            {item.title}
                          </p>
                          <p className="text-xs font-semibold tabular-nums text-[#4A4A5E] dark:text-[#C0C0D4]">
                            {formatKes(item.price_kes, item.negotiable)}
                          </p>
                        </div>
                      </button>
                    ))}
                    {myEvents.map((ev) => (
                      <button
                        key={`mine-e-${ev.id}`}
                        type="button"
                        onClick={() => setDetailTarget({ type: 'event', item: ev })}
                        className="flex items-center gap-3 rounded-2xl surface-hd p-3 text-left cursor-pointer hover:border-[#EC4899]/40"
                      >
                        <img
                          src={getMtaaDisplayImage('event', ev.category, ev.image_url)}
                          alt={ev.title}
                          className="h-16 w-20 shrink-0 rounded-xl object-cover bg-[#ECECF4]"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#EC4899]">
                            {ev.status === 'pending_review' ? 'Pending Review' : 'Event'} · {ev.rsvp_count} going
                          </p>
                          <p className="truncate text-sm font-bold text-[#0D0D14] dark:text-white">
                            {ev.title}
                          </p>
                          <p className="text-xs text-[#6C6C84]">{formatEventCountdown(ev.starts_at)}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {(savedListings.length > 0 || savedEvents.length > 0) && (
                <section className="space-y-3">
                  <h2 className="font-display text-lg font-bold text-[#0D0D14] dark:text-white">
                    Saved for Later
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {savedListings.map((item) => (
                      <button
                        key={`save-l-${item.id}`}
                        type="button"
                        onClick={() => setDetailTarget({ type: 'listing', item })}
                        className="flex items-center gap-3 rounded-2xl surface-hd p-3 text-left cursor-pointer"
                      >
                        <img
                          src={getMtaaDisplayImage('listing', item.category, item.image_url)}
                          alt={item.title}
                          className="h-14 w-16 shrink-0 rounded-xl object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#0D0D14] dark:text-white">
                            {item.title}
                          </p>
                          <p className="text-xs tabular-nums text-[#6C6C84]">
                            {formatKes(item.price_kes, item.negotiable)}
                          </p>
                        </div>
                      </button>
                    ))}
                    {savedEvents.map((ev) => (
                      <button
                        key={`save-e-${ev.id}`}
                        type="button"
                        onClick={() => setDetailTarget({ type: 'event', item: ev })}
                        className="flex items-center gap-3 rounded-2xl surface-hd p-3 text-left cursor-pointer"
                      >
                        <img
                          src={getMtaaDisplayImage('event', ev.category, ev.image_url)}
                          alt={ev.title}
                          className="h-14 w-16 shrink-0 rounded-xl object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#0D0D14] dark:text-white">
                            {ev.title}
                          </p>
                          <p className="text-xs text-[#EC4899]">{formatEventCountdown(ev.starts_at)}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </main>
      </div>

      <MtaaComposerSheet
        open={composerOpen}
        initialKind={composerKind}
        defaultCounty={county}
        editTarget={editTarget}
        weeklyPostsRewarded={streak.weekly_xp_posts}
        onClose={() => {
          setComposerOpen(false);
          setEditTarget(null);
        }}
        onCreated={(kind) => {
          if (!editTarget) {
            selectTab(kind === 'event' ? 'events' : 'soko');
          }
          void loadData(true);
        }}
      />

      <MtaaPriceSheet
        open={priceSheetOpen}
        defaultCounty={county}
        initialPreset={pricePreset}
        onClose={() => {
          setPriceSheetOpen(false);
          setPricePreset(null);
        }}
        onCreated={() => {
          selectTab('prices');
          void loadData(true);
        }}
      />

      <MtaaDetailSheet
        target={detailTarget}
        saved={detailTarget ? savedKeys.has(`${detailTarget.type}:${detailTarget.item.id}`) : false}
        categoryPriceStats={
          detailTarget?.type === 'listing'
            ? sokoPriceStats[detailTarget.item.category] ?? null
            : null
        }
        onClose={() => setDetailTarget(null)}
        onEdit={(t) => openEditComposer(t)}
        onToggleSave={(type, id) => void handleToggleSave(type, id)}
        onRsvpChanged={(eventId, nextStatus, nextCount) => {
          setEvents((prev) =>
            prev.map((ev) =>
              ev.id === eventId ? { ...ev, my_rsvp: nextStatus, rsvp_count: nextCount } : ev
            )
          );
          setDetailTarget((prev) =>
            prev && prev.type === 'event' && prev.item.id === eventId
              ? { type: 'event', item: { ...prev.item, my_rsvp: nextStatus, rsvp_count: nextCount } }
              : prev
          );
        }}
        onMutated={() => void loadData(true)}
      />
    </MobileShell>
  );
}

function GridSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div key={idx} className="overflow-hidden rounded-2xl surface-hd animate-pulse">
          <div className="aspect-[4/3] w-full bg-black/8 dark:bg-white/8" />
          <div className="space-y-2 p-4">
            <div className="h-3 w-1/3 rounded bg-black/8 dark:bg-white/8" />
            <div className="h-4 w-3/4 rounded bg-black/8 dark:bg-white/8" />
            <div className="h-4 w-1/2 rounded bg-black/8 dark:bg-white/8" />
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyHubCard({
  image,
  title,
  subtitle,
  ctaLabel,
  secondaryLabel,
  onAction,
  onSecondary,
}: {
  image: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  secondaryLabel?: string;
  onAction: () => void;
  onSecondary?: () => void;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-12 overflow-hidden rounded-3xl surface-hd">
      <div className="aspect-[4/3] md:aspect-auto md:col-span-5 bg-[#ECECF4] dark:bg-[#181826]">
        <img src={image} alt={title} className="h-full w-full object-cover" />
      </div>
      <div className="flex flex-col justify-center gap-3 p-6 md:col-span-7">
        <h3 className="font-display text-xl font-bold text-[#0D0D14] dark:text-white">
          {title}
        </h3>
        <p className="text-sm text-[#4A4A5E] dark:text-[#C0C0D4] max-w-md">{subtitle}</p>
        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            onClick={onAction}
            className="min-h-[46px] rounded-xl bg-brand-gradient px-5 text-sm font-bold text-white shadow-brand-glow cursor-pointer"
          >
            {ctaLabel}
          </button>
          {secondaryLabel && onSecondary && (
            <button
              type="button"
              onClick={onSecondary}
              className="min-h-[46px] rounded-xl border border-black/12 dark:border-white/15 px-5 text-sm font-semibold text-[#0D0D14] dark:text-white cursor-pointer"
            >
              {secondaryLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
