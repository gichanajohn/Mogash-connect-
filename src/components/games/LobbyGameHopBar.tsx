import { ArrowRightLeft, Music2, ShieldAlert, Swords, Trophy, Zap } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

export interface HopGameTarget {
  id: string;
  label: string;
  route: string;
  accent: string;
}

export const HOP_GAMES: HopGameTarget[] = [
  { id: 'super-tournament', label: 'Super Tournament', route: '/games/super-tournament', accent: 'text-amber-500' },
  { id: 'imposter', label: 'Imposter Duel', route: '/games/imposter-duel', accent: 'text-rose-500' },
  { id: 'song_clip', label: 'Song Clip Duel', route: '/games/song-clip-duel', accent: 'text-fuchsia-500' },
  { id: 'tap-battle', label: 'Tap Battle', route: '/games/tap-battle', accent: 'text-orange-500' },
  { id: 'trivia', label: 'Trivia Master', route: '/games/trivia-master', accent: 'text-sky-500' },
  { id: 'sheng', label: 'Sheng Quiz', route: '/games/sheng-quiz', accent: 'text-emerald-500' },
  { id: 'emoji', label: 'Emoji Guess', route: '/games/emoji-guess', accent: 'text-violet-500' },
  { id: 'footballer', label: 'Guess Footballer', route: '/games/guess-footballer', accent: 'text-teal-500' },
  { id: 'arena', label: 'Guess Arena', route: '/games/guess-arena', accent: 'text-indigo-500' },
  { id: 'caption', label: 'Caption This', route: '/games/caption-this', accent: 'text-pink-500' },
];

function getHopIcon(id: string) {
  if (id === 'super-tournament') return <Trophy size={13} />;
  if (id === 'imposter') return <ShieldAlert size={13} />;
  if (id === 'song_clip') return <Music2 size={13} />;
  if (id === 'tap-battle') return <Zap size={13} />;
  return <Swords size={13} />;
}

interface LobbyGameHopBarProps {
  currentGameId: string;
  roomCode?: string;
  onHop?: (target: HopGameTarget) => void;
  incomingHop?: { label: string; route: string; fromName?: string } | null;
  onAcceptIncomingHop?: () => void;
  onDismissIncomingHop?: () => void;
}

/**
 * Lets a group or 1v1 pair hop smoothly to another game without re-inviting in DM.
 */
export function LobbyGameHopBar({
  currentGameId,
  roomCode,
  onHop,
  incomingHop,
  onAcceptIncomingHop,
  onDismissIncomingHop,
}: LobbyGameHopBarProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const choices = HOP_GAMES.filter((g) => g.id !== currentGameId);

  const handleSelect = (target: HopGameTarget) => {
    setOpen(false);
    if (onHop) {
      onHop(target);
    } else {
      const qs = roomCode ? `?live=${encodeURIComponent(roomCode)}` : '';
      navigate(`${target.route}${qs}`);
    }
  };

  return (
    <div className="space-y-2.5 text-left">
      {incomingHop && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-violet-500/40 bg-violet-500/10 px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#111118] dark:text-[#f5f5fa] truncate">
              {incomingHop.fromName ? `${incomingHop.fromName} wants to switch` : 'Switch game invite'}
            </p>
            <p className="text-[11px] text-[#525266] dark:text-[#b4b4c7]">
              Jump straight into <span className="font-semibold">{incomingHop.label}</span> together
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {onDismissIncomingHop && (
              <button
                type="button"
                onClick={onDismissIncomingHop}
                className="min-h-[36px] rounded-xl px-2.5 text-xs font-semibold text-[#76768c] hover:text-[#111118] dark:hover:text-white cursor-pointer"
              >
                Stay
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (onAcceptIncomingHop) onAcceptIncomingHop();
                else navigate(incomingHop.route);
              }}
              className="min-h-[36px] rounded-xl bg-brand-gradient px-3 text-xs font-bold text-white cursor-pointer"
            >
              Hop Now
            </button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-[#f6f6fa] dark:bg-[#0b0b12] px-3 py-2.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-[36px] w-full items-center justify-between gap-2 text-xs font-bold text-[#111118] dark:text-[#f5f5fa] cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <ArrowRightLeft size={13} className="text-[#ec4899]" />
            <span>Switch Game with This Room</span>
          </span>
          <span className="text-[11px] font-semibold text-[#76768c] dark:text-[#9898b0]">
            {open ? 'Hide' : 'Pick game'}
          </span>
        </button>

        {open && (
          <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {choices.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => handleSelect(g)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#15151f] px-2.5 text-left text-[11px] font-semibold text-[#111118] dark:text-[#f5f5fa] hover:border-[#ec4899]/50 transition-colors cursor-pointer"
              >
                <span className={g.accent}>{getHopIcon(g.id)}</span>
                <span className="truncate">{g.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
