import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  EyeOff,
  Flame,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  UserMinus,
  UserPlus,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { copyTextSafe } from '../../lib/clipboard';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Avatar } from '../../components/Avatar';
import { GradientButton } from '../../components/GradientButton';
import { MobileShell } from '../../components/MobileShell';
import { SendToFriendSheet } from '../../components/SendToFriendSheet';
import { ArcadeHudBar } from '../../components/games/ArcadeHudBar';
import { LiveHypeBar } from '../../components/games/LiveHypeBar';
import { LogoMaskOverlay } from '../../components/games/LogoMaskOverlay';
import { DualFaceStreamStrip } from '../../components/games/DualFaceStreamStrip';
import { KnockoutBracketView } from '../../components/super/KnockoutBracketView';
import { LiveSpectatorBar } from '../../components/super/LiveSpectatorBar';
import { SuperVaultTab } from '../../components/super/SuperVaultTab';
import { TournamentScorecardPanel } from '../../components/super/TournamentScorecardPanel';
import { playRoundClearSfx, playVictorySfx } from '../../lib/duelAudio';
import { preloadGameImage } from '../../lib/gameMediaPreload';
import { AdminTournamentLive } from '../admin/TournamentLive';
import { useAuth } from '../../hooks/useAuth';
import { useGamesLiveStreamFlag } from '../../hooks/useGamesLiveStreamFlag';
import { useTournamentLiveCam } from '../../hooks/useTournamentLiveCam';
import { useTournamentPeerReceivers } from '../../hooks/useTournamentPeerReceivers';
import {
  isFounderIdentity,
  refreshSuperProgressForUser,
  setSuperProgressCache,
  useSuperProgress,
} from '../../hooks/useSuperPerks';
import { useToast } from '../../hooks/useToast';
import { notifyWalletRefresh } from '../../hooks/useWallet';
import { Download, Hand, Zap } from 'lucide-react';
import {
  buildTournamentRoundQuestions,
  getTournamentCategoryMeta,
  readTournamentUsedKeys,
  recordTournamentUsedKeys,
  TOURNAMENT_CATEGORIES,
  TOURNAMENT_PRESETS,
  type TournamentGameId,
  type TournamentQuestion,
} from '../../lib/tournamentGames';
import {
  enforceStrictNoRepeatDeck,
  extractAntiRepeatPair,
  fetchTournamentExclusions,
  recordTournamentUsedRoundItems,
  TOURNAMENT_NO_REPEAT_WINDOW,
} from '../../lib/tournamentAntiRepeat';
import {
  generateAiGameQuiz,
  getAiUsedQuestions,
  predictGameOutcomeWithAi,
  recordAiUsedQuestions,
  type AiGamePredictResult,
  type AiQuizCategory,
} from '../../lib/aiEngine';
import { secureShuffle } from '../../lib/guessEngine';
import {
  calculateTournamentQuestionPoints,
  clampQuestionsPerRound,
  clampTournamentRounds,
  computeTournamentRoundDurationSec,
  formatDifficultyRule,
  formatQuestionsPerRoundRule,
  getTournamentDifficultyMeta,
  parseQuestionsPerRound,
  parseTournamentDifficulty,
  stripDifficultyRule,
  stripQuestionsPerRoundRule,
  TOURNAMENT_DEFAULT_ROUNDS,
  TOURNAMENT_DIFFICULTIES,
  TOURNAMENT_INTERMISSION_SECONDS,
  TOURNAMENT_LOBBY_COUNTDOWN_SECONDS,
  TOURNAMENT_MAX_QUESTIONS,
  TOURNAMENT_MAX_ROUNDS,
  TOURNAMENT_MIN_QUESTIONS,
  TOURNAMENT_MIN_ROUNDS,
  TOURNAMENT_QUESTIONS_PER_ROUND,
  TOURNAMENT_REVEAL_SECONDS,
  type TournamentDifficulty,
} from '../../lib/tournamentDifficulty';
import {
  DEFAULT_SUPER_RULES,
  generateTournamentCode,
  type UserSuperProgress,
} from '../../lib/superPerks';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import {
  getTournamentLiveScreenChannelName,
  type LiveChallengeSnapshot,
  type LiveTabSwitchAlertPayload,
} from '../../lib/tournamentLive';
import {
  exportTournamentTotalResultsPdf,
  loadScorecardEntries,
  purgeScorecardEntries,
  saveScorecardEntries,
  type QuestionScoreEntry,
  type TotalPlayerStandingRow,
  type TotalTournamentReportMeta,
} from '../../lib/tournamentScorecard';

type MainTab = 'arena' | 'host' | 'vault';

interface SuperTournamentRow {
  id: string;
  creator_id: string;
  moderator_id: string | null;
  code: string;
  title: string;
  description: string;
  rules: string[];
  categories: string[];
  max_players: number;
  round_duration_sec: number;
  status: 'lobby' | 'countdown' | 'active' | 'intermission' | 'finished' | 'cancelled';
  current_round: number;
  countdown_ends_at: string | null;
  round_started_at: string | null;
  round_ends_at: string | null;
  intermission_ends_at: string | null;
  round_seed: string;
  winner_id: string | null;
  created_at: string;
}

interface SearchableMember {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

interface TournamentPlayerRow {
  id: string;
  tournament_id: string;
  user_id: string;
  status: 'joined' | 'playing' | 'eliminated' | 'winner' | 'left';
  total_points: number;
  current_round_score: number;
  current_round_correct: number;
  current_round_time_ms: number;
  current_round_submitted_at: string | null;
  eliminated_round: number | null;
  username?: string;
  display_name?: string;
  avatar_url?: string | null;
}

interface RoundHistoryRow {
  round_number: number;
  user_id: string;
  category: string;
  score: number;
  correct: number;
  total: number;
  time_ms: number;
}

const QUESTIONS_PER_KNOCKOUT = TOURNAMENT_QUESTIONS_PER_ROUND;
const REVEAL_SECONDS = TOURNAMENT_REVEAL_SECONDS;
const DEFAULT_QUESTION_SECONDS = getTournamentDifficultyMeta('amateur').questionSeconds;
const DEFAULT_ROUND_TOTAL_SEC = getTournamentDifficultyMeta('amateur').roundDurationSec;

function getSupabaseErrorMessage(err: unknown): string {
  if (!err) return '';
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message;
  if (typeof err === 'object') {
    const obj = err as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown };
    const parts = [obj.message, obj.details, obj.hint].filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0
    );
    if (parts.length > 0) return parts.join(' — ');
    if (typeof obj.code === 'string' && obj.code.trim()) return obj.code;
  }
  return '';
}

export function SuperTournament() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, isOwner } = useAuth();
  const { showToast } = useToast();
  const isFounder = isFounderIdentity({ email: user?.email, isOwner });
  const myProgress = useSuperProgress(user?.id, { isFounder });

  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<MainTab>(
    initialTab === 'vault' ? 'vault' : initialTab === 'host' ? 'host' : 'arena'
  );
  const [localProgress, setLocalProgress] = useState<UserSuperProgress | null>(null);
  const activeProgress = localProgress ?? myProgress;

  // Arena list
  const [tournaments, setTournaments] = useState<SuperTournamentRow[]>([]);
  const [playerCounts, setPlayerCounts] = useState<Record<string, number>>({});
  const [loadingList, setLoadingList] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joiningByCode, setJoiningByCode] = useState(false);

  // Host form
  const [hostTitle, setHostTitle] = useState('');
  const [hostDifficulty, setHostDifficulty] = useState<TournamentDifficulty>('amateur');
  const [hostRoundCount, setHostRoundCount] = useState<number>(TOURNAMENT_DEFAULT_ROUNDS);
  const [hostQuestionsPerRound, setHostQuestionsPerRound] = useState<number>(
    TOURNAMENT_QUESTIONS_PER_ROUND
  );
  const [hostMaxPlayers, setHostMaxPlayers] = useState<number>(16);
  const [hostRoundSec, setHostRoundSec] = useState<number>(
    computeTournamentRoundDurationSec('amateur', TOURNAMENT_QUESTIONS_PER_ROUND)
  );
  const [selectedCats, setSelectedCats] = useState<TournamentGameId[]>([
    'game-trivia',
    'game-sheng',
    'game-emoji',
    'game-caption',
    'game-tap-battle',
    'tour-faces-world',
  ]);
  const [customRule, setCustomRule] = useState('');
  const [hostRules, setHostRules] = useState<string[]>(DEFAULT_SUPER_RULES);
  const [creating, setCreating] = useState(false);

  // Active room
  const [activeId, setActiveId] = useState<string | null>(() => searchParams.get('id'));
  const [room, setRoom] = useState<SuperTournamentRow | null>(null);
  const [players, setPlayers] = useState<TournamentPlayerRow[]>([]);
  const [rulesChecked, setRulesChecked] = useState(false);
  const [roomBusy, setRoomBusy] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  // Live synced timers
  const [nowMs, setNowMs] = useState(() => Date.now());
  const advanceCalledRef = useRef<string>('');

  // In-round knockout quiz play state
  const [playingRoundNum, setPlayingRoundNum] = useState<number | null>(null);
  const [roundLoading, setRoundLoading] = useState(false);
  const [deckLoadProgress, setDeckLoadProgress] = useState<{ loaded: number; target: number } | null>(
    null
  );
  const [roundDeck, setRoundDeck] = useState<TournamentQuestion[]>([]);
  const [qIdx, setQIdx] = useState(0);
  const [qTimeLeft, setQTimeLeft] = useState(DEFAULT_QUESTION_SECONDS);
  const [qImageLoaded, setQImageLoaded] = useState(false);
  const [tapCount, setTapCount] = useState(0);
  const [tapEndsAtMs, setTapEndsAtMs] = useState(0);
  const tapCountRef = useRef(0);
  const tapSubmittedRef = useRef('');
  const [qFeedback, setQFeedback] = useState<{
    correct: boolean;
    answer: string;
    choice?: string;
    pts: number;
    breakdown?: string;
  } | null>(null);
  const [roundScore, setRoundScore] = useState(0);
  const [roundCorrect, setRoundCorrect] = useState(0);
  const [roundStreak, setRoundStreak] = useState(0);
  const [forfeitConfirmOpen, setForfeitConfirmOpen] = useState(false);
  const [forfeiting, setForfeiting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [addPlayersOpen, setAddPlayersOpen] = useState(false);
  const [memberQuery, setMemberQuery] = useState('');
  const [memberResults, setMemberResults] = useState<SearchableMember[]>([]);
  const [memberLoading, setMemberLoading] = useState(false);
  const [modBusyId, setModBusyId] = useState<string | null>(null);
  const { enabled: gamesLiveStreamEnabled } = useGamesLiveStreamFlag();
  const [liveStudioOpen, setLiveStudioOpen] = useState(false);
  const [roundHistory, setRoundHistory] = useState<RoundHistoryRow[]>([]);
  const [roundHistoryError, setRoundHistoryError] = useState<string>('');
  const [rematchBusy, setRematchBusy] = useState(false);
  const [aiDeckCount, setAiDeckCount] = useState<number>(0);
  const [aiForecast, setAiForecast] = useState<AiGamePredictResult | null>(null);
  const [aiForecastKey, setAiForecastKey] = useState<string>('');
  const [aiForecastLoading, setAiForecastLoading] = useState(false);
  const [aiForecastError, setAiForecastError] = useState<string>('');
  const [qImageError, setQImageError] = useState(false);
  const [lockedChoice, setLockedChoice] = useState<{
    slot: number;
    choice: string;
    correct: boolean;
    pts: number;
  } | null>(null);
  const [scorecardEntries, setScorecardEntries] = useState<QuestionScoreEntry[]>([]);
  const slotResultsRef = useRef<
    Record<
      number,
      { choice: string; correct: boolean; pts: number; responseSec: number; streakAtQ: number }
    >
  >({});
  const autoSubmittedRoundRef = useRef<string>('');
  const roundStartedAtRef = useRef<number>(0);
  const nextQTimerRef = useRef<number | null>(null);
  const celebratedRef = useRef<string | null>(null);
  const autoLaunchedKeyRef = useRef<string>('');

  useEffect(() => {
    if (!activeId || !user?.id) {
      setScorecardEntries([]);
      return;
    }
    setScorecardEntries(loadScorecardEntries(activeId, user.id));
  }, [activeId, user?.id]);

  useEffect(() => {
    return () => {
      if (nextQTimerRef.current !== null) {
        window.clearTimeout(nextQTimerRef.current);
        nextQTimerRef.current = null;
      }
    };
  }, []);

  const needsClockTick =
    room?.status === 'countdown' ||
    room?.status === 'intermission' ||
    room?.status === 'active';
  useEffect(() => {
    if (!needsClockTick) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [needsClockTick]);

  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured) return;
    void refreshSuperProgressForUser(user.id, { isFounder }).then((p) => {
      setLocalProgress(p);
      setSuperProgressCache(p);
    });
  }, [user?.id, isFounder]);

  const mapTournament = (r: Record<string, unknown>): SuperTournamentRow => ({
    id: String(r.id),
    creator_id: String(r.creator_id),
    moderator_id: r.moderator_id ? String(r.moderator_id) : null,
    code: String(r.code ?? ''),
    title: String(r.title ?? 'Super Tournament'),
    description: String(r.description ?? ''),
    rules: Array.isArray(r.rules) ? r.rules.map(String) : DEFAULT_SUPER_RULES,
    categories: Array.isArray(r.categories) ? r.categories.map(String) : [],
    max_players: Number(r.max_players ?? 16),
    round_duration_sec: Number(r.round_duration_sec ?? DEFAULT_ROUND_TOTAL_SEC),
    status: String(r.status ?? 'lobby') as SuperTournamentRow['status'],
    current_round: Number(r.current_round ?? 0),
    countdown_ends_at: r.countdown_ends_at ? String(r.countdown_ends_at) : null,
    round_started_at: r.round_started_at ? String(r.round_started_at) : null,
    round_ends_at: r.round_ends_at ? String(r.round_ends_at) : null,
    intermission_ends_at: r.intermission_ends_at ? String(r.intermission_ends_at) : null,
    round_seed: String(r.round_seed ?? 'seed'),
    winner_id: r.winner_id ? String(r.winner_id) : null,
    created_at: String(r.created_at ?? ''),
  });

  const loadTournamentList = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoadingList(false);
      return;
    }
    setLoadingList(true);
    try {
      const { data, error } = await supabase
        .from('super_tournaments')
        .select('*')
        .in('status', ['lobby', 'countdown', 'active', 'intermission', 'finished'])
        .order('created_at', { ascending: false })
        .limit(30);

      if (error) {
        if (error.code === '42P01' || error.message.includes('super_tournaments')) {
          setSchemaMissing(true);
        }
        return;
      }
      setSchemaMissing(false);
      const list = ((data ?? []) as Array<Record<string, unknown>>).map(mapTournament);
      setTournaments(list);

      if (list.length > 0) {
        const { data: pRows } = await supabase
          .from('super_tournament_players')
          .select('tournament_id, status')
          .in(
            'tournament_id',
            list.map((t) => t.id)
          )
          .neq('status', 'left');
        const counts: Record<string, number> = {};
        for (const row of (pRows ?? []) as Array<{ tournament_id: string }>) {
          counts[row.tournament_id] = (counts[row.tournament_id] ?? 0) + 1;
        }
        setPlayerCounts(counts);
      }
    } finally {
      setLoadingList(false);
    }
  }, []);

  const loadActiveRoom = useCallback(
    async (tid: string) => {
      if (!isSupabaseConfigured) return;
      const [{ data: tData }, { data: pData }] = await Promise.all([
        supabase.from('super_tournaments').select('*').eq('id', tid).maybeSingle(),
        supabase
          .from('super_tournament_players')
          .select('*')
          .eq('tournament_id', tid)
          .neq('status', 'left')
          .order('total_points', { ascending: false }),
      ]);

      if (!tData) {
        setRoom(null);
        setActiveId(null);
        setSearchParams({});
        showToast('This tournament was deleted.', 'info');
        void loadTournamentList();
        return;
      }
      const mappedRoom = mapTournament(tData as Record<string, unknown>);
      setRoom(mappedRoom);

      const rawPlayers = (pData ?? []) as Array<Record<string, unknown>>;
      const uids = rawPlayers.map((p) => String(p.user_id));
      const profileMap = new Map<
        string,
        { username: string; display_name: string; avatar_url: string | null }
      >();
      if (uids.length > 0) {
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url')
          .in('id', uids);
        for (const pr of (profs ?? []) as Array<Record<string, unknown>>) {
          profileMap.set(String(pr.id), {
            username: String(pr.username ?? 'player'),
            display_name: String(pr.display_name ?? pr.username ?? 'Player'),
            avatar_url: pr.avatar_url ? String(pr.avatar_url) : null,
          });
        }
      }

      setPlayers(
        rawPlayers.map((r) => {
          const uid = String(r.user_id);
          const pr = profileMap.get(uid);
          return {
            id: String(r.id),
            tournament_id: String(r.tournament_id),
            user_id: uid,
            status: String(r.status) as TournamentPlayerRow['status'],
            total_points: Number(r.total_points ?? 0),
            current_round_score: Number(r.current_round_score ?? 0),
            current_round_correct: Number(r.current_round_correct ?? 0),
            current_round_time_ms: Number(r.current_round_time_ms ?? 0),
            current_round_submitted_at: r.current_round_submitted_at
              ? String(r.current_round_submitted_at)
              : null,
            eliminated_round:
              r.eliminated_round !== null && r.eliminated_round !== undefined
                ? Number(r.eliminated_round)
                : null,
            username: pr?.username ?? 'player',
            display_name: pr?.display_name ?? 'Player',
            avatar_url: pr?.avatar_url ?? null,
          };
        })
      );

      if (
        mappedRoom.status === 'finished' ||
        mappedRoom.status === 'intermission' ||
        mappedRoom.status === 'active'
      ) {
        let roundRows: Array<Record<string, unknown>> | null = null;
        let roundErr: unknown = null;

        const firstRes = await supabase
          .from('super_tournament_rounds')
          .select('round_number, user_id, category, score, correct, total, time_ms')
          .eq('tournament_id', tid)
          .order('round_number', { ascending: true })
          .order('score', { ascending: false })
          .order('time_ms', { ascending: true });

        if (!firstRes.error) {
          roundRows = (firstRes.data ?? []) as unknown as Array<Record<string, unknown>>;
        } else {
          // Older v1 schema uses `category_id` instead of `category` — retry automatically!
          const fallbackRes = await supabase
            .from('super_tournament_rounds')
            .select('round_number, user_id, category_id, score, correct, total, time_ms')
            .eq('tournament_id', tid)
            .order('round_number', { ascending: true })
            .order('score', { ascending: false })
            .order('time_ms', { ascending: true });
          if (!fallbackRes.error) {
            roundRows = (fallbackRes.data ?? []) as unknown as Array<Record<string, unknown>>;
          } else {
            roundErr = fallbackRes.error;
          }
        }

        if (roundErr) {
          setRoundHistoryError(getSupabaseErrorMessage(roundErr) || 'Could not load round scores.');
        } else {
          setRoundHistoryError('');
          setRoundHistory(
            (roundRows ?? []).map((row) => ({
              round_number: Number(row.round_number ?? 1),
              user_id: String(row.user_id ?? ''),
              category: String(row.category ?? row.category_id ?? 'mixed'),
              score: Number(row.score ?? 0),
              correct: Number(row.correct ?? 0),
              total: Number(row.total ?? 20),
              time_ms: Number(row.time_ms ?? 0),
            }))
          );
        }
      } else {
        setRoundHistory([]);
        setRoundHistoryError('');
      }

      if (mappedRoom.status === 'finished' && mappedRoom.winner_id && user?.id) {
        if (celebratedRef.current !== mappedRoom.id && mappedRoom.winner_id === user.id) {
          celebratedRef.current = mappedRoom.id;
          playVictorySfx();
          confetti({
            particleCount: 140,
            spread: 90,
            origin: { y: 0.5 },
            colors: ['#FACC15', '#EC4899', '#7C3AED', '#22D3EE'],
          });
        }
        void refreshSuperProgressForUser(user.id, { isFounder }).then((p) => {
          setLocalProgress(p);
          setSuperProgressCache(p);
        });
        notifyWalletRefresh();
      }
    },
    [user?.id, isFounder]
  );

  useEffect(() => {
    void loadTournamentList();
  }, [loadTournamentList]);

  useEffect(() => {
    if (!activeId) return;
    void loadActiveRoom(activeId);

    const ch = supabase
      .channel(`super-tournament-${activeId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'super_tournaments', filter: `id=eq.${activeId}` },
        () => void loadActiveRoom(activeId)
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'super_tournament_players',
          filter: `tournament_id=eq.${activeId}`,
        },
        () => void loadActiveRoom(activeId)
      )
      .subscribe();

    // Lightweight polling fallback so devices never stall on missed Realtime packets
    const pollId = window.setInterval(() => {
      void loadActiveRoom(activeId);
    }, 5000);

    return () => {
      window.clearInterval(pollId);
      void supabase.removeChannel(ch);
    };
  }, [activeId, loadActiveRoom]);

  // Server-authoritative state advancement when countdown, intermission, or round clock reaches 0
  useEffect(() => {
    if (!room || !isSupabaseConfigured) return;

    const countdownDue =
      room.status === 'countdown' &&
      room.countdown_ends_at &&
      nowMs >= new Date(room.countdown_ends_at).getTime();

    const intermissionDue =
      room.status === 'intermission' &&
      room.intermission_ends_at &&
      nowMs >= new Date(room.intermission_ends_at).getTime();

    // Wait an extra 6s after round_ends_at before advancing state so every player's
    // submit_super_round_score RPC finishes landing before the room locks/advances!
    const roundDue =
      room.status === 'active' &&
      room.round_ends_at &&
      nowMs >= new Date(room.round_ends_at).getTime() + 6000;

    if (countdownDue || intermissionDue || roundDue) {
      const key = `${room.id}:${room.status}:${room.current_round}:${room.intermission_ends_at ?? room.round_ends_at ?? ''}`;
      if (advanceCalledRef.current !== key) {
        advanceCalledRef.current = key;
        void supabase
          .rpc('advance_super_tournament_state', { p_tournament_id: room.id })
          .then(() => loadActiveRoom(room.id));
      }
    }
  }, [loadActiveRoom, nowMs, room]);

  const myPlayer = useMemo(
    () => players.find((p) => p.user_id === user?.id) ?? null,
    [players, user?.id]
  );
  const isCreator = Boolean(room && user && room.creator_id === user.id);
  const isModerator = Boolean(room && user && room.moderator_id && room.moderator_id === user.id);
  const canManageRoom = isCreator || isModerator || isFounder;
  const canAssignMod = isCreator || isFounder;
  // Every playing participant + hosts/co-hosts/admins can open the Live Studio & recording tools (when enabled by Admin)
  const canAccessStudio = gamesLiveStreamEnabled && Boolean(myPlayer || canManageRoom);
  const moderatorPlayer = useMemo(
    () =>
      room?.moderator_id ? players.find((p) => p.user_id === room.moderator_id) ?? null : null,
    [players, room?.moderator_id]
  );
  const lobbyReadyCount = useMemo(
    () => players.filter((p) => p.status === 'joined' || p.status === 'playing').length,
    [players]
  );
  const myRank = useMemo(() => {
    if (!user?.id || players.length === 0) return null;
    const sorted = [...players].sort((a, b) => {
      if (a.status === 'winner' && b.status !== 'winner') return -1;
      if (b.status === 'winner' && a.status !== 'winner') return 1;
      if (b.total_points !== a.total_points) return b.total_points - a.total_points;
      return a.current_round_time_ms - b.current_round_time_ms;
    });
    const idx = sorted.findIndex((p) => p.user_id === user.id);
    return idx >= 0 ? idx + 1 : null;
  }, [players, user?.id]);

  // Room-level persistent camera & optional mic stream (survives Lobby -> Round -> Spectator)
  const myLiveDisplayName =
    myPlayer?.display_name ??
    String(user?.user_metadata?.display_name ?? user?.email?.split('@')[0] ?? 'Player');
  const liveCam = useTournamentLiveCam({
    tournamentId: activeId && room ? room.id : null,
    userId: user?.id ?? null,
    displayName: myLiveDisplayName,
    avatarUrl: myPlayer?.avatar_url,
    enabled: gamesLiveStreamEnabled,
  });
  const peerRx = useTournamentPeerReceivers({
    tournamentId: activeId && room ? room.id : null,
    userId: user?.id ?? null,
    enabled: gamesLiveStreamEnabled,
  });

  useEffect(() => {
    if (!gamesLiveStreamEnabled && liveStudioOpen) {
      setLiveStudioOpen(false);
    }
  }, [gamesLiveStreamEnabled, liveStudioOpen]);

  // Start playing current synchronized round (brand-new questions with 0% overlap with solo games)
  const beginKnockoutRound = useCallback(async () => {
    if (!room || room.status !== 'active' || !myPlayer || myPlayer.status !== 'playing') return;
    if (myPlayer.current_round_submitted_at) return;

    const totalRoomRounds = clampTournamentRounds(room.categories.length || TOURNAMENT_DEFAULT_ROUNDS);
    const roomQCount = parseQuestionsPerRound(room.rules);
    const catIdx = Math.max(0, Math.min(totalRoomRounds - 1, room.current_round - 1));
    const catId = room.categories[catIdx];
    if (!catId) return;

    const currentRoomDiff = parseTournamentDifficulty(room.rules);
    const currentDiffMeta = getTournamentDifficultyMeta(currentRoomDiff);
    const roundSeed = `${room.round_seed}-r${room.current_round}`;
    const cacheKey = `super_deck_cache_v3_${room.id}_r${room.current_round}_${currentRoomDiff}_q${roomQCount}_${room.round_seed}`;

    setPlayingRoundNum(room.current_round);
    setRoundLoading(true);
    setDeckLoadProgress({ loaded: 0, target: roomQCount });
    slotResultsRef.current = {};
    setLockedChoice(null);
    setQImageError(false);
    autoSubmittedRoundRef.current = '';
    tapCountRef.current = 0;
    setTapCount(0);
    tapSubmittedRef.current = '';

    try {
      let deck: TournamentQuestion[] | null = null;

      // Check session cache first (helps fast reconnects within the same round)
      try {
        const cachedRaw = sessionStorage.getItem(cacheKey);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw) as TournamentQuestion[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            deck = parsed;
          }
        }
      } catch {
        // ignore cache read errors
      }

      if (!deck) {
        const aiCategoryMap: Partial<Record<string, AiQuizCategory>> = {
          'game-trivia': 'trivia',
          'game-emoji': 'emoji',
          'game-sheng': 'sheng',
        };
        const aiCat = aiCategoryMap[catId];
        if (isCreator || !isSupabaseConfigured) {
          // Load GLOBAL 30-tournament zero-repeat ledger (questions & answers across ALL creators)
          const exclusions = await fetchTournamentExclusions({
            tournamentId: room.id,
            categoryId: catId,
          });
          let aiQuestions: TournamentQuestion[] = [];
          if (aiCat && isSupabaseConfigured && user) {
            try {
              const excludeQList = Array.from(
                new Set([
                  ...getAiUsedQuestions(),
                  ...Array.from(readTournamentUsedKeys()),
                  ...Array.from(exclusions.questionKeys),
                ])
              ).slice(-180);
              const excludeAList = Array.from(exclusions.answerKeys).slice(-180);
              const aiPromise = generateAiGameQuiz({
                level: currentRoomDiff,
                category: aiCat,
                count: roomQCount,
                excludeQuestions: excludeQList,
                excludeAnswers: excludeAList,
              });
              const timeoutPromise = new Promise<null>((resolve) =>
                window.setTimeout(() => resolve(null), 18000)
              );
              const aiRes = await Promise.race([aiPromise, timeoutPromise]);
              if (aiRes && Array.isArray(aiRes.questions) && aiRes.questions.length > 0) {
                aiQuestions = aiRes.questions.map((q) => ({
                  id: q.id,
                  playKind: 'trivia-mcq',
                  prompt: q.question,
                  clue: q.clue,
                  emojiDisplay: q.emoji,
                  badgeLabel:
                    aiCat === 'sheng'
                      ? 'Sheng Slang'
                      : aiCat === 'emoji'
                        ? 'Emoji Puzzle'
                        : q.tag || 'AI Fresh',
                  answer: q.answer,
                  options: secureShuffle([...q.options]),
                }));
              }
            } catch {
              // Gracefully fall back to curated difficulty-matched bank
            }
          }

          const needed = Math.max(0, roomQCount - aiQuestions.length);
          let fallbackDeck: TournamentQuestion[] = [];
          if (needed > 0) {
            fallbackDeck = await buildTournamentRoundQuestions(
              catId,
              roundSeed,
              needed + 8,
              (loaded, target) =>
                setDeckLoadProgress({
                  loaded: Math.min(roomQCount, aiQuestions.length + loaded),
                  target: Math.max(roomQCount, aiQuestions.length + target),
                }),
              {
                useLocalHistory: true,
                difficulty: currentRoomDiff,
                excludedQuestionKeys: exclusions.questionKeys,
                excludedAnswerKeys: exclusions.answerKeys,
              }
            );
          }

          // Strict 30-tournament zero-repeat check on BOTH questions AND answers (+ unique choices)
          const { deck: mergedDeck } = enforceStrictNoRepeatDeck(
            [...aiQuestions, ...fallbackDeck],
            exclusions.questionKeys,
            exclusions.answerKeys,
            roomQCount
          );

          deck = mergedDeck;
          setAiDeckCount(aiQuestions.filter((q) => mergedDeck.some((m) => m.id === q.id)).length);

          // Record BOTH questions & answers immediately into global 30-tournament ledger + local caches
          if (deck.length > 0 && catId !== 'game-tap-battle') {
            const pairs = deck.map((q) => extractAntiRepeatPair(q));
            void recordTournamentUsedRoundItems({
              tournamentId: room.id,
              categoryId: catId,
              items: pairs,
            });
            recordTournamentUsedKeys(
              pairs.flatMap((p) => [p.questionKey, p.answerKey].filter(Boolean))
            );
            recordAiUsedQuestions(
              pairs.flatMap((p) => [p.questionKey, p.answerKey].filter(Boolean))
            );
          }

          if (isSupabaseConfigured && deck.length > 0) {
            const ch = supabase.channel(`super-deck-${room.id}-r${room.current_round}`);
            void ch.subscribe((status) => {
              if (status === 'SUBSCRIBED') {
                void ch.send({
                  type: 'broadcast',
                  event: 'deck:sync',
                  payload: { seed: roundSeed, deck },
                });
                window.setTimeout(() => void supabase.removeChannel(ch), 6000);
              }
            });
          }
        } else {
          // Briefly listen for Creator's anti-repeat deck broadcast, then fall back using global exclusions
          deck = await new Promise<TournamentQuestion[] | null>((resolve) => {
            let settled = false;
            const ch = supabase.channel(`super-deck-${room.id}-r${room.current_round}`);
            const finish = (val: TournamentQuestion[] | null) => {
              if (settled) return;
              settled = true;
              window.clearTimeout(timer);
              void supabase.removeChannel(ch);
              resolve(val);
            };
            const timer = window.setTimeout(() => finish(null), 3200);
            ch.on('broadcast', { event: 'deck:sync' }, ({ payload }) => {
              const p = payload as { seed?: string; deck?: TournamentQuestion[] } | null;
              if (p?.seed === roundSeed && Array.isArray(p.deck) && p.deck.length > 0) {
                finish(p.deck);
              }
            }).subscribe();
          });

          if (!deck) {
            const exclusions = await fetchTournamentExclusions({
              tournamentId: room.id,
              categoryId: catId,
            });
            const rawFallback = await buildTournamentRoundQuestions(
              catId,
              roundSeed,
              roomQCount + 6,
              (loaded, target) => setDeckLoadProgress({ loaded, target }),
              {
                useLocalHistory: true,
                difficulty: currentRoomDiff,
                excludedQuestionKeys: exclusions.questionKeys,
                excludedAnswerKeys: exclusions.answerKeys,
              }
            );
            deck = enforceStrictNoRepeatDeck(
              rawFallback,
              exclusions.questionKeys,
              exclusions.answerKeys,
              roomQCount
            ).deck;
          }
          // Mirror finalized round items locally so every participant's browser stays repeat-free too
          if (deck.length > 0 && catId !== 'game-tap-battle') {
            const pairs = deck.map((q) => extractAntiRepeatPair(q));
            void recordTournamentUsedRoundItems({
              tournamentId: room.id,
              categoryId: catId,
              items: pairs,
            });
            recordTournamentUsedKeys(
              pairs.flatMap((p) => [p.questionKey, p.answerKey].filter(Boolean))
            );
          }
          setAiDeckCount(deck.filter((q) => q.id.startsWith('ai-')).length);
        }
      } else {
        setAiDeckCount(deck.filter((q) => q.id.startsWith('ai-')).length);
      }

      if (!deck || deck.length === 0) {
        throw new Error('empty_deck');
      }

      try {
        sessionStorage.setItem(cacheKey, JSON.stringify(deck));
      } catch {
        // ignore quota
      }

      if (catId !== 'game-tap-battle') {
        const playedPairs = deck.map((q) => extractAntiRepeatPair(q));
        const playedKeys = playedPairs.flatMap((p) =>
          [p.questionKey, p.answerKey].filter(Boolean)
        );
        recordTournamentUsedKeys(playedKeys);
        recordAiUsedQuestions(playedKeys);
      }

      setRoundDeck(deck);
      setQIdx(0);
      setRoundScore(0);
      setRoundCorrect(0);
      setRoundStreak(0);
      setQFeedback(null);
      setQImageLoaded(false);
      setQTimeLeft(currentDiffMeta.questionSeconds);

      if (deck[0]?.playKind === 'tap-battle') {
        setTapEndsAtMs(Date.now() + 25000);
      } else {
        setTapEndsAtMs(0);
      }

      roundStartedAtRef.current = room.round_started_at
        ? new Date(room.round_started_at).getTime()
        : room.round_ends_at
          ? new Date(room.round_ends_at).getTime() - currentDiffMeta.roundDurationSec * 1000
          : Date.now();
    } catch {
      showToast('Could not load round questions. Tap Play Round to retry.', 'error');
      autoLaunchedKeyRef.current = '';
      setPlayingRoundNum(null);
    } finally {
      setRoundLoading(false);
      setDeckLoadProgress(null);
    }
  }, [isCreator, myPlayer, room, showToast, user]);

  // Keep players smoothly inside the match: automatically launch each active round
  useEffect(() => {
    if (!room || room.status !== 'active' || !myPlayer) return;
    if (myPlayer.status !== 'playing' || myPlayer.current_round_submitted_at) return;
    if (playingRoundNum !== null) return;

    const launchKey = `${room.id}:r${room.current_round}`;
    if (autoLaunchedKeyRef.current === launchKey) return;
    autoLaunchedKeyRef.current = launchKey;
    void beginKnockoutRound();
  }, [beginKnockoutRound, myPlayer, playingRoundNum, room]);

  // Reset playing state automatically if player gets eliminated server-side
  useEffect(() => {
    if (myPlayer?.status === 'eliminated' && playingRoundNum !== null) {
      setPlayingRoundNum(null);
      showToast(
        `Eliminated in Round ${myPlayer.eliminated_round ?? room?.current_round ?? '?'} — staying live to watch the Finals!`,
        'info'
      );
    }
  }, [myPlayer?.eliminated_round, myPlayer?.status, playingRoundNum, room?.current_round, showToast]);

  const syncScorecardFromDeck = useCallback(
    (roundNum: number, upToCount: number) => {
      if (!room || !user || roundDeck.length === 0) return;
      const catIdx = Math.max(0, Math.min(5, roundNum - 1));
      const catMeta = getTournamentCategoryMeta(room.categories[catIdx] ?? '');
      const count = Math.max(0, Math.min(roundDeck.length, upToCount));
      const roundEntries: QuestionScoreEntry[] = [];
      for (let i = 0; i < count; i += 1) {
        const q = roundDeck[i];
        const res = slotResultsRef.current[i];
        roundEntries.push({
          round: roundNum,
          categoryTitle: catMeta?.shortTitle ?? `Round ${roundNum}`,
          categoryEmoji: catMeta?.emoji ?? '🎯',
          qIndex: i + 1,
          promptAnswer:
            q.playKind === 'tap-battle'
              ? `Tap Fever (${tapCountRef.current} taps)`
              : q.playKind === 'trivia-mcq' || q.playKind === 'confession-pick' || q.playKind === 'truth-dare'
                ? `${q.prompt.slice(0, 44)} → ${q.answer}`
                : q.answer,
          pickedChoice: res?.choice ?? null,
          correct: Boolean(res?.correct),
          points: res?.pts ?? 0,
          responseSec: res ? res.responseSec : null,
          streakAtQ: res?.streakAtQ ?? 0,
        });
      }
      setScorecardEntries((prev) => {
        const others = prev.filter((e) => e.round !== roundNum);
        const merged = [...others, ...roundEntries].sort((a, b) =>
          a.round !== b.round ? a.round - b.round : a.qIndex - b.qIndex
        );
        saveScorecardEntries(room.id, user.id, merged);
        return merged;
      });
    },
    [room, roundDeck, user]
  );

  const submitRoundToServer = useCallback(
    async (
      finalScore: number,
      finalCorrect: number,
      overrideTotalQuestions?: number,
      overrideRoundNum?: number
    ) => {
      const targetRound = overrideRoundNum ?? playingRoundNum;
      if (!room || !user || targetRound === null) return;
      const catId = room.categories[Math.max(0, Math.min(5, targetRound - 1))];
      const elapsedMs = Math.max(500, Date.now() - roundStartedAtRef.current);
      setPlayingRoundNum(null);

      // Persist round total locally immediately so your scorecard/results never show 0 on transient sync errors
      try {
        const key = `theophilux_round_scores_v1_${room.id}_${user.id}`;
        const raw = localStorage.getItem(key);
        const map = raw ? (JSON.parse(raw) as Record<string, { score: number; correct: number; total: number; time_ms: number }>) : {};
        const prev = map[String(targetRound)];
        if (!prev || finalScore >= prev.score) {
          map[String(targetRound)] = {
            score: finalScore,
            correct: finalCorrect,
            total: Math.max(1, overrideTotalQuestions ?? roundDeck.length),
            time_ms: elapsedMs,
          };
          localStorage.setItem(key, JSON.stringify(map));
        }
      } catch {
        // ignore storage errors
      }

      try {
        const { data, error } = await supabase.rpc('submit_super_round_score', {
          p_tournament_id: room.id,
          p_round: targetRound,
          p_category: catId,
          p_score: finalScore,
          p_correct: finalCorrect,
          p_total: Math.max(1, overrideTotalQuestions ?? roundDeck.length),
          p_time_ms: elapsedMs,
        });
        if (error) throw error;
        const ptsGain = Number((data as Record<string, unknown> | null)?.points_earned ?? 0);
        showToast(
          ptsGain > 0
            ? `Round ${targetRound} saved (${finalScore} pts)! +${ptsGain} Super Points 🔥`
            : `Round ${targetRound} score saved (${finalScore} pts)!`,
          'success'
        );
        void loadActiveRoom(room.id);
        void refreshSuperProgressForUser(user.id, { isFounder }).then((p) => {
          setLocalProgress(p);
          setSuperProgressCache(p);
        });
      } catch (err) {
        const msg = getSupabaseErrorMessage(err);
        showToast(
          msg.toLowerCase().includes('category') || msg.toLowerCase().includes('submitted_at')
            ? `Score (${finalScore} pts) kept locally — run v7 SQL fix in Supabase to save to leaderboard.`
            : msg
              ? `Round ${targetRound} submit issue: ${msg}`
              : 'Could not submit round score right now.',
          'error'
        );
      }
    },
    [isFounder, loadActiveRoom, playingRoundNum, room, roundDeck.length, showToast, user]
  );

  // If the server already moved to intermission / next round / finished, FLUSH any answered points before closing!
  useEffect(() => {
    if (playingRoundNum === null || !room) return;
    const closingForServerTransition =
      room.status === 'finished' ||
      room.status === 'intermission' ||
      (room.status === 'active' && room.current_round > playingRoundNum);
    if (!closingForServerTransition) return;

    if (nextQTimerRef.current !== null) {
      window.clearTimeout(nextQTimerRef.current);
      nextQTimerRef.current = null;
    }
    syncScorecardFromDeck(playingRoundNum, roundDeck.length);

    const submitKey = `${room.id}:r${playingRoundNum}`;
    if (autoSubmittedRoundRef.current !== submitKey) {
      const results = Object.values(slotResultsRef.current);
      const finalScore = results.reduce((sum, r) => sum + r.pts, 0);
      const finalCorrect = results.reduce((sum, r) => sum + (r.correct ? 1 : 0), 0);
      if (results.length > 0 && finalScore > 0) {
        autoSubmittedRoundRef.current = submitKey;
        void submitRoundToServer(finalScore, finalCorrect, undefined, playingRoundNum);
        return;
      }
    }

    setPlayingRoundNum(null);
    if (room.status === 'active' && room.current_round > playingRoundNum) {
      const totalR = clampTournamentRounds(room.categories.length || TOURNAMENT_DEFAULT_ROUNDS);
      showToast(
        `Round ${playingRoundNum} ended! Launching Round ${room.current_round} of ${totalR}…`,
        'info'
      );
    }
  }, [playingRoundNum, room, roundDeck.length, showToast, submitRoundToServer, syncScorecardFromDeck]);

  const roomTotalRounds = useMemo(
    () => clampTournamentRounds(room?.categories?.length || TOURNAMENT_DEFAULT_ROUNDS),
    [room?.categories?.length]
  );
  const roomQuestionsPerRound = useMemo(
    () => parseQuestionsPerRound(room?.rules),
    [room?.rules]
  );
  const roomDifficulty = useMemo<TournamentDifficulty>(
    () => parseTournamentDifficulty(room?.rules),
    [room?.rules]
  );
  const roomDiffMeta = useMemo(
    () => getTournamentDifficultyMeta(roomDifficulty),
    [roomDifficulty]
  );
  const roomQuestionSeconds = roomDiffMeta.questionSeconds;
  const roomSlotSeconds = roomQuestionSeconds + REVEAL_SECONDS;
  const roomSyncTotalSec = roomQuestionsPerRound * roomSlotSeconds;

  // Match actual server window (`round_ends_at - round_started_at`) so 10..30 question rounds stay synced cleanly!
  const serverRoundSpanSec = useMemo(() => {
    if (!room || room.status !== 'active' || !room.round_started_at || !room.round_ends_at) {
      return roomSyncTotalSec;
    }
    const span =
      (new Date(room.round_ends_at).getTime() - new Date(room.round_started_at).getTime()) / 1000;
    return span >= 60 && span <= 1250 ? span : roomSyncTotalSec;
  }, [room, roomSyncTotalSec]);

  const effectiveSlotSeconds =
    serverRoundSpanSec < roomSyncTotalSec
      ? Math.max(8, (serverRoundSpanSec - 4) / Math.max(1, roomQuestionsPerRound))
      : roomSlotSeconds;
  const effectiveQuestionSeconds =
    serverRoundSpanSec < roomSyncTotalSec
      ? Math.max(5, effectiveSlotSeconds - REVEAL_SECONDS)
      : roomQuestionSeconds;

  // Server-synchronized question clock: EVERY player sees the EXACT same question # and countdown together!
  const syncRoundStartMs = useMemo(() => {
    if (!room || room.status !== 'active') return 0;
    if (room.round_started_at) return new Date(room.round_started_at).getTime();
    if (room.round_ends_at) {
      return new Date(room.round_ends_at).getTime() - serverRoundSpanSec * 1000;
    }
    return roundStartedAtRef.current;
  }, [room, serverRoundSpanSec]);

  useEffect(() => {
    if (playingRoundNum === null || roundLoading || roundDeck.length === 0 || !room) return;
    if (roundDeck[0]?.playKind === 'tap-battle') return;
    if (!syncRoundStartMs) return;

    const elapsedSec = Math.max(0, (nowMs - syncRoundStartMs) / 1000);
    const totalSlots = roundDeck.length;
    const rawSlotIdx = Math.floor(elapsedSec / effectiveSlotSeconds);
    const serverClosingSoon = Boolean(
      room.round_ends_at && new Date(room.round_ends_at).getTime() - nowMs <= 3000
    );

    if (rawSlotIdx >= totalSlots || serverClosingSoon) {
      const submitKey = `${room.id}:r${playingRoundNum}`;
      if (autoSubmittedRoundRef.current !== submitKey) {
        autoSubmittedRoundRef.current = submitKey;
        syncScorecardFromDeck(playingRoundNum, totalSlots);
        const results = Object.values(slotResultsRef.current);
        const finalScore = results.reduce((sum, r) => sum + r.pts, 0);
        const finalCorrect = results.reduce((sum, r) => sum + (r.correct ? 1 : 0), 0);
        playRoundClearSfx();
        void submitRoundToServer(finalScore, finalCorrect);
      }
      return;
    }

    const inSlotSec = elapsedSec - rawSlotIdx * effectiveSlotSeconds;
    const revealNow = inSlotSec >= effectiveQuestionSeconds;
    const remaining = revealNow
      ? Math.max(0, effectiveSlotSeconds - inSlotSec)
      : Math.max(0, effectiveQuestionSeconds - inSlotSec);

    if (rawSlotIdx !== qIdx) {
      const upcomingImg = roundDeck[rawSlotIdx + 1]?.imageUrl;
      if (upcomingImg) preloadGameImage(upcomingImg);
      setQIdx(rawSlotIdx);
      setQFeedback(null);
      setLockedChoice(null);
      setQImageLoaded(false);
      setQImageError(false);
    }
    setQTimeLeft(remaining);

    if (revealNow) {
      const q = roundDeck[rawSlotIdx];
      if (q && !qFeedback) {
        syncScorecardFromDeck(playingRoundNum, rawSlotIdx + 1);
        const picked = slotResultsRef.current[rawSlotIdx];
        const results = Object.values(slotResultsRef.current);
        setRoundScore(results.reduce((sum, r) => sum + r.pts, 0));
        setRoundCorrect(results.reduce((sum, r) => sum + (r.correct ? 1 : 0), 0));
        const revealLabel =
          q.playKind === 'dilemma-pick'
            ? picked?.choice || q.answer
            : q.playKind === 'confession-pick'
              ? picked?.choice || 'Recorded!'
              : q.answer;
        setQFeedback({
          correct: Boolean(picked?.correct),
          answer: revealLabel,
          choice: picked?.choice,
          pts: picked?.pts ?? 0,
          breakdown:
            picked && picked.correct
              ? `${roomDiffMeta.label} ${roomDiffMeta.pointsMultiplier.toFixed(2).replace(/\.00$/, '.0')}× · ${picked.responseSec}s`
              : undefined,
        });
      }
    } else if (qFeedback) {
      setQFeedback(null);
    }
  }, [
    effectiveQuestionSeconds,
    effectiveSlotSeconds,
    nowMs,
    playingRoundNum,
    qFeedback,
    qIdx,
    room,
    roomDiffMeta.label,
    roomDiffMeta.pointsMultiplier,
    roundDeck,
    roundLoading,
    submitRoundToServer,
    syncRoundStartMs,
    syncScorecardFromDeck,
  ]);

  // Tap Battle 25s timer auto-submission
  const tapSecLeft = tapEndsAtMs > 0 ? Math.max(0, Math.ceil((tapEndsAtMs - nowMs) / 1000)) : 0;

  useEffect(() => {
    if (
      playingRoundNum === null ||
      roundLoading ||
      !room ||
      roundDeck[0]?.playKind !== 'tap-battle' ||
      tapEndsAtMs <= 0
    ) {
      return;
    }
    if (nowMs >= tapEndsAtMs) {
      const tapKey = `${room.id}:tap:r${playingRoundNum}`;
      if (tapSubmittedRef.current !== tapKey) {
        tapSubmittedRef.current = tapKey;
        const taps = tapCountRef.current;
        const milestones = Math.min(20, Math.max(taps > 0 ? 1 : 0, Math.floor(taps / 8)));
        const rawPts = Math.min(milestones * 300, taps * 16);
        const pts = Math.round(rawPts * roomDiffMeta.pointsMultiplier);
        slotResultsRef.current[0] = {
          choice: `${taps} taps (${milestones}/20 targets · ${roomDiffMeta.label})`,
          correct: milestones > 0,
          pts,
          responseSec: 25,
          streakAtQ: milestones,
        };
        setRoundScore(pts);
        setRoundCorrect(milestones);
        syncScorecardFromDeck(playingRoundNum, 1);
        void submitRoundToServer(pts, milestones, 20);
      }
    }
  }, [
    nowMs,
    playingRoundNum,
    room,
    roomDiffMeta.label,
    roomDiffMeta.pointsMultiplier,
    roundDeck,
    roundLoading,
    submitRoundToServer,
    syncScorecardFromDeck,
    tapEndsAtMs,
  ]);

  const handleSelectChoice = (choice: string | null) => {
    const currentQ = roundDeck[qIdx];
    if (!currentQ || qFeedback || lockedChoice?.slot === qIdx || !choice) return;

    let isCorrect = false;
    if (currentQ.playKind === 'dilemma-pick' || currentQ.playKind === 'confession-pick') {
      isCorrect = true;
    } else if (currentQ.playKind === 'truth-dare') {
      isCorrect = !choice.startsWith('Pass');
    } else {
      isCorrect = choice === currentQ.answer;
    }

    const nextStreak = isCorrect ? roundStreak + 1 : 0;
    const calc = isCorrect
      ? calculateTournamentQuestionPoints({
          difficulty: roomDifficulty,
          timeLeft: qTimeLeft,
          nextStreak,
        })
      : { total: 0, base: 0, speedBonus: 0, streakBonus: 0 };
    const pts = calc.total;
    const responseSec = Number(Math.max(0.1, roomQuestionSeconds - qTimeLeft).toFixed(1));

    slotResultsRef.current[qIdx] = {
      choice,
      correct: isCorrect,
      pts,
      responseSec,
      streakAtQ: nextStreak,
    };
    setRoundStreak(nextStreak);
    setLockedChoice({ slot: qIdx, choice, correct: isCorrect, pts });
  };

  const currentQ = roundDeck[qIdx] ?? null;
  const currentQChoices = useMemo(() => {
    if (!currentQ) return [];
    return currentQ.options ?? [];
  }, [currentQ]);

  const localChallengeSnapshot = useMemo<LiveChallengeSnapshot | null>(() => {
    if (!room || !user || playingRoundNum === null || !currentQ) return null;
    const catId = room.categories[Math.max(0, Math.min(5, playingRoundNum - 1))];
    const meta = catId ? getTournamentCategoryMeta(catId) : null;
    return {
      playerId: user.id,
      playerName: myLiveDisplayName,
      categoryTitle: meta?.title ?? 'Challenge',
      categoryEmoji: meta?.emoji ?? '🎮',
      round: playingRoundNum,
      qIdx,
      totalQ: roundDeck.length,
      timeLeft: currentQ.playKind === 'tap-battle' ? tapSecLeft : qTimeLeft,
      score:
        currentQ.playKind === 'tap-battle'
          ? Math.round(
              Math.min(Math.min(20, Math.floor(tapCount / 8)) * 300, tapCount * 16) *
                roomDiffMeta.pointsMultiplier
            )
          : roundScore,
      imageUrl: currentQ.imageUrl || '',
      maskMode: currentQ.maskMode ?? meta?.defaultMask ?? 'none',
      choices: currentQChoices,
      feedback: qFeedback ?? null,
      updatedAt: Date.now(),
    };
  }, [
    currentQ,
    currentQChoices,
    myLiveDisplayName,
    playingRoundNum,
    qFeedback,
    qIdx,
    qTimeLeft,
    room,
    roundDeck.length,
    roundScore,
    tapCount,
    tapSecLeft,
    user,
  ]);

  // Broadcast live challenge screen snapshot to Admin Tournament Live Studio (throttled ~1s)
  const liveChallengeChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastChallengeEmitRef = useRef<number>(0);

  useEffect(() => {
    if (!gamesLiveStreamEnabled || !room || playingRoundNum === null || !isSupabaseConfigured || !user) {
      if (liveChallengeChannelRef.current) {
        void supabase.removeChannel(liveChallengeChannelRef.current);
        liveChallengeChannelRef.current = null;
      }
      return;
    }
    const ch = supabase.channel(getTournamentLiveScreenChannelName(room.id), {
      config: { broadcast: { self: false } },
    });
    liveChallengeChannelRef.current = ch;
    void ch.subscribe();
    return () => {
      void supabase.removeChannel(ch);
      liveChallengeChannelRef.current = null;
    };
  }, [gamesLiveStreamEnabled, playingRoundNum, room, user]);

  useEffect(() => {
    const ch = liveChallengeChannelRef.current;
    if (!ch || !room || !user || playingRoundNum === null || !currentQ) return;
    const now = Date.now();
    // Always emit immediately on question change or feedback, throttle pure timer ticks to 1s
    if (!qFeedback && now - lastChallengeEmitRef.current < 900) return;
    lastChallengeEmitRef.current = now;

    const catId = room.categories[Math.max(0, Math.min(5, playingRoundNum - 1))];
    const meta = catId ? getTournamentCategoryMeta(catId) : null;
    const payload: LiveChallengeSnapshot = {
      playerId: user.id,
      playerName:
        myPlayer?.display_name ??
        String(user.user_metadata?.display_name ?? user.email?.split('@')[0] ?? 'Player'),
      categoryTitle: meta?.title ?? 'Challenge',
      categoryEmoji: meta?.emoji ?? '🎮',
      round: playingRoundNum,
      qIdx,
      totalQ: roundDeck.length,
      timeLeft: currentQ.playKind === 'tap-battle' ? tapSecLeft : qTimeLeft,
      score:
        currentQ.playKind === 'tap-battle'
          ? Math.round(
              Math.min(Math.min(20, Math.floor(tapCount / 8)) * 300, tapCount * 16) *
                roomDiffMeta.pointsMultiplier
            )
          : roundScore,
      imageUrl: currentQ.imageUrl || '',
      maskMode: currentQ.maskMode ?? meta?.defaultMask ?? 'none',
      choices: currentQChoices,
      feedback: qFeedback ?? null,
      updatedAt: now,
    };
    void ch.send({ type: 'broadcast', event: 'challenge:state', payload });
  }, [
    currentQ,
    currentQChoices,
    myPlayer?.display_name,
    playingRoundNum,
    qFeedback,
    qIdx,
    qTimeLeft,
    room,
    roundDeck.length,
    roundScore,
    tapCount,
    tapSecLeft,
    user,
  ]);

  // Anti-cheat tab-switch / focus-loss alerts emitted to Host Live Studio during active rounds
  const tabSwitchCountRef = useRef<number>(0);
  const lastTabAlertAtRef = useRef<number>(0);
  const qIdxRef = useRef<number>(0);
  qIdxRef.current = qIdx;

  useEffect(() => {
    if (playingRoundNum === null) {
      tabSwitchCountRef.current = 0;
      return;
    }
    if (!room || !user || !isSupabaseConfigured) return;

    const emitTabSwitch = () => {
      const now = Date.now();
      if (now - lastTabAlertAtRef.current < 900) return;
      lastTabAlertAtRef.current = now;
      tabSwitchCountRef.current += 1;
      const count = tabSwitchCountRef.current;
      const ch = liveChallengeChannelRef.current;
      if (ch) {
        const payload: LiveTabSwitchAlertPayload = {
          userId: user.id,
          displayName: myLiveDisplayName,
          round: playingRoundNum,
          qIdx: qIdxRef.current,
          count,
          at: now,
        };
        void ch.send({ type: 'broadcast', event: 'cheat:tab-switch', payload });
      }
      showToast(`Stay on the match screen — tab switch flagged for host (${count}×).`, 'info');
    };

    const onVisibility = () => {
      if (document.hidden) emitTabSwitch();
    };
    const onBlur = () => {
      emitTabSwitch();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
    };
  }, [myLiveDisplayName, playingRoundNum, room, showToast, user]);

  const buildRandomLineup = (count: number): TournamentGameId[] => {
    const safeCount = clampTournamentRounds(count);
    const ids = TOURNAMENT_CATEGORIES.map((c) => c.id);
    const result: TournamentGameId[] = [];
    while (result.length < safeCount) {
      const batch = secureShuffle([...ids]);
      for (const id of batch) {
        if (result.length >= safeCount) break;
        result.push(id);
      }
    }
    return result;
  };

  const applyHostRoundCount = (nextCount: number) => {
    const safeCount = clampTournamentRounds(nextCount);
    setHostRoundCount(safeCount);
    setSelectedCats((prev) => {
      if (prev.length === safeCount) return prev;
      if (prev.length > safeCount) return prev.slice(0, safeCount);
      const next = [...prev];
      const pool = secureShuffle(TOURNAMENT_CATEGORIES.map((c) => c.id));
      for (const id of pool) {
        if (next.length >= safeCount) break;
        if (!next.includes(id)) next.push(id);
      }
      // If more than 14 rounds requested (e.g. 15), repeat fresh picks to fill slot
      while (next.length < safeCount) {
        next.push(pool[next.length % pool.length]);
      }
      return next;
    });
  };

  const applyHostQuestionsPerRound = (nextQ: number) => {
    const safeQ = clampQuestionsPerRound(nextQ);
    setHostQuestionsPerRound(safeQ);
    setHostRoundSec(computeTournamentRoundDurationSec(hostDifficulty, safeQ));
  };

  const toggleHostCategory = (catId: TournamentGameId) => {
    const idx = selectedCats.lastIndexOf(catId);
    if (idx !== -1 && selectedCats.length === hostRoundCount) {
      setSelectedCats((prev) => {
        const prevIdx = prev.lastIndexOf(catId);
        if (prevIdx === -1) return prev;
        const copy = [...prev];
        copy.splice(prevIdx, 1);
        return copy;
      });
      return;
    }
    if (selectedCats.length >= hostRoundCount) {
      showToast(
        `Already picked ${hostRoundCount} round${hostRoundCount === 1 ? '' : 's'}. Remove one or raise rounds up to ${TOURNAMENT_MAX_ROUNDS}.`,
        'info'
      );
      return;
    }
    setSelectedCats((prev) => [...prev, catId]);
  };

  const addRepeatCategory = (catId: TournamentGameId) => {
    if (selectedCats.length >= hostRoundCount) {
      showToast(
        `All ${hostRoundCount} round slot${hostRoundCount === 1 ? '' : 's'} are filled.`,
        'info'
      );
      return;
    }
    setSelectedCats((prev) => [...prev, catId]);
  };

  const removeCategoryAt = (slotIdx: number) => {
    setSelectedCats((prev) => prev.filter((_, i) => i !== slotIdx));
  };

  const handleCreateTournament = async () => {
    if (!user || !isSupabaseConfigured) return;
    if (hostTitle.trim().length < 3) {
      showToast('Give your tournament a title (at least 3 letters).', 'info');
      return;
    }
    if (selectedCats.length !== hostRoundCount) {
      showToast(
        `Pick exactly ${hostRoundCount} round${hostRoundCount === 1 ? '' : 's'} to host this Super Tournament.`,
        'info'
      );
      return;
    }

    setCreating(true);
    try {
      const code = generateTournamentCode();
      const computedRoundSec = computeTournamentRoundDurationSec(
        hostDifficulty,
        hostQuestionsPerRound
      );
      const baseRules = stripQuestionsPerRoundRule(stripDifficultyRule(hostRules));
      const savedRules = [
        formatDifficultyRule(hostDifficulty),
        formatQuestionsPerRoundRule(hostQuestionsPerRound),
        ...baseRules,
      ];
      const { data, error } = await supabase
        .from('super_tournaments')
        .insert({
          creator_id: user.id,
          code,
          title: hostTitle.trim(),
          rules: savedRules,
          categories: selectedCats,
          max_players: hostMaxPlayers,
          round_duration_sec: computedRoundSec,
          status: 'lobby',
        })
        .select('id')
        .single();

      if (error) throw error;
      const newId = String((data as { id: string }).id);
      await supabase.rpc('join_super_tournament', { p_tournament_id: newId });

      setActiveId(newId);
      setSearchParams({ id: newId });
      setHostTitle('');
      showToast(`Tournament created! Invite code: ${code}`, 'success');
      void loadTournamentList();
    } catch {
      showToast('Run the Super Tournament SQL migration in Supabase first.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinByCode = async () => {
    const clean = joinCode.trim().toUpperCase();
    if (clean.length < 4 || !isSupabaseConfigured) return;
    setJoiningByCode(true);
    try {
      const { data } = await supabase
        .from('super_tournaments')
        .select('id')
        .eq('code', clean)
        .maybeSingle();
      if (!data?.id) {
        showToast('No tournament found with that code.', 'error');
        return;
      }
      setActiveId(String(data.id));
      setSearchParams({ id: String(data.id) });
      setJoinCode('');
    } finally {
      setJoiningByCode(false);
    }
  };

  const handleJoinRoom = async () => {
    if (!room || !rulesChecked) {
      showToast('Tick the box to agree to the tournament rules first.', 'info');
      return;
    }
    setRoomBusy(true);
    try {
      const { error } = await supabase.rpc('join_super_tournament', { p_tournament_id: room.id });
      if (error) throw error;
      showToast('Joined the knockout bracket! 🔥', 'success');
      await loadActiveRoom(room.id);
    } catch (e) {
      const msg = getSupabaseErrorMessage(e);
      const lower = msg.toLowerCase();
      showToast(
        lower.includes('full')
          ? 'This tournament is full.'
          : lower.includes('started')
            ? 'This tournament has already started.'
            : msg || 'Could not join right now.',
        'error'
      );
    } finally {
      setRoomBusy(false);
    }
  };

  const handleStartCountdown = async () => {
    if (!room || !canManageRoom) return;
    if (lobbyReadyCount < 2) {
      showToast(`Need at least 2 players in the lobby to start (${lobbyReadyCount}/2 ready).`, 'info');
      return;
    }
    setRoomBusy(true);
    try {
      const { error } = await supabase.rpc('start_super_tournament', {
        p_tournament_id: room.id,
        p_countdown_sec: TOURNAMENT_LOBBY_COUNTDOWN_SECONDS,
      });
      if (error) throw error;
      showToast('Live countdown started — get ready! ⏱️', 'success');
      await loadActiveRoom(room.id);
    } catch (e) {
      const msg = getSupabaseErrorMessage(e);
      const lower = msg.toLowerCase();
      if (lower.includes('need_at_least_2_players')) {
        showToast('Need at least 2 players in the lobby to start.', 'info');
      } else if (lower.includes('not_authorized') || lower.includes('not_creator')) {
        showToast('Only the tournament owner or appointed Co-Host can start.', 'error');
      } else if (lower.includes('invalid_status')) {
        showToast('This tournament is no longer in the lobby.', 'info');
      } else if (lower.includes('gen_random_bytes')) {
        showToast('Database update needed: run the latest start_super_tournament SQL patch.', 'error');
      } else if (lower.includes('could not find the function') || lower.includes('does not exist')) {
        showToast('Database update needed: run the latest Super Tournament SQL patch.', 'error');
      } else {
        showToast(msg || 'Could not start the countdown right now.', 'error');
      }
    } finally {
      setRoomBusy(false);
    }
  };

  const handleToggleModerator = async (targetUserId: string) => {
    if (!room || !canAssignMod) return;
    const removing = room.moderator_id === targetUserId;
    setModBusyId(targetUserId);
    try {
      const { error } = await supabase.rpc('set_super_tournament_moderator', {
        p_tournament_id: room.id,
        p_moderator_id: removing ? null : targetUserId,
      });
      if (error) throw error;
      showToast(
        removing
          ? 'Co-Host removed.'
          : 'Co-Host assigned! You + 1 Co-Host can now start & manage.',
        'success'
      );
      await loadActiveRoom(room.id);
    } catch (e) {
      const msg = getSupabaseErrorMessage(e);
      showToast(
        msg.toLowerCase().includes('only_owner')
          ? 'Only the tournament owner can change the Co-Host.'
          : msg || 'Run the latest Super Tournament SQL migration first.',
        'error'
      );
    } finally {
      setModBusyId(null);
    }
  };

  const handleRemovePlayer = async (targetUserId: string, name: string) => {
    if (!room || !canManageRoom) return;
    setModBusyId(targetUserId);
    try {
      const { error } = await supabase.rpc('remove_player_from_super_tournament', {
        p_tournament_id: room.id,
        p_target_user_id: targetUserId,
      });
      if (error) throw error;
      showToast(
        room.status === 'lobby' ? `${name} removed from lobby.` : `${name} eliminated.`,
        'info'
      );
      await loadActiveRoom(room.id);
    } catch (e) {
      const msg = getSupabaseErrorMessage(e);
      showToast(msg || 'Could not remove player right now.', 'error');
    } finally {
      setModBusyId(null);
    }
  };

  const handleConfirmDeleteTournament = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.rpc('delete_super_tournament', {
        p_tournament_id: deleteTarget.id,
      });
      if (error) throw error;
      const wasActive = activeId === deleteTarget.id;
      showToast(`Deleted "${deleteTarget.title}".`, 'success');
      setDeleteTarget(null);
      if (wasActive) {
        setActiveId(null);
        setRoom(null);
        setPlayingRoundNum(null);
        autoLaunchedKeyRef.current = '';
        setSearchParams({});
      }
      await loadTournamentList();
    } catch (e) {
      const msg = getSupabaseErrorMessage(e);
      showToast(msg || 'Could not delete tournament right now.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const loadMemberDirectory = useCallback(async (q: string) => {
    if (!isSupabaseConfigured) return;
    setMemberLoading(true);
    try {
      let query = supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .order('display_name', { ascending: true })
        .limit(25);

      const clean = q.trim().replace(/[%_,]/g, '');
      if (clean) {
        query = query.or(`username.ilike.%${clean}%,display_name.ilike.%${clean}%`);
      }

      const { data } = await query;
      setMemberResults(
        ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
          id: String(row.id),
          username: String(row.username ?? 'player'),
          display_name: String(row.display_name ?? row.username ?? 'Player'),
          avatar_url: row.avatar_url ? String(row.avatar_url) : null,
        }))
      );
    } finally {
      setMemberLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!addPlayersOpen) return;
    const t = window.setTimeout(() => void loadMemberDirectory(memberQuery), 180);
    return () => window.clearTimeout(t);
  }, [addPlayersOpen, loadMemberDirectory, memberQuery]);

  const handleAddMemberToLobby = async (member: SearchableMember) => {
    if (!room || !canManageRoom) return;
    setModBusyId(member.id);
    try {
      const { error } = await supabase.rpc('add_player_to_super_tournament', {
        p_tournament_id: room.id,
        p_target_user_id: member.id,
      });
      if (error) throw error;
      showToast(`Added ${member.display_name} to the tournament!`, 'success');
      await loadActiveRoom(room.id);
    } catch (e) {
      const msg = getSupabaseErrorMessage(e);
      const lower = msg.toLowerCase();
      showToast(
        lower.includes('full')
          ? 'Tournament is full.'
          : lower.includes('started')
            ? 'Tournament already started.'
            : msg || 'Could not add player right now.',
        'error'
      );
    } finally {
      setModBusyId(null);
    }
  };

  const handleConfirmForfeit = async () => {
    if (!room) return;
    setForfeiting(true);
    try {
      const { error } = await supabase.rpc('forfeit_super_tournament_player', {
        p_tournament_id: room.id,
      });
      if (error) throw error;
      setForfeitConfirmOpen(false);
      setPlayingRoundNum(null);
      showToast('You left the match and were automatically eliminated.', 'info');
      await loadActiveRoom(room.id);
    } catch (e) {
      const msg = getSupabaseErrorMessage(e);
      showToast(msg || 'Could not leave the round right now.', 'error');
    } finally {
      setForfeiting(false);
    }
  };

  const handleRematch = async () => {
    if (!room || !user || !isSupabaseConfigured) return;
    setRematchBusy(true);
    try {
      const { data, error } = await supabase.rpc('rematch_super_tournament', {
        p_tournament_id: room.id,
        p_new_code: generateTournamentCode(),
      });
      if (error) throw error;
      const newId = (data as { id?: string } | null)?.id;
      if (!newId) throw new Error('Could not create rematch room.');
      setPlayingRoundNum(null);
      setRoundHistory([]);
      setScorecardEntries([]);
      setActiveId(newId);
      setSearchParams({ id: newId });
      showToast('Rematch lobby created! Share the code to play again.', 'success');
      void loadTournamentList();
    } catch (e) {
      const msg = getSupabaseErrorMessage(e);
      showToast(
        msg.toLowerCase().includes('function')
          ? 'Run the latest tournament SQL migration (v4) in Supabase to enable Rematch.'
          : msg || 'Could not create rematch right now.',
        'error'
      );
    } finally {
      setRematchBusy(false);
    }
  };

  const countdownSecLeft =
    room?.status === 'countdown' && room.countdown_ends_at
      ? Math.max(0, Math.ceil((new Date(room.countdown_ends_at).getTime() - nowMs) / 1000))
      : 0;

  const intermissionSecLeft =
    room?.status === 'intermission' && room.intermission_ends_at
      ? Math.max(0, Math.ceil((new Date(room.intermission_ends_at).getTime() - nowMs) / 1000))
      : 0;

  const roundSecLeft =
    room?.status === 'active' && room.round_ends_at
      ? Math.max(0, Math.ceil((new Date(room.round_ends_at).getTime() - nowMs) / 1000))
      : 0;

  const activeCategoryId =
    room && room.current_round >= 1 ? room.categories[room.current_round - 1] : null;
  const activeCategoryMeta = activeCategoryId ? getTournamentCategoryMeta(activeCategoryId) : null;

  // Explicit 6-Round Cumulative Final Standings (R1 + R2 + R3 + R4 + R5 + R6 decides the Champion!)
  const totalStandings = useMemo<
    Array<TotalPlayerStandingRow & { recordedSum: number; syncedDiff: number; usedLocalFallback: boolean }>
  >(() => {
    if (!room) return [];
    const byUser = new Map<string, RoundHistoryRow[]>();
    for (const row of roundHistory) {
      const list = byUser.get(row.user_id) ?? [];
      list.push(row);
      byUser.set(row.user_id, list);
    }

    // Load local backup for the signed-in player in case older Supabase schema blocked round saves
    let localMap: Record<string, { score: number; correct: number; total: number; time_ms: number }> = {};
    if (user?.id) {
      try {
        const raw = localStorage.getItem(`theophilux_round_scores_v1_${room.id}_${user.id}`);
        if (raw) localMap = JSON.parse(raw) as typeof localMap;
      } catch {
        localMap = {};
      }
    }

    const roundCount = roomTotalRounds;
    const rows = players.map((p) => {
      const pRounds = byUser.get(p.user_id) ?? [];
      const rScores: number[] = Array.from({ length: roundCount }, () => 0);
      let totalCorrect = 0;
      let totalQuestions = 0;
      let totalTimeMs = 0;
      let usedLocalFallback = false;

      // Deduplicate by round_number keeping highest recorded score so duplicate writes never double-count
      const bestByRound = new Map<number, RoundHistoryRow>();
      for (const r of pRounds) {
        const existing = bestByRound.get(r.round_number);
        if (!existing || r.score > existing.score) {
          bestByRound.set(r.round_number, r);
        }
      }

      for (const r of bestByRound.values()) {
        if (r.round_number >= 1 && r.round_number <= roundCount) {
          rScores[r.round_number - 1] = r.score;
        }
        totalCorrect += r.correct;
        totalQuestions += r.total;
        totalTimeMs += r.time_ms;
      }

      // For the signed-in user, fall back to saved local round totals / scorecard entries if DB shows 0
      if (user?.id && p.user_id === user.id) {
        for (let rNum = 1; rNum <= roundCount; rNum += 1) {
          if (rScores[rNum - 1] > 0) continue;
          const saved = localMap[String(rNum)];
          if (saved && saved.score > 0) {
            rScores[rNum - 1] = saved.score;
            totalCorrect += saved.correct;
            totalQuestions += saved.total;
            totalTimeMs += saved.time_ms;
            usedLocalFallback = true;
            continue;
          }
          const scEntries = scorecardEntries.filter((e) => e.round === rNum);
          if (scEntries.length > 0) {
            const scScore = scEntries.reduce((sum, e) => sum + e.points, 0);
            if (scScore > 0) {
              rScores[rNum - 1] = scScore;
              totalCorrect += scEntries.filter((e) => e.correct).length;
              totalQuestions += scEntries.length;
              totalTimeMs += scEntries.reduce((sum, e) => sum + (e.responseSec ?? 0) * 1000, 0);
              usedLocalFallback = true;
            }
          }
        }
      }

      const recordedSum = rScores.reduce((acc, s) => acc + s, 0);
      // Reconcile against authoritative DB total_points so scores never disappear if roundHistory is partial
      const finalPoints = Math.max(recordedSum, p.total_points);
      const syncedDiff = Math.max(0, finalPoints - recordedSum);

      // Graceful fallback when roundHistory rows are missing but player row recorded current round stats
      if (totalQuestions === 0 && (p.current_round_correct > 0 || p.current_round_score > 0)) {
        totalCorrect = p.current_round_correct;
        totalQuestions = roomQuestionsPerRound;
        if (totalTimeMs === 0) totalTimeMs = p.current_round_time_ms;
      }

      return {
        userId: p.user_id,
        displayName: p.display_name || 'Player',
        username: p.username,
        isWinner: room.winner_id === p.user_id || p.status === 'winner',
        roundScores: rScores,
        totalPoints: finalPoints,
        totalCorrect,
        totalQuestions,
        totalTimeMs,
        recordedSum,
        syncedDiff,
        usedLocalFallback,
      };
    });

    rows.sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.totalCorrect !== a.totalCorrect) return b.totalCorrect - a.totalCorrect;
      if (a.totalTimeMs !== b.totalTimeMs) {
        return (a.totalTimeMs || 99999999) - (b.totalTimeMs || 99999999);
      }
      if (a.isWinner && !b.isWinner) return -1;
      if (!a.isWinner && b.isWinner) return 1;
      return 0;
    });
    return rows;
  }, [players, room, roomQuestionsPerRound, roomTotalRounds, roundHistory, scorecardEntries, user?.id]);

  const championStanding = totalStandings[0] ?? null;
  const runnerUpStanding = totalStandings[1] ?? null;
  const victoryMargin =
    championStanding && runnerUpStanding
      ? championStanding.totalPoints - runnerUpStanding.totalPoints
      : 0;
  const isPointsTie = Boolean(championStanding && runnerUpStanding && victoryMargin === 0);

  const currentForecastSignature = useMemo(() => {
    if (!room || totalStandings.length === 0) return '';
    const scoreSig = totalStandings
      .slice(0, 8)
      .map((s) => `${s.userId}:${s.totalPoints}:${s.totalCorrect}`)
      .join('|');
    return `${room.id}:${room.status}:${room.current_round}:${scoreSig}`;
  }, [room, totalStandings]);

  useEffect(() => {
    setAiForecast(null);
    setAiForecastKey('');
    setAiForecastError('');
  }, [room?.id]);

  const handleLoadAiForecast = useCallback(async () => {
    if (!room || !user || totalStandings.length === 0) return;
    if (aiForecast && aiForecastKey === currentForecastSignature) return;
    setAiForecastLoading(true);
    setAiForecastError('');
    try {
      const catNames = room.categories
        .slice(0, roomTotalRounds)
        .map((id) => getTournamentCategoryMeta(id)?.shortTitle ?? id)
        .join(', ');
      const res = await predictGameOutcomeWithAi({
        mode: 'tournament',
        level: parseTournamentDifficulty(room.rules),
        currentRound: Math.max(1, room.current_round || 1),
        totalRounds: roomTotalRounds,
        topicSummary: catNames,
        players: totalStandings.slice(0, 8).map((s) => ({
          name: s.displayName,
          totalPoints: s.totalPoints,
          roundScores: [...s.roundScores],
          correct: s.totalCorrect,
          totalQuestions: s.totalQuestions,
          avgResponseSec:
            s.totalQuestions > 0 ? Number((s.totalTimeMs / 1000 / s.totalQuestions).toFixed(1)) : 0,
        })),
      });
      setAiForecast(res);
      setAiForecastKey(currentForecastSignature);
    } catch (e) {
      setAiForecastError(
        e instanceof Error ? e.message : 'Could not compute AI forecast right now.'
      );
    } finally {
      setAiForecastLoading(false);
    }
  }, [aiForecast, aiForecastKey, currentForecastSignature, room, roomTotalRounds, totalStandings, user]);

  const totalReportMeta = useMemo<TotalTournamentReportMeta | null>(() => {
    if (!room || totalStandings.length === 0) return null;
    const top = totalStandings[0];
    const second = totalStandings[1];
    const runnerUpSummary = second
      ? top.totalPoints === second.totalPoints
        ? `Tie at ${top.totalPoints.toLocaleString()} pts vs ${second.displayName} — won by faster total time`
        : `${top.displayName} (${top.totalPoints.toLocaleString()} pts) beat ${second.displayName} (${second.totalPoints.toLocaleString()} pts) by +${(top.totalPoints - second.totalPoints).toLocaleString()} pts`
      : `Final score: ${top.totalPoints.toLocaleString()} pts across ${roomTotalRounds} round${roomTotalRounds === 1 ? '' : 's'}`;
    return {
      tournamentId: room.id,
      tournamentTitle: room.title,
      tournamentCode: room.code,
      categories: room.categories.slice(0, roomTotalRounds).map((cid, idx) => ({
        round: idx + 1,
        title: getTournamentCategoryMeta(cid).title,
      })),
      standings: totalStandings,
      winnerName: top?.displayName ?? 'Champion',
      winnerTotalPoints: top?.totalPoints ?? 0,
      statusLabel:
        room.status === 'finished'
          ? `Final ${roomTotalRounds}-Round Official Results`
          : `Progress After Round ${room.current_round}/${roomTotalRounds}`,
      difficultyLabel: `${roomDiffMeta.label} (${roomDiffMeta.pointsMultiplier.toFixed(2).replace(/\.00$/, '.0')}× pts · ${roomDiffMeta.questionSeconds}s/Q · ${roomQuestionsPerRound} Qs/R)`,
      runnerUpSummary,
      personalEntries: scorecardEntries,
      personalPlayerName: myLiveDisplayName,
    };
  }, [
    myLiveDisplayName,
    room,
    roomDiffMeta,
    roomQuestionsPerRound,
    roomTotalRounds,
    scorecardEntries,
    totalStandings,
  ]);

  const winnerPlayer =
    (championStanding ? players.find((p) => p.user_id === championStanding.userId) : null) ??
    (room?.winner_id ? players.find((p) => p.user_id === room.winner_id) : null) ??
    null;

  const shareText = room
    ? `🏆 Join my Super Tournament "${room.title}"! ${roomTotalRounds} round${roomTotalRounds === 1 ? '' : 's'} × ${roomQuestionsPerRound} questions, cumulative points decide the Champion. Code: ${room.code}`
    : '';

  return (
    <MobileShell>
      <div className="flex flex-1 flex-col">
        {/* Header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-black/6 dark:border-white/8 bg-[#F6F6FA]/92 dark:bg-[#0B0B12]/92 px-3 backdrop-blur-md">
          <button
            type="button"
            onClick={() => {
              if (playingRoundNum !== null && room && room.status === 'active') {
                setForfeitConfirmOpen(true);
              } else if (activeId) {
                setActiveId(null);
                setRoom(null);
                autoLaunchedKeyRef.current = '';
                setSearchParams({});
              } else {
                navigate('/challenges?tab=games');
              }
            }}
            aria-label="Go back"
            className="flex h-11 w-11 items-center justify-center rounded-full text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft size={20} />
          </button>

          <h1 className="font-display text-sm sm:text-base font-bold truncate">
            {activeId && room ? room.title : 'Super Tournament 🏆'}
          </h1>

          <button
            type="button"
            onClick={() => {
              setActiveId(null);
              setRoom(null);
              setTab('vault');
              setSearchParams({ tab: 'vault' });
            }}
            className="inline-flex h-10 items-center gap-1 rounded-full bg-amber-500/15 px-3 text-xs font-extrabold text-[#F59E0B] cursor-pointer tabular-nums"
          >
            <Sparkles size={13} />
            <span>{(activeProgress?.tournament_points ?? 0).toLocaleString()}</span>
          </button>
        </header>

        <main className="flex flex-1 flex-col px-4 py-4 space-y-4">
          {/* ---------------- ACTIVE KNOCKOUT PLAY ---------------- */}
          {playingRoundNum !== null && room && activeCategoryMeta ? (
            roundLoading ? (
              <div className="my-auto rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-8 text-center space-y-3">
                <Loader2 size={28} className="mx-auto animate-spin text-[#EC4899]" />
                <p className="font-display text-base font-bold">
                  Loading Round {playingRoundNum}/{roomTotalRounds}: {activeCategoryMeta.title}
                </p>
                {deckLoadProgress && (
                  <div className="mx-auto max-w-[240px] space-y-1.5">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-brand-gradient transition-all duration-200"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round((deckLoadProgress.loaded / Math.max(1, deckLoadProgress.target)) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                    <p className="text-[11px] font-bold tabular-nums text-[#7C3AED] dark:text-violet-300">
                      {deckLoadProgress.loaded} / {deckLoadProgress.target} questions ready
                    </p>
                  </div>
                )}
                <p className="text-xs text-[#76768C]">
                  Everyone in Round {playingRoundNum} plays the exact same {roomQuestionsPerRound}{' '}
                  questions.
                </p>
              </div>
            ) : currentQ && currentQ.playKind === 'tap-battle' ? (
              <div className="flex flex-1 flex-col items-center justify-between space-y-4 pb-6 pt-2">
                <div className="flex w-full items-center justify-between gap-2 text-xs font-bold tabular-nums">
                  <span className="rounded-full bg-black/6 dark:bg-white/10 px-3 py-1">
                    R{playingRoundNum}/{roomTotalRounds} · Tap Battle
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-3 py-1 text-rose-500">
                    <Clock size={12} />
                    {tapSecLeft}s left
                  </span>
                  <span className="text-[#F59E0B] font-extrabold">
                    {Math.round(
                      Math.min(Math.min(20, Math.floor(tapCount / 8)) * 300, tapCount * 16) *
                        roomDiffMeta.pointsMultiplier
                    )}{' '}
                    pts
                  </span>
                </div>

                {gamesLiveStreamEnabled && user && (
                  <DualFaceStreamStrip
                    compact
                    myUserId={user.id}
                    myDisplayName={myLiveDisplayName}
                    creatorId={room.creator_id}
                    cam={liveCam}
                    remotePeers={peerRx.remotePeers}
                    onRefreshPeers={peerRx.refreshPeers}
                    onOpenStudio={canAccessStudio ? () => setLiveStudioOpen(true) : undefined}
                  />
                )}

                <div className="my-auto flex flex-col items-center space-y-5 text-center w-full">
                  <div className="space-y-1">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#EC4899]">
                      {tapCount >= 120
                        ? '🔥 SUPER FEVER ×3 COMBO!'
                        : tapCount >= 60
                          ? '⚡ SPEED COMBO ×2!'
                          : '👆 RAPID TAP BLITZ'}
                    </span>
                    <p className="font-display text-5xl font-extrabold tabular-nums text-[#111118] dark:text-white">
                      {tapCount}
                    </p>
                    <p className="text-[11px] font-semibold text-[#76768C] dark:text-[#9898B0] tabular-nums">
                      Milestones: {Math.min(20, Math.floor(tapCount / 8))} / 20
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={tapSecLeft <= 0}
                    onPointerDown={() => {
                      if (tapSecLeft <= 0) return;
                      tapCountRef.current += 1;
                      setTapCount(tapCountRef.current);
                    }}
                    className="relative flex h-44 w-44 items-center justify-center rounded-full bg-brand-gradient text-white shadow-2xl shadow-[#EC4899]/40 transition-transform active:scale-90 cursor-pointer select-none touch-manipulation"
                  >
                    <div className="flex flex-col items-center gap-1 pointer-events-none">
                      <Hand size={42} />
                      <span className="font-display text-base font-extrabold tracking-wide">
                        TAP FAST!
                      </span>
                    </div>
                  </button>

                  <div className="w-full max-w-[260px] space-y-1">
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-brand-gradient transition-all duration-100"
                        style={{ width: `${Math.min(100, Math.round((tapCount / 160) * 100))}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-[#76768C] dark:text-[#9898B0]">
                      Reach 160 taps in 25s for maximum Round Score!
                    </p>
                  </div>
                </div>
              </div>
            ) : currentQ ? (
              <div className="flex flex-1 flex-col space-y-3.5 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold tabular-nums">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-black/6 dark:bg-white/10 px-2.5 py-1">
                      R{playingRoundNum}/6 · Q{qIdx + 1}/{roundDeck.length}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${roomDiffMeta.badgeClass}`}
                    >
                      {roomDiffMeta.emoji} {roomDiffMeta.shortLabel} ·{' '}
                      {roomDiffMeta.pointsMultiplier.toFixed(2).replace(/\.00$/, '.0')}×
                    </span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 ${
                      qFeedback
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : 'bg-rose-500/15 text-rose-500'
                    }`}
                  >
                    <Clock size={12} />
                    {qFeedback
                      ? `Next in ${Math.ceil(qTimeLeft)}s`
                      : `${Math.ceil(qTimeLeft)}s`}
                  </span>
                  <span className="text-[#F59E0B] font-extrabold">{roundScore} pts</span>
                </div>

                {gamesLiveStreamEnabled && user && (
                  <DualFaceStreamStrip
                    compact
                    myUserId={user.id}
                    myDisplayName={myLiveDisplayName}
                    creatorId={room.creator_id}
                    cam={liveCam}
                    remotePeers={peerRx.remotePeers}
                    onRefreshPeers={peerRx.refreshPeers}
                    onOpenStudio={canAccessStudio ? () => setLiveStudioOpen(true) : undefined}
                  />
                )}

                <LiveHypeBar
                  roomKey={`tournament-${room.id}`}
                  userId={user?.id}
                  senderName={myLiveDisplayName}
                  matchPhase="active"
                />

                {(() => {
                  const isVisualCard =
                    currentQ.playKind === 'visual-mcq' || currentQ.playKind === 'caption-mcq';
                  const activeMaskMode =
                    !qFeedback && currentQ
                      ? currentQ.maskMode ?? activeCategoryMeta.defaultMask ?? 'none'
                      : 'none';
                  const hasValidImage = Boolean(currentQ.imageUrl) && !qImageError;

                  if (!isVisualCard) {
                    return (
                      <div className="relative mx-auto w-full overflow-hidden rounded-3xl border border-black/8 dark:border-white/12 bg-white dark:bg-[#15151F] p-5 shadow-lg space-y-3 text-center min-h-[190px] flex flex-col items-center justify-center">
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-extrabold uppercase tracking-widest text-[#EC4899]">
                          <Zap size={11} />
                          <span>{currentQ.badgeLabel || activeCategoryMeta.title}</span>
                        </span>

                        {currentQ.emojiDisplay && (
                          <p className="font-display text-4xl sm:text-5xl font-extrabold tracking-wide py-1">
                            {currentQ.emojiDisplay}
                          </p>
                        )}

                        <p className="font-display text-base sm:text-lg font-bold leading-snug text-[#111118] dark:text-white">
                          {currentQ.prompt}
                        </p>

                        <AnimatePresence>
                          {qFeedback && (
                            <motion.div
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              className={`absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 p-5 text-center text-white ${
                                qFeedback.correct ? 'bg-emerald-600/92' : 'bg-rose-600/92'
                              }`}
                            >
                              {qFeedback.correct ? <CheckCircle2 size={40} /> : <XCircle size={40} />}
                              <p className="font-display text-lg font-extrabold leading-tight">
                                {qFeedback.answer}
                              </p>
                              <span className="rounded-full bg-black/25 px-3 py-1 text-xs font-bold tabular-nums">
                                {qFeedback.pts > 0 ? `+${qFeedback.pts} pts` : '0 pts'}
                              </span>
                              {qFeedback.breakdown && (
                                <span className="text-[10.5px] font-semibold text-white/85">
                                  {qFeedback.breakdown}
                                </span>
                              )}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  }

                  return (
                    <div className="relative mx-auto w-full max-w-[320px] overflow-hidden rounded-[28px] bg-white shadow-xl border border-black/6 dark:border-white/10">
                      <div className="relative aspect-[4/5] w-full flex items-center justify-center bg-white overflow-hidden">
                        {hasValidImage ? (
                          <>
                            {!qImageLoaded && (
                              <Loader2 size={24} className="animate-spin text-[#7C3AED]" />
                            )}
                            <img
                              key={currentQ.id}
                              src={currentQ.imageUrl}
                              alt="Tournament visual challenge"
                              referrerPolicy="no-referrer"
                              onLoad={() => setQImageLoaded(true)}
                              onError={() => {
                                setQImageError(true);
                                setQImageLoaded(true);
                              }}
                              className={`h-full w-full transition-all duration-300 ${
                                activeCategoryMeta.imageKind === 'face'
                                  ? 'object-cover object-top'
                                  : activeCategoryMeta.imageKind === 'landmark' ||
                                      activeCategoryMeta.imageKind === 'animal' ||
                                      currentQ.playKind === 'caption-mcq'
                                    ? 'object-cover object-center'
                                    : 'object-contain p-8'
                              } ${activeMaskMode === 'zoom-center' ? 'scale-[1.45]' : ''} ${
                                qImageLoaded ? 'opacity-100' : 'opacity-0'
                              }`}
                            />
                          </>
                        ) : (
                          <div className="flex flex-col items-center justify-center gap-2 p-6 text-center text-[#111118]">
                            <span className="text-5xl">{activeCategoryMeta.emoji}</span>
                            <p className="text-xs font-extrabold">{activeCategoryMeta.title}</p>
                            <p className="text-[11px] text-[#76768C] leading-snug">
                              {currentQ.clue}
                            </p>
                          </div>
                        )}

                        {hasValidImage && qImageLoaded && activeMaskMode !== 'none' && (
                          <LogoMaskOverlay mode={activeMaskMode} revealed={Boolean(qFeedback)} />
                        )}

                        {hasValidImage && !qFeedback && activeMaskMode !== 'none' && (
                          <span className="absolute left-3 top-3 z-20 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-md">
                            <EyeOff size={11} />
                            <span>Name hidden</span>
                          </span>
                        )}

                        {currentQ.playKind === 'caption-mcq' && !qFeedback && (
                          <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-4 py-3 text-white">
                            <p className="text-[11px] font-bold leading-snug">{currentQ.clue}</p>
                          </div>
                        )}

                        <AnimatePresence>
                          {qFeedback && (
                            <motion.div
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              className={`absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 p-5 text-center text-white ${
                                qFeedback.correct ? 'bg-emerald-600/88' : 'bg-rose-600/88'
                              }`}
                            >
                              {qFeedback.correct ? <CheckCircle2 size={44} /> : <XCircle size={44} />}
                              <p className="font-display text-lg font-extrabold leading-snug">
                                {qFeedback.answer}
                              </p>
                              <span className="rounded-full bg-black/25 px-3 py-1 text-xs font-bold tabular-nums">
                                {qFeedback.pts > 0 ? `+${qFeedback.pts} pts` : '0 pts'}
                              </span>
                              {qFeedback.breakdown && (
                                <span className="text-[10.5px] font-semibold text-white/85">
                                  {qFeedback.breakdown}
                                </span>
                              )}
                              <span className="text-[11px] font-semibold text-white/90">
                                {qIdx + 1 >= roundDeck.length
                                  ? 'Finishing round together…'
                                  : `Next question together in ${Math.ceil(qTimeLeft)}s…`}
                              </span>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </div>
                  );
                })()}

                {lockedChoice?.slot === qIdx && !qFeedback && (
                  <p className="text-center text-[11px] font-bold text-[#7C3AED] dark:text-violet-300 tabular-nums">
                    ✓ Locked in! Revealing together in {Math.ceil(qTimeLeft)}s…
                  </p>
                )}

                <div className="grid grid-cols-1 gap-2">
                  {currentQChoices.map((choice) => {
                    const isLockedHere = lockedChoice?.slot === qIdx && lockedChoice.choice === choice;
                    const disabled = Boolean(qFeedback) || lockedChoice?.slot === qIdx;
                    const isCorrectHighlighted =
                      qFeedback &&
                      (currentQ.playKind === 'dilemma-pick' || currentQ.playKind === 'confession-pick'
                        ? qFeedback.choice === choice
                        : choice === currentQ.answer);
                    return (
                      <button
                        key={choice}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleSelectChoice(choice)}
                        className={`min-h-[48px] w-full rounded-2xl border px-4 py-2.5 text-left text-sm font-bold cursor-pointer transition-all ${
                          isCorrectHighlighted
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : qFeedback && qFeedback.choice === choice && !qFeedback.correct
                              ? 'border-rose-500 bg-rose-500/15 text-rose-500'
                              : isLockedHere
                                ? 'border-[#7C3AED] bg-[#7C3AED]/15 text-[#7C3AED] dark:text-violet-300'
                                : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] hover:border-[#EC4899]/60 disabled:opacity-75'
                        }`}
                      >
                        {choice}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null
          ) : activeId && room ? (
            /* ---------------- ACTIVE TOURNAMENT ROOM / BRACKET ---------------- */
            <div className="space-y-4 pb-6">
              <ArcadeHudBar
                roundLabel={`Room ${room.code}`}
                score={myPlayer?.total_points ?? 0}
                compact
              />
              <LiveHypeBar
                roomKey={`tournament-${room.id}`}
                userId={user?.id}
                senderName={myLiveDisplayName}
                matchPhase={
                  room.status === 'finished'
                    ? 'post'
                    : room.status === 'lobby' || room.status === 'countdown'
                      ? 'pre'
                      : 'active'
                }
              />
              {/* Status Hero */}
              <div
                className={`rounded-3xl p-5 text-white shadow-xl space-y-3 ${
                  room.status === 'finished'
                    ? 'super-profile-royal-gold'
                    : room.status === 'countdown' || room.status === 'intermission'
                      ? 'super-profile-nebula-elite'
                      : 'bg-brand-gradient'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-black/25 px-3 py-1 text-[10.5px] font-extrabold uppercase tracking-wider">
                      {room.status === 'lobby'
                        ? 'Open Lobby'
                        : room.status === 'countdown'
                          ? 'Starting Together'
                          : room.status === 'intermission'
                            ? `${TOURNAMENT_INTERMISSION_SECONDS}s Break · Next R${room.current_round}/${roomTotalRounds}`
                            : room.status === 'active'
                              ? `Round ${room.current_round} / ${roomTotalRounds} · Synced`
                              : 'Cup Finished 🏆'}
                    </span>
                    <span className="rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-extrabold tracking-wide backdrop-blur-sm">
                      {roomDiffMeta.emoji} {roomDiffMeta.label} ·{' '}
                      {roomDiffMeta.pointsMultiplier.toFixed(2).replace(/\.00$/, '.0')}× ·{' '}
                      {roomDiffMeta.questionSeconds}s/Q · {roomQuestionsPerRound} Qs
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextSafe(room.code);
                      showToast(
                        ok ? `Copied invite code: ${room.code}` : `Invite code: ${room.code}`,
                        ok ? 'success' : 'info'
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-black/30 px-3 py-1 font-mono text-xs font-extrabold cursor-pointer"
                  >
                    <span>{room.code}</span>
                    <Copy size={12} />
                  </button>
                </div>

                {room.status === 'countdown' ? (
                  <div className="py-3 text-center space-y-1">
                    <p className="font-display text-6xl font-extrabold tabular-nums animate-pulse">
                      {countdownSecLeft}
                    </p>
                    <p className="text-xs font-semibold text-white/90">
                      Everyone starts Round 1 simultaneously!
                    </p>
                  </div>
                ) : room.status === 'intermission' ? (
                  <div className="py-3 text-center space-y-1.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-200">
                      {TOURNAMENT_INTERMISSION_SECONDS}s Intermission · Launching Next Round
                    </p>
                    <p className="font-display text-6xl font-extrabold tabular-nums animate-pulse">
                      00:{String(intermissionSecLeft).padStart(2, '0')}
                    </p>
                    {activeCategoryMeta && (
                      <p className="text-sm font-extrabold">
                        Round {room.current_round}/{roomTotalRounds}: {activeCategoryMeta.emoji}{' '}
                        {activeCategoryMeta.title}
                      </p>
                    )}
                    <p className="text-[11px] text-white/85">
                      Everyone receives the exact same {roomQuestionsPerRound} questions together when
                      the timer hits 0!
                    </p>
                  </div>
                ) : room.status === 'finished' && winnerPlayer ? (
                  <div className="py-2 text-center space-y-2.5">
                    <Crown size={34} className="mx-auto text-amber-200" />
                    <p className="font-display text-2xl font-extrabold">
                      {winnerPlayer.display_name} Wins!
                    </p>
                    <p className="text-xs font-bold text-amber-100 tabular-nums">
                      Champion Total: {(championStanding?.totalPoints ?? winnerPlayer.total_points).toLocaleString()} pts
                      {runnerUpStanding
                        ? isPointsTie
                          ? ` · Tied with ${runnerUpStanding.displayName} (time tie-break)`
                          : ` · +${victoryMargin.toLocaleString()} pts ahead of ${runnerUpStanding.displayName} (${runnerUpStanding.totalPoints.toLocaleString()} pts)`
                        : ''}
                    </p>
                    <p className="text-[11px] text-white/90 tabular-nums">
                      Level: {roomDiffMeta.emoji} {roomDiffMeta.label} (
                      {roomDiffMeta.pointsMultiplier.toFixed(2).replace(/\.00$/, '.0')}× pts) ·
                      Rewards: +500 pts &amp; 40 💎 Champion · +250 pts &amp; 20 💎 Finalist
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {totalReportMeta && (
                        <button
                          type="button"
                          onClick={() => {
                            void exportTournamentTotalResultsPdf(totalReportMeta)
                              .then((name) =>
                                showToast(`Total Results PDF saved: ${name}`, 'success')
                              )
                              .catch(() =>
                                showToast('Could not generate PDF right now.', 'error')
                              );
                          }}
                          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl bg-black/35 border border-white/25 px-4 text-xs font-extrabold text-white shadow-lg cursor-pointer hover:bg-black/50"
                        >
                          <Download size={14} />
                          <span>Total Results PDF</span>
                        </button>
                      )}
                      {user && (
                        <button
                          type="button"
                          disabled={rematchBusy}
                          onClick={() => void handleRematch()}
                          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-2xl bg-white px-4 text-xs font-extrabold text-[#111118] shadow-lg cursor-pointer hover:brightness-95 disabled:opacity-60"
                        >
                          {rematchBusy ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <RotateCcw size={14} />
                          )}
                          <span>{rematchBusy ? 'Creating Rematch…' : 'Rematch'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : room.status === 'active' && activeCategoryMeta ? (
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-white/80 font-semibold">Now Playing</p>
                      <p className="font-display text-xl font-extrabold">
                        {activeCategoryMeta.emoji} {activeCategoryMeta.title}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-black/25 px-3.5 py-2 text-center tabular-nums">
                      <p className="font-display text-2xl font-extrabold">{roundSecLeft}s</p>
                      <p className="text-[10px] uppercase tracking-wide text-white/80">left</p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-display text-xl font-extrabold">{room.title}</p>
                      <p className="text-xs text-white/85">
                        {players.length} / {room.max_players} players joined
                      </p>
                    </div>
                    <Trophy size={30} className="text-amber-200" />
                  </div>
                )}

                {/* Action buttons inside hero */}
                {room.status === 'active' &&
                  myPlayer?.status === 'playing' &&
                  !myPlayer.current_round_submitted_at && (
                    <button
                      type="button"
                      onClick={() => void beginKnockoutRound()}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-white text-[#111118] font-display text-sm font-extrabold shadow-lg cursor-pointer active:scale-[0.98]"
                    >
                      <Swords size={17} />
                      <span>Play Round {room.current_round} Now</span>
                    </button>
                  )}

                {room.status === 'active' && myPlayer?.current_round_submitted_at && (() => {
                  const playingPlayers = players.filter((p) => p.status === 'playing');
                  const doneCount = playingPlayers.filter((p) => p.current_round_submitted_at).length;
                  const nextCatId =
                    room.current_round < roomTotalRounds ? room.categories[room.current_round] : null;
                  const nextCatMeta = nextCatId ? getTournamentCategoryMeta(nextCatId) : null;
                  return (
                    <div className="rounded-2xl bg-black/25 px-4 py-3 text-center text-xs font-bold space-y-1">
                      <p>
                        ✅ Round {room.current_round}/{roomTotalRounds} locked in (
                        {myPlayer.current_round_score} pts)!
                      </p>
                      <p className="text-[11px] font-semibold text-white/85 tabular-nums">
                        {doneCount}/{playingPlayers.length} players finished ·{' '}
                        {nextCatMeta
                          ? `Next: Round ${room.current_round + 1}/${roomTotalRounds} (${nextCatMeta.emoji} ${nextCatMeta.shortTitle})`
                          : 'Final round — crowning Champion next!'}
                      </p>
                    </div>
                  );
                })()}

                {room.status === 'active' && myPlayer?.status === 'eliminated' && (
                  <div className="rounded-2xl bg-rose-950/60 px-4 py-2.5 text-center text-xs font-bold text-rose-100">
                    Knocked out in Round {myPlayer.eliminated_round}. Spectating live until Finals!
                  </div>
                )}
              </div>

              {/* Automatic Personal Scorecard + Full 6-Round Total Tournament Results PDF */}
              {user && (myPlayer || room.status === 'finished') && (
                <TournamentScorecardPanel
                  meta={{
                    tournamentId: room.id,
                    tournamentTitle: room.title,
                    tournamentCode: room.code,
                    playerName: myLiveDisplayName,
                    playerRank: myRank,
                    totalParticipants: players.length,
                    statusLabel:
                      room.status === 'finished'
                        ? 'Final Match Scorecard'
                        : room.status === 'intermission'
                          ? `After Round ${room.current_round}`
                          : `Live Round ${room.current_round}`,
                  }}
                  entries={scorecardEntries}
                  totalReport={room.status === 'finished' ? totalReportMeta : null}
                  onAutoDelete={() => {
                    purgeScorecardEntries(room.id, user.id);
                    setScorecardEntries([]);
                  }}
                />
              )}

              {/* Structured Tournament Stage Progress Tracker */}
              <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-3 py-2.5">
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#76768C] dark:text-[#9898B0]">
                  <span>Tournament Structure</span>
                  <span>
                    {roomDiffMeta.emoji} {roomDiffMeta.label} · {roomDiffMeta.questionSeconds}s/Q
                  </span>
                </div>
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                  {[
                    'Lobby',
                    ...Array.from({ length: roomTotalRounds }, (_, i) => `R${i + 1}`),
                    'Winner',
                  ].map((stage, idx, arr) => {
                    const lastIdx = arr.length - 1;
                    const isDone =
                      room.status === 'finished' ||
                      (idx === 0 && room.status !== 'lobby') ||
                      (idx >= 1 && idx <= roomTotalRounds && room.current_round > idx);
                    const isCurrent =
                      (idx === 0 && (room.status === 'lobby' || room.status === 'countdown')) ||
                      (idx >= 1 &&
                        idx <= roomTotalRounds &&
                        (room.status === 'active' || room.status === 'intermission') &&
                        room.current_round === idx) ||
                      (idx === lastIdx && room.status === 'finished');
                    return (
                      <div key={stage} className="flex items-center gap-1 shrink-0">
                        <span
                          className={`rounded-lg px-2 py-1 text-[10px] font-extrabold ${
                            isCurrent
                              ? 'bg-brand-gradient text-white shadow-sm'
                              : isDone
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-black/5 dark:bg-white/6 text-[#76768C] dark:text-[#8E8EA6]'
                          }`}
                        >
                          {isDone && !isCurrent ? '✓ ' : ''}
                          {stage}
                        </span>
                        {idx < lastIdx && (
                          <span className="text-[10px] text-[#B4B4C7] dark:text-white/20">›</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Inline AI Match Forecast (Non-chatbot live predictor) */}
              {user && players.length > 0 && (
                <div className="rounded-2xl border border-violet-500/25 bg-white dark:bg-[#15151F] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-300">
                        <Sparkles size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#111118] dark:text-white leading-tight">
                          AI Match Forecast
                        </p>
                        <p className="text-[10.5px] text-[#76768C] dark:text-[#9898B0] truncate">
                          {aiDeckCount > 0
                            ? `${aiDeckCount} fresh zero-repeat AI Qs active · live win odds`
                            : 'Zero-repeat quiz engine · live win odds & target score'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={aiForecastLoading}
                      onClick={() => void handleLoadAiForecast()}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-violet-500/15 px-3 text-[11px] font-extrabold text-violet-700 dark:text-violet-200 hover:bg-violet-500/25 cursor-pointer disabled:opacity-60"
                    >
                      {aiForecastLoading ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Sparkles size={13} />
                      )}
                      <span>
                        {aiForecastLoading
                          ? 'Analyzing…'
                          : aiForecast && aiForecastKey === currentForecastSignature
                            ? 'Forecast Ready'
                            : 'Predict Match'}
                      </span>
                    </button>
                  </div>

                  {aiForecastError && (
                    <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-[11px] font-semibold text-rose-600 dark:text-rose-300">
                      {aiForecastError}
                    </p>
                  )}

                  {aiForecast && (
                    <div className="space-y-2.5 border-t border-black/6 dark:border-white/8 pt-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#111118] dark:text-white">
                          Projected Leader:{' '}
                          <span className="text-violet-600 dark:text-violet-300">
                            {aiForecast.predictedWinner}
                          </span>
                        </span>
                        {aiForecast.nextRoundTargetScore > 0 && room.status !== 'finished' && (
                          <span className="rounded-lg bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">
                            Target: {aiForecast.nextRoundTargetScore.toLocaleString()} pts
                          </span>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        {aiForecast.winChances.slice(0, 4).map((wc) => (
                          <div key={wc.name} className="space-y-0.5">
                            <div className="flex items-center justify-between text-[11px] font-semibold">
                              <span className="truncate pr-2 text-[#111118] dark:text-white">
                                {wc.name}
                              </span>
                              <span className="tabular-nums text-[#76768C] dark:text-[#B4B4C7]">
                                {wc.pct}%
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/10">
                              <div
                                className="h-full rounded-full bg-brand-gradient transition-all duration-500"
                                style={{ width: `${Math.max(4, Math.min(100, wc.pct))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>

                      {(aiForecast.momentumNote || aiForecast.tacticalTip) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] leading-snug">
                          {aiForecast.momentumNote && (
                            <p className="rounded-xl bg-black/3 dark:bg-white/5 px-2.5 py-2 text-[#525266] dark:text-[#C8C8DA]">
                              <span className="font-extrabold text-[#111118] dark:text-white">
                                Momentum:{' '}
                              </span>
                              {aiForecast.momentumNote}
                            </p>
                          )}
                          {aiForecast.tacticalTip && (
                            <p className="rounded-xl bg-violet-500/8 px-2.5 py-2 text-[#525266] dark:text-[#C8C8DA]">
                              <span className="font-extrabold text-violet-700 dark:text-violet-300">
                                Tip:{' '}
                              </span>
                              {aiForecast.tacticalTip}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Official Winner vs Opponent Point Calculation Breakdown (Finished View) */}
              {room.status === 'finished' && totalStandings.length > 0 && championStanding && (
                <div className="rounded-3xl border border-amber-500/35 bg-white dark:bg-[#15151F] p-4 space-y-4 shadow-lg">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-[#111118] dark:text-white flex items-center gap-1.5">
                        <Trophy size={15} className="text-amber-500" />
                        <span>Official Winner &amp; Opponent Calculation</span>
                      </p>
                      <p className="text-[11px] text-[#76768C] dark:text-[#9898B0]">
                        Formula:{' '}
                        {roomTotalRounds <= 6
                          ? Array.from({ length: roomTotalRounds }, (_, i) => `R${i + 1}`).join(' + ')
                          : `R1 + … + R${roomTotalRounds}`}{' '}
                        = Total Points ({roomDiffMeta.label}{' '}
                        {roomDiffMeta.pointsMultiplier.toFixed(2).replace(/\.00$/, '.0')}× · fastest
                        time breaks ties)
                      </p>
                    </div>
                    {totalReportMeta && (
                      <button
                        type="button"
                        onClick={() => {
                          void exportTournamentTotalResultsPdf(totalReportMeta)
                            .then((name) =>
                              showToast(`Total Results PDF saved: ${name}`, 'success')
                            )
                            .catch(() =>
                              showToast('Could not generate PDF right now.', 'error')
                            );
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 text-[11px] font-extrabold text-amber-600 dark:text-amber-300 hover:bg-amber-500/25 cursor-pointer shrink-0"
                      >
                        <Download size={13} />
                        <span>PDF</span>
                      </button>
                    )}
                  </div>

                  {(roundHistoryError ||
                    totalStandings.some((r) => r.usedLocalFallback) ||
                    totalStandings.every((r) => r.totalPoints === 0)) && (
                    <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200 leading-snug">
                      {roundHistoryError
                        ? `Database round sync note: ${roundHistoryError} Run the v7 tournament SQL fix in Supabase so all round scores save & display properly.`
                        : totalStandings.some((r) => r.usedLocalFallback)
                          ? 'Your rounds were recovered from your device because the server table missed them. Run the v7 tournament SQL fix in Supabase so both players’ scores sync.'
                          : 'No round scores reached the database for this cup (older schema mismatch or round closed before submit). Run the v7 tournament SQL fix in Supabase before starting the next cup.'}
                    </div>
                  )}

                  {/* Winner vs Opponent Head-to-Head Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-700 dark:text-amber-300">
                          <Crown size={11} /> #1 Winner
                        </span>
                        <span className="text-[10.5px] font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                          {championStanding.totalQuestions > 0
                            ? `${Math.round((championStanding.totalCorrect / championStanding.totalQuestions) * 100)}% acc`
                            : 'Final Score'}
                        </span>
                      </div>
                      <p className="font-display text-base font-extrabold truncate text-[#111118] dark:text-white">
                        {championStanding.displayName}
                      </p>
                      <p className="font-display text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                        {championStanding.totalPoints.toLocaleString()}{' '}
                        <span className="text-xs font-bold">pts</span>
                      </p>
                      <p className="text-[10.5px] font-semibold text-[#525266] dark:text-[#B4B4C7] tabular-nums">
                        {championStanding.roundScores.join(' + ')}
                        {championStanding.syncedDiff > 0 ? ` + ${championStanding.syncedDiff} synced` : ''}
                        {championStanding.totalTimeMs > 0
                          ? ` · ${(championStanding.totalTimeMs / 1000).toFixed(1)}s`
                          : ''}
                      </p>
                    </div>

                    {runnerUpStanding ? (
                      <div className="rounded-2xl border border-black/10 dark:border-white/12 bg-black/3 dark:bg-white/5 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-black/8 dark:bg-white/12 px-2 py-0.5 text-[10px] font-extrabold text-[#525266] dark:text-[#C8C8DA]">
                            🥈 #2 Opponent
                          </span>
                          <span className="text-[10.5px] font-bold text-[#76768C] dark:text-[#9898B0] tabular-nums">
                            {runnerUpStanding.totalQuestions > 0
                              ? `${Math.round((runnerUpStanding.totalCorrect / runnerUpStanding.totalQuestions) * 100)}% acc`
                              : 'Final Score'}
                          </span>
                        </div>
                        <p className="font-display text-base font-extrabold truncate text-[#111118] dark:text-white">
                          {runnerUpStanding.displayName}
                        </p>
                        <p className="font-display text-2xl font-extrabold text-[#111118] dark:text-white tabular-nums">
                          {runnerUpStanding.totalPoints.toLocaleString()}{' '}
                          <span className="text-xs font-bold text-[#76768C]">pts</span>
                        </p>
                        <p className="text-[10.5px] font-semibold text-[#525266] dark:text-[#B4B4C7] tabular-nums">
                          {runnerUpStanding.roundScores.join(' + ')}
                          {runnerUpStanding.syncedDiff > 0
                            ? ` + ${runnerUpStanding.syncedDiff} synced`
                            : ''}
                          {runnerUpStanding.totalTimeMs > 0
                            ? ` · ${(runnerUpStanding.totalTimeMs / 1000).toFixed(1)}s`
                            : ''}
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-black/15 dark:border-white/15 bg-black/2 dark:bg-white/3 p-3.5 flex flex-col items-center justify-center text-center">
                        <p className="text-xs font-bold text-[#525266] dark:text-[#B4B4C7]">
                          Single-Player Finish
                        </p>
                        <p className="text-[11px] text-[#76768C]">
                          Invite an opponent for a head-to-head margin comparison next cup!
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Exact Margin Math Banner */}
                  {runnerUpStanding && (
                    <div className="rounded-2xl border border-violet-500/25 bg-violet-500/8 px-3.5 py-2.5 text-center text-xs font-extrabold text-[#5B21B6] dark:text-violet-200 tabular-nums">
                      {isPointsTie ? (
                        <span>
                          Point Tie: {championStanding.totalPoints.toLocaleString()} pts ={' '}
                          {runnerUpStanding.totalPoints.toLocaleString()} pts · Winner decided by
                          faster total time (
                          {((championStanding.totalTimeMs || 0) / 1000).toFixed(1)}s vs{' '}
                          {((runnerUpStanding.totalTimeMs || 0) / 1000).toFixed(1)}s)
                        </span>
                      ) : (
                        <span>
                          Margin: {championStanding.totalPoints.toLocaleString()} −{' '}
                          {runnerUpStanding.totalPoints.toLocaleString()} ={' '}
                          <span className="text-emerald-600 dark:text-emerald-300">
                            +{victoryMargin.toLocaleString()} pts
                          </span>{' '}
                          ahead for {championStanding.displayName}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Full Cumulative Matrix */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px] tabular-nums">
                      <thead>
                        <tr className="border-b border-black/8 dark:border-white/10 text-[#76768C]">
                          <th className="py-1.5 pr-1.5 font-bold">#</th>
                          <th className="py-1.5 pr-2 font-bold">Player</th>
                          {Array.from({ length: roomTotalRounds }, (_, i) => (
                            <th key={i} className="py-1.5 px-1 font-bold text-right">
                              R{i + 1}
                            </th>
                          ))}
                          <th className="py-1.5 px-1.5 font-bold text-right">Acc</th>
                          <th className="py-1.5 px-1.5 font-bold text-right">Gap</th>
                          <th className="py-1.5 pl-2 font-extrabold text-right text-amber-600 dark:text-amber-400">
                            Total
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/5 dark:divide-white/5">
                        {totalStandings.map((row, idx) => {
                          const gap = row.totalPoints - championStanding.totalPoints;
                          return (
                            <tr
                              key={row.userId}
                              className={idx === 0 ? 'bg-amber-500/8 dark:bg-amber-500/10' : ''}
                            >
                              <td className="py-1.5 pr-1.5 font-extrabold text-[#7C3AED] dark:text-violet-300">
                                {idx === 0 ? '👑' : idx + 1}
                              </td>
                              <td className="py-1.5 pr-2 font-bold truncate max-w-[100px]">
                                {row.displayName}
                              </td>
                              {row.roundScores.map((s, rIdx) => (
                                <td
                                  key={rIdx}
                                  className="py-1.5 px-1 text-right text-[#76768C] dark:text-[#9898B0]"
                                >
                                  {s}
                                </td>
                              ))}
                              <td className="py-1.5 px-1.5 text-right text-[#76768C] dark:text-[#9898B0]">
                                {row.totalQuestions > 0
                                  ? `${row.totalCorrect}/${row.totalQuestions}`
                                  : '—'}
                              </td>
                              <td
                                className={`py-1.5 px-1.5 text-right font-bold ${
                                  idx === 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-500'
                                }`}
                              >
                                {idx === 0 ? 'Lead' : gap.toLocaleString()}
                              </td>
                              <td className="py-1.5 pl-2 text-right font-extrabold text-amber-600 dark:text-amber-400">
                                {row.totalPoints.toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Round-by-Round Match Summary (Shown when finished) */}
              {room.status === 'finished' && roundHistory.length > 0 && (
                <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-[#111118] dark:text-white flex items-center gap-1.5">
                      <Trophy size={14} className="text-amber-500" />
                      <span>Round-by-Round Breakdown</span>
                    </p>
                    <span className="text-[10px] font-semibold text-[#76768C]">
                      Tie-break: fastest time
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px] tabular-nums">
                      <thead>
                        <tr className="border-b border-black/8 dark:border-white/10 text-[#76768C]">
                          <th className="py-1.5 pr-2 font-bold">Rnd</th>
                          <th className="py-1.5 pr-2 font-bold">Player</th>
                          <th className="py-1.5 pr-2 font-bold text-right">Score</th>
                          <th className="py-1.5 pr-2 font-bold text-right">Acc.</th>
                          <th className="py-1.5 font-bold text-right">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/5 dark:divide-white/5">
                        {roundHistory.map((row) => {
                          const pName =
                            players.find((p) => p.user_id === row.user_id)?.display_name ?? 'Player';
                          return (
                            <tr key={`${row.round_number}-${row.user_id}`}>
                              <td className="py-1.5 pr-2 font-bold text-[#7C3AED] dark:text-violet-300">
                                R{row.round_number}
                              </td>
                              <td className="py-1.5 pr-2 font-semibold truncate max-w-[120px]">
                                {pName}
                              </td>
                              <td className="py-1.5 pr-2 text-right font-extrabold text-amber-600 dark:text-amber-400">
                                {row.score}
                              </td>
                              <td className="py-1.5 pr-2 text-right text-[#76768C]">
                                {row.correct}/{row.total}
                              </td>
                              <td className="py-1.5 text-right text-[#76768C]">
                                {(row.time_ms / 1000).toFixed(1)}s
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 6 Chosen Categories Strip */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#76768C] dark:text-[#9898B0]">
                  <span>6 Knockout Categories</span>
                  <span className="text-[10px] font-semibold">Fastest time breaks ties</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {room.categories.map((cid, idx) => {
                    const meta = getTournamentCategoryMeta(cid);
                    const roundNo = idx + 1;
                    const done = room.status === 'finished' || room.current_round > roundNo;
                    const active = room.status === 'active' && room.current_round === roundNo;
                    const upcoming = room.status === 'intermission' && room.current_round === roundNo;
                    return (
                      <div
                        key={`${cid}-${idx}`}
                        className={`rounded-2xl border p-2.5 text-center space-y-0.5 ${
                          active
                            ? 'border-[#EC4899] bg-[#EC4899]/12'
                            : upcoming
                              ? 'border-amber-500/60 bg-amber-500/12'
                              : done
                                ? 'border-emerald-500/40 bg-emerald-500/10'
                                : 'border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F]'
                        }`}
                      >
                        <p className="text-xl leading-none">{meta.emoji}</p>
                        <p className="text-[10.5px] font-bold truncate">{meta.shortTitle}</p>
                        <p className="text-[9.5px] text-[#76768C] font-semibold">R{roundNo}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Rules Gate if not yet joined */}
              {room.status === 'lobby' && !myPlayer && (
                <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <ShieldCheck size={17} className="text-[#EC4899]" />
                    <span>Tournament Rules</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-[#525266] dark:text-[#B4B4C7]">
                    {room.rules.map((rule, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-0.5 text-[#EC4899] font-bold">•</span>
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                  <label className="flex min-h-[44px] items-center gap-2.5 rounded-2xl bg-black/4 dark:bg-white/6 px-3 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rulesChecked}
                      onChange={(e) => setRulesChecked(e.target.checked)}
                      className="h-4 w-4 accent-[#EC4899]"
                    />
                    <span>I read &amp; agree to follow the rules</span>
                  </label>
                  <GradientButton onClick={handleJoinRoom} loading={roomBusy}>
                    Join Knockout Bracket
                  </GradientButton>
                </div>
              )}

              {/* Host & Co-Host (Mini-Admin) Controls */}
              {(room.status === 'lobby' || canManageRoom) && (
                <div className="space-y-2.5">
                  {room.status === 'lobby' && (
                    <div className="grid grid-cols-2 gap-2">
                      <GradientButton variant="secondary" onClick={() => setShareOpen(true)}>
                        <span className="inline-flex items-center gap-1.5">
                          <Send size={14} />
                          <span>Invite Friends</span>
                        </span>
                      </GradientButton>
                      {canManageRoom && (
                        <GradientButton
                          variant="secondary"
                          onClick={() => {
                            setMemberQuery('');
                            setAddPlayersOpen(true);
                          }}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <UserPlus size={14} />
                            <span>Add Players</span>
                          </span>
                        </GradientButton>
                      )}
                    </div>
                  )}

                  {room.status === 'lobby' && canManageRoom && (
                    <GradientButton
                      onClick={handleStartCountdown}
                      loading={roomBusy}
                      disabled={lobbyReadyCount < 2}
                    >
                      {lobbyReadyCount >= 2
                        ? `Start Countdown (${lobbyReadyCount} Ready)`
                        : `Need 2+ Players (${lobbyReadyCount}/2 in lobby)`}
                    </GradientButton>
                  )}

                  {canManageRoom && (
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-3.5 py-2.5">
                      <div className="min-w-0 text-[11px] text-[#76768C] dark:text-[#9898B0]">
                        <p className="font-bold text-[#111118] dark:text-white flex items-center gap-1">
                          <Shield size={12} className="text-[#EC4899]" />
                          <span>
                            {moderatorPlayer
                              ? `Co-Host: ${moderatorPlayer.display_name}`
                              : 'Owner + 1 Co-Host can start & manage'}
                          </span>
                        </p>
                        <p className="truncate">
                          {canAssignMod
                            ? 'Tap Co-Host on any player below to share control (max 2).'
                            : 'You are the appointed Co-Host (Mini-Admin).'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ id: room.id, title: room.title })}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-500 cursor-pointer hover:bg-rose-500/20"
                      >
                        <Trash2 size={13} />
                        <span>Delete</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Symmetrical 2-Face Live Stream (Creator + Opponent faces & voices) + Recording Studio */}
              {gamesLiveStreamEnabled && user && (
                <DualFaceStreamStrip
                  myUserId={user.id}
                  myDisplayName={myLiveDisplayName}
                  creatorId={room.creator_id}
                  cam={liveCam}
                  remotePeers={peerRx.remotePeers}
                  onRefreshPeers={peerRx.refreshPeers}
                  onOpenStudio={canAccessStudio ? () => setLiveStudioOpen(true) : undefined}
                />
              )}

              {/* Live Spectator Reactions, Chat & Live Banner */}
              {user && (
                <LiveSpectatorBar
                  tournamentId={room.id}
                  userId={user.id}
                  displayName={myLiveDisplayName}
                  canAnnounce={canAccessStudio}
                />
              )}

              {/* Visual Knockout Bracket Tree */}
              {players.length > 0 && (
                <KnockoutBracketView
                  status={room.status}
                  currentRound={room.current_round}
                  players={players}
                />
              )}

              {/* Live Bracket / Players List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-[#76768C]">
                  <span className="inline-flex items-center gap-1">
                    <Users size={13} />
                    Live Standings ({players.length})
                  </span>
                  <span>
                    {players.filter((p) => p.status === 'playing' || p.status === 'joined').length}{' '}
                    alive
                  </span>
                </div>
                <div className="space-y-2">
                  {players.map((p) => {
                    const isRowOwner = p.user_id === room.creator_id;
                    const isRowMod = Boolean(room.moderator_id && p.user_id === room.moderator_id);
                    const rowBusy = modBusyId === p.user_id;
                    return (
                      <div
                        key={p.user_id}
                        className={`flex items-center gap-2.5 rounded-2xl border p-3 ${
                          p.status === 'winner'
                            ? 'border-amber-400 bg-amber-400/12'
                            : p.status === 'eliminated'
                              ? 'border-black/6 dark:border-white/6 bg-black/[0.02] dark:bg-white/[0.02] opacity-60'
                              : 'border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F]'
                        }`}
                      >
                        <Avatar src={p.avatar_url} name={p.display_name} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1 truncate text-sm font-bold">
                            <span className="truncate">{p.display_name}</span>
                            {p.status === 'winner' && (
                              <Crown size={14} className="text-amber-400 shrink-0" />
                            )}
                            {isRowOwner && (
                              <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-extrabold text-amber-600 dark:text-amber-300">
                                Owner
                              </span>
                            )}
                            {isRowMod && (
                              <span className="shrink-0 rounded-full bg-[#EC4899]/15 px-1.5 py-0.5 text-[9.5px] font-extrabold text-[#EC4899]">
                                Co-Host
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-[#76768C] dark:text-[#9898B0]">
                            {p.status === 'winner'
                              ? '🏆 Champion'
                              : p.status === 'eliminated'
                                ? `Knocked out · R${p.eliminated_round ?? '?'}`
                                : p.current_round_submitted_at
                                  ? `Submitted R${room.current_round}`
                                  : room.status === 'active'
                                    ? 'Playing now…'
                                    : 'Ready in lobby'}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {canAssignMod && !isRowOwner && (p.status === 'joined' || p.status === 'playing') && (
                            <button
                              type="button"
                              disabled={rowBusy}
                              onClick={() => void handleToggleModerator(p.user_id)}
                              title={isRowMod ? 'Remove Co-Host' : 'Make Co-Host (Mini-Admin)'}
                              className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2 text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
                                isRowMod
                                  ? 'border-[#EC4899] bg-[#EC4899]/15 text-[#EC4899]'
                                  : 'border-black/10 dark:border-white/12 text-[#76768C] dark:text-[#9898B0] hover:border-[#EC4899]/50'
                              }`}
                            >
                              <Shield size={11} />
                              <span>{isRowMod ? 'Remove' : 'Co-Host'}</span>
                            </button>
                          )}

                          {canManageRoom && !isRowOwner && room.status === 'lobby' && (
                            <button
                              type="button"
                              disabled={rowBusy}
                              onClick={() =>
                                void handleRemovePlayer(p.user_id, p.display_name || 'Player')
                              }
                              aria-label={`Remove ${p.display_name}`}
                              title="Remove from lobby"
                              className="flex h-8 w-8 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-500 cursor-pointer disabled:opacity-50"
                            >
                              <UserMinus size={13} />
                            </button>
                          )}

                          <div className="min-w-[36px] text-right tabular-nums">
                            <p className="font-display text-sm font-extrabold text-[#F59E0B]">
                              {room.status === 'active' ? p.current_round_score : p.total_points}
                            </p>
                            <p className="text-[10px] text-[#76768C]">
                              {room.status === 'active' ? 'round' : 'pts'}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* ---------------- MAIN HUB TABS ---------------- */
            <div className="space-y-4">
              {/* Top Mode Tabs */}
              <div className="grid grid-cols-3 gap-1 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-1">
                {(
                  [
                    { id: 'arena', label: 'Live Cups', emoji: '⚔️' },
                    { id: 'host', label: 'Host Cup', emoji: '➕' },
                    { id: 'vault', label: 'Super Vault', emoji: '✨' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setSearchParams(item.id === 'arena' ? {} : { tab: item.id });
                    }}
                    className={`min-h-[42px] rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      tab === item.id
                        ? 'bg-brand-gradient text-white shadow-sm'
                        : 'text-[#525266] dark:text-[#9898B0]'
                    }`}
                  >
                    {item.emoji} {item.label}
                  </button>
                ))}
              </div>

              {tab === 'arena' && (
                <div className="space-y-4 pb-6">
                  {/* Hero */}
                  <div className="rounded-3xl super-profile-mythic p-5 space-y-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/35 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                      <Flame size={11} /> 5 Levels · 6 Structured Rounds · Fair Scoring
                    </span>
                    <h2 className="font-display text-2xl font-extrabold">
                      Choose Your Level. Battle 6 Fair Rounds.
                    </h2>
                    <p className="text-xs text-white/85 leading-relaxed">
                      Pick from Amateur, Pro, Legend, Top Star, or Elite when hosting. Clear,
                      well-structured questions plus full Winner vs Opponent point breakdown at the
                      finish line!
                    </p>
                  </div>

                  {/* Join by Code */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={joinCode}
                      maxLength={6}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="Enter 6-char invite code…"
                      className="min-h-[46px] flex-1 rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-3.5 font-mono text-sm font-bold tracking-widest uppercase focus:border-[#EC4899] focus:outline-none"
                    />
                    <GradientButton
                      fullWidth={false}
                      loading={joiningByCode}
                      onClick={() => void handleJoinByCode()}
                    >
                      Join
                    </GradientButton>
                  </div>

                  {schemaMissing && (
                    <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-700 dark:text-amber-200">
                      Run the new Super Tournament SQL migration in Supabase to activate live rooms,
                      knockouts, and permanent Super Perks.
                    </div>
                  )}

                  {loadingList ? (
                    <div className="flex justify-center py-8">
                      <Loader2 size={24} className="animate-spin text-[#EC4899]" />
                    </div>
                  ) : tournaments.length === 0 ? (
                    <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-8 text-center space-y-3">
                      <Trophy size={30} className="mx-auto text-[#F59E0B]" />
                      <p className="font-display text-base font-bold">No live cups yet</p>
                      <p className="text-xs text-[#76768C]">
                        Be the first to host a 6-category knockout tournament!
                      </p>
                      <GradientButton fullWidth={false} onClick={() => setTab('host')}>
                        Host Super Tournament
                      </GradientButton>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {tournaments.map((t) => {
                        const canDeleteCard = Boolean(
                          user &&
                            (user.id === t.creator_id ||
                              (t.moderator_id && user.id === t.moderator_id) ||
                              isFounder)
                        );
                        return (
                          <div
                            key={t.id}
                            className="w-full rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4 space-y-2.5 hover:border-[#EC4899]/50 transition-all"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveId(t.id);
                                  setSearchParams({ id: t.id });
                                }}
                                className="min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <p className="font-display text-base font-bold truncate">
                                  {t.title}
                                </p>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#76768C] dark:text-[#9898B0] tabular-nums">
                                  <span>
                                    Code: <span className="font-mono font-bold">{t.code}</span>
                                  </span>
                                  <span>·</span>
                                  <span>
                                    {playerCounts[t.id] ?? 0}/{t.max_players} players
                                  </span>
                                  {(() => {
                                    const cardDiff = getTournamentDifficultyMeta(
                                      parseTournamentDifficulty(t.rules)
                                    );
                                    return (
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${cardDiff.badgeClass}`}
                                      >
                                        {cardDiff.emoji} {cardDiff.label}
                                      </span>
                                    );
                                  })()}
                                </div>
                              </button>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                    t.status === 'lobby'
                                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                      : t.status === 'countdown'
                                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                                        : t.status === 'active'
                                          ? 'bg-rose-500/15 text-rose-500'
                                          : 'bg-black/8 dark:bg-white/10 text-[#76768C]'
                                  }`}
                                >
                                  {t.status}
                                </span>
                                {canDeleteCard && (
                                  <button
                                    type="button"
                                    aria-label={`Delete ${t.title}`}
                                    onClick={() => setDeleteTarget({ id: t.id, title: t.title })}
                                    className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 cursor-pointer"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveId(t.id);
                                setSearchParams({ id: t.id });
                              }}
                              className="flex flex-wrap gap-1 w-full text-left cursor-pointer"
                            >
                              {t.categories.slice(0, 8).map((cid, cIdx) => {
                                const m = getTournamentCategoryMeta(cid);
                                return (
                                  <span
                                    key={`${cid}-${cIdx}`}
                                    className="rounded-full bg-black/5 dark:bg-white/8 px-2 py-0.5 text-[10px] font-semibold"
                                  >
                                    {m.emoji} {m.shortTitle}
                                  </span>
                                );
                              })}
                              {t.categories.length > 8 && (
                                <span className="rounded-full bg-black/5 dark:bg-white/8 px-2 py-0.5 text-[10px] font-bold">
                                  +{t.categories.length - 8} more
                                </span>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'host' && (
                <div className="space-y-4 pb-6">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold">Tournament Name</label>
                    <input
                      type="text"
                      value={hostTitle}
                      onChange={(e) => setHostTitle(e.target.value)}
                      placeholder="e.g. Friday All-Games Super Cup"
                      className="min-h-[46px] w-full rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-3.5 text-sm font-semibold focus:border-[#EC4899] focus:outline-none"
                    />
                  </div>

                  {/* 5-Tier Difficulty Level Selector */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold">Select Tournament Level</label>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${getTournamentDifficultyMeta(hostDifficulty).badgeClass}`}
                      >
                        {getTournamentDifficultyMeta(hostDifficulty).emoji}{' '}
                        {getTournamentDifficultyMeta(hostDifficulty).label} ·{' '}
                        {getTournamentDifficultyMeta(hostDifficulty)
                          .pointsMultiplier.toFixed(2)
                          .replace(/\.00$/, '.0')}
                        × pts
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                      {TOURNAMENT_DIFFICULTIES.map((lvl) => {
                        const active = hostDifficulty === lvl.id;
                        return (
                          <button
                            key={lvl.id}
                            type="button"
                            onClick={() => {
                              setHostDifficulty(lvl.id);
                              setHostRoundSec(
                                computeTournamentRoundDurationSec(lvl.id, hostQuestionsPerRound)
                              );
                            }}
                            className={`flex min-h-[82px] flex-col items-start justify-between rounded-2xl border p-2.5 text-left transition-all cursor-pointer ${
                              active
                                ? lvl.selectedCardClass
                                : 'border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] hover:border-[#EC4899]/45'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-1">
                              <span className="text-lg leading-none">{lvl.emoji}</span>
                              <span className="rounded-full bg-black/6 dark:bg-white/10 px-1.5 py-0.5 text-[9.5px] font-extrabold tabular-nums">
                                {lvl.pointsMultiplier.toFixed(2).replace(/\.00$/, '.0')}×
                              </span>
                            </div>
                            <div className="space-y-0.5">
                              <p className="font-display text-xs font-extrabold">{lvl.label}</p>
                              <p className="text-[10px] font-semibold opacity-75 tabular-nums">
                                {lvl.questionSeconds}s / Q
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <p className="rounded-xl bg-black/4 dark:bg-white/5 px-3 py-2 text-[11px] font-semibold text-[#525266] dark:text-[#B4B4C7]">
                      {getTournamentDifficultyMeta(hostDifficulty).emoji}{' '}
                      <strong>{getTournamentDifficultyMeta(hostDifficulty).label}:</strong>{' '}
                      {getTournamentDifficultyMeta(hostDifficulty).tagline} · Auto round clock:{' '}
                      <span className="font-bold tabular-nums">
                        {Math.floor(hostRoundSec / 60)}m {String(hostRoundSec % 60).padStart(2, '0')}s
                      </span>{' '}
                      · Reveal: <strong>{TOURNAMENT_REVEAL_SECONDS}s</strong> · Between rounds:{' '}
                      <strong>{TOURNAMENT_INTERMISSION_SECONDS}s</strong>
                    </p>
                  </div>

                  {/* Custom Rounds (1–15) & Questions Per Round (10–30) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold">Total Rounds (1–15)</label>
                        <span className="rounded-full bg-[#EC4899]/15 px-2.5 py-0.5 text-xs font-extrabold text-[#EC4899] tabular-nums">
                          {hostRoundCount} {hostRoundCount === 1 ? 'Round' : 'Rounds'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => applyHostRoundCount(hostRoundCount - 1)}
                          disabled={hostRoundCount <= TOURNAMENT_MIN_ROUNDS}
                          className="flex h-10 w-10 items-center justify-center rounded-xl border border-black/10 dark:border-white/12 text-base font-extrabold cursor-pointer disabled:opacity-35"
                          aria-label="Decrease rounds"
                        >
                          −
                        </button>
                        <input
                          type="range"
                          min={TOURNAMENT_MIN_ROUNDS}
                          max={TOURNAMENT_MAX_ROUNDS}
                          step={1}
                          value={hostRoundCount}
                          onChange={(e) => applyHostRoundCount(Number(e.target.value))}
                          className="flex-1 accent-[#EC4899] cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => applyHostRoundCount(hostRoundCount + 1)}
                          disabled={hostRoundCount >= TOURNAMENT_MAX_ROUNDS}
                          className="flex h-10 w-10 items-center justify-center rounded-xl border border-black/10 dark:border-white/12 text-base font-extrabold cursor-pointer disabled:opacity-35"
                          aria-label="Increase rounds"
                        >
                          +
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[1, 3, 6, 9, 12, 15].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => applyHostRoundCount(n)}
                            className={`min-h-[30px] rounded-full px-2.5 text-[11px] font-bold tabular-nums cursor-pointer ${
                              hostRoundCount === n
                                ? 'bg-brand-gradient text-white'
                                : 'bg-black/5 dark:bg-white/8 text-[#525266] dark:text-[#B4B4C7] hover:bg-black/10'
                            }`}
                          >
                            {n}R
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold">Questions / Round (10–30)</label>
                        <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-xs font-extrabold text-[#7C3AED] dark:text-violet-300 tabular-nums">
                          {hostQuestionsPerRound} Qs
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => applyHostQuestionsPerRound(hostQuestionsPerRound - 1)}
                          disabled={hostQuestionsPerRound <= TOURNAMENT_MIN_QUESTIONS}
                          className="flex h-10 w-10 items-center justify-center rounded-xl border border-black/10 dark:border-white/12 text-base font-extrabold cursor-pointer disabled:opacity-35"
                          aria-label="Decrease questions per round"
                        >
                          −
                        </button>
                        <input
                          type="range"
                          min={TOURNAMENT_MIN_QUESTIONS}
                          max={TOURNAMENT_MAX_QUESTIONS}
                          step={1}
                          value={hostQuestionsPerRound}
                          onChange={(e) => applyHostQuestionsPerRound(Number(e.target.value))}
                          className="flex-1 accent-[#7C3AED] cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => applyHostQuestionsPerRound(hostQuestionsPerRound + 1)}
                          disabled={hostQuestionsPerRound >= TOURNAMENT_MAX_QUESTIONS}
                          className="flex h-10 w-10 items-center justify-center rounded-xl border border-black/10 dark:border-white/12 text-base font-extrabold cursor-pointer disabled:opacity-35"
                          aria-label="Increase questions per round"
                        >
                          +
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[10, 15, 20, 25, 30].map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => applyHostQuestionsPerRound(q)}
                            className={`min-h-[30px] rounded-full px-2.5 text-[11px] font-bold tabular-nums cursor-pointer ${
                              hostQuestionsPerRound === q
                                ? 'bg-violet-600 text-white'
                                : 'bg-black/5 dark:bg-white/8 text-[#525266] dark:text-[#B4B4C7] hover:bg-black/10'
                            }`}
                          >
                            {q} Qs
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Quick All-Games Presets + Randomizer */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-[#76768C] dark:text-[#9898B0]">
                      One-Tap Presets &amp; Randomizer
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {TOURNAMENT_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setHostRoundCount(preset.categories.length);
                            setSelectedCats([...preset.categories]);
                          }}
                          className="min-h-[34px] rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-3 text-[11px] font-bold hover:border-[#EC4899]/60 cursor-pointer"
                        >
                          {preset.emoji} {preset.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setSelectedCats(buildRandomLineup(hostRoundCount))}
                        className="min-h-[34px] rounded-full bg-brand-gradient px-3 text-[11px] font-extrabold text-white cursor-pointer"
                      >
                        🎲 Random {hostRoundCount} Mix
                      </button>
                    </div>
                  </div>

                  {/* Selected Round Order Lineup */}
                  {selectedCats.length > 0 && (
                    <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span>Round Order (Tap × to swap any slot)</span>
                        <span className="text-[#76768C] tabular-nums">
                          {selectedCats.length} / {hostRoundCount}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedCats.map((cid, sIdx) => {
                          const m = getTournamentCategoryMeta(cid);
                          return (
                            <button
                              key={`${cid}-${sIdx}`}
                              type="button"
                              onClick={() => removeCategoryAt(sIdx)}
                              className="inline-flex items-center gap-1 rounded-full bg-black/5 dark:bg-white/8 px-2.5 py-1 text-[10.5px] font-bold hover:bg-rose-500/15 hover:text-rose-600 cursor-pointer"
                            >
                              <span className="text-[#7C3AED] dark:text-violet-300">R{sIdx + 1}</span>
                              <span>{m.emoji}</span>
                              <span className="max-w-[96px] truncate">{m.shortTitle}</span>
                              <span className="opacity-60">×</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Pick Games & Fresh Discovery Modes */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold">
                        Choose {hostRoundCount} Game{hostRoundCount === 1 ? '' : 's'} / Round
                        {hostRoundCount === 1 ? '' : 's'}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums ${
                          selectedCats.length === hostRoundCount
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : 'bg-[#EC4899]/15 text-[#EC4899]'
                        }`}
                      >
                        {selectedCats.length} / {hostRoundCount}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#7C3AED] dark:text-violet-300">
                        All App Games Included
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {TOURNAMENT_CATEGORIES.filter((c) => c.group === 'app-games').map((cat) => {
                          const countPicked = selectedCats.filter((id) => id === cat.id).length;
                          const picked = countPicked > 0;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() =>
                                picked && selectedCats.length < hostRoundCount
                                  ? addRepeatCategory(cat.id)
                                  : toggleHostCategory(cat.id)
                              }
                              className={`flex min-h-[50px] items-center gap-2 rounded-2xl border px-3 py-1.5 text-left text-xs font-bold transition-all cursor-pointer ${
                                picked
                                  ? 'border-[#EC4899] bg-[#EC4899]/12 text-[#EC4899]'
                                  : 'border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F]'
                              }`}
                            >
                              <span className="text-lg shrink-0">{cat.emoji}</span>
                              <span className="min-w-0 flex-1 truncate">{cat.shortTitle}</span>
                              {picked && (
                                <span className="shrink-0 text-[10px] font-extrabold tabular-nums">
                                  {countPicked > 1 ? `×${countPicked}` : <Check size={14} />}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                        Fresh Visuals · Zero Solo Guess Overlap
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {TOURNAMENT_CATEGORIES.filter((c) => c.group === 'fresh-visual').map((cat) => {
                          const countPicked = selectedCats.filter((id) => id === cat.id).length;
                          const picked = countPicked > 0;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() =>
                                picked && selectedCats.length < hostRoundCount
                                  ? addRepeatCategory(cat.id)
                                  : toggleHostCategory(cat.id)
                              }
                              className={`flex min-h-[50px] items-center gap-2 rounded-2xl border px-3 py-1.5 text-left text-xs font-bold transition-all cursor-pointer ${
                                picked
                                  ? 'border-[#EC4899] bg-[#EC4899]/12 text-[#EC4899]'
                                  : 'border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F]'
                              }`}
                            >
                              <span className="text-lg shrink-0">{cat.emoji}</span>
                              <span className="min-w-0 flex-1 truncate">{cat.shortTitle}</span>
                              {picked && (
                                <span className="shrink-0 text-[10px] font-extrabold tabular-nums">
                                  {countPicked > 1 ? `×${countPicked}` : <Check size={14} />}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Bracket Size & Round Timer */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-bold">Max Players (2–48)</label>
                      <select
                        value={hostMaxPlayers}
                        onChange={(e) => setHostMaxPlayers(Number(e.target.value))}
                        className="min-h-[44px] w-full rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-3 text-sm font-bold"
                      >
                        {[2, 4, 8, 12, 16, 24, 32, 48].map((n) => (
                          <option key={n} value={n}>
                            {n === 2 ? '2 Players (Duel)' : `${n} Players`}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-bold">Round Clock (Matched to Level)</label>
                      <div className="flex min-h-[44px] w-full items-center justify-between rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-3 text-sm font-bold tabular-nums">
                        <span>
                          {Math.floor(hostRoundSec / 60)}m{' '}
                          {String(hostRoundSec % 60).padStart(2, '0')}s
                        </span>
                        <span className="text-[10.5px] font-semibold text-[#76768C]">
                          {hostQuestionsPerRound} Qs ×{' '}
                          {getTournamentDifficultyMeta(hostDifficulty).slotSeconds}s
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Editable Rules */}
                  <div className="space-y-2 rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold">Tournament Rules</p>
                      <span className="text-[10.5px] font-semibold text-[#76768C]">
                        Zero repeat · {TOURNAMENT_NO_REPEAT_WINDOW} tournaments
                      </span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-[#525266] dark:text-[#B4B4C7]">
                      {hostRules.map((r, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-[#EC4899] font-bold">•</span>
                          <span className="flex-1">{r}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        value={customRule}
                        onChange={(e) => setCustomRule(e.target.value)}
                        placeholder="Add custom rule…"
                        className="min-h-[40px] flex-1 rounded-xl border border-black/10 dark:border-white/12 bg-transparent px-3 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!customRule.trim()) return;
                          setHostRules((prev) => [...prev, customRule.trim()]);
                          setCustomRule('');
                        }}
                        className="flex h-[40px] w-[40px] items-center justify-center rounded-xl bg-[#EC4899]/15 text-[#EC4899] cursor-pointer"
                        aria-label="Add rule"
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  </div>

                  <GradientButton loading={creating} onClick={() => void handleCreateTournament()}>
                    Launch Super Tournament 🏆
                  </GradientButton>
                </div>
              )}

              {tab === 'vault' && user && (
                <SuperVaultTab
                  userId={user.id}
                  progress={activeProgress}
                  onProgressUpdated={(next) => {
                    setLocalProgress(next);
                    setSuperProgressCache(next);
                  }}
                />
              )}
            </div>
          )}
        </main>
      </div>

      <AnimatePresence>
        {shareOpen && room && (
          <SendToFriendSheet
            title={`Invite to ${room.title}`}
            messageText={shareText}
            onClose={() => setShareOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* In-app forfeit confirmation keeps players inside the match unless they truly quit */}
      <AnimatePresence>
        {forfeitConfirmOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              className="w-full max-w-sm rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] p-5 space-y-4 shadow-2xl"
            >
              <div className="space-y-1.5 text-center">
                <p className="font-display text-lg font-extrabold">Stay in the Tournament?</p>
                <p className="text-xs text-[#76768C] dark:text-[#9898B0] leading-relaxed">
                  Leaving mid-round will automatically eliminate you from this knockout cup. You can
                  still watch the remaining rounds live!
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <GradientButton
                  variant="secondary"
                  disabled={forfeiting}
                  onClick={() => setForfeitConfirmOpen(false)}
                >
                  Keep Playing
                </GradientButton>
                <button
                  type="button"
                  disabled={forfeiting}
                  onClick={() => void handleConfirmForfeit()}
                  className="min-h-[44px] rounded-2xl bg-rose-600 px-3 text-xs font-extrabold text-white cursor-pointer disabled:opacity-60"
                >
                  {forfeiting ? 'Eliminating…' : 'Forfeit & Watch'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Delete tournament confirmation modal */}
      <AnimatePresence>
        {deleteTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              className="w-full max-w-sm rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] p-5 space-y-4 shadow-2xl"
            >
              <div className="space-y-1.5 text-center">
                <Trash2 size={28} className="mx-auto text-rose-500" />
                <p className="font-display text-lg font-extrabold">Delete Tournament?</p>
                <p className="text-xs text-[#76768C] dark:text-[#9898B0] leading-relaxed">
                  “{deleteTarget.title}” and its lobby/bracket will be permanently deleted for all
                  players.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <GradientButton
                  variant="secondary"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                >
                  Cancel
                </GradientButton>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDeleteTournament()}
                  className="min-h-[44px] rounded-2xl bg-rose-600 px-3 text-xs font-extrabold text-white cursor-pointer disabled:opacity-60"
                >
                  {deleting ? 'Deleting…' : 'Delete Forever'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Add Players modal (Owner & Co-Host can add registered players directly into the lobby) */}
      <AnimatePresence>
        {addPlayersOpen && room && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              className="flex max-h-[82vh] w-full max-w-md flex-col rounded-t-3xl sm:rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-black/6 dark:border-white/8 px-5 py-3.5">
                <div>
                  <p className="font-display text-base font-extrabold">Add Players</p>
                  <p className="text-[11px] text-[#76768C] dark:text-[#9898B0] tabular-nums">
                    {players.length} / {room.max_players} in lobby
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddPlayersOpen(false)}
                  aria-label="Close"
                  className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="px-4 py-3">
                <div className="flex items-center gap-2 rounded-2xl border border-black/10 dark:border-white/12 bg-[#F6F6FA] dark:bg-[#0B0B12] px-3">
                  <Search size={15} className="text-[#76768C]" />
                  <input
                    type="text"
                    value={memberQuery}
                    onChange={(e) => setMemberQuery(e.target.value)}
                    placeholder="Search name or @username…"
                    className="min-h-[42px] flex-1 bg-transparent text-sm focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-4 pb-5 space-y-2">
                {memberLoading ? (
                  <div className="flex justify-center py-8">
                    <Loader2 size={22} className="animate-spin text-[#EC4899]" />
                  </div>
                ) : memberResults.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#76768C]">No players found.</p>
                ) : (
                  memberResults.map((m) => {
                    const alreadyIn = players.some((p) => p.user_id === m.id);
                    const full = players.length >= room.max_players;
                    return (
                      <div
                        key={m.id}
                        className="flex items-center gap-3 rounded-2xl border border-black/8 dark:border-white/10 px-3 py-2.5"
                      >
                        <Avatar src={m.avatar_url} name={m.display_name} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold">{m.display_name}</p>
                          <p className="truncate text-[11px] text-[#76768C]">@{m.username}</p>
                        </div>
                        {alreadyIn ? (
                          <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10.5px] font-bold text-emerald-600 dark:text-emerald-300">
                            Added
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={full || modBusyId === m.id}
                            onClick={() => void handleAddMemberToLobby(m)}
                            className="min-h-[34px] rounded-xl bg-brand-gradient px-3 text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
                          >
                            {modBusyId === m.id ? 'Adding…' : 'Add'}
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live Studio & Video Recording Modal (Available to all playing participants & hosts when enabled) */}
      {gamesLiveStreamEnabled && liveStudioOpen && room && (
        <div className="fixed inset-0 z-50 flex justify-center bg-[#0B0B12]/90 backdrop-blur-sm overflow-y-auto p-3 sm:p-5">
          <div className="w-full max-w-[480px] rounded-3xl border border-black/10 dark:border-white/10 bg-[#F6F6FA] dark:bg-[#0B0B12] p-4 shadow-2xl my-auto">
            <AdminTournamentLive
              lockedTournamentId={room.id}
              lockedTournamentTitle={room.title}
              lockedTournamentCode={room.code}
              creatorId={room.creator_id}
              canControlRound={canManageRoom}
              localPlayerStream={liveCam.camActive ? liveCam.stream : null}
              localPlayerId={user?.id ?? null}
              localPlayerName={myLiveDisplayName}
              localPlayerCamActive={liveCam.camActive}
              localPlayerMicActive={liveCam.micActive}
              onStartPlayerCam={liveCam.startCamera}
              onStopPlayerCam={liveCam.stopCamera}
              onTogglePlayerMic={liveCam.toggleMic}
              externalPeers={peerRx.remotePeers}
              onRequestRefreshPeers={peerRx.refreshPeers}
              localChallengeSnapshot={localChallengeSnapshot}
              onClose={() => setLiveStudioOpen(false)}
            />
          </div>
        </div>
      )}
    </MobileShell>
  );
}
