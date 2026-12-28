import {
  getGameFreshnessExclusionSets,
  recordGameUsedItem,
  startGameFreshnessSession,
  type ArcadeGameId,
} from './gameFreshness';
import { isSupabaseConfigured, supabase } from './supabase';

export const TOURNAMENT_NO_REPEAT_WINDOW = 30;
const LOCAL_HISTORY_KEY = 'super_tournament_history_30_v2';

export interface UsedItemPair {
  questionKey: string;
  answerKey: string;
}

interface LocalTournamentBucket {
  id: string;
  updatedAt: number;
  questionKeys: string[];
  answerKeys: string[];
}

export interface TournamentExclusionBundle {
  questionKeys: Set<string>;
  answerKeys: Set<string>;
  tournamentCount: number;
  isGlobal: boolean;
}

export function normalizeAntiRepeatKey(raw: string | null | undefined): string {
  return String(raw ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019'"`“”„«»]/g, '')
    .replace(/[^\p{L}\p{N}\s:]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

/**
 * Strips generic sentinel answers (like "Confessed") so party/truth cards still
 * deduplicate strictly by prompt without colliding on a shared button label.
 */
const GENERIC_NON_UNIQUE_ANSWERS = new Set([
  'confessed',
  'answered truth',
  'completed dare',
  'tap fever completed',
]);

export function isPoisonedGenericKey(rawKey: string | null | undefined): boolean {
  const k = normalizeAntiRepeatKey(rawKey);
  if (!k) return true;
  return (
    k.startsWith('decode this ') ||
    k.startsWith('pick the punchline ') ||
    k.startsWith('identify this ')
  );
}

const TOURNAMENT_TO_GAME_ID: Partial<Record<string, ArcadeGameId>> = {
  'game-trivia': 'trivia',
  'game-sheng': 'sheng',
  'game-emoji': 'emoji',
  'game-caption': 'caption',
  'game-wyr': 'wyr',
  'game-nhie': 'nhie',
  'game-truth-dare': 'truth_or_dare',
  'game-tap-battle': 'tap_battle',
  'tour-faces-football': 'footballer',
  'tour-faces-world': 'arena',
  'tour-logos-brands': 'arena',
  'tour-world-places': 'arena',
  'tour-wild-earth': 'arena',
  'tour-flags-territories': 'arena',
};

export function extractAntiRepeatPair(item: {
  playKind?: string;
  badgeLabel?: string;
  emojiDisplay?: string;
  prompt?: string;
  clue?: string;
  answer?: string;
}): UsedItemPair {
  const badge = (item.badgeLabel ?? '').toLowerCase();
  const promptText = String(item.prompt ?? '');
  const isSheng = badge.includes('sheng') || /^what does the sheng word/i.test(promptText);
  const isCaption = item.playKind === 'caption-mcq' || badge.includes('caption');
  const isEmoji =
    (Boolean(item.emojiDisplay) && !isSheng) ||
    badge.includes('emoji') ||
    /^decode this\b/i.test(promptText);

  const rawQuestion = isSheng && item.emojiDisplay
    ? `sheng:${item.emojiDisplay}`
    : isCaption
      ? `caption:${item.clue || item.answer || ''}`
      : isEmoji
        ? `emoji:${item.answer || item.emojiDisplay || ''}`
        : item.playKind === 'visual-mcq' || /^identify this\b/i.test(promptText)
          ? `visual:${item.answer ?? ''}`
          : promptText || item.clue || item.emojiDisplay || '';

  const rawAnswer = String(item.answer ?? '');
  const qKey = normalizeAntiRepeatKey(rawQuestion);
  const normAns = normalizeAntiRepeatKey(rawAnswer);
  const aKey = GENERIC_NON_UNIQUE_ANSWERS.has(normAns) ? '' : normAns;

  return {
    questionKey: isPoisonedGenericKey(qKey) ? '' : qKey,
    answerKey: isPoisonedGenericKey(aKey) ? '' : aKey,
  };
}

function readLocalBuckets(): LocalTournamentBucket[] {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (b): b is LocalTournamentBucket =>
        Boolean(b) &&
        typeof (b as LocalTournamentBucket).id === 'string' &&
        Array.isArray((b as LocalTournamentBucket).questionKeys) &&
        Array.isArray((b as LocalTournamentBucket).answerKeys)
    );
  } catch {
    return [];
  }
}

function writeLocalBuckets(buckets: LocalTournamentBucket[]): void {
  try {
    const trimmed = [...buckets]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, TOURNAMENT_NO_REPEAT_WINDOW);
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota issues
  }
}

export function readLocalTournamentExclusions(): {
  questionKeys: Set<string>;
  answerKeys: Set<string>;
  tournamentCount: number;
} {
  const buckets = readLocalBuckets().slice(0, TOURNAMENT_NO_REPEAT_WINDOW);
  const questionKeys = new Set<string>();
  const answerKeys = new Set<string>();
  for (const b of buckets) {
    for (const q of b.questionKeys) {
      const k = normalizeAntiRepeatKey(q);
      if (k && !isPoisonedGenericKey(k)) questionKeys.add(k);
    }
    for (const a of b.answerKeys) {
      const k = normalizeAntiRepeatKey(a);
      if (k && !isPoisonedGenericKey(k)) answerKeys.add(k);
    }
  }
  return { questionKeys, answerKeys, tournamentCount: buckets.length };
}

export function recordLocalTournamentUsedItems(tournamentId: string, items: UsedItemPair[]): void {
  if (!tournamentId || items.length === 0) return;
  const buckets = readLocalBuckets();
  let bucket = buckets.find((b) => b.id === tournamentId);
  if (!bucket) {
    bucket = { id: tournamentId, updatedAt: Date.now(), questionKeys: [], answerKeys: [] };
    buckets.push(bucket);
  }
  bucket.updatedAt = Date.now();
  const qSet = new Set(bucket.questionKeys);
  const aSet = new Set(bucket.answerKeys);
  for (const item of items) {
    if (item.questionKey) qSet.add(item.questionKey);
    if (item.answerKey) aSet.add(item.answerKey);
  }
  bucket.questionKeys = Array.from(qSet).slice(-600);
  bucket.answerKeys = Array.from(aSet).slice(-600);
  writeLocalBuckets(buckets);
}

/**
 * Fetches BOTH global (Supabase across ALL tournament creators, last 30 tournaments)
 * AND local 30-tournament exclusion sets for BOTH questions and answers.
 */
export async function fetchTournamentExclusions(options?: {
  tournamentId?: string;
  categoryId?: string;
}): Promise<TournamentExclusionBundle> {
  const local = readLocalTournamentExclusions();
  const questionKeys = new Set<string>(local.questionKeys);
  const answerKeys = new Set<string>(local.answerKeys);
  let tournamentCount = local.tournamentCount;
  let isGlobal = false;

  // Also exclude items already played in the matching solo game over its last 30 sessions
  const mappedGameId = options?.categoryId ? TOURNAMENT_TO_GAME_ID[options.categoryId] : undefined;
  if (mappedGameId) {
    const soloExcl = getGameFreshnessExclusionSets(mappedGameId);
    for (const k of soloExcl.questionKeys) {
      if (!isPoisonedGenericKey(k)) questionKeys.add(k);
    }
    for (const k of soloExcl.answerKeys) {
      if (!isPoisonedGenericKey(k)) answerKeys.add(k);
    }
  }

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase.rpc('get_tournament_excluded_items', {
        p_limit_tournaments: TOURNAMENT_NO_REPEAT_WINDOW,
        p_category: options?.categoryId ?? null,
        p_exclude_tournament_id: options?.tournamentId ?? null,
      });
      if (!error && data && typeof data === 'object') {
        const res = data as {
          tournament_count?: number;
          question_keys?: unknown;
          answer_keys?: unknown;
        };
        isGlobal = true;
        if (typeof res.tournament_count === 'number') {
          tournamentCount = Math.max(tournamentCount, res.tournament_count);
        }
        if (Array.isArray(res.question_keys)) {
          for (const raw of res.question_keys) {
            const k = normalizeAntiRepeatKey(String(raw ?? ''));
            if (k && !isPoisonedGenericKey(k)) questionKeys.add(k);
          }
        }
        if (Array.isArray(res.answer_keys)) {
          for (const raw of res.answer_keys) {
            const k = normalizeAntiRepeatKey(String(raw ?? ''));
            if (k && !isPoisonedGenericKey(k)) answerKeys.add(k);
          }
        }
      }
    } catch {
      // Graceful local-only fallback before v9 SQL migration is applied
    }
  }

  return { questionKeys, answerKeys, tournamentCount, isGlobal };
}

/**
 * Persists a finalized round's question & answer keys into BOTH local storage
 * and the global Supabase 30-tournament ledger so NO creator gets repeats.
 */
export async function recordTournamentUsedRoundItems(params: {
  tournamentId: string;
  categoryId: string;
  items: UsedItemPair[];
}): Promise<void> {
  const cleanItems = params.items
    .map((p) => ({
      questionKey: isPoisonedGenericKey(p.questionKey) ? '' : normalizeAntiRepeatKey(p.questionKey),
      answerKey: isPoisonedGenericKey(p.answerKey) ? '' : normalizeAntiRepeatKey(p.answerKey),
    }))
    .filter((p) => Boolean(p.questionKey || p.answerKey));

  if (cleanItems.length === 0) return;

  recordLocalTournamentUsedItems(params.tournamentId, cleanItems);

  // Mirror into matching solo game's 30-session ledger so solo games don't repeat tournament questions either
  const mappedGameId = TOURNAMENT_TO_GAME_ID[params.categoryId];
  if (mappedGameId) {
    startGameFreshnessSession(mappedGameId);
    for (const item of cleanItems) {
      if (item.questionKey) {
        recordGameUsedItem(mappedGameId, item.questionKey, item.answerKey || undefined);
      }
    }
  }

  if (isSupabaseConfigured) {
    try {
      await supabase.rpc('record_tournament_used_items', {
        p_tournament_id: params.tournamentId,
        p_category: params.categoryId,
        p_items: cleanItems.map((i) => ({
          question_key: i.questionKey,
          answer_key: i.answerKey,
        })),
      });
    } catch {
      // Non-fatal if v9 SQL migration hasn't been executed yet
    }
  }
}

/**
 * Removes duplicate answer options inside a single question (case & punctuation insensitive)
 * while guaranteeing the correct answer is always preserved.
 */
export function dedupeQuestionOptions(options: string[], answer: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const normAns = normalizeAntiRepeatKey(answer);

  for (const raw of options) {
    const clean = String(raw ?? '').trim();
    const k = normalizeAntiRepeatKey(clean);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(clean);
  }

  if (answer.trim() && normAns && !seen.has(normAns)) {
    out.unshift(answer.trim());
  }
  return out;
}

/**
 * Strictly deduplicates a merged tournament deck against:
 *  - global/local 30-tournament excluded questionKeys AND answerKeys
 *  - every earlier question AND answer in the same round
 * Also ensures zero duplicate options inside each question.
 */
export function enforceStrictNoRepeatDeck<
  T extends {
    playKind?: string;
    badgeLabel?: string;
    emojiDisplay?: string;
    prompt?: string;
    answer: string;
    options: string[];
  },
>(
  candidates: T[],
  excludedQuestionKeys: Set<string>,
  excludedAnswerKeys: Set<string>,
  targetCount: number
): { deck: T[]; freshCount: number; reusedFallbackCount: number } {
  const roundSeenQ = new Set<string>();
  const roundSeenA = new Set<string>();
  const freshDeck: T[] = [];
  const fallbackUniqueDeck: T[] = [];

  for (const rawItem of candidates) {
    const item: T = {
      ...rawItem,
      options: dedupeQuestionOptions(rawItem.options, rawItem.answer),
    };
    const { questionKey, answerKey } = extractAntiRepeatPair(item);

    // NEVER repeat any question or answer inside the same round
    if (questionKey && roundSeenQ.has(questionKey)) continue;
    if (answerKey && roundSeenA.has(answerKey)) continue;

    const hitHistoryQ = Boolean(questionKey && excludedQuestionKeys.has(questionKey));
    const hitHistoryA = Boolean(answerKey && excludedAnswerKeys.has(answerKey));

    if (!hitHistoryQ && !hitHistoryA) {
      if (questionKey) roundSeenQ.add(questionKey);
      if (answerKey) roundSeenA.add(answerKey);
      freshDeck.push(item);
      if (freshDeck.length >= targetCount) break;
    } else {
      fallbackUniqueDeck.push(item);
    }
  }

  const finalDeck = [...freshDeck];
  let reusedFallbackCount = 0;

  // Only if a category truly exhausts EVERY unseen live/AI/curated item across all 30 tournaments,
  // still strictly prohibit repeating within the same round/tournament.
  if (finalDeck.length < targetCount) {
    for (const item of fallbackUniqueDeck) {
      const { questionKey, answerKey } = extractAntiRepeatPair(item);
      if (questionKey && roundSeenQ.has(questionKey)) continue;
      if (answerKey && roundSeenA.has(answerKey)) continue;
      if (questionKey) roundSeenQ.add(questionKey);
      if (answerKey) roundSeenA.add(answerKey);
      finalDeck.push(item);
      reusedFallbackCount += 1;
      if (finalDeck.length >= targetCount) break;
    }
  }

  return {
    deck: finalDeck.slice(0, targetCount),
    freshCount: freshDeck.length,
    reusedFallbackCount,
  };
}
