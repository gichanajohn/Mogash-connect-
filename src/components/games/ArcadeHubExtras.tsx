import { Calendar, CheckCircle2, Flame, Loader2, Play, RefreshCw, Sparkles, Trophy } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../Avatar';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import {
  claimDailyArcadeChallenge,
  fetchDailyArcadeStatus,
  getDailyArcadeLocalState,
  getGamePersonalBest,
  getTodayDailyArcadeDef,
  type DailyArcadeProgress,
} from '../../lib/gameFreshness';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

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
  const { user } = useAuth();
  const { showToast } = useToast();
  const [leaders, setLeaders] = useState<ArcadeLeaderRow[]>([]);
  const [lbLoading, setLbLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const daily = useMemo(() => getTodayDailyArcadeDef(), []);
  const [dailyStatus, setDailyStatus] = useState<DailyArcadeProgress>(() =>
    getDailyArcadeLocalState()
  );
  const [claimingXp, setClaimingXp] = useState(false);
  const [dailyBestAllTime, setDailyBestAllTime] = useState(
    () => getGamePersonalBest(daily.id).bestScore
  );

  const computeHoursLeft = () => {
    const now = new Date();
    const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    return Math.max(1, Math.ceil((midnight - now.getTime()) / 3600000));
  };
  const [hoursLeft, setHoursLeft] = useState(computeHoursLeft);

  const syncDaily = useCallback(async () => {
    setDailyStatus(getDailyArcadeLocalState());
    setDailyBestAllTime(getGamePersonalBest(daily.id).bestScore);
    setHoursLeft(computeHoursLeft());
    const synced = await fetchDailyArcadeStatus();
    setDailyStatus(synced);
  }, [daily.id]);

  const loadLeaderboard = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLbLoading(false);
      return;
    }
    setLbLoading(true);
    setSchemaMissing(false);
    try {
      const { data, error } = await supabase.rpc('get_arcade_hub_leaderboard', { p_limit: 10 });
      if (error) {
        setSchemaMissing(true);
        setLeaders([]);
      } else {
        setLeaders((data ?? []) as ArcadeLeaderRow[]);
      }
    } catch {
      setSchemaMissing(true);
    } finally {
      setLbLoading(false);
    }
  }, []);

  useEffect(() => {
    void syncDaily();
    const onUpdate = () => {
      void syncDaily();
    };
    const tick = window.setInterval(() => setHoursLeft(computeHoursLeft()), 60_000);
    window.addEventListener('tc:daily-arcade-updated', onUpdate);
    window.addEventListener('focus', onUpdate);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener('tc:daily-arcade-updated', onUpdate);
      window.removeEventListener('focus', onUpdate);
    };
  }, [syncDaily]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  const handleClaimBonus = async () => {
    if (claimingXp) return;
    setClaimingXp(true);
    try {
      const res = await claimDailyArcadeChallenge(daily.id, dailyStatus.todayBestScore);
      await syncDaily();
      if (res.claimed) {
        showToast(`Daily Challenge complete! +${res.xpAwarded} XP added.`, 'success');
      } else if (res.alreadyClaimed) {
        showToast('Today’s +50 XP bonus is already claimed!', 'info');
      } else {
        showToast('Sign in & run the Daily Challenge SQL update to sync +50 XP.', 'info');
      }
    } finally {
      setClaimingXp(false);
    }
  };

  const progressPct = Math.min(
    100,
    Math.round((dailyStatus.todayBestScore / Math.max(1, daily.targetScore)) * 100)
  );
  const canClaimManual = dailyStatus.completed && !dailyStatus.claimed;

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Daily Arcade Challenge */}
      <div className="lg:col-span-5 surface-hd flex flex-col justify-between rounded-3xl p-5 space-y-4">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-500">
              <Calendar size={13} />
              <span>Daily Challenge</span>
            </span>
            <span className="text-[11px] font-medium text-[#76768c] dark:text-[#9898b0] tabular-nums">
              Resets in {hoursLeft}h
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-[#0D0D14] dark:text-[#F6F6FB]">
              {daily.title}
            </h3>
            {dailyStatus.claimed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 size={12} />
                <span>+50 XP Claimed</span>
              </span>
            ) : dailyStatus.completed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-600 dark:text-amber-300">
                <Sparkles size={12} />
                <span>Goal Reached!</span>
              </span>
            ) : null}
          </div>

          <p className="text-xs text-[#6C6C84] dark:text-[#9C9CB8] leading-relaxed">
            {daily.goal}
          </p>

          {/* Daily progress bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#525266] dark:text-[#B4B4C7] tabular-nums">
              <span>Today&apos;s progress</span>
              <span>
                {Math.min(dailyStatus.todayBestScore, daily.targetScore)} / {daily.targetScore} pts
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  dailyStatus.completed ? 'bg-emerald-500' : 'bg-brand-gradient'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {dailyBestAllTime > 0 && (
            <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              <Flame size={12} />
              <span>All-time record: {dailyBestAllTime.toLocaleString()}</span>
            </p>
          )}
        </div>

        {canClaimManual ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleClaimBonus()}
              disabled={claimingXp}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 px-3 text-xs font-bold text-white shadow-sm active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-60"
            >
              {claimingXp ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              <span>Claim +50 XP</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(daily.route)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-black/12 dark:border-white/15 px-3 text-xs font-bold text-[#0D0D14] dark:text-[#F6F6FB] cursor-pointer"
            >
              <Play size={13} />
              <span>Play Again</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => navigate(daily.route)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-4 text-xs font-bold text-white shadow-brand-glow active:scale-[0.98] transition-transform cursor-pointer"
          >
            <Play size={14} />
            <span>
              {dailyStatus.claimed ? `Play ${daily.title} Again` : "Play Today's Challenge"}
            </span>
          </button>
        )}
      </div>

      {/* Global Arcade Leaderboard */}
      <div className="lg:col-span-7 surface-hd rounded-3xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0D0D14] dark:text-[#F6F6FB]">
            <Trophy size={15} className="text-amber-500" />
            <span>Global Arcade Leaderboard</span>
          </span>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-[#76768c] dark:text-[#9898b0]">
              All games combined
            </span>
            <button
              type="button"
              onClick={() => void loadLeaderboard()}
              disabled={lbLoading}
              aria-label="Refresh global leaderboard"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#76768c] hover:bg-black/6 dark:hover:bg-white/10 hover:text-[#0D0D14] dark:hover:text-white disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw size={13} className={lbLoading ? 'animate-spin' : ''} />
            </button>
          </div>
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
            {leaders.slice(0, 8).map((row, idx) => {
              const isMe = Boolean(user && row.user_id === user.id);
              return (
                <button
                  key={row.user_id}
                  type="button"
                  onClick={() => navigate(`/profile/${row.user_id}`)}
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                    isMe
                      ? 'border-[#EC4899]/45 bg-[#EC4899]/10'
                      : 'border-transparent bg-[#f6f6fa] dark:bg-[#0b0b12] hover:border-black/10 dark:hover:border-white/12'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 text-center font-extrabold tabular-nums text-[#76768c] dark:text-[#9898b0]">
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : idx + 1}
                    </span>
                    <Avatar src={row.avatar_url} name={row.display_name} size="sm" />
                    <div className="min-w-0">
                      <p className="font-bold text-[#0D0D14] dark:text-[#F6F6FB] truncate">
                        {row.display_name}
                        {isMe ? ' (You)' : ''}
                      </p>
                      <p className="text-[10px] text-[#76768c] dark:text-[#9898b0] tabular-nums">
                        {row.games_mastered} games · {row.best_streak} best streak
                      </p>
                    </div>
                  </div>
                  <span className="font-extrabold text-[#0D0D14] dark:text-[#F6F6FB] tabular-nums shrink-0">
                    {Number(row.total_best_score).toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
