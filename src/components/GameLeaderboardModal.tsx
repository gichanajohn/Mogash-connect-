import { RefreshCw, Trophy, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { GameLeaderboardEntry } from '../lib/types';
import { Avatar } from './Avatar';

interface GameLeaderboardModalProps {
  gameId: string;
  gameName: string;
  onClose: () => void;
}

export function GameLeaderboardModal({
  gameId,
  gameName,
  onClose,
}: GameLeaderboardModalProps) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [rows, setRows] = useState<GameLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLeaderboard = useCallback(async () => {
    if (!gameId || !isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc('game_leaderboard', { gid: gameId });
      if (rpcErr) throw rpcErr;
      setRows((data ?? []) as GameLeaderboardEntry[]);
    } catch {
      setError('Could not load top players right now.');
    } finally {
      setLoading(false);
    }
  }, [gameId]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${gameName} top players`}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm sm:p-4"
    >
      <motion.div
        initial={{ y: 40, opacity: 0.9 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="flex h-[72dvh] w-full max-w-[460px] flex-col rounded-t-3xl sm:rounded-3xl border-t sm:border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-black/6 dark:border-white/8 px-4 py-3">
          <div className="flex items-center gap-2">
            <Trophy size={18} className="text-[#F59E0B]" />
            <h2 className="font-display text-base font-bold">{gameName} · Top players</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close top players"
            className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {loading ? (
            <div className="space-y-2.5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse rounded-2xl bg-black/6 dark:bg-white/8"
                />
              ))}
            </div>
          ) : error ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm text-rose-500">{error}</p>
              <button
                type="button"
                onClick={() => void loadLeaderboard()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-black/12 dark:border-white/15 px-4 text-xs font-bold text-[#111118] dark:text-white hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
              >
                <RefreshCw size={13} />
                <span>Try again</span>
              </button>
            </div>
          ) : rows.length === 0 ? (
            <p className="py-12 text-center text-sm text-[#76768C] dark:text-[#9898B0]">
              No scores yet — be the first to claim #1! 🏆
            </p>
          ) : (
            rows.map((entry) => {
              const isMe = Boolean(user && entry.user_id === user.id);
              const medal =
                entry.pos === 1 ? '🥇' : entry.pos === 2 ? '🥈' : entry.pos === 3 ? '🥉' : `#${entry.pos}`;
              return (
                <button
                  key={`${entry.user_id}-${entry.pos}`}
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/profile/${entry.user_id}`);
                  }}
                  className={`flex min-h-[58px] w-full items-center gap-3 rounded-2xl border px-3.5 py-2 text-left cursor-pointer ${
                    isMe
                      ? 'border-[#EC4899]/50 bg-[#EC4899]/8'
                      : 'border-black/6 dark:border-white/8 hover:bg-black/[0.02] dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <span className="w-7 shrink-0 text-center font-display text-sm font-extrabold text-[#F59E0B] tabular-nums">
                    {medal}
                  </span>
                  <Avatar
                    src={entry.avatar_url}
                    name={entry.display_name || entry.username}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">
                      {entry.display_name || entry.username}
                      {isMe ? ' (You)' : ''}
                    </p>
                    <p className="truncate text-xs text-[#76768C] dark:text-[#9898B0]">
                      @{entry.username}
                    </p>
                  </div>
                  <span className="font-display text-sm font-extrabold tabular-nums">
                    {Number(entry.best_score).toLocaleString()}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
