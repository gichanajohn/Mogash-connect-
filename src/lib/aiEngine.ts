import { isSupabaseConfigured, supabase } from './supabase';

export type CaptionTone = 'punchy' | 'funny' | 'clean' | 'sheng';
export type BioVibe = 'creative' | 'funny' | 'clean' | 'bold' | 'sheng';
export type ChatRewriteStyle = 'friendly' | 'formal' | 'short' | 'sheng';
export type TargetLang = 'en' | 'sw' | 'sheng';

export interface EnhanceCaptionResult {
  captions: string[];
  hashtags: string[];
}

export interface VisionCaptionResult {
  captions: string[];
  hashtags: string[];
  altText: string;
}

export interface EnhanceBioResult {
  bios: string[];
}

export interface ModerationResult {
  safe: boolean;
  severity: 'low' | 'medium' | 'high';
  reason: string;
  suggestion: string;
}

export interface TranslateResult {
  translated: string;
  detectedLanguage: string;
}

export interface SmartRepliesResult {
  replies: string[];
}

const clientTranslateCache = new Map<string, TranslateResult>();

async function getAccessToken(forceRefresh = false): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Sign in is required to use AI tools.');
  }
  let {
    data: { session },
  } = await supabase.auth.getSession();

  const expiresSoon =
    typeof session?.expires_at === 'number' &&
    session.expires_at * 1000 <= Date.now() + 60_000;

  if (forceRefresh || !session?.access_token || expiresSoon) {
    const refreshed = await supabase.auth.refreshSession();
    session = refreshed.data.session ?? session;
  }

  if (!session?.access_token) {
    throw new Error('Please sign in to use AI tools.');
  }
  return session.access_token;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function callAiEndpoint<T>(
  path: string,
  payload: Record<string, unknown>,
  timeoutMs = 35_000
): Promise<T> {
  let token = await getAccessToken(false);
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetchWithTimeout(
        path,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        },
        timeoutMs
      );

      // Refresh expired session token once automatically on 401
      if (res.status === 401 && attempt === 0) {
        token = await getAccessToken(true);
        continue;
      }

      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 420));
          continue;
        }
        const msg =
          typeof data.message === 'string' && data.message.trim()
            ? data.message
            : `AI request failed (${res.status}).`;
        throw new Error(msg);
      }
      return data as T;
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      lastError = isAbort
        ? new Error('AI took too long to respond. Please try again.')
        : err instanceof Error
          ? err
          : new Error('AI is temporarily unavailable.');

      if (attempt === 0 && (isAbort || lastError.message.includes('Failed to fetch'))) {
        await new Promise((r) => window.setTimeout(r, 400));
        continue;
      }
      throw lastError;
    }
  }
  throw lastError ?? new Error('AI is temporarily unavailable.');
}

/**
 * Downscales an image URL (blob:/data:/https:) to a small JPEG base64 string (~40–100KB)
 * so multimodal photo analysis stays fast on mobile data.
 */
export async function compressImageToAiBase64(
  srcUrl: string,
  maxSide = 512,
  quality = 0.72
): Promise<{ imageBase64: string; mimeType: string }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    if (/^https?:/i.test(srcUrl)) {
      el.crossOrigin = 'anonymous';
    }
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load photo for AI analysis.'));
    el.src = srcUrl;
  });

  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || maxSide) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || maxSide) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image processing unavailable in this browser.');
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) throw new Error('Could not encode image.');
  return { imageBase64: dataUrl.slice(commaIdx + 1), mimeType: 'image/jpeg' };
}

export async function enhanceCaptionWithAi(params: {
  caption: string;
  tone: CaptionTone;
  location?: string;
  mediaKind?: 'post' | 'reel';
}): Promise<EnhanceCaptionResult> {
  return callAiEndpoint<EnhanceCaptionResult>('/api/ai/enhance-caption', params);
}

export async function generateCaptionFromPhotoWithAi(params: {
  imageSrc: string;
  tone: CaptionTone;
  hint?: string;
  location?: string;
}): Promise<VisionCaptionResult> {
  const { imageBase64, mimeType } = await compressImageToAiBase64(params.imageSrc);
  return callAiEndpoint<VisionCaptionResult>(
    '/api/ai/vision-caption',
    {
      imageBase64,
      mimeType,
      tone: params.tone,
      hint: params.hint,
      location: params.location,
    },
    42_000
  );
}

export async function enhanceBioWithAi(params: {
  bio: string;
  displayName?: string;
  county?: string;
  vibe: BioVibe;
}): Promise<EnhanceBioResult> {
  return callAiEndpoint<EnhanceBioResult>('/api/ai/enhance-bio', params);
}

export async function moderateTextWithAi(params: {
  text: string;
  context: 'post' | 'comment';
}): Promise<ModerationResult> {
  return callAiEndpoint<ModerationResult>('/api/ai/moderate', params);
}

export async function translateTextWithAi(params: {
  text: string;
  targetLang: TargetLang;
}): Promise<TranslateResult> {
  const key = `${params.targetLang}::${params.text.trim()}`;
  const cached = clientTranslateCache.get(key);
  if (cached) return cached;
  const res = await callAiEndpoint<TranslateResult>('/api/ai/translate', params);
  if (clientTranslateCache.size > 150) {
    const first = clientTranslateCache.keys().next().value;
    if (first) clientTranslateCache.delete(first);
  }
  clientTranslateCache.set(key, res);
  return res;
}

export async function getSmartRepliesWithAi(params: {
  postCaption: string;
  replyTo?: string;
  recentComments?: string[];
}): Promise<SmartRepliesResult> {
  return callAiEndpoint<SmartRepliesResult>('/api/ai/smart-replies', params);
}

export async function getChatSmartRepliesWithAi(
  recentMessages: string[]
): Promise<SmartRepliesResult> {
  return callAiEndpoint<SmartRepliesResult>('/api/ai/chat-assist', {
    mode: 'replies',
    recentMessages,
  });
}

export async function rewriteChatDraftWithAi(
  draft: string,
  style: ChatRewriteStyle
): Promise<{ rewritten: string }> {
  return callAiEndpoint<{ rewritten: string }>('/api/ai/chat-assist', {
    mode: 'rewrite',
    draft,
    style,
  });
}

export type AiGameLevel = 'amateur' | 'pro' | 'legend' | 'top-star' | 'elite';
export type AiQuizCategory = 'trivia' | 'emoji' | 'sheng';

export interface AiQuizQuestion {
  id: string;
  question: string;
  emoji?: string;
  clue?: string;
  options: string[];
  answer: string;
  tag?: string;
}

export interface AiGameQuizResult {
  questions: AiQuizQuestion[];
  level: AiGameLevel;
  category: AiQuizCategory;
  count: number;
}

export interface AiPredictPlayerInput {
  name: string;
  totalPoints: number;
  roundScores?: number[];
  correct?: number;
  totalQuestions?: number;
  avgResponseSec?: number;
}

export interface AiGamePredictResult {
  predictedWinner: string;
  winChances: Array<{ name: string; pct: number }>;
  nextRoundTargetScore: number;
  momentumNote: string;
  tacticalTip: string;
  levelRecommendation?: AiGameLevel;
  predictedScoreRange?: string;
}

const AI_USED_QUESTIONS_KEY = 'theophilux_ai_used_questions_v1';
const AI_USED_QUESTIONS_CAP = 400;

function normalizeUsedQuestionKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

export function getAiUsedQuestions(): string[] {
  try {
    const raw = localStorage.getItem(AI_USED_QUESTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export function recordAiUsedQuestions(keys: string[]): void {
  if (!keys.length) return;
  try {
    const existing = getAiUsedQuestions();
    const seen = new Set(existing.map(normalizeUsedQuestionKey));
    const next = [...existing];
    for (const raw of keys) {
      const cleaned = String(raw ?? '').trim().slice(0, 180);
      const norm = normalizeUsedQuestionKey(cleaned);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      next.push(cleaned);
    }
    const trimmed =
      next.length > AI_USED_QUESTIONS_CAP ? next.slice(next.length - AI_USED_QUESTIONS_CAP) : next;
    localStorage.setItem(AI_USED_QUESTIONS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

export function clearAiUsedQuestions(): void {
  try {
    localStorage.removeItem(AI_USED_QUESTIONS_KEY);
  } catch {
    // ignore
  }
}

export async function generateAiGameQuiz(params: {
  level: AiGameLevel;
  category: AiQuizCategory;
  topic?: string;
  count: number;
  excludeQuestions?: string[];
  excludeAnswers?: string[];
}): Promise<AiGameQuizResult> {
  const mergedExcludes = Array.from(
    new Set(
      [...(params.excludeQuestions ?? []), ...getAiUsedQuestions()].map((q) =>
        String(q ?? '').trim().slice(0, 120)
      )
    )
  )
    .filter(Boolean)
    .slice(-180);

  const mergedExcludeAnswers = Array.from(
    new Set((params.excludeAnswers ?? []).map((a) => String(a ?? '').trim().slice(0, 90)))
  )
    .filter(Boolean)
    .slice(-180);

  return callAiEndpoint<AiGameQuizResult>(
    '/api/ai/game-quiz',
    {
      level: params.level,
      category: params.category,
      topic: params.topic ?? '',
      count: params.count,
      excludeQuestions: mergedExcludes,
      excludeAnswers: mergedExcludeAnswers,
    },
    42_000
  );
}

export async function predictGameOutcomeWithAi(params: {
  mode: 'tournament' | 'solo';
  level: AiGameLevel;
  currentRound: number;
  totalRounds: number;
  topicSummary?: string;
  players: AiPredictPlayerInput[];
}): Promise<AiGamePredictResult> {
  return callAiEndpoint<AiGamePredictResult>('/api/ai/game-predict', params);
}

export interface AiImposterPair {
  id: string;
  category: string;
  secretWord: string;
  decoyHint: string;
  distractors: string[];
}

export async function generateAiImposterPairs(params: {
  pack: string;
  count: number;
  excludeWords?: string[];
}): Promise<{ pairs: AiImposterPair[]; pack: string; count: number }> {
  const imposterHistory = getAiUsedQuestions()
    .filter((w) => w.toLowerCase().startsWith('imposter:'))
    .map((w) => w.replace(/^imposter:/i, '').trim())
    .filter(Boolean);
  const merged = Array.from(
    new Set([...(params.excludeWords ?? []), ...imposterHistory])
  ).slice(-60);
  return callAiEndpoint<{ pairs: AiImposterPair[]; pack: string; count: number }>(
    '/api/ai/imposter',
    {
      pack: params.pack,
      count: params.count,
      excludeWords: merged,
    }
  );
}

export async function getAiDuelClues(params: {
  role: 'agent' | 'spy';
  word: string;
  category: string;
  existingClues?: string[];
}): Promise<{ clues: string[] }> {
  return callAiEndpoint<{ clues: string[] }>('/api/ai/duel-assist', {
    mode: 'clue',
    role: params.role,
    word: params.word,
    category: params.category,
    existingClues: params.existingClues ?? [],
  });
}

export async function getAiSongHint(params: {
  title: string;
  artist: string;
  region?: string;
}): Promise<{ hint: string }> {
  return callAiEndpoint<{ hint: string }>('/api/ai/duel-assist', {
    mode: 'song_hint',
    title: params.title,
    artist: params.artist,
    region: params.region ?? '',
  });
}

export async function getAiEmojiHint(params: {
  emojis: string;
  answer: string;
}): Promise<{ hint: string }> {
  return callAiEndpoint<{ hint: string }>('/api/ai/duel-assist', {
    mode: 'emoji_hint',
    emojis: params.emojis,
    answer: params.answer,
  });
}

export async function getAiCaptionIdeas(params: {
  title: string;
  description?: string;
}): Promise<{ ideas: string[] }> {
  return callAiEndpoint<{ ideas: string[] }>('/api/ai/duel-assist', {
    mode: 'caption_ideas',
    title: params.title,
    description: params.description ?? '',
  });
}

export async function getAiFootballerHint(params: {
  guessType: 'name' | 'club' | 'position';
  playerName: string;
  club: string;
  league: string;
  nationality: string;
  position: string;
  playingStyle: string;
}): Promise<{ hint: string }> {
  return callAiEndpoint<{ hint: string }>('/api/ai/duel-assist', {
    mode: 'footballer_hint',
    ...params,
  });
}

export async function getAiPartyPrompt(params: {
  partyGame: 'truth' | 'dare' | 'wyr' | 'nhie';
  avoid?: string[];
}): Promise<{ prompt: string; options?: [string, string] }> {
  return callAiEndpoint<{ prompt: string; options?: [string, string] }>('/api/ai/duel-assist', {
    mode: 'party_prompt',
    partyGame: params.partyGame,
    avoid: params.avoid ?? [],
  });
}



