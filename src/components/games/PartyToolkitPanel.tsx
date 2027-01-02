import { Crown, Plus, RotateCw, Share2, Trash2, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SendToFriendSheet } from '../SendToFriendSheet';
import { playLockSfx, playSpinSfx, playTapSfx, unlockDuelAudio } from '../../lib/duelAudio';
import { buildAppShareUrl } from '../../lib/cache';

interface PartyPlayer {
  id: string;
  name: string;
  points: number;
}

interface PartyToolkitPanelProps {
  gameTitle: string;
  gameRoute: string;
  cardsPlayed?: number;
}

const SLICE_COLORS = [
  '#ec4899',
  '#8b5cf6',
  '#f59e0b',
  '#10b981',
  '#06b6d4',
  '#f43f5e',
  '#6366f1',
  '#84cc16',
];

/**
 * Pass-and-Play Turn Wheel, Group Point Counter, and Shareable Result Card
 * for party games (Truth or Dare, Would You Rather, Never Have I Ever).
 */
export function PartyToolkitPanel({
  gameTitle,
  gameRoute,
  cardsPlayed = 0,
}: PartyToolkitPanelProps) {
  const [open, setOpen] = useState(false);
  const [players, setPlayers] = useState<PartyPlayer[]>([]);
  const [nameInput, setNameInput] = useState('');
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [pickedName, setPickedName] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const spinTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
    };
  }, []);

  const addPlayer = () => {
    const clean = nameInput.trim().slice(0, 20);
    if (!clean) return;
    if (players.length >= 10) return;
    unlockDuelAudio();
    playTapSfx(2);
    setPlayers((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: clean, points: 0 },
    ]);
    setNameInput('');
  };

  const adjustPoints = (id: string, delta: number) => {
    unlockDuelAudio();
    playTapSfx(delta > 0 ? 4 : 0);
    setPlayers((prev) =>
      prev.map((p) => (p.id === id ? { ...p, points: Math.max(0, p.points + delta) } : p))
    );
  };

  const removePlayer = (id: string) => {
    setPlayers((prev) => prev.filter((p) => p.id !== id));
  };

  const spinWheel = () => {
    if (players.length < 2 || spinning) return;
    unlockDuelAudio();
    playSpinSfx();
    setSpinning(true);
    const chosenIdx = Math.floor(Math.random() * players.length);
    const extraSpins = 4 * 360;
    const stepDeg = 360 / players.length;
    const targetDeg = rotation + extraSpins + (360 - (chosenIdx * stepDeg + stepDeg / 2));
    setRotation(targetDeg);
    if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
    spinTimerRef.current = window.setTimeout(() => {
      spinTimerRef.current = null;
      setPickedName(players[chosenIdx].name);
      playLockSfx();
      setSpinning(false);
    }, 900);
  };

  const topScore = players.reduce((max, p) => Math.max(max, p.points), 0);
  const sortedPlayers = [...players].sort((a, b) => b.points - a.points);
  const shareSummary =
    players.length > 0
      ? `🎉 ${gameTitle} Party Scoreboard (${cardsPlayed} cards played)\n${sortedPlayers
          .map((p, i) => `${i === 0 && p.points > 0 ? '👑' : `${i + 1}.`} ${p.name}: ${p.points} pts`)
          .join('\n')}\nPlay now: ${buildAppShareUrl(gameRoute)}`
      : `🎉 We're playing ${gameTitle} on Theophilux Connect! Join in:\n${buildAppShareUrl(gameRoute)}`;

  const gradientStops =
    players.length > 0
      ? players
          .map((_, i) => {
            const c = SLICE_COLORS[i % SLICE_COLORS.length];
            const start = (i / players.length) * 100;
            const end = ((i + 1) / players.length) * 100;
            return `${c} ${start}% ${end}%`;
          })
          .join(', ')
      : '#ec4899 0% 50%, #8b5cf6 50% 100%';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/8 dark:border-white/10 bg-white/80 dark:bg-[#15151f]/80 px-3 py-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-bold text-[#111118] dark:text-[#f5f5fa] cursor-pointer"
        >
          <Users size={14} className="text-[#ec4899]" />
          <span>
            Turn Wheel &amp; Group Points
            {players.length > 0 ? ` (${players.length})` : ''}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-black/10 dark:border-white/12 px-2.5 text-[11px] font-bold text-[#111118] dark:text-[#f5f5fa] cursor-pointer"
        >
          <Share2 size={12} />
          <span>Share Card</span>
        </button>
      </div>

      {open && (
        <div className="rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151f] p-4 space-y-4">
          {/* Add players */}
          <div className="flex gap-2">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addPlayer();
                }
              }}
              placeholder="Add player name (e.g. Alex)"
              maxLength={20}
              className="min-h-[42px] flex-1 rounded-xl border border-black/10 dark:border-white/12 bg-[#f6f6fa] dark:bg-[#0b0b12] px-3 text-xs font-medium text-[#111118] dark:text-[#f5f5fa] focus:border-[#ec4899] focus:outline-none"
            />
            <button
              type="button"
              onClick={addPlayer}
              disabled={!nameInput.trim() || players.length >= 10}
              className="inline-flex min-h-[42px] items-center gap-1 rounded-xl bg-brand-gradient px-3.5 text-xs font-bold text-white cursor-pointer disabled:opacity-45"
            >
              <Plus size={14} />
              <span>Add</span>
            </button>
          </div>

          {players.length === 0 ? (
            <p className="text-center text-xs text-[#76768c] dark:text-[#9898b0] py-2">
              Add 2 or more friends sitting with you to spin the turn wheel and track points.
            </p>
          ) : (
            <div className="space-y-4">
              {/* Wheel */}
              {players.length >= 2 && (
                <div className="flex flex-col items-center gap-2.5">
                  <div className="relative flex flex-col items-center">
                    <div className="z-10 -mb-2 h-0 w-0 border-l-[7px] border-r-[7px] border-t-[11px] border-l-transparent border-r-transparent border-t-[#111118] dark:border-t-white" />
                    <div
                      style={{
                        background: `conic-gradient(${gradientStops})`,
                        transform: `rotate(${rotation}deg)`,
                      }}
                      className="h-28 w-28 rounded-full border-4 border-white dark:border-[#15151f] shadow-lg transition-transform duration-900 ease-out"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={spinning}
                    onClick={spinWheel}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-gradient px-4 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                  >
                    <RotateCw size={13} className={spinning ? 'animate-spin' : ''} />
                    <span>{spinning ? 'Spinning…' : 'Spin Turn Wheel'}</span>
                  </button>
                  {pickedName && !spinning && (
                    <p className="text-xs font-bold text-[#ec4899]">
                      It&apos;s {pickedName}&apos;s turn!
                    </p>
                  )}
                </div>
              )}

              {/* Group Point Counter */}
              <div className="space-y-1.5">
                {players.map((p, idx) => {
                  const isLeader = topScore > 0 && p.points === topScore;
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#f6f6fa] dark:bg-[#0b0b12] px-3 py-2 text-xs"
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0 font-bold text-[#111118] dark:text-[#f5f5fa] truncate">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length] }}
                        />
                        {isLeader && <Crown size={12} className="text-amber-500 shrink-0" />}
                        <span className="truncate">{p.name}</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                        <button
                          type="button"
                          onClick={() => adjustPoints(p.id, -1)}
                          className="h-7 w-7 rounded-lg border border-black/10 dark:border-white/12 font-bold cursor-pointer"
                        >
                          -
                        </button>
                        <span className="w-6 text-center font-extrabold">{p.points}</span>
                        <button
                          type="button"
                          onClick={() => adjustPoints(p.id, 1)}
                          className="h-7 w-7 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold cursor-pointer"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${p.name}`}
                          onClick={() => removePlayer(p.id)}
                          className="ml-1 text-[#76768c] hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {shareOpen && (
        <SendToFriendSheet
          onClose={() => setShareOpen(false)}
          title={`Share ${gameTitle} Results`}
          messageText={shareSummary}
        />
      )}
    </div>
  );
}
