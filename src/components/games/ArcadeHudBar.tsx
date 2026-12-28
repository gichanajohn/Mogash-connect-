import { Flame, Smartphone, Sparkles, Trophy, Volume2, VolumeX } from 'lucide-react';
import { useState } from 'react';
import {
  isArcadeHapticsEnabled,
  isArcadeMuted,
  setArcadeHapticsEnabled,
  setArcadeMuted,
  unlockDuelAudio,
} from '../../lib/duelAudio';
import { getStreakLabel, getStreakMultiplier } from '../../lib/gameFreshness';

interface ArcadeHudBarProps {
  score?: number;
  streak?: number;
  bestScore?: number;
  freshPercent?: number;
  roundLabel?: string;
  compact?: boolean;
}

/**
 * Shared zero-pill HUD strip giving every game consistent audio mute,
 * haptics toggle, live streak multiplier, personal best, and deck freshness.
 */
export function ArcadeHudBar({
  score,
  streak = 0,
  bestScore,
  freshPercent,
  roundLabel,
  compact = false,
}: ArcadeHudBarProps) {
  const [muted, setMuted] = useState(() => isArcadeMuted());
  const [haptics, setHaptics] = useState(() => isArcadeHapticsEnabled());

  const mult = getStreakMultiplier(streak);
  const streakLabel = getStreakLabel(streak);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setArcadeMuted(next);
    if (!next) unlockDuelAudio();
  };

  const toggleHaptics = () => {
    const next = !haptics;
    setHaptics(next);
    setArcadeHapticsEnabled(next);
  };

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-b border-black/8 dark:border-white/10 ${
        compact ? 'pb-2' : 'pb-2.5'
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {roundLabel && (
          <span className="font-semibold text-[#525266] dark:text-[#C4C4D8] tabular-nums">
            {roundLabel}
          </span>
        )}
        {typeof score === 'number' && (
          <span className="font-bold text-[#111118] dark:text-white tabular-nums">
            {score.toLocaleString()} pts
          </span>
        )}
        {streak >= 2 && (
          <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-300 tabular-nums">
            <Flame size={13} className="fill-current" />
            <span>
              {streak} streak{mult > 1 ? ` · ×${mult}` : ''}
              {streakLabel ? ` · ${streakLabel}` : ''}
            </span>
          </span>
        )}
        {typeof bestScore === 'number' && bestScore > 0 && (
          <span className="hidden sm:inline-flex items-center gap-1 text-[#76768C] dark:text-[#9898B0] tabular-nums">
            <Trophy size={12} />
            <span>Best {bestScore.toLocaleString()}</span>
          </span>
        )}
        {typeof freshPercent === 'number' && (
          <span
            className="hidden md:inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 tabular-nums"
            title="Fresh unseen questions remaining in your 30-session no-repeat window"
          >
            <Sparkles size={12} />
            <span>{freshPercent}% fresh</span>
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={toggleHaptics}
          aria-label={haptics ? 'Disable vibration feedback' : 'Enable vibration feedback'}
          title={haptics ? 'Haptics ON' : 'Haptics OFF'}
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
            haptics
              ? 'text-amber-600 dark:text-amber-300 hover:bg-amber-500/12'
              : 'text-[#76768C] opacity-50 hover:bg-black/5 dark:hover:bg-white/8'
          }`}
        >
          <Smartphone size={15} />
        </button>
        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? 'Unmute game sounds' : 'Mute game sounds'}
          title={muted ? 'Sound OFF' : 'Sound ON'}
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
            muted
              ? 'text-[#76768C] opacity-60 hover:bg-black/5 dark:hover:bg-white/8'
              : 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/12'
          }`}
        >
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
      </div>
    </div>
  );
}
