import { Crown, Eye, Loader2, X, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Avatar } from '../Avatar';
import { LiveHypeBar } from './LiveHypeBar';
import { useAuth } from '../../hooks/useAuth';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

interface SpectatePlayer {
  id: string;
  display_name: string;
  avatar_url: string | null;
}

interface SpectateSnapshot {
  id: string;
  code: string;
  game_kind: string;
  status: string;
  current_round: number;
  total_rounds: number;
  host_total_pts: number;
  guest_total_pts: number;
  host_streak: number;
  guest_streak: number;
  winner_id: string | null;
  round_ends_at: string | null;
  host: SpectatePlayer | null;
  guest: SpectatePlayer | null;
}

interface DuelSpectateCardProps {
  code: string;
  onClose: () => void;
}

/**
 * Read-only Live Spectate screen for Imposter Duel & Song Clip Duel.
 * Uses server-safe RPC snapshot (never exposes secret words) + real Realtime presence count (<=25 viewers).
 */
export function DuelSpectateCard({ code, onClose }: DuelSpectateCardProps) {
  const { user } = useAuth();
  const [snap, setSnap] = useState<SpectateSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewerCount, setViewerCount] = useState(0);

  useEffect(() => {
    if (!code || !isSupabaseConfigured) return;
    let active = true;

    const loadSnap = async () => {
      try {
        const { data, error: err } = await supabase.rpc('get_duel_spectate_snapshot', {
          p_code: code,
        });
        if (!active) return;
        if (err) {
          setError('Live spectate requires running the latest Games Suite SQL migration.');
        } else if (!data) {
          setError(`No live duel found for code ${code}.`);
        } else {
          setSnap(data as SpectateSnapshot);
          setError('');
        }
      } catch {
        if (active) setError('Could not connect to live duel snapshot.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadSnap();
    const poll = window.setInterval(() => void loadSnap(), 3000);
    return () => {
      active = false;
      window.clearInterval(poll);
    };
  }, [code]);

  useEffect(() => {
    if (!snap?.id || !user?.id || !isSupabaseConfigured) return;
    const ch = supabase.channel(`duel-live-${snap.id}`, {
      config: { presence: { key: `spec_${user.id}` } },
    });
    const sync = () => {
      const keys = Object.keys(ch.presenceState());
      setViewerCount(Math.min(25, keys.filter((k) => k.startsWith('spec_')).length));
    };
    ch.on('presence', { event: 'sync' }, sync)
      .on('presence', { event: 'join' }, sync)
      .on('presence', { event: 'leave' }, sync)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void ch.track({ spectator: true, joined_at: Date.now() });
        }
      });
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [snap?.id, user?.id]);

  return (
    <div className="mx-auto w-full max-w-2xl rounded-3xl border border-[#ec4899]/30 bg-white dark:bg-[#15151f] p-5 sm:p-6 space-y-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Eye size={16} className="text-[#ec4899]" />
          <div>
            <p className="font-mono text-xs font-extrabold tracking-[0.2em] text-[#ec4899]">
              SPECTATING · {code}
            </p>
            <p className="text-[11px] text-[#76768c] dark:text-[#9898b0] tabular-nums">
              {viewerCount > 0 ? `${viewerCount} watching live` : 'Live crowd channel ready'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-black/10 dark:border-white/12 text-[#76768c] hover:text-[#111118] dark:hover:text-white cursor-pointer"
        >
          <X size={15} />
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8 text-[#76768c]">
          <Loader2 size={22} className="animate-spin" />
        </div>
      ) : error ? (
        <p className="rounded-2xl bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-200">
          {error}
        </p>
      ) : snap ? (
        <>
          <div className="text-center space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-[#76768c] dark:text-[#9898b0]">
              {snap.status === 'finished'
                ? 'Match Finished'
                : snap.status === 'waiting'
                  ? 'Waiting for Players'
                  : `Round ${snap.current_round} of ${snap.total_rounds}`}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {[
              { p: snap.host, pts: snap.host_total_pts, streak: snap.host_streak, fallback: 'Host' },
              { p: snap.guest, pts: snap.guest_total_pts, streak: snap.guest_streak, fallback: 'Waiting...' },
            ].map((slot, i) => {
              const isWinner = Boolean(snap.winner_id && slot.p?.id === snap.winner_id);
              return (
                <div
                  key={i}
                  className={`rounded-2xl border p-4 text-center space-y-2 ${
                    isWinner
                      ? 'border-amber-500/45 bg-amber-500/10'
                      : 'border-black/8 dark:border-white/8 bg-[#f6f6fa] dark:bg-[#0b0b12]'
                  }`}
                >
                  <div className="mx-auto flex justify-center">
                    <Avatar src={slot.p?.avatar_url} name={slot.p?.display_name ?? slot.fallback} size="md" />
                  </div>
                  <p className="text-xs font-bold text-[#111118] dark:text-[#f5f5fa] truncate inline-flex items-center justify-center gap-1">
                    {isWinner && <Crown size={13} className="text-amber-500" />}
                    <span>{slot.p?.display_name ?? slot.fallback}</span>
                  </p>
                  <p className="font-display text-2xl font-extrabold text-[#111118] dark:text-[#f5f5fa] tabular-nums">
                    {slot.pts.toLocaleString()}
                    <span className="ml-1 text-[11px] font-semibold text-[#76768c]">pts</span>
                  </p>
                  {slot.streak >= 2 && (
                    <p className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-500 tabular-nums">
                      <Zap size={11} />
                      <span>{slot.streak} streak</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <LiveHypeBar
            roomKey={`duel-${snap.code}`}
            userId={user?.id}
            matchPhase={
              snap.status === 'finished' ? 'post' : snap.status === 'waiting' ? 'pre' : 'active'
            }
            readOnlyTaunts
          />
        </>
      ) : null}
    </div>
  );
}
