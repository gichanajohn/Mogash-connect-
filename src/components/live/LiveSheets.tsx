import {
  BarChart3,
  Crown,
  HelpCircle,
  Megaphone,
  MessageSquarePlus,
  Mic,
  MicOff,
  Swords,
  Target,
  Timer,
  Trash2,
  Trophy,
  UserPlus,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  MAX_LIVE_GUESTS,
  type LiveCoHostRequest,
  type LiveGiftSupporter,
  type LiveGuestParticipant,
  type LiveQuestionItem,
  type LiveViewerInfo,
} from '../../lib/liveBroadcast';
import { formatCompactNumber } from '../../lib/liveGifts';
import {
  LIVE_SOUNDBOARD_PRESETS,
  type LiveSoundFxId,
} from '../../lib/liveSound';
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
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm md:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[65dvh] md:max-h-[75dvh] rounded-t-3xl md:rounded-3xl border-t md:border border-white/15 bg-[#15151F] p-5 space-y-3.5 overflow-y-auto pb-safe md:pb-5 text-white shadow-2xl"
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
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm md:p-6"
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] rounded-t-3xl md:rounded-3xl border-t md:border border-white/15 bg-[#15151F] p-5 space-y-4 pb-safe md:pb-5 text-white shadow-2xl"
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
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm md:p-6"
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] rounded-t-3xl md:rounded-3xl border-t md:border border-white/15 bg-[#15151F] p-5 space-y-3 pb-safe md:pb-5 text-white shadow-2xl"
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
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm md:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] rounded-t-3xl md:rounded-3xl border-t md:border border-white/15 bg-[#15151F] p-5 space-y-4 pb-safe md:pb-5 text-white shadow-2xl"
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

interface LiveToolsSheetProps {
  open: boolean;
  onClose: () => void;
  announcement: string | null;
  onSetAnnouncement: (text: string | null) => void;
  questions: LiveQuestionItem[];
  pinnedQuestion: LiveQuestionItem | null;
  onPinQuestion: (q: LiveQuestionItem | null) => void;
  onStartHype: (label: string, durationSec: number) => void;
  onClearHype: () => void;
  hypeActive: boolean;
  onPlaySoundFx: (fx: LiveSoundFxId) => void;
}

export function LiveToolsSheet({
  open,
  onClose,
  announcement,
  onSetAnnouncement,
  questions,
  pinnedQuestion,
  onPinQuestion,
  onStartHype,
  onClearHype,
  hypeActive,
  onPlaySoundFx,
}: LiveToolsSheetProps) {
  const [topicDraft, setTopicDraft] = useState(announcement || '');
  const [hypeLabel, setHypeLabel] = useState('Heart & Gift Blitz!');

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm md:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[78dvh] overflow-y-auto rounded-t-3xl md:rounded-3xl border-t md:border border-white/15 bg-[#15151F] p-5 space-y-5 pb-safe md:pb-5 text-white shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wand2 size={17} className="text-[#EC4899]" />
            <div>
              <h3 className="font-display text-sm font-extrabold">Live Creator Tools</h3>
              <p className="text-[10px] text-white/55">
                Soundboard, topic banner, Q&amp;A &amp; hype countdown
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close live tools"
            className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Live Soundboard FX */}
        <div className="space-y-2">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-white/75">
            <Volume2 size={13} className="text-amber-300" />
            <span>Live Soundboard FX</span>
          </p>
          <div className="grid grid-cols-3 gap-2">
            {LIVE_SOUNDBOARD_PRESETS.map((fx) => (
              <button
                key={fx.id}
                type="button"
                onClick={() => onPlaySoundFx(fx.id)}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.05] px-2.5 text-xs font-bold text-white hover:bg-[#EC4899]/20 hover:border-[#EC4899]/50 active:scale-95 transition-all cursor-pointer"
              >
                <span>{fx.emoji}</span>
                <span className="truncate">{fx.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Pinned Topic / Live Announcement Banner */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSetAnnouncement(topicDraft.trim() || null);
          }}
          className="space-y-2 border-t border-white/10 pt-3.5"
        >
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-white/75">
            <Megaphone size={13} className="text-violet-300" />
            <span>Pinned Live Banner / Topic</span>
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={70}
              value={topicDraft}
              onChange={(e) => setTopicDraft(e.target.value)}
              placeholder="e.g. Drop your song requests!"
              className="min-h-[40px] flex-1 rounded-xl border border-white/12 bg-[#0B0B12] px-3 text-xs text-white placeholder:text-white/40 focus:border-[#EC4899] focus:outline-none"
            />
            {announcement && (
              <button
                type="button"
                onClick={() => {
                  setTopicDraft('');
                  onSetAnnouncement(null);
                }}
                className="min-h-[40px] rounded-xl border border-white/15 px-3 text-xs font-bold text-white/75 cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="submit"
              className="min-h-[40px] rounded-xl bg-brand-gradient px-3.5 text-xs font-bold text-white cursor-pointer"
            >
              Show
            </button>
          </div>
        </form>

        {/* Hype Countdown Blitz */}
        <div className="space-y-2 border-t border-white/10 pt-3.5">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-white/75">
            <Timer size={13} className="text-amber-300" />
            <span>Hype Countdown Timer</span>
          </p>
          <input
            type="text"
            maxLength={40}
            value={hypeLabel}
            onChange={(e) => setHypeLabel(e.target.value)}
            placeholder="Countdown title..."
            className="min-h-[38px] w-full rounded-xl border border-white/12 bg-[#0B0B12] px-3 text-xs text-white placeholder:text-white/40 focus:border-[#EC4899] focus:outline-none"
          />
          <div className="flex items-center gap-2">
            {[15, 30, 60].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => {
                  onStartHype(hypeLabel.trim() || 'Hype Blitz!', sec);
                  onClose();
                }}
                className="min-h-[36px] flex-1 rounded-xl border border-amber-400/35 bg-amber-500/15 text-xs font-extrabold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
              >
                {sec}s
              </button>
            ))}
            {hypeActive && (
              <button
                type="button"
                onClick={onClearHype}
                className="min-h-[36px] rounded-xl border border-white/15 px-3 text-xs font-bold text-white/75 cursor-pointer"
              >
                Stop
              </button>
            )}
          </div>
        </div>

        {/* Viewer Q&A Box Queue */}
        <div className="space-y-2 border-t border-white/10 pt-3.5">
          <div className="flex items-center justify-between">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-white/75">
              <HelpCircle size={13} className="text-sky-300" />
              <span>Viewer Q&amp;A Queue ({questions.length})</span>
            </p>
            {pinnedQuestion && (
              <button
                type="button"
                onClick={() => onPinQuestion(null)}
                className="text-[11px] font-bold text-rose-300 hover:underline cursor-pointer"
              >
                Unpin Card
              </button>
            )}
          </div>
          {questions.length === 0 ? (
            <p className="rounded-xl bg-white/[0.03] px-3 py-4 text-center text-[11px] text-white/55">
              Viewer questions appear here so you can pin them right on stage!
            </p>
          ) : (
            <div className="space-y-2 max-h-40 overflow-y-auto no-scrollbar">
              {questions.map((q) => {
                const isPinned = pinnedQuestion?.id === q.id;
                return (
                  <div
                    key={q.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${
                      isPinned
                        ? 'border-sky-400/50 bg-sky-500/15'
                        : 'border-white/10 bg-white/[0.03]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-bold text-sky-300">@{q.username}</p>
                      <p className="text-xs text-white leading-snug">{q.text}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPinQuestion(isPinned ? null : q)}
                      className={`shrink-0 min-h-[30px] rounded-full px-3 text-[10px] font-extrabold cursor-pointer ${
                        isPinned
                          ? 'bg-sky-400 text-[#0B0B12]'
                          : 'bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      {isPinned ? 'Pinned' : 'Show'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface AskQuestionSheetProps {
  open: boolean;
  onClose: () => void;
  onSubmitQuestion: (text: string) => void;
}

export function LiveAskQuestionSheet({
  open,
  onClose,
  onSubmitQuestion,
}: AskQuestionSheetProps) {
  const [text, setText] = useState('');
  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm md:p-6"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          onSubmitQuestion(text.trim());
          setText('');
          onClose();
        }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] rounded-t-3xl md:rounded-3xl border-t md:border border-white/15 bg-[#15151F] p-5 space-y-3.5 pb-safe md:pb-5 text-white shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquarePlus size={16} className="text-sky-400" />
            <h3 className="font-display text-sm font-extrabold">Ask the Host Q&amp;A</h3>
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
          maxLength={140}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type your question for the live host..."
          className="min-h-[44px] w-full rounded-2xl border border-white/15 bg-[#0B0B12] px-4 text-sm text-white placeholder:text-white/45 focus:border-sky-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          className="min-h-[44px] w-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 text-xs font-extrabold text-white disabled:opacity-45 cursor-pointer"
        >
          Send Q&amp;A Question
        </button>
      </form>
    </div>
  );
}

interface LiveGuestsSheetProps {
  open: boolean;
  onClose: () => void;
  guests: LiveGuestParticipant[];
  requests: LiveCoHostRequest[];
  viewers: LiveViewerInfo[];
  onAcceptRequest: (req: LiveCoHostRequest) => void;
  onDeclineRequest: (userId: string) => void;
  onInviteViewer: (viewer: LiveViewerInfo) => void;
  onRemoveGuest: (userId: string) => void;
  onToggleMuteGuest: (userId: string) => void;
}

export function LiveGuestsSheet({
  open,
  onClose,
  guests,
  requests,
  viewers,
  onAcceptRequest,
  onDeclineRequest,
  onInviteViewer,
  onRemoveGuest,
  onToggleMuteGuest,
}: LiveGuestsSheetProps) {
  if (!open) return null;

  const activeIds = new Set(guests.map((g) => g.userId));
  const invitableViewers = viewers.filter(
    (v) => v.role === 'viewer' && !activeIds.has(v.userId)
  );
  const full = guests.length >= MAX_LIVE_GUESTS;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm md:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[75dvh] rounded-t-3xl md:rounded-3xl border-t md:border border-white/15 bg-[#15151F] p-5 space-y-4 overflow-y-auto pb-safe md:pb-5 text-white shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-sm font-extrabold">
              Guest Box ({guests.length}/{MAX_LIVE_GUESTS})
            </h3>
            <p className="text-[10px] text-white/55">
              Invite or accept up to {MAX_LIVE_GUESTS} live video guests
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Active Live Guests */}
        {guests.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-bold text-[#EC4899]">On Stage Now</p>
            {guests.map((g, idx) => (
              <div
                key={g.userId}
                className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="text-[11px] font-black text-white/50 tabular-nums">
                    #{idx + 1}
                  </span>
                  <Avatar src={g.avatarUrl} name={g.displayName} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold">{g.displayName}</p>
                    <p className="truncate text-[10px] text-white/55">@{g.username}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleMuteGuest(g.userId)}
                    aria-label={g.micMuted ? 'Unmute guest' : 'Mute guest'}
                    className={`flex h-8 w-8 items-center justify-center rounded-full cursor-pointer ${
                      g.micMuted ? 'bg-rose-500/25 text-rose-300' : 'bg-white/10 text-white'
                    }`}
                  >
                    {g.micMuted ? <MicOff size={14} /> : <Mic size={14} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveGuest(g.userId)}
                    aria-label={`Remove ${g.displayName}`}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-600/25 text-rose-300 hover:bg-rose-600 hover:text-white cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Join Requests */}
        <div className="space-y-2 border-t border-white/10 pt-3">
          <p className="text-[11px] font-bold text-white/75">
            Join Requests ({requests.length})
          </p>
          {requests.length === 0 ? (
            <p className="py-3 text-center text-[11px] text-white/50">
              When viewers tap &ldquo;Join live&rdquo; or an empty box, they appear here.
            </p>
          ) : (
            <div className="space-y-2">
              {requests.map((req) => (
                <div key={req.userId} className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar src={req.avatarUrl} name={req.displayName} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold">{req.displayName}</p>
                      <p className="truncate text-[11px] text-white/55">@{req.username}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onDeclineRequest(req.userId)}
                      className="min-h-[32px] rounded-full border border-white/15 px-3 text-[11px] font-bold text-white/75 cursor-pointer"
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      disabled={full}
                      onClick={() => onAcceptRequest(req)}
                      className="min-h-[32px] rounded-full bg-brand-gradient px-3 text-[11px] font-bold text-white disabled:opacity-40 cursor-pointer"
                    >
                      Accept
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Invite Watching Viewers */}
        {invitableViewers.length > 0 && (
          <div className="space-y-2 border-t border-white/10 pt-3">
            <p className="text-[11px] font-bold text-white/75">
              Invite Viewers to Box
            </p>
            <div className="space-y-2">
              {invitableViewers.slice(0, 12).map((v) => (
                <div key={v.userId} className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar src={v.avatarUrl} name={v.displayName} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold">{v.displayName}</p>
                      <p className="truncate text-[11px] text-white/55">@{v.username}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={full}
                    onClick={() => onInviteViewer(v)}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-white/12 px-3 text-[11px] font-bold text-white hover:bg-[#EC4899] disabled:opacity-40 cursor-pointer"
                  >
                    <UserPlus size={12} />
                    <span>Invite</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
