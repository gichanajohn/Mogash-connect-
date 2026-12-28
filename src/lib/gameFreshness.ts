import { isSupabaseConfigured, supabase } from './supabase';
import { normalizeAntiRepeatKey } from './tournamentAntiRepeat';

export const GAME_NO_REPEAT_WINDOW = 30;
const FRESHNESS_STORAGE_PREFIX = 'tc_game_fresh_v1_';
const BEST_STORAGE_PREFIX = 'tc_game_best_v1_';
const TOURNAMENT_HISTORY_KEY = 'super_tournament_history_30_v2';

function isGenericPromptKey(key: string): boolean {
  if (!key) return true;
  return (
    key.startsWith('decode this ') ||
    key.startsWith('pick the punchline ') ||
    key.startsWith('identify this ')
  );
}

function readSharedTournamentExclusions(): { q: Set<string>; a: Set<string> } {
  const q = new Set<string>();
  const a = new Set<string>();
  if (typeof window === 'undefined') return { q, a };
  try {
    const raw = window.localStorage.getItem(TOURNAMENT_HISTORY_KEY);
    if (!raw) return { q, a };
    const buckets = JSON.parse(raw) as unknown;
    if (!Array.isArray(buckets)) return { q, a };
    for (const b of buckets.slice(0, GAME_NO_REPEAT_WINDOW)) {
      if (!b || typeof b !== 'object') continue;
      const obj = b as { questionKeys?: unknown; answerKeys?: unknown };
      if (Array.isArray(obj.questionKeys)) {
        for (const rawK of obj.questionKeys) {
          const k = normalizeAntiRepeatKey(String(rawK ?? ''));
          if (k && !isGenericPromptKey(k)) q.add(k);
        }
      }
      if (Array.isArray(obj.answerKeys)) {
        for (const rawK of obj.answerKeys) {
          const k = normalizeAntiRepeatKey(String(rawK ?? ''));
          if (k && !isGenericPromptKey(k)) a.add(k);
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return { q, a };
}

export type ArcadeGameId =
  | 'trivia'
  | 'sheng'
  | 'emoji'
  | 'footballer'
  | 'arena'
  | 'caption'
  | 'tap_battle'
  | 'truth_or_dare'
  | 'wyr'
  | 'nhie'
  | 'imposter'
  | 'song_clip'
  | 'super_tournament';

interface FreshnessEntry {
  q: string;
  a?: string;
  session: number;
  ts: number;
}

interface FreshnessStore {
  sessionCounter: number;
  entries: FreshnessEntry[];
}

export interface GamePersonalBest {
  bestScore: number;
  bestStreak: number;
  gamesPlayed: number;
  lastPlayedAt: string;
}

function readStore(gameId: ArcadeGameId): FreshnessStore {
  if (typeof window === 'undefined') return { sessionCounter: 0, entries: [] };
  try {
    const raw = window.localStorage.getItem(`${FRESHNESS_STORAGE_PREFIX}${gameId}`);
    if (!raw) return { sessionCounter: 0, entries: [] };
    const parsed = JSON.parse(raw) as Partial<FreshnessStore>;
    return {
      sessionCounter: Number(parsed.sessionCounter ?? 0) || 0,
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
  } catch {
    return { sessionCounter: 0, entries: [] };
  }
}

function writeStore(gameId: ArcadeGameId, store: FreshnessStore): void {
  if (typeof window === 'undefined') return;
  try {
    const minSession = Math.max(0, store.sessionCounter - GAME_NO_REPEAT_WINDOW);
    const trimmed = store.entries
      .filter((e) => e.session >= minSession)
      .slice(-900);
    window.localStorage.setItem(
      `${FRESHNESS_STORAGE_PREFIX}${gameId}`,
      JSON.stringify({ sessionCounter: store.sessionCounter, entries: trimmed })
    );
  } catch {
    // ignore quota errors
  }
}

export function startGameFreshnessSession(gameId: ArcadeGameId): number {
  const store = readStore(gameId);
  store.sessionCounter += 1;
  writeStore(gameId, store);
  return store.sessionCounter;
}

export function getGameFreshnessStats(gameId: ArcadeGameId, totalDeckSize: number): {
  seenCount: number;
  remainingCount: number;
  freshPercent: number;
} {
  const store = readStore(gameId);
  const minSession = Math.max(0, store.sessionCounter - GAME_NO_REPEAT_WINDOW);
  const seenKeys = new Set(
    store.entries.filter((e) => e.session >= minSession).map((e) => e.q)
  );
  const seenCount = seenKeys.size;
  const remainingCount = Math.max(0, totalDeckSize - seenCount);
  const freshPercent =
    totalDeckSize > 0 ? Math.max(0, Math.min(100, Math.round((remainingCount / totalDeckSize) * 100))) : 100;
  return { seenCount, remainingCount, freshPercent };
}

export function recordGameUsedItem(
  gameId: ArcadeGameId,
  questionText: string,
  answerText?: string
): void {
  const q = normalizeAntiRepeatKey(questionText);
  const a = answerText ? normalizeAntiRepeatKey(answerText) : undefined;
  if (!q) return;

  const store = readStore(gameId);
  if (store.sessionCounter === 0) store.sessionCounter = 1;
  const filtered = store.entries.filter((e) => e.q !== q && (!a || e.a !== a));
  filtered.push({ q, a, session: store.sessionCounter, ts: Date.now() });
  store.entries = filtered;
  writeStore(gameId, store);
}

export function getGameFreshnessExclusionSets(gameId: ArcadeGameId): {
  questionKeys: Set<string>;
  answerKeys: Set<string>;
} {
  const store = readStore(gameId);
  const minSession = Math.max(0, store.sessionCounter - GAME_NO_REPEAT_WINDOW);
  const questionKeys = new Set<string>();
  const answerKeys = new Set<string>();
  for (const e of store.entries) {
    if (e.session < minSession) continue;
    if (e.q && !isGenericPromptKey(e.q)) questionKeys.add(e.q);
    if (e.a && !isGenericPromptKey(e.a)) answerKeys.add(e.a);
  }
  return { questionKeys, answerKeys };
}

/**
 * Picks a fresh shuffled list of items excluding questions AND answers seen
 * in the last 30 sessions (including items played in recent tournaments).
 * Gracefully recycles oldest-seen items only when the unseen pool is exhausted.
 */
export function selectFreshDeck<T>(
  gameId: ArcadeGameId,
  pool: T[],
  desiredCount: number,
  getKey: (item: T) => { question: string; answer?: string }
): T[] {
  const store = readStore(gameId);
  const minSession = Math.max(0, store.sessionCounter - GAME_NO_REPEAT_WINDOW);
  const usedQ = new Map<string, number>();
  const usedA = new Map<string, number>();

  for (const e of store.entries) {
    if (e.session < minSession) continue;
    if (e.q && !isGenericPromptKey(e.q)) usedQ.set(e.q, Math.max(usedQ.get(e.q) ?? 0, e.ts));
    if (e.a && !isGenericPromptKey(e.a)) usedA.set(e.a, Math.max(usedA.get(e.a) ?? 0, e.ts));
  }

  // Cross-exclude items already played in recent Super Tournaments
  const tourExcl = readSharedTournamentExclusions();
  for (const k of tourExcl.q) {
    if (!usedQ.has(k)) usedQ.set(k, 1);
  }
  for (const k of tourExcl.a) {
    if (!usedA.has(k)) usedA.set(k, 1);
  }

  const shuffle = <X,>(arr: X[]): X[] => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  const fresh: T[] = [];
  const stale: { item: T; lastSeen: number }[] = [];

  for (const item of pool) {
    const keys = getKey(item);
    const qk = normalizeAntiRepeatKey(keys.question);
    const ak = keys.answer ? normalizeAntiRepeatKey(keys.answer) : '';
    const lastQ = usedQ.get(qk) ?? 0;
    const lastA = ak ? usedA.get(ak) ?? 0 : 0;
    const lastSeen = Math.max(lastQ, lastA);

    if (lastSeen === 0) {
      fresh.push(item);
    } else {
      stale.push({ item, lastSeen });
    }
  }

  const picked: T[] = [];
  const chosenAnswers = new Set<string>();

  for (const item of shuffle(fresh)) {
    if (picked.length >= desiredCount) break;
    const ak = normalizeAntiRepeatKey(getKey(item).answer);
    if (ak && chosenAnswers.has(ak)) continue;
    picked.push(item);
    if (ak) chosenAnswers.add(ak);
  }

  if (picked.length < desiredCount) {
    stale.sort((a, b) => a.lastSeen - b.lastSeen);
    for (const entry of stale) {
      if (picked.length >= desiredCount) break;
      const ak = normalizeAntiRepeatKey(getKey(entry.item).answer);
      if (ak && chosenAnswers.has(ak)) continue;
      picked.push(entry.item);
      if (ak) chosenAnswers.add(ak);
    }
  }

  return picked;
}

export function getStreakMultiplier(streak: number): number {
  if (streak >= 8) return 3;
  if (streak >= 5) return 2;
  if (streak >= 3) return 1.5;
  return 1;
}

export function getStreakLabel(streak: number): string {
  if (streak >= 8) return 'ON FIRE';
  if (streak >= 5) return 'HOT STREAK';
  if (streak >= 3) return 'STREAK';
  return '';
}

export function getGamePersonalBest(gameId: ArcadeGameId): GamePersonalBest {
  if (typeof window === 'undefined') {
    return { bestScore: 0, bestStreak: 0, gamesPlayed: 0, lastPlayedAt: '' };
  }
  try {
    const raw = window.localStorage.getItem(`${BEST_STORAGE_PREFIX}${gameId}`);
    if (!raw) return { bestScore: 0, bestStreak: 0, gamesPlayed: 0, lastPlayedAt: '' };
    const p = JSON.parse(raw) as Partial<GamePersonalBest>;
    return {
      bestScore: Number(p.bestScore ?? 0) || 0,
      bestStreak: Number(p.bestStreak ?? 0) || 0,
      gamesPlayed: Number(p.gamesPlayed ?? 0) || 0,
      lastPlayedAt: String(p.lastPlayedAt ?? ''),
    };
  } catch {
    return { bestScore: 0, bestStreak: 0, gamesPlayed: 0, lastPlayedAt: '' };
  }
}

export interface DailyArcadeDef {
  id: ArcadeGameId;
  title: string;
  route: string;
  goal: string;
  targetScore: number;
  xpBonus: number;
}

export const DAILY_ARCADE_ROTATION: DailyArcadeDef[] = [
  {
    id: 'trivia',
    title: 'Trivia Master',
    route: '/games/trivia-master',
    goal: 'Score 80+ pts today for +50 XP',
    targetScore: 80,
    xpBonus: 50,
  },
  {
    id: 'sheng',
    title: 'Sheng Quiz',
    route: '/games/sheng-quiz',
    goal: 'Score 60+ pts in Nairobi slang today for +50 XP',
    targetScore: 60,
    xpBonus: 50,
  },
  {
    id: 'emoji',
    title: 'Emoji Guess',
    route: '/games/emoji-guess',
    goal: 'Score 50+ pts decoding emojis today for +50 XP',
    targetScore: 50,
    xpBonus: 50,
  },
  {
    id: 'footballer',
    title: 'Guess Footballer',
    route: '/games/guess-footballer',
    goal: 'Score 60+ pts in one footballer run for +50 XP',
    targetScore: 60,
    xpBonus: 50,
  },
  {
    id: 'tap_battle',
    title: 'Tap Battle',
    route: '/games/tap-battle',
    goal: 'Hit 40+ taps in 10 seconds today for +50 XP',
    targetScore: 40,
    xpBonus: 50,
  },
  {
    id: 'arena',
    title: 'Guess Arena',
    route: '/games/guess-arena',
    goal: 'Score 60+ pts in a visual blitz round for +50 XP',
    targetScore: 60,
    xpBonus: 50,
  },
];

const DAILY_ARCADE_STORAGE_KEY = 'tc_daily_arcade_v1';

export interface DailyArcadeProgress {
  date: string;
  gameId: ArcadeGameId;
  todayBestScore: number;
  completed: boolean;
  claimed: boolean;
  xpAwarded: number;
}

export function getUtcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function getTodayDailyArcadeDef(now = new Date()): DailyArcadeDef {
  const dayIndex = Math.floor(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86400000
  );
  return DAILY_ARCADE_ROTATION[dayIndex % DAILY_ARCADE_ROTATION.length];
}

function dispatchDailyArcadeEvent(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('tc:daily-arcade-updated'));
  }
}

export function getDailyArcadeLocalState(): DailyArcadeProgress {
  const today = getTodayDailyArcadeDef();
  const dateKey = getUtcDateKey();
  const fallback: DailyArcadeProgress = {
    date: dateKey,
    gameId: today.id,
    todayBestScore: 0,
    completed: false,
    claimed: false,
    xpAwarded: 0,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(DAILY_ARCADE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DailyArcadeProgress>;
    if (parsed.date !== dateKey || parsed.gameId !== today.id) return fallback;
    const bestToday = Math.max(0, Number(parsed.todayBestScore ?? 0) || 0);
    return {
      date: dateKey,
      gameId: today.id,
      todayBestScore: bestToday,
      completed: Boolean(parsed.completed) || bestToday >= today.targetScore,
      claimed: Boolean(parsed.claimed),
      xpAwarded: Math.max(0, Number(parsed.xpAwarded ?? 0) || 0),
    };
  } catch {
    return fallback;
  }
}

function writeDailyArcadeLocalState(state: DailyArcadeProgress): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DAILY_ARCADE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
  dispatchDailyArcadeEvent();
}

export async function claimDailyArcadeChallenge(
  gameId: ArcadeGameId,
  score: number
): Promise<{ claimed: boolean; alreadyClaimed: boolean; xpAwarded: number }> {
  const today = getTodayDailyArcadeDef();
  const dateKey = getUtcDateKey();
  const prev = getDailyArcadeLocalState();
  const cleanScore = Math.max(0, Math.round(score));

  if (gameId !== today.id || cleanScore < today.targetScore) {
    return { claimed: false, alreadyClaimed: false, xpAwarded: 0 };
  }

  // Persist locally right away so progress displays cleanly even if offline
  writeDailyArcadeLocalState({
    date: dateKey,
    gameId: today.id,
    todayBestScore: Math.max(prev.todayBestScore, cleanScore),
    completed: true,
    claimed: prev.claimed,
    xpAwarded: prev.xpAwarded,
  });

  if (!isSupabaseConfigured) {
    return { claimed: false, alreadyClaimed: prev.claimed, xpAwarded: 0 };
  }

  try {
    const { data: authData } = await supabase.auth.getUser();
    const userId = authData?.user?.id;
    if (!userId) {
      return { claimed: false, alreadyClaimed: false, xpAwarded: 0 };
    }

    const { data, error } = await supabase.rpc('claim_daily_arcade_challenge', {
      p_game_id: today.id,
      p_score: cleanScore,
    });

    if (!error && data && typeof data === 'object') {
      const rec = data as Record<string, unknown>;
      const claimedNow = Boolean(rec.claimed);
      const alreadyClaimed = Boolean(rec.already_claimed);
      const xpAwarded = Number(rec.xp_awarded ?? (claimedNow ? today.xpBonus : 0)) || 0;
      writeDailyArcadeLocalState({
        date: dateKey,
        gameId: today.id,
        todayBestScore: Math.max(prev.todayBestScore, cleanScore),
        completed: true,
        claimed: claimedNow || alreadyClaimed,
        xpAwarded: Math.max(prev.xpAwarded, xpAwarded || today.xpBonus),
      });
      if (claimedNow && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tc:xp-refresh'));
      }
      return { claimed: claimedNow, alreadyClaimed, xpAwarded };
    }

    // Fallback if new RPC hasn't been applied yet: try writing to daily_arcade_claims directly
    const { data: existingClaim } = await supabase
      .from('daily_arcade_claims')
      .select('xp_bonus')
      .eq('user_id', userId)
      .eq('challenge_date', dateKey)
      .maybeSingle();

    if (existingClaim) {
      writeDailyArcadeLocalState({
        date: dateKey,
        gameId: today.id,
        todayBestScore: Math.max(prev.todayBestScore, cleanScore),
        completed: true,
        claimed: true,
        xpAwarded: Number((existingClaim as { xp_bonus?: number }).xp_bonus ?? today.xpBonus) || today.xpBonus,
      });
      return { claimed: false, alreadyClaimed: true, xpAwarded: 0 };
    }

    const { error: insertErr } = await supabase.from('daily_arcade_claims').insert({
      user_id: userId,
      challenge_date: dateKey,
      game_id: today.id,
      score: cleanScore,
      xp_bonus: today.xpBonus,
    });

    if (!insertErr) {
      writeDailyArcadeLocalState({
        date: dateKey,
        gameId: today.id,
        todayBestScore: Math.max(prev.todayBestScore, cleanScore),
        completed: true,
        claimed: true,
        xpAwarded: today.xpBonus,
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tc:xp-refresh'));
      }
      return { claimed: true, alreadyClaimed: false, xpAwarded: today.xpBonus };
    }
  } catch {
    // Graceful fallback: local completion stays saved
  }

  return { claimed: false, alreadyClaimed: prev.claimed, xpAwarded: 0 };
}

export async function fetchDailyArcadeStatus(): Promise<DailyArcadeProgress> {
  const local = getDailyArcadeLocalState();
  if (!isSupabaseConfigured) return local;

  try {
    const { data: authData } = await supabase.auth.getUser();
    const userId = authData?.user?.id;
    if (!userId) return local;

    const { data, error } = await supabase
      .from('daily_arcade_claims')
      .select('game_id, score, xp_bonus')
      .eq('user_id', userId)
      .eq('challenge_date', local.date)
      .maybeSingle();

    if (!error && data) {
      const rec = data as { game_id?: string; score?: number; xp_bonus?: number };
      const merged: DailyArcadeProgress = {
        date: local.date,
        gameId: local.gameId,
        todayBestScore: Math.max(local.todayBestScore, Number(rec.score ?? 0) || 0),
        completed: true,
        claimed: true,
        xpAwarded: Number(rec.xp_bonus ?? 50) || 50,
      };
      writeDailyArcadeLocalState(merged);
      return merged;
    }
  } catch {
    // ignore if table not present yet
  }
  return local;
}

export function saveGamePersonalBest(
  gameId: ArcadeGameId,
  score: number,
  peakStreak: number
): {
  isNewBestScore: boolean;
  isNewBestStreak: boolean;
  best: GamePersonalBest;
  dailyChallengeCompleted: boolean;
} {
  const prev = getGamePersonalBest(gameId);
  const cleanScore = Math.max(0, Math.round(score));
  const isNewBestScore = cleanScore > prev.bestScore;
  const isNewBestStreak = peakStreak > prev.bestStreak;
  const best: GamePersonalBest = {
    bestScore: Math.max(prev.bestScore, cleanScore),
    bestStreak: Math.max(prev.bestStreak, peakStreak),
    gamesPlayed: prev.gamesPlayed + 1,
    lastPlayedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(`${BEST_STORAGE_PREFIX}${gameId}`, JSON.stringify(best));
  } catch {
    // ignore storage errors
  }

  // Track today's Daily Arcade Challenge progress & auto-claim +50 XP when target is hit
  const todayDaily = getTodayDailyArcadeDef();
  let dailyChallengeCompleted = false;
  if (gameId === todayDaily.id) {
    const prevDaily = getDailyArcadeLocalState();
    const nextTodayBest = Math.max(prevDaily.todayBestScore, cleanScore);
    const metTarget = nextTodayBest >= todayDaily.targetScore;
    dailyChallengeCompleted = metTarget && !prevDaily.completed;

    writeDailyArcadeLocalState({
      date: prevDaily.date,
      gameId: todayDaily.id,
      todayBestScore: nextTodayBest,
      completed: metTarget || prevDaily.completed,
      claimed: prevDaily.claimed,
      xpAwarded: prevDaily.xpAwarded,
    });

    if (metTarget && !prevDaily.claimed) {
      void claimDailyArcadeChallenge(gameId, nextTodayBest);
    }
  }

  // Non-blocking cross-device cloud sync when authenticated & SQL migration is applied
  if (isSupabaseConfigured && cleanScore > 0) {
    void supabase.auth.getUser().then(({ data }) => {
      if (!data?.user) return;
      void supabase.rpc('upsert_user_game_best', {
        p_game_id: gameId,
        p_score: cleanScore,
        p_peak_streak: Math.round(peakStreak),
      });
    });
  }

  return { isNewBestScore, isNewBestStreak, best, dailyChallengeCompleted };
}

/**
 * Merges a user's cloud-stored 30-session anti-repeat history into localStorage
 * so solo games stay repeat-free even after switching devices or clearing cache.
 */
export async function syncGameFreshnessFromCloud(gameId: ArcadeGameId): Promise<void> {
  if (!isSupabaseConfigured || typeof window === 'undefined') return;
  try {
    const { data: authData } = await supabase.auth.getUser();
    const userId = authData?.user?.id;
    if (!userId) return;

    const local = readStore(gameId);
    const { data } = await supabase
      .from('user_game_freshness')
      .select('session_counter, entries_json')
      .eq('user_id', userId)
      .eq('game_id', gameId)
      .maybeSingle();

    const cloudEntries = Array.isArray(data?.entries_json)
      ? (data.entries_json as FreshnessEntry[])
      : [];
    const cloudCounter = Number(data?.session_counter ?? 0) || 0;
    const mergedCounter = Math.max(local.sessionCounter, cloudCounter);
    const byKey = new Map<string, FreshnessEntry>();
    for (const e of [...cloudEntries, ...local.entries]) {
      if (!e || typeof e.q !== 'string' || isGenericPromptKey(e.q)) continue;
      const prev = byKey.get(e.q);
      if (!prev || e.ts > prev.ts) byKey.set(e.q, e);
    }
    const mergedEntries = Array.from(byKey.values()).slice(-900);
    writeStore(gameId, { sessionCounter: mergedCounter, entries: mergedEntries });

    await supabase.from('user_game_freshness').upsert({
      user_id: userId,
      game_id: gameId,
      session_counter: mergedCounter,
      entries_json: mergedEntries,
      updated_at: new Date().toISOString(),
    });
  } catch {
    // Graceful no-op if migration not applied yet
  }
}
