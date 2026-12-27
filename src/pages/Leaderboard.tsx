import { Loader2, MapPin, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { Podium } from '../components/Podium';
import { useAuth } from '../hooks/useAuth';
import { getLevelInfo } from '../lib/levels';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { LeaderboardEntry } from '../lib/types';

type Scope = 'global' | 'county';

export function Leaderboard() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [scope, setScope] = useState<Scope>('global');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const myCounty = profile?.county?.trim() || null;

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!isSupabaseConfigured) {
        setEntries([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        let query = supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url, xp, county')
          .order('xp', { ascending: false })
          .limit(30);

        if (scope === 'county' && myCounty) {
          query = query.ilike('county', myCounty);
        }

        const { data, error } = await query;
        if (!cancelled && !error && Array.isArray(data)) {
          const mapped: LeaderboardEntry[] = data.map((row, idx) => ({
            pos: idx + 1,
            user_id: String(row.id),
            username: String(row.username ?? 'user'),
            display_name: String(row.display_name ?? row.username ?? 'User'),
            avatar_url: row.avatar_url ? String(row.avatar_url) : null,
            points: Math.max(0, Number(row.xp ?? 0)),
            xp: Math.max(0, Number(row.xp ?? 0)),
          }));
          setEntries(mapped);
        }
      } catch {
        if (!cancelled) setEntries([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [myCounty, scope]);

  const topThree = entries.slice(0, 3);
  const rest = entries.slice(3);

  return (
    <div className="space-y-4 pb-6">
      {/* Scope Switcher */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-full border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-1">
          <button
            type="button"
            onClick={() => setScope('global')}
            className={`min-h-[34px] rounded-full px-4 text-xs font-bold transition-colors cursor-pointer ${
              scope === 'global'
                ? 'bg-brand-gradient text-white shadow-sm'
                : 'text-[#76768C] dark:text-[#9898B0]'
            }`}
          >
            All Kenya
          </button>
          <button
            type="button"
            onClick={() => setScope('county')}
            disabled={!myCounty}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-full px-4 text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 ${
              scope === 'county'
                ? 'bg-brand-gradient text-white shadow-sm'
                : 'text-[#76768C] dark:text-[#9898B0]'
            }`}
          >
            <MapPin size={12} />
            <span>{myCounty ? myCounty.split(' ')[0] : 'County'}</span>
          </button>
        </div>

        <span className="text-[11px] font-semibold text-[#76768C] dark:text-[#9898B0]">
          Ranked by XP
        </span>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-14">
          <Loader2 className="h-6 w-6 animate-spin text-[#EC4899]" />
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-8 text-center space-y-2">
          <Trophy className="mx-auto h-8 w-8 text-[#F59E0B]" />
          <p className="font-display text-base font-bold text-[#111118] dark:text-white">
            Leaderboard is warming up
          </p>
          <p className="text-xs text-[#76768C] dark:text-[#9898B0]">
            Complete challenges and win games to claim the #1 spot.
          </p>
        </div>
      ) : (
        <>
          <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-4 pb-4">
            <Podium
              entries={topThree}
              currentUserId={user?.id}
              onSelectUser={(uid) => navigate(`/profile/${uid}`)}
            />
          </div>

          {rest.length > 0 && (
            <div className="divide-y divide-black/6 dark:divide-white/8 overflow-hidden rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F]">
              {rest.map((entry) => {
                const isMe = entry.user_id === user?.id;
                const lv = getLevelInfo(entry.xp ?? entry.points);
                return (
                  <button
                    key={entry.user_id}
                    type="button"
                    onClick={() => navigate(`/profile/${entry.user_id}`)}
                    className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-black/4 dark:hover:bg-white/6 cursor-pointer ${
                      isMe ? 'bg-[#EC4899]/8' : ''
                    }`}
                  >
                    <span className="w-7 text-center font-display text-sm font-extrabold text-[#76768C] dark:text-[#9898B0] tabular-nums">
                      #{entry.pos}
                    </span>
                    <Avatar
                      src={entry.avatar_url}
                      name={entry.display_name || entry.username}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[#111118] dark:text-white">
                        {entry.display_name || entry.username}
                        {isMe ? ' (You)' : ''}
                      </p>
                      <p className="truncate text-[11px] text-[#76768C] dark:text-[#9898B0]">
                        @{entry.username} · Lv {lv.level} {lv.name}
                      </p>
                    </div>
                    <span className="font-display text-sm font-extrabold text-[#EC4899] tabular-nums">
                      {entry.points} XP
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
