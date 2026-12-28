import { Calendar, Flame, Loader2, Play, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../Avatar';
import { getGamePersonalBest, type ArcadeGameId } from '../../lib/gameFreshness';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

interface DailyGameDef {
  id: ArcadeGameId;
  title: string;
  route: string;
  goal: string;
}

const DAILY_ROTATION: DailyGameDef[] = [
  { id: 'trivia', title: 'Trivia Master', route: '/games/trivia-master', goal: 'Score 500+ pts today for +50 XP' },
  { id: 'sheng', title: 'Sheng Quiz', route: '/games/sheng-quiz', goal: 'Beat 7/10 Nairobi slang cards' },
  { id: 'emoji', title: 'Emoji Guess', route: '/games/emoji-guess', goal: 'Crack a 5+ streak today' },
  { id: 'footballer', title: 'Guess Footballer', route: '/games/guess-footballer', goal: 'Nail 10 legends in one run' },
  { id: 'tap_battle', title: 'Tap Battle', route: '/games/tap-battle', goal: 'Break your 10s tap record' },
  { id: 'arena', title: 'Guess Arena', route: '/games/guess-arena', goal: 'Finish a visual blitz round' },
];

interface ArcadeLeaderRow {
  user_id: string;
  display_name: string;
  username: string;
  avatar_url: string | null;
  total_best_score: number;
  best_streak: number;
  total_games_played: number;
  games_mastered: number;
}

export function ArcadeHubExtras() {
  const navigate = useNavigate();
  const [leaders, setLeaders] = useState<ArcadeLeaderRow[]>([]);
  const [lbLoading, setLbLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const daily = useMemo(() => {
    const now = new Date();
    const dayIndex = Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86400000);
    return DAILY_ROTATION[dayIndex % DAILY_ROTATION.length];
  }, []);

  const dailyBest = useMemo(() => getGamePersonalBest(daily.id).bestScore, [daily.id]);

  const hoursLeft = useMemo(() => {
    const now = new Date();
    const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    return Math.max(1, Math.ceil((midnight - now.getTime()) / 3600000));
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLbLoading(false);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('get_arcade_hub_leaderboard', { p_limit: 10 });
        if (!active) return;
        if (error) {
          setSchemaMissing(true);
          setLeaders([]);
        } else {
          setLeaders((data ?? []) as ArcadeLeaderRow[]);
        }
      } catch {
        if (active) setSchemaMissing(true);
      } finally {
        if (active) setLbLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Daily Arcade Challenge */}
      <div className="lg:col-span-5 surface-hd flex flex-col justify-between rounded-3xl p-5 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-500">
              <Calendar size={13} />
              <span>Daily Challenge</span>
            </span>
            <span className="text-[11px] font-medium text-[#76768c] dark:text-[#9898b0] tabular-nums">
              Resets in {hoursLeft}h
            </span>
          </div>
          <h3 className="font-display text-lg font-bold text-[#0D0D14] dark:text-[#F6F6FB]">
            {daily.title}
          </h3>
          <p className="text-xs text-[#6C6C84] dark:text-[#9C9CB8] leading-relaxed">
            {daily.goal}
          </p>
          {dailyBest > 0 && (
            <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              <Flame size={12} />
              <span>Your record: {dailyBest.toLocaleString()}</span>
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => navigate(daily.route)}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-4 text-xs font-bold text-white shadow-brand-glow active:scale-[0.98] transition-transform cursor-pointer"
        >
          <Play size={14} />
          <span>Play Today&apos;s Challenge</span>
        </button>
      </div>

      {/* Global Arcade Leaderboard */}
      <div className="lg:col-span-7 surface-hd rounded-3xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0D0D14] dark:text-[#F6F6FB]">
            <Trophy size={15} className="text-amber-500" />
            <span>Global Arcade Leaderboard</span>
          </span>
          <span className="text-[11px] font-medium text-[#76768c] dark:text-[#9898b0]">
            All games combined
          </span>
        </div>

        {lbLoading ? (
          <div className="flex items-center justify-center py-6 text-[#76768c]">
            <Loader2 size={18} className="animate-spin" />
          </div>
        ) : schemaMissing ? (
          <p className="rounded-2xl bg-amber-500/10 px-3.5 py-3 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
            Run <span className="font-mono">supabase/migrations/20261228_games_suite_upgrade.sql</span> in Supabase to activate cross-device bests and the global leaderboard.
          </p>
        ) : leaders.length === 0 ? (
          <p className="rounded-2xl bg-[#f6f6fa] dark:bg-[#0b0b12] px-3.5 py-5 text-center text-xs text-[#76768c] dark:text-[#9898b0]">
            No synced scores yet — finish any game to claim #1 on the board!
          </p>
        ) : (
          <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
            {leaders.slice(0, 8).map((row, idx) => (
              <div
                key={row.user_id}
                className="flex items-center justify-between gap-3 rounded-2xl bg-[#f6f6fa] dark:bg-[#0b0b12] px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 text-center font-extrabold tabular-nums text-[#76768c] dark:text-[#9898b0]">
                    {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : idx + 1}
                  </span>
                  <Avatar src={row.avatar_url} name={row.display_name} size="sm" />
                  <div className="min-w-0">
                    <p className="font-bold text-[#0D0D14] dark:text-[#F6F6FB] truncate">
                      {row.display_name}
                    </p>
                    <p className="text-[10px] text-[#76768c] dark:text-[#9898b0] tabular-nums">
                      {row.games_mastered} games · {row.best_streak} best streak
                    </p>
                  </div>
                </div>
                <span className="font-extrabold text-[#0D0D14] dark:text-[#F6F6FB] tabular-nums shrink-0">
                  {Number(row.total_best_score).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
