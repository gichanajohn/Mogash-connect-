import { BarChart3, Crown, Swords, Target, Trophy, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { LiveGiftSupporter } from '../../lib/liveBroadcast';
import { formatCompactNumber } from '../../lib/liveGifts';
import { Avatar } from '../Avatar';

interface SupportersSheetProps {
  open: boolean;
  onClose: () => void;
  supporters: LiveGiftSupporter[];
  totalGiftScore: number;
}

export function LiveSupportersSheet({
  open,
  onClose,
  supporters,
  totalGiftScore,
}: SupportersSheetProps) {
  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[65dvh] rounded-t-3xl border-t border-white/15 bg-[#15151F] p-5 space-y-3.5 overflow-y-auto pb-safe text-white"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy size={16} className="text-amber-300" />
            <h3 className="font-display text-sm font-extrabold">
              Top Supporters ({formatCompactNumber(totalGiftScore)} pts)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close supporters"
            className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {supporters.length === 0 ? (
          <p className="py-8 text-center text-xs text-white/60">
            No gifts yet — be the first supporter to light up the screen!
          </p>
        ) : (
          <div className="space-y-2.5">
            {supporters.map((s, idx) => {
              const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
              return (
                <div
                  key={s.userId}
                  className={`flex items-center justify-between gap-3 rounded-2xl border px-3 py-2.5 ${
                    idx === 0
                      ? 'border-amber-400/45 bg-amber-500/10'
                      : 'border-white/8 bg-white/[0.03]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-6 text-center text-sm font-black tabular-nums">
                      {medal}
                    </span>
                    <Avatar src={s.avatarUrl} name={s.displayName} size="sm" ring={idx === 0} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 truncate text-xs font-bold">
                        <span className="truncate">{s.displayName}</span>
                        {idx === 0 && <Crown size={12} className="shrink-0 text-amber-300 fill-amber-300" />}
                      </p>
                      <p className="truncate text-[10px] text-white/55">
                        @{s.username} · {s.giftCount} gift{s.giftCount === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-black text-amber-300 tabular-nums">
                    {formatCompactNumber(s.totalValue)} pts
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

interface GoalSheetProps {
  open: boolean;
  onClose: () => void;
  initialTitle?: string;
  initialTarget?: number;
  onSaveGoal: (title: string, target: number) => void;
  onClearGoal?: () => void;
}

const GOAL_PRESETS = [50, 100, 250, 500, 1000];

export function LiveGoalSheet({
  open,
  onClose,
  initialTitle = '',
  initialTarget = 100,
  onSaveGoal,
  onClearGoal,
}: GoalSheetProps) {
  const [title, setTitle] = useState(initialTitle);
  const [target, setTarget] = useState(initialTarget);

  if (!open) return null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const safeTarget = Math.max(10, Math.min(50000, Math.round(Number(target) || 100)));
    onSaveGoal(title.trim() || `Hit ${safeTarget} Gift Energy`, safeTarget);
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm"
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] rounded-t-3xl border-t border-white/15 bg-[#15151F] p-5 space-y-4 pb-safe text-white"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Target size={16} className="text-[#EC4899]" />
            <h3 className="font-display text-sm font-extrabold">Set Live Gift Goal</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <input
          type="text"
          maxLength={60}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Dance break at 100 pts!"
          className="min-h-[44px] w-full rounded-2xl border border-white/15 bg-[#0B0B12] px-4 text-sm text-white placeholder:text-white/45 focus:border-[#EC4899] focus:outline-none"
        />

        <div className="space-y-2">
          <p className="text-[11px] font-bold text-white/60">Target Points</p>
          <div className="flex flex-wrap gap-2">
            {GOAL_PRESETS.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setTarget(val)}
                className={`min-h-[34px] rounded-full px-3.5 text-xs font-bold cursor-pointer ${
                  target === val
                    ? 'bg-brand-gradient text-white'
                    : 'bg-white/10 text-white/75'
                }`}
              >
                {val}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-2">
          {onClearGoal && (
            <button
              type="button"
              onClick={() => {
                onClearGoal();
                onClose();
              }}
              className="min-h-[44px] rounded-full border border-white/15 px-4 text-xs font-bold text-white/70 cursor-pointer"
            >
              Remove
            </button>
          )}
          <button
            type="submit"
            className="min-h-[44px] flex-1 rounded-full bg-brand-gradient px-5 text-xs font-extrabold text-white shadow-brand-glow cursor-pointer"
          >
            Save Goal
          </button>
        </div>
      </form>
    </div>
  );
}

interface PollSheetProps {
  open: boolean;
  onClose: () => void;
  onLaunchPoll: (question: string, options: string[]) => void;
}

export function LivePollSheet({ open, onClose, onLaunchPoll }: PollSheetProps) {
  const [question, setQuestion] = useState('');
  const [opt1, setOpt1] = useState('');
  const [opt2, setOpt2] = useState('');
  const [opt3, setOpt3] = useState('');

  if (!open) return null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cleanedOpts = [opt1.trim(), opt2.trim(), opt3.trim()].filter(Boolean);
    if (!question.trim() || cleanedOpts.length < 2) return;
    onLaunchPoll(question.trim(), cleanedOpts);
    setQuestion('');
    setOpt1('');
    setOpt2('');
    setOpt3('');
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm"
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] rounded-t-3xl border-t border-white/15 bg-[#15151F] p-5 space-y-3 pb-safe text-white"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 size={16} className="text-[#EC4899]" />
            <h3 className="font-display text-sm font-extrabold">Launch Live Poll</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <input
          type="text"
          maxLength={80}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask your viewers a question..."
          className="min-h-[44px] w-full rounded-2xl border border-white/15 bg-[#0B0B12] px-4 text-sm text-white placeholder:text-white/45 focus:border-[#EC4899] focus:outline-none"
        />
        <input
          type="text"
          maxLength={40}
          value={opt1}
          onChange={(e) => setOpt1(e.target.value)}
          placeholder="Option 1"
          className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#0B0B12] px-3.5 text-xs text-white placeholder:text-white/40 focus:border-[#EC4899] focus:outline-none"
        />
        <input
          type="text"
          maxLength={40}
          value={opt2}
          onChange={(e) => setOpt2(e.target.value)}
          placeholder="Option 2"
          className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#0B0B12] px-3.5 text-xs text-white placeholder:text-white/40 focus:border-[#EC4899] focus:outline-none"
        />
        <input
          type="text"
          maxLength={40}
          value={opt3}
          onChange={(e) => setOpt3(e.target.value)}
          placeholder="Option 3 (optional)"
          className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#0B0B12] px-3.5 text-xs text-white placeholder:text-white/40 focus:border-[#EC4899] focus:outline-none"
        />

        <button
          type="submit"
          disabled={!question.trim() || !opt1.trim() || !opt2.trim()}
          className="min-h-[44px] w-full rounded-full bg-brand-gradient px-5 text-xs font-extrabold text-white shadow-brand-glow disabled:opacity-45 cursor-pointer"
        >
          Start Poll
        </button>
      </form>
    </div>
  );
}

interface BattleLaunchSheetProps {
  open: boolean;
  onClose: () => void;
  coHostName: string;
  onStartBattle: (durationSec: number) => void;
}

export function LiveBattleLaunchSheet({
  open,
  onClose,
  coHostName,
  onStartBattle,
}: BattleLaunchSheetProps) {
  const [duration, setDuration] = useState(60);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] rounded-t-3xl border-t border-white/15 bg-[#15151F] p-5 space-y-4 pb-safe text-white"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Swords size={17} className="text-amber-300" />
            <h3 className="font-display text-sm font-extrabold">Start PK Battle</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-xs text-white/70">
          Go head-to-head with <span className="font-bold text-white">{coHostName}</span>! Viewers cheer & send gifts to push the battle bar before the timer ends.
        </p>

        <div className="grid grid-cols-3 gap-2">
          {[60, 120, 180].map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => setDuration(sec)}
              className={`min-h-[42px] rounded-2xl text-xs font-extrabold cursor-pointer ${
                duration === sec
                  ? 'bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow'
                  : 'bg-white/8 text-white/75'
              }`}
            >
              {sec === 60 ? '1 min' : `${sec / 60} min`}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            onStartBattle(duration);
            onClose();
          }}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-rose-500 via-pink-500 to-indigo-500 text-sm font-black text-white shadow-lg cursor-pointer"
        >
          <Swords size={16} />
          <span>Start Battle Now!</span>
        </button>
      </div>
    </div>
  );
}
