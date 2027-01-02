import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Timer,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Avatar } from '../../components/Avatar';
import { GameLeaderboardModal } from '../../components/GameLeaderboardModal';
import { GradientButton } from '../../components/GradientButton';
import { MobileShell } from '../../components/MobileShell';
import { SendToFriendSheet } from '../../components/SendToFriendSheet';
import { ArcadeHudBar } from '../../components/games/ArcadeHudBar';
import { QuickLiveRoomBar } from '../../components/games/QuickLiveRoomBar';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import {
  buildShengDistractors,
  csvEntriesToGamePrompts,
  loadCsvShengEntries,
  type ShengEntry,
} from '../../lib/csvSheng';
import {
  generateAiGameQuiz,
  getAiUsedQuestions,
  recordAiUsedQuestions,
} from '../../lib/aiEngine';
import {
  playComboSfx,
  playCorrectSfx,
  playTickSfx,
  playVictorySfx,
  playWrongSfx,
  unlockDuelAudio,
} from '../../lib/duelAudio';
import {
  getGameFreshnessStats,
  getGamePersonalBest,
  getStreakMultiplier,
  recordGameUsedItem,
  saveGamePersonalBest,
  selectFreshDeck,
  startGameFreshnessSession,
} from '../../lib/gameFreshness';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import type { GameLeaderboardEntry, GamePromptItem } from '../../lib/types';

const QUESTION_COUNT = 5;
const SECONDS_PER_QUESTION = 15;

// Track used Sheng words across rounds in the current browser session so "Play again" brings fresh words
const sessionUsedShengKeys = new Set<string>();

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface ShengRound {
  prompt: GamePromptItem;
  shuffledOptions: string[];
}

function buildRounds(all: GamePromptItem[], csvEntries: ShengEntry[]): ShengRound[] {
  if (all.length === 0) return [];

  startGameFreshnessSession('sheng');
  const chosen = selectFreshDeck(
    'sheng',
    all,
    Math.min(QUESTION_COUNT, all.length),
    (item) => ({ question: item.prompt, answer: item.answer ?? undefined })
  );
  chosen.forEach((item) => {
    sessionUsedShengKeys.add(item.prompt.trim().toLowerCase());
  });

  return chosen.map((p) => {
    if (p.id.startsWith('csv-sheng-') && p.answer && csvEntries.length >= 4) {
      return {
        prompt: p,
        shuffledOptions: buildShengDistractors(
          { no: 0, word: p.prompt, meaning: p.answer },
          csvEntries
        ),
      };
    }
    return {
      prompt: p,
      shuffledOptions: shuffle(Array.isArray(p.options) ? p.options : []),
    };
  });
}

export function ShengQuiz() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const paramGameId = searchParams.get('gameId') ?? '';
  const { user } = useAuth();
  const { showToast } = useToast();

  const [gameId, setGameId] = useState(paramGameId);
  const [gameName, setGameName] = useState('Sheng Quiz');
  const [allPrompts, setAllPrompts] = useState<GamePromptItem[]>([]);
  const [csvEntries, setCsvEntries] = useState<ShengEntry[]>([]);
  const [rounds, setRounds] = useState<ShengRound[]>([]);
  const [roundIdx, setRoundIdx] = useState(0);

  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [timeLeft, setTimeLeft] = useState(SECONDS_PER_QUESTION);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [peakStreak, setPeakStreak] = useState(0);
  const [freshPercent, setFreshPercent] = useState(100);
  const [finished, setFinished] = useState(false);

  const [personalBest, setPersonalBest] = useState(() => getGamePersonalBest('sheng').bestScore);
  const [isNewBest, setIsNewBest] = useState(false);
  const [topPlayers, setTopPlayers] = useState<GameLeaderboardEntry[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const [topPlayersOpen, setTopPlayersOpen] = useState(false);
  const [dictionaryOpen, setDictionaryOpen] = useState(false);
  const [dictQuery, setDictQuery] = useState('');
  const [dictLimit, setDictLimit] = useState(80);
  const [aiFreshLoading, setAiFreshLoading] = useState(false);
  const [aiRoundActive, setAiRoundActive] = useState(false);

  const loadGame = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let resolvedId = paramGameId;
      let resolvedName = 'Sheng Quiz';

      const csvPromise = loadCsvShengEntries();

      let dbPrompts: GamePromptItem[] = [];
      let maxPrev = 0;

      if (user && isSupabaseConfigured) {
        const { data: gamesData } = await supabase.from('games').select('id, name');
        const matched = ((gamesData ?? []) as Array<{ id: string; name: string }>).find(
          (g) =>
            (resolvedId && String(g.id) === resolvedId) ||
            g.name.toLowerCase().includes('sheng')
        );
        if (matched) {
          resolvedId = String(matched.id);
          resolvedName = matched.name;
        }
        setGameId(resolvedId);
        setGameName(resolvedName);

        let promptQuery = supabase
          .from('game_prompts')
          .select('id, game_id, kind, prompt, options, answer')
          .eq('kind', 'sheng');
        if (resolvedId) promptQuery = promptQuery.eq('game_id', resolvedId);

        const [promptResult, scoreResult, csvResult] = await Promise.allSettled([
          promptQuery,
          resolvedId
            ? supabase
                .from('game_scores')
                .select('score')
                .eq('game_id', resolvedId)
                .eq('user_id', user.id)
            : Promise.resolve({ data: [] }),
          csvPromise,
        ]);

        if (promptResult.status === 'fulfilled' && !promptResult.value.error) {
          dbPrompts = (promptResult.value.data ?? []) as GamePromptItem[];
        }
        if (scoreResult.status === 'fulfilled') {
          const rows = (scoreResult.value.data ?? []) as Array<{ score: number }>;
          maxPrev = rows.reduce((max, r) => Math.max(max, Number(r.score ?? 0)), 0);
        }

        const loadedCsv = csvResult.status === 'fulfilled' ? csvResult.value : [];
        setCsvEntries(loadedCsv);

        const mergedByWord = new Map<string, GamePromptItem>();
        for (const item of dbPrompts) {
          const key = item.prompt.trim().toLowerCase();
          if (key && Array.isArray(item.options) && item.options.length >= 2) {
            mergedByWord.set(key, item);
          }
        }
        for (const csvPrompt of csvEntriesToGamePrompts(loadedCsv, resolvedId)) {
          const key = csvPrompt.prompt.trim().toLowerCase();
          if (key && !mergedByWord.has(key)) {
            mergedByWord.set(key, csvPrompt);
          }
        }

        const mergedList = Array.from(mergedByWord.values());
        if (mergedList.length === 0) {
          throw new Error('No Sheng questions found.');
        }

        setAllPrompts(mergedList);
        setRounds(buildRounds(mergedList, loadedCsv));
        setFreshPercent(getGameFreshnessStats('sheng', mergedList.length).freshPercent);
        setPersonalBest((prev) => Math.max(prev, maxPrev));
      } else {
        const loadedCsv = await csvPromise;
        setCsvEntries(loadedCsv);
        const csvPrompts = csvEntriesToGamePrompts(loadedCsv, resolvedId);
        setAllPrompts(csvPrompts);
        setRounds(buildRounds(csvPrompts, loadedCsv));
        setFreshPercent(getGameFreshnessStats('sheng', csvPrompts.length).freshPercent);
      }

      setRoundIdx(0);
      setScore(0);
      setStreak(0);
      setPeakStreak(0);
      setSelectedOption(null);
      setTimedOut(false);
      setTimeLeft(SECONDS_PER_QUESTION);
      setFinished(false);
    } catch {
      setError('Could not load Sheng Quiz right now.');
    } finally {
      setLoading(false);
    }
  }, [paramGameId, user]);

  useEffect(() => {
    loadGame();
  }, [loadGame]);

  const currentRound = rounds[roundIdx] ?? null;
  const revealed = selectedOption !== null || timedOut;

  // 15-second countdown timer per question
  useEffect(() => {
    if (loading || finished || !currentRound || revealed || dictionaryOpen) return;

    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setTimedOut(true);
          setStreak(0);
          playWrongSfx();
          return 0;
        }
        if (prev <= 5) {
          playTickSfx(true);
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [currentRound, dictionaryOpen, finished, loading, revealed]);

  const correctAnswer = useMemo(
    () => String(currentRound?.prompt.answer ?? '').trim(),
    [currentRound]
  );

  const filteredDictionary = useMemo(() => {
    const q = dictQuery.trim().toLowerCase();
    if (!q) return csvEntries;
    return csvEntries.filter(
      (entry) =>
        entry.word.toLowerCase().includes(q) || entry.meaning.toLowerCase().includes(q)
    );
  }, [csvEntries, dictQuery]);

  const handleSelectOption = (opt: string) => {
    if (revealed || !currentRound) return;
    unlockDuelAudio();
    setSelectedOption(opt);
    recordGameUsedItem('sheng', currentRound.prompt.prompt, correctAnswer);
    setFreshPercent(getGameFreshnessStats('sheng', allPrompts.length).freshPercent);

    if (opt.trim().toLowerCase() === correctAnswer.toLowerCase()) {
      const nextStreak = streak + 1;
      const pts = Math.round(20 * getStreakMultiplier(nextStreak));
      setStreak(nextStreak);
      setPeakStreak((p) => Math.max(p, nextStreak));
      setScore((prev) => prev + pts);
      if (nextStreak >= 3) {
        playComboSfx(nextStreak);
      } else {
        playCorrectSfx();
      }
    } else {
      setStreak(0);
      playWrongSfx();
    }
  };

  const finishGame = async (finalScore: number) => {
    setFinished(true);
    const beatBest = finalScore > personalBest && finalScore > 0;
    const saved = saveGamePersonalBest('sheng', finalScore, peakStreak);
    setPersonalBest(Math.max(personalBest, saved.best.bestScore, finalScore));
    setIsNewBest(beatBest);

    playVictorySfx();
    if (beatBest) {
      confetti({
        particleCount: 95,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#7C3AED', '#EC4899', '#F59E0B', '#10B981'],
      });
    }

    if (user && gameId && isSupabaseConfigured) {
      await supabase.from('game_scores').insert({
        game_id: gameId,
        user_id: user.id,
        score: finalScore,
      });

      const { data: lbData } = await supabase.rpc('game_leaderboard', { gid: gameId });
      setTopPlayers((lbData ?? []) as GameLeaderboardEntry[]);
    }
  };

  const handleNext = () => {
    if (roundIdx + 1 >= rounds.length) {
      void finishGame(score);
    } else {
      setRoundIdx((prev) => prev + 1);
      setSelectedOption(null);
      setTimedOut(false);
      setTimeLeft(SECONDS_PER_QUESTION);
    }
  };

  const selectRef = useRef(handleSelectOption);
  selectRef.current = handleSelectOption;
  const nextRef = useRef(handleNext);
  nextRef.current = handleNext;

  useEffect(() => {
    if (!currentRound || finished || loading) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!revealed && ['1', '2', '3', '4'].includes(e.key)) {
        const opt = currentRound.shuffledOptions[Number(e.key) - 1];
        if (opt !== undefined) {
          e.preventDefault();
          selectRef.current(opt);
        }
      } else if (revealed && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        nextRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentRound, finished, loading, revealed]);

  const handlePlayAgain = () => {
    unlockDuelAudio();
    setAiRoundActive(false);
    setRounds(buildRounds(allPrompts, csvEntries));
    setFreshPercent(getGameFreshnessStats('sheng', allPrompts.length).freshPercent);
    setRoundIdx(0);
    setScore(0);
    setStreak(0);
    setPeakStreak(0);
    setSelectedOption(null);
    setTimedOut(false);
    setTimeLeft(SECONDS_PER_QUESTION);
    setFinished(false);
    setIsNewBest(false);
  };

  const handleAiFreshRound = async () => {
    if (!user || !isSupabaseConfigured || aiFreshLoading) return;
    setAiFreshLoading(true);
    try {
      const res = await generateAiGameQuiz({
        level: 'pro',
        category: 'sheng',
        count: QUESTION_COUNT,
        excludeQuestions: [...getAiUsedQuestions(), ...Array.from(sessionUsedShengKeys)],
      });
      if (res.questions.length > 0) {
        const freshRounds: ShengRound[] = res.questions.map((q) => {
          const word = (q.emoji || q.question).trim();
          sessionUsedShengKeys.add(word.toLowerCase());
          return {
            prompt: {
              id: q.id,
              game_id: gameId,
              kind: 'sheng',
              prompt: word,
              options: q.options,
              answer: q.answer,
            },
            shuffledOptions: shuffle(q.options),
          };
        });
        recordAiUsedQuestions(freshRounds.map((r) => `sheng:${r.prompt.prompt}`));
        setAiRoundActive(true);
        setRounds(freshRounds);
        setRoundIdx(0);
        setScore(0);
        setStreak(0);
        setPeakStreak(0);
        setSelectedOption(null);
        setTimedOut(false);
        setTimeLeft(SECONDS_PER_QUESTION);
        setFinished(false);
        setIsNewBest(false);
        showToast('AI Fresh Sheng round ready!', 'success');
      } else {
        showToast('Using a curated Sheng round right now.', 'info');
        handlePlayAgain();
      }
    } catch {
      showToast('Using a curated Sheng round right now.', 'info');
      handlePlayAgain();
    } finally {
      setAiFreshLoading(false);
    }
  };

  const timePercent = Math.max(0, Math.min(100, (timeLeft / SECONDS_PER_QUESTION) * 100));

  return (
    <MobileShell>
      <div className="flex flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-black/6 dark:border-white/8 bg-[#F6F6FA]/92 dark:bg-[#0B0B12]/92 px-4 backdrop-blur-md">
          <button
            type="button"
            onClick={() => navigate('/challenges?tab=games')}
            aria-label="Back to games"
            className="flex h-11 w-11 -ml-2 items-center justify-center rounded-full text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="font-display text-base font-bold truncate">{gameName}</h1>
          <button
            type="button"
            onClick={() => setTopPlayersOpen(true)}
            disabled={!gameId}
            className="flex h-11 items-center gap-1 rounded-full px-3 text-xs font-semibold text-[#F59E0B] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer disabled:opacity-40"
          >
            <Trophy size={15} />
            <span>Top players</span>
          </button>
        </header>

        <main className="flex flex-1 flex-col px-5 py-5 space-y-4">
          <QuickLiveRoomBar
            gameId="sheng"
            gameTitle="Sheng Quiz"
            gameRoute="/games/sheng-quiz"
            myScore={score}
            myStreak={streak}
            isFinished={finished}
            onRematch={handlePlayAgain}
            compact
          />
          {!loading && !error && csvEntries.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/8 dark:border-white/10 bg-white/80 dark:bg-[#15151F]/80 px-3.5 py-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#11111A] dark:text-white truncate">
                  {aiRoundActive ? 'AI Fresh Zero-Repeat Set' : `${allPrompts.length.toLocaleString()} Sheng words pool`}
                </p>
                <p className="text-[11px] text-[#76768C] dark:text-[#9898B0]">
                  Fresh words every round
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {user && isSupabaseConfigured && (
                  <button
                    type="button"
                    disabled={aiFreshLoading}
                    onClick={() => void handleAiFreshRound()}
                    className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-violet-500/12 px-3 text-xs font-bold text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 cursor-pointer disabled:opacity-60"
                  >
                    {aiFreshLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                    <span>AI Fresh</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDictLimit(80);
                    setDictionaryOpen(true);
                  }}
                  className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#7C3AED]/10 dark:bg-[#7C3AED]/20 px-3 text-xs font-bold text-[#7C3AED] dark:text-[#C4B5FD] hover:bg-[#7C3AED]/15 cursor-pointer"
                >
                  <BookOpen size={14} />
                  <span>Dictionary</span>
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="space-y-3 animate-pulse pt-6">
              <div className="h-32 rounded-3xl bg-black/8 dark:bg-white/10" />
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-14 rounded-2xl bg-black/8 dark:bg-white/10" />
              ))}
            </div>
          ) : error ? (
            <div className="my-auto rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center space-y-3">
              <p className="text-sm text-rose-500 dark:text-rose-200">{error}</p>
              <GradientButton variant="secondary" fullWidth={false} onClick={loadGame}>
                Try again
              </GradientButton>
            </div>
          ) : rounds.length === 0 ? (
            <div className="my-auto rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-8 text-center">
              <p className="font-display text-base font-bold">No Sheng questions found yet</p>
            </div>
          ) : finished ? (
            <div className="space-y-5">
              <div className="rounded-3xl border border-black/8 dark:border-white/12 bg-white dark:bg-[#15151F] p-6 text-center space-y-3">
                <p className="text-xs font-bold uppercase tracking-widest text-[#EC4899]">
                  {isNewBest ? 'New Personal Best 🎉' : 'Quiz Complete'}
                </p>
                <p className="font-display text-5xl font-extrabold tabular-nums">{score}</p>
                <p className="text-xs text-[#76768C] dark:text-[#9898B0] tabular-nums">
                  Personal best: {personalBest} pts
                </p>

                <div className="grid grid-cols-2 gap-2.5 pt-3">
                  <GradientButton variant="secondary" onClick={handlePlayAgain}>
                    <span className="inline-flex items-center gap-1.5">
                      <RotateCcw size={15} />
                      <span>Play again</span>
                    </span>
                  </GradientButton>
                  <GradientButton onClick={() => setSendOpen(true)}>
                    <span className="inline-flex items-center gap-1.5">
                      <Send size={15} />
                      <span>Share score</span>
                    </span>
                  </GradientButton>
                </div>
              </div>

              {topPlayers.length > 0 && (
                <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4 space-y-3">
                  <h2 className="font-display text-sm font-bold flex items-center gap-1.5">
                    <Trophy size={15} className="text-[#F59E0B]" />
                    <span>Top players</span>
                  </h2>
                  <div className="space-y-2">
                    {topPlayers.slice(0, 10).map((entry) => (
                      <div
                        key={`${entry.user_id}-${entry.pos}`}
                        className="flex items-center gap-3 text-sm"
                      >
                        <span className="w-6 font-bold text-[#F59E0B] tabular-nums">
                          #{entry.pos}
                        </span>
                        <Avatar
                          src={entry.avatar_url}
                          name={entry.display_name || entry.username}
                          size="sm"
                        />
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {entry.display_name || entry.username}
                        </span>
                        <span className="font-bold tabular-nums">{entry.best_score}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : currentRound ? (
            <div className="flex flex-1 flex-col justify-between space-y-5">
              {/* Top Stats + 15s Countdown Bar */}
              <div className="space-y-2">
                <ArcadeHudBar
                  roundLabel={`Q ${roundIdx + 1} / ${rounds.length}`}
                  score={score}
                  streak={streak}
                  bestScore={personalBest}
                  freshPercent={freshPercent}
                  compact
                />
                <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                  <span className="text-[#76768C] dark:text-[#9898B0]">Time left</span>
                  <span className={`inline-flex items-center gap-1 ${timeLeft <= 4 ? 'text-rose-500 animate-pulse' : 'text-[#EC4899]'}`}>
                    <Timer size={14} />
                    <span>{timeLeft}s</span>
                  </span>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      timeLeft <= 4 ? 'bg-rose-500' : 'bg-brand-gradient'
                    }`}
                    style={{ width: `${timePercent}%` }}
                  />
                </div>
              </div>

              <div className="rounded-3xl border border-black/8 dark:border-white/12 bg-white dark:bg-[#15151F] p-6 text-center">
                <p className="text-xs font-semibold text-[#76768C] dark:text-[#9898B0] mb-1">
                  What does
                </p>
                <h2 className="font-display text-2xl font-extrabold text-brand-gradient">
                  &ldquo;{currentRound.prompt.prompt}&rdquo;
                </h2>
                <p className="text-xs font-semibold text-[#76768C] dark:text-[#9898B0] mt-1">
                  mean?
                </p>
              </div>

              <div className="space-y-2.5">
                {currentRound.shuffledOptions.map((opt, optIdx) => {
                  const isCorrect = opt.trim().toLowerCase() === correctAnswer.toLowerCase();
                  const isChosen = selectedOption === opt;

                  let styleClass =
                    'border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] hover:border-[#EC4899]/50';
                  if (revealed) {
                    if (isCorrect) {
                      styleClass =
                        'border-emerald-500 bg-emerald-500/15 text-emerald-500 font-bold';
                    } else if (isChosen) {
                      styleClass = 'border-rose-500 bg-rose-500/15 text-rose-500 font-bold';
                    } else {
                      styleClass =
                        'border-black/6 dark:border-white/6 bg-white/50 dark:bg-[#15151F]/50 opacity-50';
                    }
                  }

                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={revealed}
                      onClick={() => handleSelectOption(opt)}
                      className={`flex min-h-[54px] w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left text-sm transition-all cursor-pointer ${styleClass}`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="hidden sm:inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-black/10 dark:border-white/15 text-[10px] font-bold text-[#76768C] dark:text-[#9898B0] tabular-nums">
                          {optIdx + 1}
                        </span>
                        <span className="font-medium">{opt}</span>
                      </span>
                      {revealed && isCorrect && <CheckCircle2 size={18} className="shrink-0" />}
                      {revealed && isChosen && !isCorrect && (
                        <XCircle size={18} className="shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {revealed && (
                <div className="space-y-2">
                  {timedOut && !selectedOption && (
                    <p className="text-center text-xs font-semibold text-rose-500">
                      Time&apos;s up! The answer was &ldquo;{correctAnswer}&rdquo;.
                    </p>
                  )}
                  <GradientButton onClick={handleNext}>
                    <span className="inline-flex items-center gap-1.5">
                      <span>{roundIdx + 1 >= rounds.length ? 'See results' : 'Next question'}</span>
                      <ArrowRight size={16} />
                    </span>
                  </GradientButton>
                </div>
              )}
            </div>
          ) : null}
        </main>
      </div>

      <AnimatePresence>
        {dictionaryOpen && (
          <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDictionaryOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ y: '100%', opacity: 0.5 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '100%', opacity: 0 }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              className="relative z-10 flex max-h-[85vh] w-full max-w-[430px] flex-col rounded-t-3xl sm:rounded-3xl border border-black/10 dark:border-white/12 bg-[#F6F6FA] dark:bg-[#13131D] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-black/8 dark:border-white/10 px-5 py-4">
                <div>
                  <h2 className="font-display text-base font-bold flex items-center gap-2">
                    <BookOpen size={16} className="text-[#7C3AED]" />
                    <span>Sheng Dictionary</span>
                  </h2>
                  <p className="text-xs text-[#76768C] dark:text-[#9898B0]">
                    {filteredDictionary.length.toLocaleString()} of{' '}
                    {csvEntries.length.toLocaleString()} words
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDictionaryOpen(false)}
                  aria-label="Close Sheng Dictionary"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="px-4 pt-3 pb-2">
                <div className="relative flex items-center">
                  <Search
                    size={16}
                    className="pointer-events-none absolute left-3.5 text-[#76768C] dark:text-[#9898B0]"
                  />
                  <input
                    type="text"
                    value={dictQuery}
                    onChange={(e) => {
                      setDictQuery(e.target.value);
                      setDictLimit(120);
                    }}
                    placeholder="Search Sheng word or English meaning..."
                    className="min-h-[44px] w-full rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#1A1A27] pl-10 pr-10 text-sm outline-none focus:border-[#7C3AED]"
                  />
                  {dictQuery && (
                    <button
                      type="button"
                      onClick={() => setDictQuery('')}
                      aria-label="Clear search"
                      className="absolute right-1 flex h-9 w-9 items-center justify-center rounded-full text-[#76768C] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-4 pb-6 pt-2 space-y-2">
                {filteredDictionary.length === 0 ? (
                  <p className="py-10 text-center text-sm text-[#76768C] dark:text-[#9898B0]">
                    No matching Sheng words found.
                  </p>
                ) : (
                  <>
                    {filteredDictionary.slice(0, dictLimit).map((entry) => (
                      <div
                        key={entry.no}
                        className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#191926] px-4 py-3"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-display text-sm font-bold text-[#7C3AED] dark:text-[#C4B5FD]">
                            {entry.word}
                          </span>
                          <span className="text-[11px] font-medium text-[#76768C] dark:text-[#9898B0] tabular-nums">
                            #{entry.no}
                          </span>
                        </div>
                        <p className="mt-0.5 text-sm text-[#323244] dark:text-[#D4D4E4]">
                          {entry.meaning}
                        </p>
                      </div>
                    ))}
                    {filteredDictionary.length > dictLimit && (
                      <button
                        type="button"
                        onClick={() => setDictLimit((prev) => prev + 120)}
                        className="min-h-[44px] w-full rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#191926] text-xs font-bold text-[#7C3AED] dark:text-[#C4B5FD] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                      >
                        Show more ({filteredDictionary.length - dictLimit} remaining)
                      </button>
                    )}
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {sendOpen && (
          <SendToFriendSheet
            title="Share your Sheng score"
            messageText={`I just scored ${score} pts on ${gameName}! Think you know Sheng better? 👀🔥`}
            onClose={() => setSendOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {topPlayersOpen && gameId && (
          <GameLeaderboardModal
            gameId={gameId}
            gameName={gameName}
            onClose={() => setTopPlayersOpen(false)}
          />
        )}
      </AnimatePresence>
    </MobileShell>
  );
}
