import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  CheckCircle2,
  Disc3,
  Flag,
  Loader2,
  Search,
  Volume2,
  WifiOff,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArcadeHudBar } from '../../components/games/ArcadeHudBar';
import {
  DuelEntryLobby,
  DuelWaitingRoom,
  DuelWinnerSummary,
} from '../../components/games/DuelLobbyShell';
import { DuelSpectateCard } from '../../components/games/DuelSpectateCard';
import type { HopGameTarget } from '../../components/games/LobbyGameHopBar';
import { LiveHypeBar } from '../../components/games/LiveHypeBar';
import { MobileShell } from '../../components/MobileShell';
import { SendToFriendSheet } from '../../components/SendToFriendSheet';
import { useDuelRoom } from '../../hooks/useDuelRoom';
import { useToast } from '../../hooks/useToast';
import { copyTextSafe } from '../../lib/clipboard';
import {
  playCorrectSfx,
  playTickSfx,
  playVictorySfx,
  playWrongSfx,
} from '../../lib/duelAudio';
import {
  buildSongClipDuelDeck,
  formatMsAsSeconds,
  searchSongClipPreview,
  SONG_CLIP_PACKS,
  type SongClipRoundPayload,
} from '../../lib/duelEngine';
import { preloadGameAudio, preloadGameImage } from '../../lib/gameMediaPreload';

const SONG_ROUND_DURATION_SEC = 20;

export function SongClipDuel() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();
  const urlRoomCode = searchParams.get('room');
  const urlWatchCode = searchParams.get('watch');

  const [watchCode, setWatchCode] = useState((urlWatchCode ?? '').toUpperCase().slice(0, 6));
  const [selectedPack, setSelectedPack] = useState('kenya');
  const [customQuery, setCustomQuery] = useState('');
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [searchingCatalog, setSearchingCatalog] = useState(false);
  const [creatingDeck, setCreatingDeck] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rematchBusy, setRematchBusy] = useState(false);

  const [audioBlocked, setAudioBlocked] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [disabledChoices, setDisabledChoices] = useState<string[]>([]);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [cooldownUntilMs, setCooldownUntilMs] = useState(0);
  const [artFailed, setArtFailed] = useState(false);
  const [elapsedMsDisplay, setElapsedMsDisplay] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const prefetchAudioRef = useRef<HTMLAudioElement | null>(null);
  const startedRoundRef = useRef('');
  const victoryPlayedRef = useRef('');
  const lastTickRef = useRef(-1);
  const autoSubmitRef = useRef('');
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const duel = useDuelRoom('song_clip', urlRoomCode, (evt) => {
    if (evt.type === 'wrong:buzz' && evt.userId !== duel.user?.id) {
      showToast(`${duel.opponentProfile?.display_name ?? 'Opponent'} missed a guess — steal it!`, 'info');
    }
  });

  const currentRoundData = useMemo<SongClipRoundPayload | null>(() => {
    if (!duel.room) return null;
    const arr = duel.room.payload_json as SongClipRoundPayload[];
    if (!Array.isArray(arr)) return null;
    return arr[Math.max(0, duel.room.current_round - 1)] ?? null;
  }, [duel.room]);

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

  const stopAudio = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      try {
        el.pause();
        el.currentTime = 0;
      } catch {
        // ignore
      }
    }
    setAudioPlaying(false);
  }, []);

  // Reset per-round state
  useEffect(() => {
    setDisabledChoices([]);
    setWrongAttempts(0);
    setCooldownUntilMs(0);
    setArtFailed(false);
    setAudioBlocked(false);
    setElapsedMsDisplay(0);
    lastTickRef.current = -1;
    stopAudio();
  }, [duel.room?.id, duel.room?.current_round, stopAudio]);

  // Clean up audio on unmount
  useEffect(() => {
    return () => {
      stopAudio();
      prefetchAudioRef.current = null;
    };
  }, [stopAudio]);

  // Start round 1 automatically after countdown hits 0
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
      void duel.startRound(1, SONG_ROUND_DURATION_SEC);
    }
  }, [duel]);

  // Preload next track + artwork during active/reveal phase for instant zero-lag transitions
  useEffect(() => {
    if (!duel.room) return;
    const arr = duel.room.payload_json as SongClipRoundPayload[];
    const nextTrack = arr?.[duel.room.current_round];
    if (nextTrack?.previewUrl) {
      preloadGameAudio(nextTrack.previewUrl);
      const p = new Audio();
      p.preload = 'auto';
      p.src = nextTrack.previewUrl;
      prefetchAudioRef.current = p;
    }
    if (nextTrack?.artworkUrl) {
      preloadGameImage(nextTrack.artworkUrl);
    }
    const followingTrack = arr?.[duel.room.current_round + 1];
    if (followingTrack?.artworkUrl) {
      preloadGameImage(followingTrack.artworkUrl);
    }
  }, [duel.room]);

  // Synchronized clip playback while round is active
  useEffect(() => {
    if (!duel.room || duel.room.status !== 'active' || !currentRoundData?.previewUrl) {
      stopAudio();
      return;
    }

    const startMs = duel.room.round_started_at
      ? new Date(duel.room.round_started_at).getTime()
      : Date.now();
    const delay = Math.max(0, startMs - Date.now());

    const timer = window.setTimeout(() => {
      const el = audioRef.current ?? new Audio();
      audioRef.current = el;
      el.src = currentRoundData.previewUrl;
      el.volume = 0.85;
      el.loop = false;
      el.currentTime = 0;
      el.onerror = () => {
        setAudioBlocked(true);
        setAudioPlaying(false);
      };
      void el
        .play()
        .then(() => {
          setAudioBlocked(false);
          setAudioPlaying(true);
        })
        .catch(() => {
          setAudioBlocked(true);
          setAudioPlaying(false);
        });
    }, delay);

    return () => {
      window.clearTimeout(timer);
    };
  }, [currentRoundData?.previewUrl, duel.room?.current_round, duel.room?.round_started_at, duel.room?.status, stopAudio]);

  // Live speed elapsed display
  useEffect(() => {
    if (!duel.room || duel.room.status !== 'active' || myMoveThisRound) return;
    const startMs = duel.room.round_started_at
      ? new Date(duel.room.round_started_at).getTime()
      : Date.now();
    setElapsedMsDisplay(Math.max(0, duel.nowMs - startMs));
  }, [duel.nowMs, duel.room, myMoveThisRound]);

  // Timeout auto-submit
  useEffect(() => {
    if (!duel.room || duel.room.status !== 'active' || myMoveThisRound) return;
    if (duel.roundSecLeft > 0) return;
    const key = `${duel.room.id}:r${duel.room.current_round}`;
    if (autoSubmitRef.current === key) return;
    autoSubmitRef.current = key;
    stopAudio();
    void duel.submitMove({
      roundNumber: duel.room.current_round,
      pickedOption: '(Timed out)',
      isCorrect: false,
      wrongAttempts,
      responseMs: SONG_ROUND_DURATION_SEC * 1000,
      maxDurationMs: SONG_ROUND_DURATION_SEC * 1000,
    });
  }, [duel, myMoveThisRound, stopAudio, wrongAttempts]);

  // Victory sound + confetti
  useEffect(() => {
    if (!duel.room || duel.room.status !== 'finished') return;
    stopAudio();
    if (victoryPlayedRef.current === duel.room.id) return;
    victoryPlayedRef.current = duel.room.id;
    if (duel.room.winner_id === duel.user?.id) {
      playVictorySfx();
      confetti({ particleCount: 95, spread: 75, origin: { y: 0.55 } });
    }
  }, [duel.room, duel.user?.id, stopAudio]);

  const handleManualPlay = () => {
    const el = audioRef.current ?? new Audio();
    audioRef.current = el;
    if (currentRoundData?.previewUrl && el.src !== currentRoundData.previewUrl) {
      el.src = currentRoundData.previewUrl;
    }
    el.volume = 0.85;
    void el
      .play()
      .then(() => {
        setAudioBlocked(false);
        setAudioPlaying(true);
      })
      .catch(() => {
        showToast('Audio playback blocked — tap again after raising volume.', 'info');
      });
  };

  const handleSearchCheck = async () => {
    const q = customQuery.trim();
    if (!q || searchingCatalog) return;
    setSearchingCatalog(true);
    try {
      const list = await searchSongClipPreview(q);
      setPreviewCount(list.length);
      if (list.length < 4) {
        showToast(`Found ${list.length} preview(s) — we'll add matching hits when creating the duel.`, 'info');
      } else {
        showToast(`Found ${list.length} playable songs for "${q}"!`, 'success');
      }
    } catch {
      setPreviewCount(null);
      showToast('Could not search music right now. Try again shortly.', 'error');
    } finally {
      setSearchingCatalog(false);
    }
  };

  const handleCreate = async () => {
    setCreatingDeck(true);
    const trimmed = customQuery.trim();
    const effectivePackKey = trimmed ? `custom:${trimmed.slice(0, 32)}` : selectedPack;
    try {
      const deck = await buildSongClipDuelDeck(selectedPack, 7, trimmed || undefined);
      const created = await duel.createRoom(effectivePackKey, deck.length, deck);
      if (created) {
        setSearchParams({ room: created.code });
        setInviteOpen(true);
      }
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : 'Could not load song clips right now.',
        'error'
      );
    } finally {
      setCreatingDeck(false);
    }
  };

  const handleCopyCode = async () => {
    if (!duel.room) return;
    const ok = await copyTextSafe(duel.room.code);
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
      showToast('Duel code copied!', 'success');
    } else {
      showToast(`Code: ${duel.room.code}`, 'info');
    }
  };

  const handleBuzzChoice = async (choice: string) => {
    if (
      !duel.room ||
      !currentRoundData ||
      myMoveThisRound ||
      disabledChoices.includes(choice) ||
      Date.now() < cooldownUntilMs
    ) {
      return;
    }

    const startMs = duel.room.round_started_at
      ? new Date(duel.room.round_started_at).getTime()
      : Date.now() - 2000;
    const elapsedMs = Math.max(200, Math.min(SONG_ROUND_DURATION_SEC * 1000, Date.now() - startMs));

    if (choice === currentRoundData.answerLabel) {
      playCorrectSfx();
      stopAudio();
      await duel.submitMove({
        roundNumber: duel.room.current_round,
        pickedOption: choice,
        isCorrect: true,
        wrongAttempts,
        responseMs: elapsedMs,
        maxDurationMs: SONG_ROUND_DURATION_SEC * 1000,
      });
    } else {
      playWrongSfx();
      const nextWrong = wrongAttempts + 1;
      setWrongAttempts(nextWrong);
      setDisabledChoices((prev) => [...prev, choice]);
      setCooldownUntilMs(Date.now() + 900);
      duel.broadcastEvent({
        type: 'wrong:buzz',
        round: duel.room.current_round,
        userId: duel.user?.id,
      });
      if (nextWrong >= 2) {
        stopAudio();
        await duel.submitMove({
          roundNumber: duel.room.current_round,
          pickedOption: choice,
          isCorrect: false,
          wrongAttempts: nextWrong,
          responseMs: elapsedMs,
          maxDurationMs: SONG_ROUND_DURATION_SEC * 1000,
        });
      }
    }
  };

  const handleNextRound = useCallback(async () => {
    if (!duel.room) return;
    await duel.startRound(duel.room.current_round + 1, SONG_ROUND_DURATION_SEC);
  }, [duel]);

  const handleRematch = async () => {
    if (!duel.room) return;
    setRematchBusy(true);
    try {
      const roomPack = duel.room.pack_key || selectedPack;
      const customFromPack = roomPack.startsWith('custom:') ? roomPack.slice(7).trim() : '';
      const deck = await buildSongClipDuelDeck(
        customFromPack ? 'world' : roomPack,
        7,
        customFromPack || customQuery.trim() || undefined
      );
      const next = await duel.createRoom(roomPack, deck.length, deck);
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

  const potentialPts = Math.max(
    600,
    Math.round(
      600 +
        Math.max(0, (SONG_ROUND_DURATION_SEC * 1000 - elapsedMsDisplay) / (SONG_ROUND_DURATION_SEC * 1000)) *
          400 -
        wrongAttempts * 75
    )
  );
  const inCooldown = Date.now() < cooldownUntilMs;
  const inviteUrl = duel.room
    ? `${window.location.origin}/games/song-clip-duel?room=${duel.room.code}`
    : '';
  const oppName = duel.opponentProfile?.display_name ?? 'Friend';

  return (
    <MobileShell>
      <div className="flex flex-1 flex-col min-h-dvh bg-[#f6f6fa] dark:bg-[#0b0b12]">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-black/8 dark:border-white/8 bg-[#f6f6fa]/92 dark:bg-[#0b0b12]/92 px-4 backdrop-blur-md">
          <button
            type="button"
            onClick={() => {
              stopAudio();
              navigate('/challenges?tab=games');
            }}
            aria-label="Back to games"
            className="flex h-11 w-11 -ml-2 items-center justify-center rounded-full text-[#525266] dark:text-[#b4b4c7] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="font-display text-base font-bold text-[#111118] dark:text-[#f5f5fa] truncate">
            Song Clip Duel
          </h1>
          <div className="w-11 flex justify-end">
            {duel.room && (duel.room.status === 'active' || duel.room.status === 'reveal') && (
              <button
                type="button"
                aria-label="Forfeit duel"
                onClick={() => {
                  stopAudio();
                  void duel.forfeitRoom();
                }}
                className="flex h-11 w-11 items-center justify-center rounded-full text-[#76768c] hover:text-rose-500 cursor-pointer"
              >
                <Flag size={17} />
              </button>
            )}
          </div>
        </header>

        <main className="flex flex-1 flex-col px-4 sm:px-6 py-5 pb-10">
          {watchCode && !duel.room ? (
            <DuelSpectateCard
              code={watchCode}
              onClose={() => {
                setWatchCode('');
                const next = new URLSearchParams(searchParams);
                next.delete('watch');
                setSearchParams(next, { replace: true });
              }}
            />
          ) : !duel.room ? (
            <DuelEntryLobby
              title="Hear the Beat. Buzz First."
              tagline="A strictly 1v1 live music race using the full worldwide song catalog — the exact same global library you attach to posts. Pick a vibe or search any artist, genre, or song in the world."
              roundsCount={7}
              packs={SONG_CLIP_PACKS}
              selectedPack={customQuery.trim() ? '' : selectedPack}
              onSelectPack={(id) => {
                setSelectedPack(id);
                setCustomQuery('');
                setPreviewCount(null);
              }}
              extraHostControls={
                <div className="space-y-1.5">
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search
                        size={15}
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#76768c]"
                      />
                      <input
                        type="text"
                        value={customQuery}
                        onChange={(e) => {
                          setCustomQuery(e.target.value.slice(0, 80));
                          setPreviewCount(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSearchCheck();
                          }
                        }}
                        placeholder="Search any song, artist, or genre worldwide…"
                        className="min-h-[44px] w-full rounded-xl border border-black/10 dark:border-white/12 bg-[#f6f6fa] dark:bg-[#0b0b12] pl-9 pr-9 text-xs sm:text-sm text-[#111118] dark:text-[#f5f5fa] focus:border-[#ec4899] focus:outline-none"
                      />
                      {customQuery && (
                        <button
                          type="button"
                          aria-label="Clear song search"
                          onClick={() => {
                            setCustomQuery('');
                            setPreviewCount(null);
                          }}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#76768c] hover:text-[#111118] dark:hover:text-white cursor-pointer"
                        >
                          <X size={15} />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!customQuery.trim() || searchingCatalog}
                      onClick={() => void handleSearchCheck()}
                      className="min-h-[44px] rounded-xl border border-black/12 dark:border-white/15 px-3.5 text-xs font-bold text-[#111118] dark:text-[#f5f5fa] hover:bg-black/4 dark:hover:bg-white/6 cursor-pointer disabled:opacity-45 shrink-0"
                    >
                      {searchingCatalog ? <Loader2 size={14} className="animate-spin" /> : 'Search'}
                    </button>
                  </div>
                  {previewCount !== null && (
                    <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      {previewCount} playable song clips ready for &ldquo;{customQuery.trim()}&rdquo;
                    </p>
                  )}
                </div>
              }
              onCreate={() => void handleCreate()}
              onJoin={(code) => void duel.joinRoomByCode(code)}
              onWatch={(code) => {
                const clean = code.trim().toUpperCase().slice(0, 6);
                setWatchCode(clean);
                setSearchParams({ watch: clean }, { replace: true });
              }}
              loading={duel.loading}
              creatingDeck={creatingDeck}
              error={duel.error}
              schemaMissing={duel.schemaMissing}
              howToPlay={[
                'Search any artist/song in the world or pick from 10 vibe packs.',
                'The clip starts live for both friends at the exact same second.',
                'Wrong tap briefly locks you out (-75 pts) so your friend can steal.',
                'Points + fastest reaction time crown the winner.',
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
              spectatorCount={duel.spectatorCount}
              h2h={duel.h2h}
              onToggleReady={(r) => void duel.setReady(r)}
              onOpenInvite={() => setInviteOpen(true)}
              onCopyCode={() => void handleCopyCode()}
              copied={copied}
              onLeave={() => {
                stopAudio();
                duel.leaveToLobby();
                setSearchParams({});
              }}
              countdownSec={duel.countdownSec}
              error={duel.error}
              incomingHop={duel.incomingHop}
              onDismissIncomingHop={() => duel.setIncomingHop(null)}
              onHopGame={(target: HopGameTarget) => {
                const route = `${target.route}?live=${encodeURIComponent(duel.room!.code)}`;
                duel.broadcastEvent({
                  type: 'game:hop',
                  hopLabel: target.label,
                  hopRoute: route,
                  fromName: duel.myProfile.display_name,
                });
                navigate(route);
              }}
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
                stopAudio();
                duel.leaveToLobby();
                setSearchParams({});
              }}
              rematchBusy={rematchBusy}
              incomingHop={duel.incomingHop}
              onDismissIncomingHop={() => duel.setIncomingHop(null)}
              onHopGame={(target: HopGameTarget) => {
                const route = `${target.route}?live=${encodeURIComponent(duel.room!.code)}`;
                duel.broadcastEvent({
                  type: 'game:hop',
                  hopLabel: target.label,
                  hopRoute: route,
                  fromName: duel.myProfile.display_name,
                });
                navigate(route);
              }}
            />
          ) : currentRoundData ? (
            <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-between gap-4">
              <ArcadeHudBar
                roundLabel={`R${duel.room.current_round}/${duel.room.total_rounds}`}
                score={duel.myTotalPts}
                compact
              />
              <LiveHypeBar
                roomKey={`duel-${duel.room.code}`}
                userId={duel.user?.id}
                senderName={duel.myProfile.display_name}
                matchPhase="active"
              />
              {/* Top Duel HUD */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151f] px-4 py-3 tabular-nums">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#76768c] dark:text-[#b4b4c7]">
                    Track {duel.room.current_round}/{duel.room.total_rounds} ·{' '}
                    {currentRoundData.regionLabel}
                  </p>
                  <p className="text-sm font-bold text-[#111118] dark:text-[#f5f5fa]">
                    You {duel.myTotalPts.toLocaleString()} — {duel.oppTotalPts.toLocaleString()}{' '}
                    {oppName.split(' ')[0]}
                  </p>
                </div>

                {duel.room.status === 'active' && (
                  <div
                    className={`rounded-xl px-3 py-1.5 text-center font-display text-lg font-extrabold ${
                      duel.roundSecLeft <= 5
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

              {duel.room.status === 'reveal' ? (
                <div className="my-auto rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151f] p-6 space-y-5 text-center">
                  <p className="text-xs font-medium text-[#76768c] dark:text-[#b4b4c7]">
                    Track Reveal · {currentRoundData.regionLabel}
                  </p>

                  <div className="mx-auto flex flex-col items-center gap-3">
                    {currentRoundData.artworkUrl && !artFailed ? (
                      <img
                        src={currentRoundData.artworkUrl}
                        alt={currentRoundData.title}
                        referrerPolicy="no-referrer"
                        onError={() => setArtFailed(true)}
                        className="h-28 w-28 rounded-2xl object-cover shadow-md"
                      />
                    ) : (
                      <div className="flex h-28 w-28 items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-md">
                        <Disc3 size={40} />
                      </div>
                    )}
                    <div>
                      <p className="font-display text-xl font-extrabold text-[#111118] dark:text-[#f5f5fa]">
                        {currentRoundData.title}
                      </p>
                      <p className="text-sm text-[#525266] dark:text-[#b4b4c7]">
                        {currentRoundData.artist}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-left tabular-nums">
                    <div className="rounded-2xl border border-black/8 dark:border-white/8 p-3.5 space-y-1">
                      <p className="text-xs font-bold text-[#111118] dark:text-[#f5f5fa]">You</p>
                      <p
                        className={`inline-flex items-center gap-1 text-xs font-bold ${
                          myMoveThisRound?.is_correct
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {myMoveThisRound?.is_correct ? (
                          <CheckCircle2 size={14} />
                        ) : (
                          <XCircle size={14} />
                        )}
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
                          oppMoveThisRound?.is_correct
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {oppMoveThisRound?.is_correct ? (
                          <CheckCircle2 size={14} />
                        ) : (
                          <XCircle size={14} />
                        )}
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
                    className="flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-brand-gradient px-5 text-sm font-bold text-white shadow-brand-glow cursor-pointer"
                  >
                    {duel.room.current_round >= duel.room.total_rounds
                      ? 'See Final Winner'
                      : `Play Track ${duel.room.current_round + 1}`}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch flex-1">
                  {/* Audio Stage */}
                  <div className="lg:col-span-5 flex flex-col items-center justify-center rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151f] p-6 text-center space-y-5">
                    <div
                      className={`flex h-28 w-28 items-center justify-center rounded-full bg-brand-gradient text-white shadow-brand-glow ${
                        audioPlaying ? 'animate-spin' : ''
                      }`}
                      style={audioPlaying ? { animationDuration: '5s' } : undefined}
                    >
                      <Disc3 size={48} />
                    </div>

                    <div className="space-y-1">
                      <p className="font-display text-lg font-bold text-[#111118] dark:text-[#f5f5fa]">
                        {audioPlaying ? 'Now Playing…' : 'Audio Ready'}
                      </p>
                      <p className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                        <Zap size={13} />
                        <span>Live Reward: {potentialPts.toLocaleString()} pts</span>
                      </p>
                    </div>

                    {/* Clean CSS waveform bars (compositor opacity/transform) */}
                    <div className="flex items-end justify-center gap-1.5 h-8" aria-hidden="true">
                      {[0.4, 0.9, 0.6, 1, 0.5, 0.85, 0.45].map((scale, i) => (
                        <span
                          key={i}
                          className="w-1.5 rounded-full bg-brand-gradient transition-transform duration-150"
                          style={{
                            height: '28px',
                            transform: `scaleY(${audioPlaying ? Math.max(0.25, ((i + Math.floor(duel.nowMs / 180)) % 4) * 0.25 + 0.2) : scale * 0.35})`,
                          }}
                        />
                      ))}
                    </div>

                    {audioBlocked && (
                      <button
                        type="button"
                        onClick={handleManualPlay}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-brand-gradient px-5 text-xs font-bold text-white cursor-pointer"
                      >
                        <Volume2 size={15} />
                        <span>Tap to Play Clip</span>
                      </button>
                    )}

                  </div>

                  {/* Buzzer Options (Bottom Thumb Zone on Mobile) */}
                  <div className="lg:col-span-7 flex flex-col justify-between rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151f] p-5 space-y-4">
                    {myMoveThisRound ? (
                      <div className="my-auto text-center space-y-2 py-8">
                        <Loader2 size={26} className="mx-auto animate-spin text-[#ec4899]" />
                        <p className="font-display text-lg font-bold text-[#111118] dark:text-[#f5f5fa]">
                          {myMoveThisRound.is_correct ? 'Locked In!' : 'Round Closed'}
                        </p>
                        <p className="text-xs text-[#76768c] dark:text-[#b4b4c7] tabular-nums">
                          {formatMsAsSeconds(myMoveThisRound.response_ms)} · Waiting for {oppName}…
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-[#ec4899]">
                            {inCooldown
                              ? 'Wrong Guess — Brief Lockout'
                              : wrongAttempts === 1
                                ? '1 Strike Left — Guess Carefully'
                                : 'Name the Song & Artist Fast'}
                          </p>
                          <h3 className="font-display text-lg font-bold text-[#111118] dark:text-[#f5f5fa]">
                            Tap to Buzz In
                          </h3>
                        </div>

                        <div className="grid grid-cols-1 gap-2.5">
                          {currentRoundData.options.map((opt) => {
                            const isEliminated = disabledChoices.includes(opt);
                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={isEliminated || inCooldown}
                                onClick={() => void handleBuzzChoice(opt)}
                                className={`flex min-h-[54px] w-full items-center justify-between rounded-2xl border px-4 py-2 text-left text-sm font-bold transition-transform active:scale-[0.99] cursor-pointer ${
                                  isEliminated
                                    ? 'border-rose-500/35 bg-rose-500/10 text-rose-500 line-through opacity-75'
                                    : 'border-black/10 dark:border-white/12 bg-[#f6f6fa] dark:bg-[#0b0b12] text-[#111118] dark:text-[#f5f5fa] hover:border-[#ec4899]/55 disabled:opacity-60'
                                }`}
                              >
                                <span className="leading-snug">{opt}</span>
                                {isEliminated && <XCircle size={17} className="shrink-0 ml-2" />}
                              </button>
                            );
                          })}
                        </div>
                      </>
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
            title="Invite 1 Friend to Song Clip Duel"
            messageText={`Beat me in a live 1v1 Song Clip Duel! Join code: ${duel.room.code} — ${inviteUrl}`}
            onClose={() => setInviteOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {shareOpen && duel.room && (
          <SendToFriendSheet
            title="Share Song Duel Result"
            messageText={`Song Clip Duel final: ${duel.myProfile.display_name} ${duel.myTotalPts.toLocaleString()} pts vs ${oppName} ${duel.oppTotalPts.toLocaleString()} pts!`}
            onClose={() => setShareOpen(false)}
          />
        )}
      </AnimatePresence>
    </MobileShell>
  );
}
