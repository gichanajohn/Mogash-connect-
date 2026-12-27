import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Flag,
  Loader2,
  Send,
  Shield,
  Sparkles,
  WifiOff,
  XCircle,
  Zap,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Avatar } from '../../components/Avatar';
import {
  DuelEntryLobby,
  DuelWaitingRoom,
  DuelWinnerSummary,
} from '../../components/games/DuelLobbyShell';
import { MobileShell } from '../../components/MobileShell';
import { SendToFriendSheet } from '../../components/SendToFriendSheet';
import { useDuelRoom } from '../../hooks/useDuelRoom';
import { useToast } from '../../hooks/useToast';
import {
  playCorrectSfx,
  playLockSfx,
  playTickSfx,
  playVictorySfx,
  playWrongSfx,
} from '../../lib/duelAudio';
import { getAiDuelClues } from '../../lib/aiEngine';
import {
  buildImposterDuelDeck,
  buildLocalImposterClues,
  formatMsAsSeconds,
  IMPOSTER_PACKS,
  shuffleArr,
  type ImposterRoundPayload,
} from '../../lib/duelEngine';

const IMPOSTER_ROUND_DURATION_SEC = 45;
const EXTRA_DECOY_HINTS = [
  'Sunny holiday spot',
  'Loud weekend party',
  'Morning hot drink',
  'Classic city snack',
  'Popular phone app',
  'Big stadium match',
  'Family dinner meal',
  'Late night hangout',
  'Fast street ride',
  'Coastal beach trip',
  'North London red',
  'Twelve yard spot',
  'Screen replay pause',
  'Shocking ending turn',
  'Orange ninja dream',
  'Heavy log-drum beat',
  'Living room console',
  'Savannah proud mane',
  'Quiet nervous rows',
  'Three point star',
];

export function ImposterDuel() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();
  const urlRoomCode = searchParams.get('room');

  const [selectedPack, setSelectedPack] = useState('mixed');
  const [creatingDeck, setCreatingDeck] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rematchBusy, setRematchBusy] = useState(false);
  const [clueDraft, setClueDraft] = useState('');
  const [sendingClue, setSendingClue] = useState(false);
  const [aiClues, setAiClues] = useState<string[]>([]);
  const [aiCluesLoading, setAiCluesLoading] = useState(false);
  const [lockedPick, setLockedPick] = useState<string | null>(null);
  const [decisionOpenManual, setDecisionOpenManual] = useState(false);

  const startedRoundRef = useRef('');
  const victoryPlayedRef = useRef('');
  const lastTickRef = useRef(-1);
  const decisionOpenedAtRef = useRef(0);
  const autoSubmitRef = useRef('');

  const duel = useDuelRoom('imposter', urlRoomCode, (evt) => {
    if (evt.type === 'clue:drop' && evt.userId !== duel.user?.id) {
      playLockSfx();
    }
  });

  const currentRoundData = useMemo<ImposterRoundPayload | null>(() => {
    if (!duel.room) return null;
    const arr = duel.room.payload_json as ImposterRoundPayload[];
    if (!Array.isArray(arr)) return null;
    return arr[Math.max(0, duel.room.current_round - 1)] ?? null;
  }, [duel.room]);

  const amSpy = useMemo(() => {
    if (!currentRoundData) return false;
    return duel.isHost ? currentRoundData.spyRole === 'host' : currentRoundData.spyRole === 'guest';
  }, [currentRoundData, duel.isHost]);

  const myClues = useMemo(() => {
    if (!duel.room || !duel.user) return [] as string[];
    const row = duel.moves.find(
      (m) => m.round_number === duel.room!.current_round && m.user_id === duel.user!.id
    );
    return Array.isArray(row?.clues) ? row.clues : [];
  }, [duel.moves, duel.room, duel.user]);

  const oppClues = useMemo(() => {
    if (!duel.room || !duel.user) return [] as string[];
    const row = duel.moves.find(
      (m) => m.round_number === duel.room!.current_round && m.user_id !== duel.user!.id
    );
    return Array.isArray(row?.clues) ? row.clues : [];
  }, [duel.moves, duel.room, duel.user]);

  const myMoveThisRound = useMemo(() => {
    if (!duel.room || !duel.user) return null;
    return (
      duel.moves.find(
        (m) =>
          m.round_number === duel.room!.current_round &&
          m.user_id === duel.user!.id &&
          Boolean(m.submitted_at)
      ) ?? null
    );
  }, [duel.moves, duel.room, duel.user]);

  const oppMoveThisRound = useMemo(() => {
    if (!duel.room || !duel.user) return null;
    return (
      duel.moves.find(
        (m) =>
          m.round_number === duel.room!.current_round &&
          m.user_id !== duel.user!.id &&
          Boolean(m.submitted_at)
      ) ?? null
    );
  }, [duel.moves, duel.room, duel.user]);

  // Agent gets 4 plausible decoy hints (real decoyHint + 3 other hints) so both players play symmetrically on clues!
  const agentHintOptions = useMemo(() => {
    if (!duel.room || !currentRoundData) return [] as string[];
    const allRounds = (duel.room.payload_json as ImposterRoundPayload[]) ?? [];
    const pool = [
      ...allRounds.map((r) => r.decoyHint).filter((h) => h && h !== currentRoundData.decoyHint),
      ...EXTRA_DECOY_HINTS.filter((h) => h !== currentRoundData.decoyHint),
    ];
    const unique: string[] = [];
    const seen = new Set<string>([currentRoundData.decoyHint.toLowerCase()]);
    for (const h of pool) {
      if (unique.length >= 3) break;
      const key = h.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(h);
    }
    return shuffleArr([currentRoundData.decoyHint, ...unique]);
  }, [currentRoundData, duel.room]);

  // Reset per-round local state when round changes
  useEffect(() => {
    setLockedPick(null);
    setClueDraft('');
    setAiClues([]);
    setDecisionOpenManual(false);
    decisionOpenedAtRef.current = 0;
    lastTickRef.current = -1;
  }, [duel.room?.id, duel.room?.current_round]);

  // Trigger round start automatically once countdown hits 0
  useEffect(() => {
    if (!duel.room || duel.room.status !== 'countdown') return;
    if (duel.countdownSec > 0) {
      if (lastTickRef.current !== duel.countdownSec) {
        lastTickRef.current = duel.countdownSec;
        playTickSfx(duel.countdownSec === 1);
      }
      return;
    }
    const key = `${duel.room.id}:r1`;
    if (startedRoundRef.current !== key) {
      startedRoundRef.current = key;
      void duel.startRound(1, IMPOSTER_ROUND_DURATION_SEC);
    }
  }, [duel]);

  // Decision stage opens as soon as at least 1 clue each OR player taps Skip to Decision OR time <= 18s
  const showDecisionPanel =
    duel.room?.status === 'active' &&
    !myMoveThisRound &&
    (decisionOpenManual || (myClues.length >= 1 && oppClues.length >= 1) || duel.roundSecLeft <= 18);

  useEffect(() => {
    if (showDecisionPanel && decisionOpenedAtRef.current === 0) {
      decisionOpenedAtRef.current = Date.now();
    }
  }, [showDecisionPanel]);

  // Auto-submit timeout if clock runs out
  useEffect(() => {
    if (!duel.room || duel.room.status !== 'active' || myMoveThisRound) return;
    if (duel.roundSecLeft > 0) {
      if (duel.roundSecLeft <= 5 && lastTickRef.current !== duel.roundSecLeft) {
        lastTickRef.current = duel.roundSecLeft;
        playTickSfx(duel.roundSecLeft <= 3);
      }
      return;
    }
    const key = `${duel.room.id}:r${duel.room.current_round}`;
    if (autoSubmitRef.current === key) return;
    autoSubmitRef.current = key;
    void duel.submitMove({
      roundNumber: duel.room.current_round,
      pickedOption: '(Timed out)',
      isCorrect: false,
      responseMs: IMPOSTER_ROUND_DURATION_SEC * 1000,
      maxDurationMs: IMPOSTER_ROUND_DURATION_SEC * 1000,
    });
  }, [duel, myMoveThisRound]);

  // Victory sound + confetti
  useEffect(() => {
    if (!duel.room || duel.room.status !== 'finished') return;
    if (victoryPlayedRef.current === duel.room.id) return;
    victoryPlayedRef.current = duel.room.id;
    if (duel.room.winner_id === duel.user?.id) {
      playVictorySfx();
      confetti({ particleCount: 95, spread: 75, origin: { y: 0.55 } });
    }
  }, [duel.room, duel.user?.id]);

  const handleCreate = async () => {
    setCreatingDeck(true);
    try {
      const deck = await buildImposterDuelDeck(selectedPack, 5);
      const created = await duel.createRoom(selectedPack, 5, deck);
      if (created) {
        setSearchParams({ room: created.code });
        setInviteOpen(true);
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not create duel.', 'error');
    } finally {
      setCreatingDeck(false);
    }
  };

  const handleCopyCode = async () => {
    if (!duel.room) return;
    try {
      await navigator.clipboard.writeText(duel.room.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      showToast('Duel code copied!', 'success');
    } catch {
      showToast(`Code: ${duel.room.code}`, 'info');
    }
  };

  const handleSendClue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!duel.room || !clueDraft.trim() || myClues.length >= 2 || sendingClue) return;
    const singleWord = clueDraft.trim().split(/\s+/).slice(0, 2).join(' ');
    // Gentle guard: don't allow typing the exact secret word verbatim as a clue
    if (
      currentRoundData &&
      !amSpy &&
      singleWord.toLowerCase() === currentRoundData.secretWord.toLowerCase()
    ) {
      showToast("Don't type the exact Secret Word — give a clever hint!", 'info');
      return;
    }
    setSendingClue(true);
    const ok = await duel.submitClue(duel.room.current_round, singleWord);
    if (ok) {
      setClueDraft('');
      setAiClues([]);
      playLockSfx();
    }
    setSendingClue(false);
  };

  const handleSuggestClues = async () => {
    if (!duel.room || !currentRoundData || aiCluesLoading) return;
    setAiCluesLoading(true);
    const role = amSpy ? 'spy' : 'agent';
    const word = amSpy ? currentRoundData.decoyHint : currentRoundData.secretWord;
    const used = [...myClues, ...oppClues];
    try {
      const res = await getAiDuelClues({
        role,
        word,
        category: currentRoundData.category,
        existingClues: used,
      });
      if (Array.isArray(res.clues) && res.clues.length > 0) {
        setAiClues(res.clues);
      } else {
        setAiClues(buildLocalImposterClues(role, word, currentRoundData.category, used));
      }
    } catch {
      const fallback = buildLocalImposterClues(role, word, currentRoundData.category, used);
      setAiClues(fallback);
      showToast('Using quick smart clues while live AI reconnects.', 'info');
    } finally {
      setAiCluesLoading(false);
    }
  };

  const handleQuickDropClue = async (clueText: string) => {
    if (!duel.room || myClues.length >= 2 || sendingClue) return;
    setSendingClue(true);
    const ok = await duel.submitClue(duel.room.current_round, clueText);
    if (ok) {
      setAiClues((prev) => prev.filter((c) => c !== clueText));
      playLockSfx();
    }
    setSendingClue(false);
  };

  const handlePickDecision = async (choice: string) => {
    if (!duel.room || !currentRoundData || myMoveThisRound || lockedPick) return;
    setLockedPick(choice);
    const targetAnswer = amSpy ? currentRoundData.secretWord : currentRoundData.decoyHint;
    const isCorrect = choice === targetAnswer;
    const startRef = decisionOpenedAtRef.current || Date.now() - 2500;
    const elapsedMs = Math.max(250, Math.min(20000, Date.now() - startRef));

    if (isCorrect) playCorrectSfx();
    else playWrongSfx();

    await duel.submitMove({
      roundNumber: duel.room.current_round,
      pickedOption: choice,
      isCorrect,
      responseMs: elapsedMs,
      maxDurationMs: 20000,
    });
  };

  const handleNextRound = useCallback(async () => {
    if (!duel.room) return;
    const nextRound = duel.room.current_round + 1;
    await duel.startRound(nextRound, IMPOSTER_ROUND_DURATION_SEC);
  }, [duel]);

  const handleRematch = async () => {
    if (!duel.room) return;
    setRematchBusy(true);
    try {
      const deck = await buildImposterDuelDeck(duel.room.pack_key || selectedPack, 5);
      const next = await duel.createRoom(duel.room.pack_key || selectedPack, 5, deck);
      if (next) {
        duel.broadcastEvent({
          type: 'rematch:invite',
          rematchCode: next.code,
          rematchRoomId: next.id,
        });
        setSearchParams({ room: next.code });
        setInviteOpen(true);
      }
    } finally {
      setRematchBusy(false);
    }
  };

  const inviteUrl = duel.room
    ? `${window.location.origin}/games/imposter-duel?room=${duel.room.code}`
    : '';
  const oppName = duel.opponentProfile?.display_name ?? 'Friend';

  return (
    <MobileShell>
      <div className="flex flex-1 flex-col min-h-dvh bg-[#f6f6fa] dark:bg-[#0b0b12]">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-black/8 dark:border-white/8 bg-[#f6f6fa]/92 dark:bg-[#0b0b12]/92 px-4 backdrop-blur-md">
          <button
            type="button"
            onClick={() => navigate('/challenges?tab=games')}
            aria-label="Back to games"
            className="flex h-11 w-11 -ml-2 items-center justify-center rounded-full text-[#525266] dark:text-[#b4b4c7] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="font-display text-base font-bold text-[#111118] dark:text-[#f5f5fa] truncate">
            Imposter Word Duel
          </h1>
          <div className="w-11 flex justify-end">
            {duel.room && (duel.room.status === 'active' || duel.room.status === 'reveal') && (
              <button
                type="button"
                aria-label="Forfeit duel"
                onClick={() => void duel.forfeitRoom()}
                className="flex h-11 w-11 items-center justify-center rounded-full text-[#76768c] hover:text-rose-500 cursor-pointer"
              >
                <Flag size={17} />
              </button>
            )}
          </div>
        </header>

        <main className="flex flex-1 flex-col px-4 sm:px-6 py-5 pb-10">
          {!duel.room ? (
            <DuelEntryLobby
              title="Read the Clues. Catch the Spy."
              tagline="A strictly 1v1 live role-swapping bluff duel across Football, Movies, Kenya, Music, Food, Tech, Animals, Brands & more. Drop fast clues and deduce each other before the clock hits zero."
              roundsCount={5}
              packs={IMPOSTER_PACKS}
              selectedPack={selectedPack}
              onSelectPack={setSelectedPack}
              onCreate={() => void handleCreate()}
              onJoin={(code) => void duel.joinRoomByCode(code)}
              loading={duel.loading}
              creatingDeck={creatingDeck}
              error={duel.error}
              schemaMissing={duel.schemaMissing}
              howToPlay={[
                'Roles swap every round — both play Spy and Agent equally.',
                'Drop 1–2 quick clues without giving away your exact card.',
                'Spy guesses the Secret Word; Agent spots the Spy’s Decoy Hint.',
                'Accuracy + millisecond speed decide the winner.',
              ]}
            />
          ) : duel.room.status === 'waiting' || duel.room.status === 'countdown' ? (
            <DuelWaitingRoom
              room={duel.room}
              myProfile={duel.myProfile}
              opponentProfile={duel.opponentProfile}
              myReady={duel.myReady}
              oppReady={duel.oppReady}
              opponentOnline={duel.opponentOnline}
              h2h={duel.h2h}
              onToggleReady={(r) => void duel.setReady(r)}
              onOpenInvite={() => setInviteOpen(true)}
              onCopyCode={() => void handleCopyCode()}
              copied={copied}
              onLeave={() => {
                duel.leaveToLobby();
                setSearchParams({});
              }}
              countdownSec={duel.countdownSec}
              error={duel.error}
            />
          ) : duel.room.status === 'finished' ? (
            <DuelWinnerSummary
              room={duel.room}
              myId={duel.user?.id ?? ''}
              myProfile={duel.myProfile}
              opponentProfile={duel.opponentProfile}
              moves={duel.moves}
              h2h={duel.h2h}
              myTotalPts={duel.myTotalPts}
              oppTotalPts={duel.oppTotalPts}
              myTotalMs={duel.myTotalMs}
              oppTotalMs={duel.oppTotalMs}
              rematchOffer={duel.rematchOffer}
              onRematch={() => void handleRematch()}
              onAcceptRematch={(code) => void duel.joinRoomByCode(code)}
              onShareResult={() => setShareOpen(true)}
              onBackToLobby={() => {
                duel.leaveToLobby();
                setSearchParams({});
              }}
              rematchBusy={rematchBusy}
            />
          ) : currentRoundData ? (
            <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-between gap-4">
              {/* Top Duel HUD */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151f] px-4 py-3 tabular-nums">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#76768c] dark:text-[#b4b4c7]">
                    Round {duel.room.current_round}/{duel.room.total_rounds} ·{' '}
                    {currentRoundData.category}
                  </p>
                  <p className="text-sm font-bold text-[#111118] dark:text-[#f5f5fa]">
                    You {duel.myTotalPts.toLocaleString()} — {duel.oppTotalPts.toLocaleString()}{' '}
                    {oppName.split(' ')[0]}
                  </p>
                </div>

                {duel.room.status === 'active' && (
                  <div
                    className={`rounded-xl px-3 py-1.5 text-center font-display text-lg font-extrabold ${
                      duel.roundSecLeft <= 8
                        ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                        : 'bg-[#f6f6fa] dark:bg-[#0b0b12] text-[#111118] dark:text-[#f5f5fa]'
                    }`}
                  >
                    {duel.roundSecLeft}s
                  </div>
                )}
              </div>

              {!duel.opponentOnline && duel.disconnectSec >= 3 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
                  <span className="inline-flex items-center gap-1.5">
                    <WifiOff size={14} />
                    <span>{oppName} lost connection ({duel.disconnectSec}s)</span>
                  </span>
                  {duel.disconnectSec >= 15 && (
                    <button
                      type="button"
                      onClick={() => void duel.forfeitRoom()}
                      className="rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
                    >
                      Claim Win
                    </button>
                  )}
                </div>
              )}

              {/* Active Round Reveal OR Live Play */}
              {duel.room.status === 'reveal' ? (
                <div className="my-auto rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151f] p-6 space-y-5 text-center">
                  <p className="text-xs font-medium text-[#76768c] dark:text-[#b4b4c7]">
                    Round {duel.room.current_round} Reveal · {currentRoundData.category}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                    <div className="rounded-2xl bg-[#f6f6fa] dark:bg-[#0b0b12] p-4 space-y-1">
                      <p className="text-[11px] font-medium text-[#76768c] dark:text-[#9898b0]">
                        Secret Word (Agent Saw)
                      </p>
                      <p className="font-display text-xl font-extrabold text-[#111118] dark:text-[#f5f5fa]">
                        {currentRoundData.secretWord}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#f6f6fa] dark:bg-[#0b0b12] p-4 space-y-1">
                      <p className="text-[11px] font-medium text-[#76768c] dark:text-[#9898b0]">
                        Decoy Hint (Spy Saw)
                      </p>
                      <p className="font-display text-xl font-extrabold text-[#111118] dark:text-[#f5f5fa]">
                        {currentRoundData.decoyHint}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-left tabular-nums">
                    <div className="rounded-2xl border border-black/8 dark:border-white/8 p-3.5 space-y-1">
                      <p className="text-xs font-bold text-[#111118] dark:text-[#f5f5fa]">You</p>
                      <p
                        className={`inline-flex items-center gap-1 text-xs font-bold ${
                          myMoveThisRound?.is_correct ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {myMoveThisRound?.is_correct ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                        <span>+{myMoveThisRound?.points_awarded ?? 0} pts</span>
                      </p>
                      <p className="text-[11px] text-[#76768c] dark:text-[#b4b4c7]">
                        {formatMsAsSeconds(myMoveThisRound?.response_ms ?? 0)}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-black/8 dark:border-white/8 p-3.5 space-y-1">
                      <p className="text-xs font-bold text-[#111118] dark:text-[#f5f5fa] truncate">
                        {oppName}
                      </p>
                      <p
                        className={`inline-flex items-center gap-1 text-xs font-bold ${
                          oppMoveThisRound?.is_correct ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {oppMoveThisRound?.is_correct ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                        <span>+{oppMoveThisRound?.points_awarded ?? 0} pts</span>
                      </p>
                      <p className="text-[11px] text-[#76768c] dark:text-[#b4b4c7]">
                        {formatMsAsSeconds(oppMoveThisRound?.response_ms ?? 0)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleNextRound()}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-5 text-sm font-bold text-white shadow-brand-glow cursor-pointer"
                  >
                    <span>
                      {duel.room.current_round >= duel.room.total_rounds
                        ? 'See Final Winner'
                        : `Start Round ${duel.room.current_round + 1}`}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch flex-1">
                  {/* Role & Live Clue Board */}
                  <div className="lg:col-span-6 flex flex-col justify-between gap-4">
                    <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151f] p-5 space-y-3 text-center">
                      <p className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#76768c] dark:text-[#b4b4c7]">
                        {amSpy ? (
                          <>
                            <Eye size={14} className="text-rose-500" />
                            <span>Your Role: Spy (Imposter)</span>
                          </>
                        ) : (
                          <>
                            <Shield size={14} className="text-emerald-500" />
                            <span>Your Role: Agent</span>
                          </>
                        )}
                      </p>
                      <p className="font-display text-3xl font-extrabold tracking-tight text-[#111118] dark:text-[#f5f5fa]">
                        {amSpy ? currentRoundData.decoyHint : currentRoundData.secretWord}
                      </p>
                      <p className="text-xs text-[#525266] dark:text-[#b4b4c7]">
                        {amSpy
                          ? 'This is your Decoy Hint. Blend in and guess the true Secret Word.'
                          : 'This is the Secret Word. Drop subtle clues and guess the Spy’s Decoy Hint.'}
                      </p>
                    </div>

                    {/* Clue Exchange Panel */}
                    <div className="flex-1 rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151f] p-4 sm:p-5 space-y-4">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                          <div className="flex items-center gap-1.5">
                            <Avatar
                              src={duel.myProfile.avatar_url}
                              name={duel.myProfile.display_name}
                              size="sm"
                            />
                            <span className="text-xs font-bold truncate">Your Clues</span>
                          </div>
                          <div className="space-y-1.5 min-h-[68px]">
                            {myClues.map((c, i) => (
                              <div
                                key={`${c}-${i}`}
                                className="rounded-xl bg-[#f6f6fa] dark:bg-[#0b0b12] px-3 py-2 text-xs font-bold text-[#111118] dark:text-[#f5f5fa]"
                              >
                                {c}
                              </div>
                            ))}
                            {myClues.length === 0 && (
                              <p className="text-[11px] text-[#76768c] dark:text-[#9898b0] py-2">
                                Drop a 1-word clue below
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center gap-1.5">
                            <Avatar
                              src={duel.opponentProfile?.avatar_url}
                              name={oppName}
                              size="sm"
                            />
                            <span className="text-xs font-bold truncate">
                              {oppName.split(' ')[0]}&apos;s Clues
                            </span>
                          </div>
                          <div className="space-y-1.5 min-h-[68px]">
                            {oppClues.map((c, i) => (
                              <div
                                key={`${c}-${i}`}
                                className="rounded-xl bg-[#f6f6fa] dark:bg-[#0b0b12] px-3 py-2 text-xs font-bold text-[#111118] dark:text-[#f5f5fa]"
                              >
                                {c}
                              </div>
                            ))}
                            {oppClues.length === 0 && (
                              <p className="text-[11px] text-[#76768c] dark:text-[#9898b0] py-2">
                                Waiting for clue…
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      {myClues.length < 2 && !myMoveThisRound && (
                        <div className="space-y-2.5">
                          <form onSubmit={(e) => void handleSendClue(e)} className="flex gap-2">
                            <input
                              type="text"
                              value={clueDraft}
                              onChange={(e) => setClueDraft(e.target.value.slice(0, 22))}
                              placeholder={`Clue ${myClues.length + 1} of 2…`}
                              className="min-h-[46px] flex-1 rounded-xl border border-black/10 dark:border-white/12 bg-[#f6f6fa] dark:bg-[#0b0b12] px-3.5 text-sm text-[#111118] dark:text-[#f5f5fa] focus:border-[#ec4899] focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={!clueDraft.trim() || sendingClue}
                              className="flex min-h-[46px] min-w-[46px] items-center justify-center rounded-xl bg-brand-gradient px-3.5 text-white cursor-pointer disabled:opacity-45"
                              aria-label="Send clue"
                            >
                              {sendingClue ? (
                                <Loader2 size={16} className="animate-spin" />
                              ) : (
                                <Send size={16} />
                              )}
                            </button>
                          </form>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={aiCluesLoading}
                              onClick={() => void handleSuggestClues()}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 text-xs font-bold text-violet-700 dark:text-violet-300 cursor-pointer disabled:opacity-60"
                            >
                              {aiCluesLoading ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Sparkles size={13} />
                              )}
                              <span>{aiCluesLoading ? 'Thinking…' : 'AI Suggest Clue'}</span>
                            </button>
                            {aiClues.map((word) => (
                              <button
                                key={word}
                                type="button"
                                disabled={sendingClue}
                                onClick={() => void handleQuickDropClue(word)}
                                className="inline-flex min-h-[38px] items-center rounded-xl bg-[#f6f6fa] dark:bg-[#0b0b12] border border-black/10 dark:border-white/12 px-3 text-xs font-bold text-[#111118] dark:text-[#f5f5fa] hover:border-[#ec4899]/50 cursor-pointer"
                              >
                                + {word}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Snap Decision Zone (Bottom Thumb Friendly on Mobile) */}
                  <div className="lg:col-span-6 flex flex-col justify-between rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151f] p-5 space-y-4">
                    {myMoveThisRound ? (
                      <div className="my-auto text-center space-y-2 py-8">
                        <Loader2 size={26} className="mx-auto animate-spin text-[#ec4899]" />
                        <p className="font-display text-lg font-bold text-[#111118] dark:text-[#f5f5fa]">
                          Answer Locked!
                        </p>
                        <p className="text-xs text-[#76768c] dark:text-[#b4b4c7] tabular-nums">
                          {formatMsAsSeconds(myMoveThisRound.response_ms)} · Waiting for {oppName}…
                        </p>
                      </div>
                    ) : !showDecisionPanel ? (
                      <div className="my-auto text-center space-y-3 py-6">
                        <Zap size={24} className="mx-auto text-amber-500" />
                        <p className="font-display text-base font-bold text-[#111118] dark:text-[#f5f5fa]">
                          Decision Unlocks After Clues
                        </p>
                        <p className="text-xs text-[#76768c] dark:text-[#b4b4c7] max-w-xs mx-auto">
                          Drop a clue to watch your opponent’s bluff—then race to lock your answer!
                        </p>
                        <button
                          type="button"
                          onClick={() => setDecisionOpenManual(true)}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-black/12 dark:border-white/15 px-4 text-xs font-bold text-[#111118] dark:text-[#f5f5fa] cursor-pointer"
                        >
                          Lock Answer Early
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-col justify-between h-full space-y-4">
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-[#ec4899]">
                            Snap Decision · Speed Bonus Active
                          </p>
                          <h3 className="font-display text-lg font-bold text-[#111118] dark:text-[#f5f5fa]">
                            {amSpy
                              ? 'Which word is the Agent’s Secret Word?'
                              : 'Which hint was the Spy secretly given?'}
                          </h3>
                        </div>

                        <div className="grid grid-cols-1 gap-2.5">
                          {(amSpy ? currentRoundData.options : agentHintOptions).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              disabled={Boolean(lockedPick)}
                              onClick={() => void handlePickDecision(opt)}
                              className={`flex min-h-[52px] w-full items-center justify-between rounded-2xl border px-4 text-left text-sm font-bold transition-transform active:scale-[0.99] cursor-pointer ${
                                lockedPick === opt
                                  ? 'border-[#ec4899] bg-[#ec4899]/12 text-[#111118] dark:text-white'
                                  : 'border-black/10 dark:border-white/12 bg-[#f6f6fa] dark:bg-[#0b0b12] text-[#111118] dark:text-[#f5f5fa] hover:border-[#ec4899]/50'
                              }`}
                            >
                              <span className="truncate">{opt}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </main>
      </div>

      <AnimatePresence>
        {inviteOpen && duel.room && (
          <SendToFriendSheet
            title="Invite 1 Friend to Imposter Duel"
            messageText={`Challenge me to a live 1v1 Imposter Word Duel! Join code: ${duel.room.code} — ${inviteUrl}`}
            onClose={() => setInviteOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {shareOpen && duel.room && (
          <SendToFriendSheet
            title="Share Duel Result"
            messageText={`Imposter Word Duel final: ${duel.myProfile.display_name} ${duel.myTotalPts.toLocaleString()} pts vs ${oppName} ${duel.oppTotalPts.toLocaleString()} pts!`}
            onClose={() => setShareOpen(false)}
          />
        )}
      </AnimatePresence>
    </MobileShell>
  );
}
