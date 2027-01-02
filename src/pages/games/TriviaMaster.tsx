import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { GameLeaderboardModal } from '../../components/GameLeaderboardModal';
import { GradientButton } from '../../components/GradientButton';
import { MobileShell } from '../../components/MobileShell';
import { SendToFriendSheet } from '../../components/SendToFriendSheet';
import { ArcadeHudBar } from '../../components/games/ArcadeHudBar';
import { QuickLiveRoomBar } from '../../components/games/QuickLiveRoomBar';
import {
  generateAiGameQuiz,
  getAiUsedQuestions,
  predictGameOutcomeWithAi,
  recordAiUsedQuestions,
  type AiGamePredictResult,
} from '../../lib/aiEngine';
import {
  playComboSfx,
  playCorrectSfx,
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
import {
  getTieredTriviaForDifficulty,
  getTournamentDifficultyMeta,
  TOURNAMENT_DIFFICULTIES,
  type TournamentDifficulty,
} from '../../lib/tournamentDifficulty';
import { isSupabaseConfigured } from '../../lib/supabase';
import { TRIVIA_LIST } from '../../lib/triviaList';

const TOPIC_OPTIONS = [
  'Mixed',
  'Kenya & East Africa',
  'Science & Tech',
  'Sport & Football',
  'Geography & World',
  'Movies & Music',
] as const;

type TopicOption = (typeof TOPIC_OPTIONS)[number];

interface ActiveTriviaQuestion {
  id: string;
  question: string;
  options: string[];
  answer: string;
  tag?: string;
  isAi?: boolean;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildFallbackQuestions(
  diff: TournamentDifficulty,
  excludeSet: Set<string>,
  targetCount: number
): ActiveTriviaQuestion[] {
  const tiered = getTieredTriviaForDifficulty(diff).map((q) => ({
    id: q.id,
    question: q.question,
    options: shuffle(q.options),
    answer: q.answer,
    tag: q.tag,
    isAi: false,
  }));

  const legacyDiff =
    diff === 'amateur' ? 'easy' : diff === 'pro' || diff === 'legend' ? 'medium' : 'hard';
  const legacy = TRIVIA_LIST.filter((q) => q.difficulty === legacyDiff).map((q) => ({
    id: `legacy-${q.id}`,
    question: q.question,
    options: shuffle(q.options),
    answer: q.answer,
    tag: 'Trivia',
    isAi: false,
  }));

  const all = [...tiered, ...legacy];
  const filteredPool = all.filter(
    (q) => !excludeSet.has(q.question.toLowerCase().replace(/\s+/g, ' ').trim())
  );
  const basePool = filteredPool.length >= targetCount ? filteredPool : all;
  return selectFreshDeck('trivia', basePool, Math.min(targetCount, basePool.length), (q) => ({
    question: q.question,
    answer: q.answer,
  }));
}

export function TriviaMaster() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const paramGameId = searchParams.get('gameId') ?? '';

  const [selectedDifficulty, setSelectedDifficulty] = useState<TournamentDifficulty | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<TopicOption>('Mixed');
  const [useAiFresh, setUseAiFresh] = useState<boolean>(isSupabaseConfigured);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [quizNotice, setQuizNotice] = useState<string>('');
  const [questions, setQuestions] = useState<ActiveTriviaQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [peakStreak, setPeakStreak] = useState(0);
  const [bestScore, setBestScore] = useState(() => getGamePersonalBest('trivia').bestScore);
  const [freshPercent, setFreshPercent] = useState(100);
  const [correctCount, setCorrectCount] = useState(0);
  const [totalTimeSec, setTotalTimeSec] = useState(0);
  const questionStartRef = useRef<number>(Date.now());
  const [finished, setFinished] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [topPlayersOpen, setTopPlayersOpen] = useState(false);
  const [aiPrediction, setAiPrediction] = useState<AiGamePredictResult | null>(null);
  const [aiPredictLoading, setAiPredictLoading] = useState(false);

  const selectedMeta = useMemo(
    () => (selectedDifficulty ? getTournamentDifficultyMeta(selectedDifficulty) : null),
    [selectedDifficulty]
  );

  const aiGeneratedCount = useMemo(
    () => questions.filter((q) => q.isAi).length,
    [questions]
  );

  const handleStartLevel = async (diff: TournamentDifficulty) => {
    unlockDuelAudio();
    startGameFreshnessSession('trivia');
    const targetCount = 10;
    setSelectedDifficulty(diff);
    setLoadingQuiz(true);
    setQuizNotice('');
    setAiPrediction(null);
    setIndex(0);
    setSelectedOption(null);
    setScore(0);
    setStreak(0);
    setPeakStreak(0);
    setCorrectCount(0);
    setTotalTimeSec(0);
    setFinished(false);
    setFreshPercent(
      getGameFreshnessStats('trivia', getTieredTriviaForDifficulty(diff).length + TRIVIA_LIST.length)
        .freshPercent
    );

    const usedList = getAiUsedQuestions();
    const excludeSet = new Set(usedList.map((s) => s.toLowerCase().replace(/\s+/g, ' ').trim()));

    let nextDeck: ActiveTriviaQuestion[] = [];

    if (useAiFresh && isSupabaseConfigured) {
      try {
        const res = await generateAiGameQuiz({
          level: diff,
          category: 'trivia',
          topic: selectedTopic,
          count: targetCount,
          excludeQuestions: usedList,
        });
        nextDeck = res.questions.map((q) => ({
          id: q.id,
          question: q.question,
          options: shuffle(q.options),
          answer: q.answer,
          tag: q.tag ?? selectedTopic,
          isAi: true,
        }));
      } catch {
        setQuizNotice('Using curated level bank right now (AI temporarily unavailable).');
      }
    }

    if (nextDeck.length < targetCount) {
      const seenNorms = new Set(
        nextDeck.map((q) => q.question.toLowerCase().replace(/\s+/g, ' ').trim())
      );
      const fallback = buildFallbackQuestions(
        diff,
        new Set([...excludeSet, ...seenNorms]),
        targetCount - nextDeck.length
      );
      nextDeck = [...nextDeck, ...fallback].slice(0, targetCount);
    }

    setQuestions(nextDeck);
    questionStartRef.current = Date.now();
    setLoadingQuiz(false);
  };

  const current = questions[index] ?? null;

  const handleSelectOption = (opt: string) => {
    if (selectedOption !== null || !current || !selectedDifficulty) return;
    unlockDuelAudio();
    setSelectedOption(opt);
    const elapsedSec = Math.max(0.4, (Date.now() - questionStartRef.current) / 1000);
    setTotalTimeSec((t) => t + elapsedSec);
    recordAiUsedQuestions([current.question]);
    recordGameUsedItem('trivia', current.question, current.answer);
    setFreshPercent(
      getGameFreshnessStats(
        'trivia',
        getTieredTriviaForDifficulty(selectedDifficulty).length + TRIVIA_LIST.length
      ).freshPercent
    );

    const isCorrect = opt === current.answer;
    if (isCorrect) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setPeakStreak((p) => Math.max(p, nextStreak));
      const meta = getTournamentDifficultyMeta(selectedDifficulty);
      const points = Math.round(10 * meta.pointsMultiplier * getStreakMultiplier(nextStreak));
      setScore((s) => s + points);
      setCorrectCount((c) => c + 1);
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

  const fetchFinishPrediction = async (
    finalScore: number,
    finalCorrect: number,
    finalTimeSec: number
  ) => {
    if (!selectedDifficulty || !isSupabaseConfigured || questions.length === 0) return;
    setAiPredictLoading(true);
    try {
      const res = await predictGameOutcomeWithAi({
        mode: 'solo',
        level: selectedDifficulty,
        currentRound: 1,
        totalRounds: 1,
        topicSummary: selectedTopic,
        players: [
          {
            name: 'You',
            totalPoints: finalScore,
            roundScores: [finalScore],
            correct: finalCorrect,
            totalQuestions: questions.length,
            avgResponseSec: Number((finalTimeSec / Math.max(1, questions.length)).toFixed(1)),
          },
        ],
      });
      setAiPrediction(res);
    } catch {
      // silent fallback on prediction
    } finally {
      setAiPredictLoading(false);
    }
  };

  const handleNext = () => {
    if (index + 1 >= questions.length) {
      setFinished(true);
      const saved = saveGamePersonalBest('trivia', score, peakStreak);
      setBestScore(saved.best.bestScore);
      playVictorySfx();
      confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
      void fetchFinishPrediction(score, correctCount, totalTimeSec);
    } else {
      setSelectedOption(null);
      setIndex((i) => i + 1);
      questionStartRef.current = Date.now();
    }
  };

  const selectRef = useRef(handleSelectOption);
  selectRef.current = handleSelectOption;
  const nextRef = useRef(handleNext);
  nextRef.current = handleNext;

  useEffect(() => {
    if (!current || finished || loadingQuiz || !selectedDifficulty) return;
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
      if (selectedOption === null && ['1', '2', '3', '4'].includes(e.key)) {
        const opt = current.options[Number(e.key) - 1];
        if (opt !== undefined) {
          e.preventDefault();
          selectRef.current(opt);
        }
      } else if (selectedOption !== null && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        nextRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, finished, loadingQuiz, selectedDifficulty, selectedOption]);

  const handleResetLevel = () => {
    setSelectedDifficulty(null);
    setQuestions([]);
    setQuizNotice('');
    setAiPrediction(null);
    setIndex(0);
    setSelectedOption(null);
    setScore(0);
    setCorrectCount(0);
    setTotalTimeSec(0);
    setFinished(false);
  };

  const recommendedMeta = aiPrediction?.levelRecommendation
    ? getTournamentDifficultyMeta(aiPrediction.levelRecommendation)
    : null;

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
          <h1 className="font-display text-base font-bold truncate">Trivia Master 🧠</h1>
          <button
            type="button"
            onClick={() => setTopPlayersOpen(true)}
            disabled={!paramGameId}
            aria-label="Top players"
            className="flex h-11 items-center gap-1 rounded-full px-3 text-xs font-semibold text-[#F59E0B] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer disabled:opacity-40"
          >
            <Trophy size={15} />
            <span>Top players</span>
          </button>
        </header>

        <main className="flex flex-1 flex-col justify-between px-4 sm:px-5 py-5 space-y-4">
          <QuickLiveRoomBar
            gameId="trivia"
            gameTitle="Trivia Master"
            gameRoute="/games/trivia-master"
            myScore={score}
            myStreak={streak}
            isFinished={finished}
            onRematch={handleResetLevel}
            compact
          />
          {selectedDifficulty === null ? (
            <div className="my-auto space-y-4">
              <div className="text-center space-y-1.5">
                <h2 className="font-display text-xl font-extrabold">Choose Your Level</h2>
                <p className="text-xs text-[#76768C] dark:text-[#9898B0]">
                  5 tiers matched to your skill — from Amateur to Elite Championship.
                </p>
              </div>

              {/* AI Zero-Repeat Fresh Quiz Toggle */}
              <button
                type="button"
                onClick={() => setUseAiFresh((v) => !v)}
                className={`flex min-h-[52px] w-full items-center justify-between rounded-2xl border px-4 py-2.5 text-left transition-all cursor-pointer ${
                  useAiFresh
                    ? 'border-violet-500/45 bg-violet-500/12'
                    : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Sparkles
                    size={17}
                    className={useAiFresh ? 'text-violet-500 shrink-0' : 'text-[#76768C] shrink-0'}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#111118] dark:text-white">
                      AI Fresh Quiz (Zero Repeat)
                    </p>
                    <p className="text-[11px] text-[#76768C] dark:text-[#9898B0] truncate">
                      Generates brand-new level-matched questions every game
                    </p>
                  </div>
                </div>
                <span
                  className={`ml-2 shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                    useAiFresh
                      ? 'bg-violet-500 text-white'
                      : 'bg-black/8 dark:bg-white/10 text-[#76768C]'
                  }`}
                >
                  {useAiFresh ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Topic Selector */}
              <div className="space-y-1.5">
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#76768C] dark:text-[#9898B0]">
                  Topic Focus
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {TOPIC_OPTIONS.map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => setSelectedTopic(topic)}
                      className={`min-h-[34px] rounded-xl border px-3 text-[11px] font-bold transition-colors cursor-pointer ${
                        selectedTopic === topic
                          ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-200'
                          : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] text-[#525266] dark:text-[#B4B4C7]'
                      }`}
                    >
                      {topic}
                    </button>
                  ))}
                </div>
              </div>

              {/* 5 Difficulty Levels */}
              <div className="space-y-2.5">
                {TOURNAMENT_DIFFICULTIES.map((tier) => (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => void handleStartLevel(tier.id)}
                    className={`flex min-h-[60px] w-full items-center justify-between rounded-2xl border px-4 py-2.5 text-left transition-transform active:scale-[0.99] cursor-pointer bg-white dark:bg-[#15151F] border-black/10 dark:border-white/10 hover:border-violet-500/35`}
                  >
                    <div className="min-w-0 pr-3">
                      <p className={`font-display text-sm font-extrabold ${tier.accentClass}`}>
                        {tier.emoji} {tier.label}{' '}
                        <span className="ml-1 text-[10.5px] font-bold opacity-80">
                          · {Math.round(10 * tier.pointsMultiplier)} pts/Q
                        </span>
                      </p>
                      <p className="text-[11px] text-[#76768C] dark:text-[#9898B0] truncate">
                        {tier.tagline}
                      </p>
                    </div>
                    <ArrowRight size={17} className={`${tier.accentClass} shrink-0`} />
                  </button>
                ))}
              </div>
            </div>
          ) : loadingQuiz ? (
            <div className="my-auto rounded-3xl border border-black/8 dark:border-white/12 bg-white dark:bg-[#15151F] p-8 text-center shadow-lg space-y-3">
              <Loader2 size={28} className="mx-auto animate-spin text-violet-500" />
              <p className="font-display text-base font-extrabold">
                Preparing {selectedMeta?.label} {selectedTopic !== 'Mixed' ? selectedTopic : ''}{' '}
                Quiz…
              </p>
              <p className="text-xs text-[#76768C] dark:text-[#9898B0]">
                {useAiFresh
                  ? 'Filtering out past questions so every prompt is brand new.'
                  : 'Shuffling fresh level-matched questions for your session.'}
              </p>
            </div>
          ) : finished ? (
            <div className="my-auto rounded-3xl border border-black/8 dark:border-white/12 bg-white dark:bg-[#15151F] p-6 text-center shadow-xl space-y-4">
              <p className="text-xs font-bold uppercase tracking-widest text-[#EC4899]">
                {selectedMeta?.emoji} {selectedMeta?.label} Complete 🎉
              </p>
              <p className="font-display text-5xl font-extrabold tabular-nums">{score} pts</p>
              <p className="text-xs font-semibold text-[#76768C] dark:text-[#9898B0] tabular-nums">
                {correctCount} / {questions.length} correct (
                {Math.round((correctCount / Math.max(1, questions.length)) * 100)}% accuracy) ·{' '}
                {selectedTopic}
              </p>

              {/* AI Prediction & Next-Level Coaching Card */}
              {(aiPredictLoading || aiPrediction) && (
                <div className="rounded-2xl border border-violet-500/25 bg-violet-500/8 p-3.5 text-left space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-violet-700 dark:text-violet-300">
                    <Sparkles size={14} />
                    <span>AI Next-Level Insight</span>
                  </div>
                  {aiPredictLoading ? (
                    <p className="text-[11px] text-[#76768C] dark:text-[#B4B4C7] flex items-center gap-1.5">
                      <Loader2 size={12} className="animate-spin" />
                      <span>Analyzing your speed &amp; accuracy…</span>
                    </p>
                  ) : aiPrediction ? (
                    <>
                      {aiPrediction.predictedScoreRange && (
                        <p className="text-[11px] font-bold text-[#111118] dark:text-white">
                          Projected Next Score:{' '}
                          <span className="text-violet-600 dark:text-violet-300">
                            {aiPrediction.predictedScoreRange}
                          </span>
                        </p>
                      )}
                      {aiPrediction.momentumNote && (
                        <p className="text-[11px] text-[#525266] dark:text-[#C8C8DA] leading-snug">
                          {aiPrediction.momentumNote}
                        </p>
                      )}
                      {aiPrediction.tacticalTip && (
                        <p className="text-[11px] text-[#525266] dark:text-[#C8C8DA] leading-snug">
                          <span className="font-bold text-[#111118] dark:text-white">Tip: </span>
                          {aiPrediction.tacticalTip}
                        </p>
                      )}
                      {recommendedMeta && recommendedMeta.id !== selectedDifficulty && (
                        <button
                          type="button"
                          onClick={() => void handleStartLevel(recommendedMeta.id)}
                          className="mt-1 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 text-[11px] font-extrabold text-white cursor-pointer hover:brightness-110"
                        >
                          <span>
                            Jump to {recommendedMeta.emoji} {recommendedMeta.label}
                          </span>
                          <ArrowRight size={13} />
                        </button>
                      )}
                    </>
                  ) : null}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <GradientButton variant="secondary" onClick={handleResetLevel}>
                  <span className="inline-flex items-center gap-1.5">
                    <RotateCcw size={15} />
                    <span>Change level</span>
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
          ) : current ? (
            <>
              <div className="space-y-2">
                <ArcadeHudBar
                  roundLabel={`${selectedMeta?.label ?? 'Trivia'} · ${index + 1}/${questions.length}`}
                  score={score}
                  streak={streak}
                  bestScore={bestScore}
                  freshPercent={freshPercent}
                  compact
                />
                {aiGeneratedCount > 0 && current.isAi && (
                  <div className="flex items-center gap-1 text-[10px] font-bold text-violet-600 dark:text-violet-300">
                    <Sparkles size={10} />
                    <span>Fresh AI question</span>
                  </div>
                )}
                {quizNotice && (
                  <p className="rounded-xl bg-amber-500/10 px-3 py-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                    {quizNotice}
                  </p>
                )}
              </div>

              <div className="my-auto rounded-3xl border border-black/8 dark:border-white/12 bg-white dark:bg-[#15151F] p-5 sm:p-6 text-center shadow-lg space-y-4">
                {current.tag && (
                  <span className="inline-block rounded-full bg-black/5 dark:bg-white/8 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#76768C] dark:text-[#9898B0]">
                    {current.tag}
                  </span>
                )}
                <h2 className="font-display text-lg font-bold leading-relaxed">
                  {current.question}
                </h2>

                <div className="space-y-2.5">
                  {current.options.map((opt, optIdx) => {
                    const isSelected = selectedOption === opt;
                    const isCorrect = opt === current.answer;
                    let btnStyle =
                      'border-black/10 dark:border-white/12 bg-white dark:bg-[#0B0B12]';

                    if (selectedOption !== null) {
                      if (isCorrect) {
                        btnStyle =
                          'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold';
                      } else if (isSelected) {
                        btnStyle =
                          'border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-400 font-bold';
                      }
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={selectedOption !== null}
                        onClick={() => handleSelectOption(opt)}
                        className={`flex min-h-[50px] w-full items-center justify-between gap-2 rounded-2xl border px-4 py-2 text-left text-sm font-semibold transition-all cursor-pointer ${btnStyle}`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="hidden sm:inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-black/10 dark:border-white/15 text-[10px] font-bold text-[#76768C] dark:text-[#9898B0] tabular-nums">
                            {optIdx + 1}
                          </span>
                          <span className="leading-snug">{opt}</span>
                        </span>
                        {selectedOption !== null && isCorrect && (
                          <CheckCircle2 size={18} className="text-emerald-500 shrink-0 ml-2" />
                        )}
                        {selectedOption !== null && isSelected && !isCorrect && (
                          <XCircle size={18} className="text-rose-500 shrink-0 ml-2" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedOption !== null && (
                <GradientButton onClick={handleNext}>
                  <span className="inline-flex items-center gap-1.5">
                    <span>{index + 1 >= questions.length ? 'See results' : 'Next question'}</span>
                    <ArrowRight size={15} />
                  </span>
                </GradientButton>
              )}
            </>
          ) : null}
        </main>
      </div>

      <AnimatePresence>
        {sendOpen && (
          <SendToFriendSheet
            title="Share your score"
            messageText={`I scored ${score} pts (${correctCount}/${questions.length}) on Trivia Master — ${selectedMeta?.label ?? ''} (${selectedTopic})! Can you beat my score? 🧠🔥`}
            onClose={() => setSendOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {topPlayersOpen && paramGameId && (
          <GameLeaderboardModal
            gameId={paramGameId}
            gameName="Trivia Master"
            onClose={() => setTopPlayersOpen(false)}
          />
        )}
      </AnimatePresence>
    </MobileShell>
  );
}

