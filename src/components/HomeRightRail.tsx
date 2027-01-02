import {
  Flame,
  Hash,
  MapPin,
  Radio,
  Search,
  Sparkles,
  Store,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { followUserRpc, getFriendlyFollowError } from '../hooks/useFollow';
import { useToast } from '../hooks/useToast';
import { getLevelInfo } from '../lib/levels';
import type { LiveBroadcastMeta } from '../lib/liveBroadcast';
import { acquireLiveLobbyBus } from '../lib/liveLobbyBus';
import { fetchMtaaHubFlag, subscribeMtaaHubFlag } from '../lib/mtaaHub';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { HashtagItem } from '../lib/types';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';

interface SuggestedPerson {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  county: string | null;
  is_verified: boolean;
}

export function HomeRightRail() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [lives, setLives] = useState<LiveBroadcastMeta[]>([]);
  const [hashtags, setHashtags] = useState<HashtagItem[]>([]);
  const [people, setPeople] = useState<SuggestedPerson[]>([]);
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mtaaEnabled, setMtaaEnabled] = useState(true);
  const [mtaaCounts, setMtaaCounts] = useState<{ listings: number; events: number } | null>(null);

  const level = getLevelInfo(profile?.xp ?? 0);
  const viewerCounty = profile?.county?.trim() || null;

  // Subscribe to real active live streams via shared lobby bus
  useEffect(() => {
    if (!user || !isSupabaseConfigured) return;
    const bus = acquireLiveLobbyBus();
    if (!bus) return;
    setLives(bus.getLives().slice(0, 4));
    const off = bus.onLives((next) => setLives(next.slice(0, 4)));
    return () => {
      off();
      bus.release();
    };
  }, [user]);

  // Fetch real trending hashtags & suggested people
  useEffect(() => {
    if (!user || !isSupabaseConfigured) return;
    let cancelled = false;

    const load = async () => {
      try {
        const [tagsRes, followingRes, blockRes] = await Promise.all([
          supabase.rpc('trending_hashtags', { lim: 6 }),
          supabase.from('follows').select('following_id').eq('follower_id', user.id),
          supabase.from('blocks').select('blocked_id').eq('blocker_id', user.id),
        ]);

        if (!cancelled && !tagsRes.error && Array.isArray(tagsRes.data)) {
          setHashtags(tagsRes.data as HashtagItem[]);
        }

        const excluded = new Set<string>([
          user.id,
          ...((followingRes.data ?? []).map((r) => String(r.following_id))),
          ...((blockRes.data ?? []).map((r) => String(r.blocked_id))),
        ]);

        const { data: candidates, error: candErr } = await supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url, county, is_verified')
          .order('xp', { ascending: false })
          .limit(24);

        if (!cancelled && !candErr && Array.isArray(candidates)) {
          const viewerCountyLower = viewerCounty?.toLowerCase() ?? null;
          const fresh = (candidates as SuggestedPerson[])
            .filter((p) => !excluded.has(p.id) && p.username)
            .sort((a, b) => {
              if (!viewerCountyLower) return 0;
              const aLocal = a.county?.trim().toLowerCase() === viewerCountyLower ? 1 : 0;
              const bLocal = b.county?.trim().toLowerCase() === viewerCountyLower ? 1 : 0;
              return bLocal - aLocal;
            })
            .slice(0, 4);
          setPeople(fresh);
        }
      } catch {
        // Keep rail resilient on transient network blips
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [user, viewerCounty]);

  useEffect(() => {
    let cancelled = false;
    void fetchMtaaHubFlag().then((enabled) => {
      if (!cancelled) setMtaaEnabled(enabled);
    });
    const off = subscribeMtaaHubFlag((enabled) => setMtaaEnabled(enabled));
    return () => {
      cancelled = true;
      off();
    };
  }, []);

  useEffect(() => {
    if (!mtaaEnabled || !isSupabaseConfigured || !user) {
      setMtaaCounts(null);
      return;
    }
    let cancelled = false;
    const loadMtaa = async () => {
      try {
        let listingsQ = supabase
          .from('mtaa_listings')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'active');
        let eventsQ = supabase
          .from('mtaa_events')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'active')
          .gte('starts_at', new Date().toISOString());

        if (viewerCounty) {
          listingsQ = listingsQ.ilike('county', viewerCounty);
          eventsQ = eventsQ.ilike('county', viewerCounty);
        }

        const [lRes, eRes] = await Promise.all([listingsQ, eventsQ]);
        if (!cancelled && !lRes.error && !eRes.error) {
          setMtaaCounts({
            listings: lRes.count ?? 0,
            events: eRes.count ?? 0,
          });
        }
      } catch {
        // ignore if table not migrated yet
      }
    };
    void loadMtaa();
    return () => {
      cancelled = true;
    };
  }, [mtaaEnabled, user, viewerCounty]);

  const handleFollow = async (target: SuggestedPerson) => {
    if (!user || busyId === target.id || followedIds.has(target.id)) return;
    setBusyId(target.id);
    try {
      await followUserRpc(target.id);
      setFollowedIds((prev) => {
        const next = new Set(prev);
        next.add(target.id);
        return next;
      });
      showToast(`Following @${target.username}`, 'success');
    } catch (err) {
      showToast(getFriendlyFollowError(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openCommandPalette = () => {
    window.dispatchEvent(new CustomEvent('tc:open-command'));
  };

  return (
    <aside
      aria-label="Discovery sidebar"
      className="hidden xl:flex w-[320px] shrink-0 flex-col gap-4 py-4 pr-6 pl-2"
    >
      <div className="sticky top-4 flex flex-col gap-4">
        {/* Quick Jump Command Search Trigger */}
        <button
          type="button"
          onClick={openCommandPalette}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-3.5 text-sm text-[#76768C] dark:text-[#9898B0] hover:border-[#EC4899]/50 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2.5 truncate">
            <Search size={16} className="shrink-0" />
            <span className="truncate">Jump anywhere...</span>
          </span>
          <kbd className="shrink-0 rounded-lg border border-black/10 dark:border-white/15 bg-black/4 dark:bg-white/6 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#525266] dark:text-[#B4B4C7]">
            Ctrl K
          </kbd>
        </button>

        {/* Your Level & Quick Progress Card */}
        {profile && (
          <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar
                  src={profile.avatar_url}
                  name={profile.display_name || profile.username}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#111118] dark:text-white">
                    {profile.display_name || profile.username}
                  </p>
                  <p className="truncate text-xs text-[#76768C] dark:text-[#9898B0]">
                    Lv {level.level} {level.name} {level.emoji}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('/live/go')}
                className="flex shrink-0 items-center gap-1 rounded-full bg-rose-500/12 px-2.5 py-1 text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition-colors cursor-pointer"
              >
                <Radio size={12} />
                <span>Go Live</span>
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#76768C] dark:text-[#9898B0] tabular-nums">
                <span>{level.xp} XP</span>
                <span>{100 - level.xpInLevel} XP to Lv {level.level + 1}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-brand-gradient transition-all duration-500"
                  style={{ width: `${level.progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Live Now Streams (real presence) */}
        <section className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 font-display text-sm font-extrabold text-[#111118] dark:text-white">
              <Radio size={15} className="text-rose-500" />
              <span>Live Now</span>
            </h2>
            <button
              type="button"
              onClick={() => navigate('/live/go')}
              className="text-xs font-bold text-[#EC4899] hover:underline cursor-pointer"
            >
              Start
            </button>
          </div>

          {lives.length === 0 ? (
            <p className="text-xs leading-relaxed text-[#76768C] dark:text-[#9898B0]">
              Quiet right now — start a live hangout and notify your friends instantly.
            </p>
          ) : (
            <div className="space-y-2.5">
              {lives.map((live) => (
                <button
                  key={live.roomId}
                  type="button"
                  onClick={() => navigate(`/live/${encodeURIComponent(live.roomId)}`)}
                  className="flex w-full items-center gap-2.5 rounded-2xl p-1.5 text-left hover:bg-black/4 dark:hover:bg-white/6 transition-colors cursor-pointer"
                >
                  <div className="relative shrink-0">
                    <Avatar
                      src={live.hostAvatarUrl}
                      name={live.hostDisplayName}
                      size="sm"
                      ring
                    />
                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 rounded bg-rose-500 px-1 text-[8px] font-black leading-tight text-white">
                      LIVE
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 truncate text-xs font-bold text-[#111118] dark:text-white">
                      <span className="truncate">{live.hostDisplayName}</span>
                      {live.hostVerified && <VerifiedBadge size={13} />}
                    </p>
                    <p className="truncate text-[11px] text-[#76768C] dark:text-[#9898B0]">
                      {live.title} · {live.viewerCount} watching
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Trending Hashtags */}
        {hashtags.length > 0 && (
          <section className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 font-display text-sm font-extrabold text-[#111118] dark:text-white">
                <Flame size={15} className="text-[#F59E0B]" />
                <span>Trending</span>
              </h2>
              <Link
                to="/explore"
                className="text-xs font-bold text-[#EC4899] hover:underline"
              >
                Explore
              </Link>
            </div>
            <div className="space-y-1">
              {hashtags.map((h) => (
                <button
                  key={h.tag}
                  type="button"
                  onClick={() => navigate(`/hashtag/${encodeURIComponent(h.tag)}`)}
                  className="flex w-full items-center justify-between rounded-xl px-2 py-2 text-left hover:bg-black/4 dark:hover:bg-white/6 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 truncate text-xs font-bold text-[#111118] dark:text-white">
                    <Hash size={13} className="text-[#EC4899] shrink-0" />
                    <span className="truncate">{h.tag}</span>
                  </span>
                  <span className="text-[11px] font-medium text-[#76768C] dark:text-[#9898B0] tabular-nums shrink-0">
                    {h.uses}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* People to Follow */}
        {people.length > 0 && (
          <section className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 font-display text-sm font-extrabold text-[#111118] dark:text-white">
                <Users size={15} className="text-[#7C3AED]" />
                <span>Who to follow</span>
              </h2>
              <Link
                to="/people"
                className="text-xs font-bold text-[#EC4899] hover:underline"
              >
                See all
              </Link>
            </div>
            <div className="space-y-2.5">
              {people.map((person) => {
                const followed = followedIds.has(person.id);
                return (
                  <div key={person.id} className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => navigate(`/profile/${person.id}`)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                    >
                      <Avatar
                        src={person.avatar_url}
                        name={person.display_name || person.username}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1 truncate text-xs font-bold text-[#111118] dark:text-white">
                          <span className="truncate">
                            {person.display_name || person.username}
                          </span>
                          {person.is_verified && <VerifiedBadge size={13} />}
                        </p>
                        <p className="truncate text-[11px] text-[#76768C] dark:text-[#9898B0]">
                          @{person.username}
                          {person.county ? ` · ${person.county}` : ''}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={followed || busyId === person.id}
                      onClick={() => handleFollow(person)}
                      className={`flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-bold transition-colors cursor-pointer ${
                        followed
                          ? 'bg-black/6 dark:bg-white/10 text-[#525266] dark:text-[#B4B4C7]'
                          : 'bg-[#111118] dark:bg-white text-white dark:text-[#111118] hover:opacity-90'
                      }`}
                    >
                      {followed ? <UserCheck size={12} /> : <UserPlus size={12} />}
                      <span>{followed ? 'Added' : 'Follow'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Mtaa Hub Local Discovery Card */}
        {mtaaEnabled && (
          <button
            type="button"
            onClick={() => navigate('/mtaa')}
            className="flex items-center gap-3 rounded-3xl border border-amber-500/25 bg-gradient-to-br from-amber-500/10 via-orange-500/6 to-emerald-500/10 p-4 text-left hover:brightness-105 transition-all cursor-pointer"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-sm">
              <Store size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#111118] dark:text-white">
                <span>Mtaa Hub</span>
                {viewerCounty && (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 truncate">
                    <MapPin size={10} className="shrink-0" />
                    <span className="truncate">{viewerCounty.split(' ')[0]}</span>
                  </span>
                )}
              </p>
              <p className="text-[11px] text-[#525266] dark:text-[#B4B4C7] tabular-nums">
                {mtaaCounts && (mtaaCounts.listings > 0 || mtaaCounts.events > 0)
                  ? `${mtaaCounts.listings} soko · ${mtaaCounts.events} events nearby`
                  : 'Local soko drops, plugs & events'}
              </p>
            </div>
          </button>
        )}

        {/* Quick Studio Banner */}
        <button
          type="button"
          onClick={() => navigate('/studio')}
          className="flex items-center gap-3 rounded-3xl border border-[#EC4899]/20 bg-gradient-to-br from-[#7C3AED]/10 via-[#EC4899]/8 to-[#F59E0B]/10 p-4 text-left hover:brightness-105 transition-all cursor-pointer"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-brand-glow">
            <Sparkles size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[#111118] dark:text-white">
              Theophilux Studio
            </p>
            <p className="text-[11px] text-[#525266] dark:text-[#B4B4C7]">
              Edit reels, add SFX &amp; post in seconds
            </p>
          </div>
        </button>

        {/* Compact Legal Links */}
        <nav aria-label="Footer links" className="px-2 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-[#76768C] dark:text-[#8E8EA8]">
          <Link to="/terms" className="hover:underline">Terms</Link>
          <Link to="/privacy" className="hover:underline">Privacy</Link>
          <Link to="/guidelines" className="hover:underline">Guidelines</Link>
          <Link to="/safety-tips" className="hover:underline">Safety</Link>
          <Link to="/support" className="hover:underline">Support</Link>
        </nav>
      </div>
    </aside>
  );
}
