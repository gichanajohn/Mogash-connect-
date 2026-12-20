import { Crown, Flame, Swords, Trophy, Zap } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { formatLiveDuration, type LivePKBattle } from '../../lib/liveBroadcast';
import { formatCompactNumber } from '../../lib/liveGifts';

interface LiveBattleBarProps {
  battle: LivePKBattle;
  isHost: boolean;
  onTapBoost?: (side: 'host' | 'cohost') => void;
  onRematch?: () => void;
  onClose?: () => void;
}

export function LiveBattleBar({
  battle,
  isHost,
  onTapBoost,
  onRematch,
  onClose,
}: LiveBattleBarProps) {
  const [remainingSec, setRemainingSec] = useState(() =>
    Math.max(0, Math.ceil((battle.endsAtMs - Date.now()) / 1000))
  );

  useEffect(() => {
    if (!battle.active) {
      setRemainingSec(0);
      return;
    }
    const tick = () => {
      setRemainingSec(Math.max(0, Math.ceil((battle.endsAtMs - Date.now()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [battle.active, battle.endsAtMs]);

  const total = battle.hostScore + battle.coHostScore;
  const hostPct =
    total === 0 ? 50 : Math.min(88, Math.max(12, Math.round((battle.hostScore / total) * 100)));
  const isUrgent = battle.active && remainingSec <= 15;
  const ended = !battle.active && Boolean(battle.winnerId);

  const winnerLabel =
    battle.winnerId === 'draw'
      ? 'Epic Draw!'
      : battle.winnerId === battle.hostId
      ? `${battle.hostName} Wins!`
      : `${battle.coHostName} Wins!`;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="relative z-30 w-full space-y-1.5 px-3"
    >
      {/* Tug-of-War Score Bar */}
      <div className="relative flex h-7 w-full items-center overflow-hidden rounded-full border border-white/25 bg-black/75 shadow-lg">
        <motion.div
          animate={{ width: `${hostPct}%` }}
          transition={{ type: 'spring', stiffness: 260, damping: 26 }}
          className="flex h-full items-center justify-start bg-gradient-to-r from-[#F43F5E] via-[#EC4899] to-[#FB7185] px-2.5"
        >
          <span className="inline-flex items-center gap-1 text-[11px] font-black text-white drop-shadow tabular-nums">
            <Flame size={11} className="fill-amber-200 text-amber-200" />
            {formatCompactNumber(battle.hostScore)}
          </span>
        </motion.div>

        <div className="flex h-full flex-1 items-center justify-end bg-gradient-to-l from-[#2563EB] via-[#4F46E5] to-[#38BDF8] px-2.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-black text-white drop-shadow tabular-nums">
            {formatCompactNumber(battle.coHostScore)}
            <Zap size={11} className="fill-cyan-100 text-cyan-100" />
          </span>
        </div>

        {/* Center VS Timer Badge */}
        <div
          className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-7 min-w-[68px] items-center justify-center gap-1 rounded-full border border-white/40 px-2 text-[10px] font-black uppercase tracking-wider shadow-lg tabular-nums ${
            isUrgent
              ? 'bg-rose-600 text-white animate-pulse'
              : 'bg-[#0B0B12]/95 text-amber-300'
          }`}
        >
          <Swords size={11} />
          <span>{battle.active ? formatLiveDuration(remainingSec) : 'END'}</span>
        </div>
      </div>

      {/* Quick Cheer Buttons (Viewers can tap to boost either side!) */}
      {battle.active && onTapBoost && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onTapBoost('host')}
            className="min-h-[26px] rounded-full bg-rose-500/80 px-2.5 text-[10px] font-extrabold text-white backdrop-blur-md active:scale-90 transition-transform cursor-pointer"
          >
            +1 {battle.hostName}
          </button>
          <button
            type="button"
            onClick={() => onTapBoost('cohost')}
            className="min-h-[26px] rounded-full bg-sky-500/80 px-2.5 text-[10px] font-extrabold text-white backdrop-blur-md active:scale-90 transition-transform cursor-pointer"
          >
            {battle.coHostName} +1
          </button>
        </div>
      )}

      {/* Victory / Draw Banner */}
      <AnimatePresence>
        {ended && (
          <motion.div
            initial={{ opacity: 0, scale: 0.85, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="flex items-center justify-between gap-2 rounded-2xl border border-amber-300/60 bg-gradient-to-r from-[#451A03]/95 via-[#78350F]/95 to-[#1E1B4B]/95 px-3.5 py-2 shadow-xl backdrop-blur-md"
          >
            <div className="flex items-center gap-2 min-w-0">
              {battle.winnerId === 'draw' ? (
                <Trophy size={16} className="shrink-0 text-amber-300" />
              ) : (
                <Crown size={16} className="shrink-0 text-amber-300 fill-amber-300" />
              )}
              <p className="truncate text-xs font-black text-amber-100">{winnerLabel}</p>
            </div>
            {isHost && (
              <div className="flex items-center gap-1.5 shrink-0">
                {onRematch && (
                  <button
                    type="button"
                    onClick={onRematch}
                    className="min-h-[28px] rounded-full bg-amber-400 px-3 text-[10px] font-black text-[#111118] cursor-pointer"
                  >
                    Rematch
                  </button>
                )}
                {onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[28px] rounded-full bg-white/15 px-2.5 text-[10px] font-bold text-white cursor-pointer"
                  >
                    Hide
                  </button>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
