import { loadCsvShengEntries } from './csvSheng';
import { EMOJI_200_LIST } from './emoji200';
import {
  getAllSoloGuessKeys,
  type GuessImageKind,
  type GuessItem,
  type LogoMaskMode,
} from './guessData';
import {
  buildEasyChoices,
  buildSeededRoundDeck,
  normalizeText,
  seededShuffle,
} from './guessEngine';
import { NEVER_HAVE_I_EVER_LIST } from './neverHaveIEverList';
import { TRIVIA_LIST } from './triviaList';
import {
  TOURNAMENT_CAPTION_BANK,
  TOURNAMENT_EMOJI_BANK,
  TOURNAMENT_EXCLUSIVE_FALLBACK_VISUALS,
  TOURNAMENT_NHIE_BANK,
  TOURNAMENT_TRIVIA_BANK,
  TOURNAMENT_TRUTH_DARE_BANK,
  TOURNAMENT_WYR_BANK,
} from './tournamentBanks';
import {
  getTieredTriviaForDifficulty,
  type TournamentDifficulty,
} from './tournamentDifficulty';
import { WYR_200_LIST } from './wyr200';

export type TournamentGameId =
  | 'tour-faces-world'
  | 'tour-faces-football'
  | 'tour-logos-brands'
  | 'tour-world-places'
  | 'tour-wild-earth'
  | 'tour-flags-territories'
  | 'game-trivia'
  | 'game-sheng'
  | 'game-emoji'
  | 'game-caption'
  | 'game-tap-battle'
  | 'game-wyr'
  | 'game-nhie'
  | 'game-truth-dare';

export type TournamentPlayKind =
  | 'visual-mcq'
  | 'trivia-mcq'
  | 'caption-mcq'
  | 'dilemma-pick'
  | 'confession-pick'
  | 'truth-dare'
  | 'tap-battle';

export interface TournamentCategoryMeta {
  id: TournamentGameId;
  title: string;
  shortTitle: string;
  subtitle: string;
  emoji: string;
  group: 'fresh-visual' | 'app-games';
  playKind: TournamentPlayKind;
  imageKind?: GuessImageKind;
  defaultMask?: LogoMaskMode;
}

export interface TournamentQuestion {
  id: string;
  playKind: TournamentPlayKind;
  prompt: string;
  clue?: string;
  emojiDisplay?: string;
  badgeLabel?: string;
  imageUrl?: string;
  maskMode?: LogoMaskMode;
  answer: string;
  options: string[];
  crowdPctA?: number;
}

export const TOURNAMENT_CATEGORIES: TournamentCategoryMeta[] = [
  // ---- All App Games ----
  {
    id: 'game-trivia',
    title: 'Trivia Master',
    shortTitle: 'Trivia Master',
    subtitle: 'Fresh world & African trivia · never repeats solo Qs',
    emoji: '🧠',
    group: 'app-games',
    playKind: 'trivia-mcq',
  },
  {
    id: 'game-sheng',
    title: 'Sheng Quiz',
    shortTitle: 'Sheng Quiz',
    subtitle: '1,000+ Nairobi slang meanings · fast 4-choice race',
    emoji: '🗣️',
    group: 'app-games',
    playKind: 'trivia-mcq',
  },
  {
    id: 'game-emoji',
    title: 'Emoji Guess',
    shortTitle: 'Emoji Guess',
    subtitle: 'Fresh movie, food & pop-culture emoji puzzles',
    emoji: '😎',
    group: 'app-games',
    playKind: 'trivia-mcq',
  },
  {
    id: 'game-caption',
    title: 'Caption This!',
    shortTitle: 'Caption This',
    subtitle: 'Funny scenes + match the winning viral punchline',
    emoji: '💬',
    group: 'app-games',
    playKind: 'caption-mcq',
  },
  {
    id: 'game-tap-battle',
    title: 'Tap Battle',
    shortTitle: 'Tap Battle',
    subtitle: '25s Neon Tap Fever Blitz · combo multipliers into cup pts',
    emoji: '👆',
    group: 'app-games',
    playKind: 'tap-battle',
  },
  {
    id: 'game-wyr',
    title: 'Would You Rather',
    shortTitle: 'Would You Rather',
    subtitle: 'Rapid A vs B dilemma blitz on live timer',
    emoji: '⚖️',
    group: 'app-games',
    playKind: 'dilemma-pick',
  },
  {
    id: 'game-nhie',
    title: 'Never Have I Ever',
    shortTitle: 'Never Have I Ever',
    subtitle: 'Confession speed round · I Have vs Never Ever',
    emoji: '🔥',
    group: 'app-games',
    playKind: 'confession-pick',
  },
  {
    id: 'game-truth-dare',
    title: 'Truth or Dare',
    shortTitle: 'Truth or Dare',
    subtitle: 'Live camera challenge cards + rapid point lock',
    emoji: '🍾',
    group: 'app-games',
    playKind: 'truth-dare',
  },

  // ---- Brand-New Visual Discovery Modes (Strict 0% Overlap with Solo Face & Logo Guess) ----
  {
    id: 'tour-faces-world',
    title: 'Fresh Faces & Icons',
    shortTitle: 'Fresh Faces',
    subtitle: 'Live rotating actors, artists & stars outside Solo Guess',
    emoji: '🌟',
    group: 'fresh-visual',
    playKind: 'visual-mcq',
    imageKind: 'face',
  },
  {
    id: 'tour-faces-football',
    title: 'Fresh Football Stars',
    shortTitle: 'Fresh Football',
    subtitle: 'New league stars & legends excluded from Solo Arena',
    emoji: '⚽',
    group: 'fresh-visual',
    playKind: 'visual-mcq',
    imageKind: 'face',
  },
  {
    id: 'tour-logos-brands',
    title: 'Fresh Brands & Tech',
    shortTitle: 'Fresh Logos',
    subtitle: 'Global apps & corporate emblems · text hidden',
    emoji: '🏢',
    group: 'fresh-visual',
    playKind: 'visual-mcq',
    imageKind: 'logo',
    defaultMask: 'wordmark-blur',
  },
  {
    id: 'tour-world-places',
    title: 'Fresh Landmarks & Parks',
    shortTitle: 'Fresh Places',
    subtitle: 'UNESCO wonders, peaks & safaris outside Solo Guess',
    emoji: '🗾',
    group: 'fresh-visual',
    playKind: 'visual-mcq',
    imageKind: 'landmark',
  },
  {
    id: 'tour-wild-earth',
    title: 'Fresh Wildlife & Earth',
    shortTitle: 'Fresh Wildlife',
    subtitle: 'Rare species, birds & marine creatures · live discovery',
    emoji: '🦅',
    group: 'fresh-visual',
    playKind: 'visual-mcq',
    imageKind: 'animal',
  },
  {
    id: 'tour-flags-territories',
    title: 'Fresh Flags & Territories',
    shortTitle: 'Fresh Flags',
    subtitle: 'States, islands & nations excluded from Solo Flags',
    emoji: '🚩',
    group: 'fresh-visual',
    playKind: 'visual-mcq',
    imageKind: 'flag',
  },
];

export const TOURNAMENT_PRESETS: Array<{
  id: string;
  label: string;
  emoji: string;
  categories: TournamentGameId[];
}> = [
  {
    id: 'all-games-mix',
    label: 'All-Games Championship',
    emoji: '🎮',
    categories: [
      'game-trivia',
      'game-sheng',
      'game-emoji',
      'game-caption',
      'game-tap-battle',
      'tour-faces-world',
    ],
  },
  {
    id: 'party-blitz',
    label: 'Party & Reflex Cup',
    emoji: '🔥',
    categories: [
      'game-caption',
      'game-wyr',
      'game-nhie',
      'game-truth-dare',
      'game-emoji',
      'game-tap-battle',
    ],
  },
  {
    id: 'fresh-discovery',
    label: 'Fresh Faces & World Cup',
    emoji: '🌍',
    categories: [
      'tour-faces-world',
      'tour-faces-football',
      'tour-logos-brands',
      'tour-world-places',
      'tour-wild-earth',
      'tour-flags-territories',
    ],
  },
];

const LEGACY_TO_TOURNAMENT_MAP: Record<string, TournamentGameId> = {
  'football-legends': 'tour-faces-football',
  'football-active': 'tour-faces-football',
  'football-mix': 'tour-faces-football',
  'football-stadiums': 'tour-world-places',
  actors: 'tour-faces-world',
  'music-stars': 'tour-faces-world',
  'sports-icons': 'tour-faces-world',
  'african-icons': 'tour-faces-world',
  'leaders-innovators': 'tour-faces-world',
  'world-flags': 'tour-flags-territories',
  'african-flags': 'tour-flags-territories',
  'european-flags': 'tour-flags-territories',
  'americas-asia-flags': 'tour-flags-territories',
  landmarks: 'tour-world-places',
  'club-logos': 'tour-logos-brands',
  'tech-apps': 'tour-logos-brands',
  'car-brands': 'tour-logos-brands',
  'fashion-sportswear': 'tour-logos-brands',
  'food-drinks': 'tour-logos-brands',
  'gaming-brands': 'tour-logos-brands',
  'wild-animals': 'tour-wild-earth',
  'birds-sea-life': 'tour-wild-earth',
};

export function resolveTournamentCategoryId(rawId: string): TournamentGameId {
  const direct = TOURNAMENT_CATEGORIES.find((c) => c.id === rawId);
  if (direct) return direct.id;
  return LEGACY_TO_TOURNAMENT_MAP[rawId] ?? 'game-trivia';
}

export function getTournamentCategoryMeta(rawId: string): TournamentCategoryMeta {
  const resolved = resolveTournamentCategoryId(rawId);
  return (
    TOURNAMENT_CATEGORIES.find((c) => c.id === resolved) ?? TOURNAMENT_CATEGORIES[0]
  );
}

// Persistent anti-repeat history ONLY for tournaments (up to 2,500 items FIFO)
const TOURNAMENT_USED_STORAGE_KEY = 'super_tournament_used_v1';
const MAX_TOURNAMENT_USED = 2500;

export function readTournamentUsedKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(TOURNAMENT_USED_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((x): x is string => typeof x === 'string'));
    }
  } catch {
    // ignore storage errors
  }
  return new Set();
}

export function recordTournamentUsedKeys(keys: string[]): void {
  if (keys.length === 0) return;
  try {
    const existingRaw = localStorage.getItem(TOURNAMENT_USED_STORAGE_KEY);
    const list = existingRaw ? (JSON.parse(existingRaw) as unknown) : [];
    const base = Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
    const set = new Set(base);
    for (const k of keys) {
      const clean = normalizeText(k);
      if (clean && !set.has(clean)) {
        base.push(clean);
        set.add(clean);
      }
    }
    localStorage.setItem(
      TOURNAMENT_USED_STORAGE_KEY,
      JSON.stringify(base.slice(-MAX_TOURNAMENT_USED))
    );
  } catch {
    // ignore quota errors
  }
}

// Solo non-guess bank exclusion sets (guarantee zero repeat of solo games too!)
let cachedSoloTriviaSet: Set<string> | null = null;
function getSoloTriviaSet(): Set<string> {
  if (!cachedSoloTriviaSet) {
    cachedSoloTriviaSet = new Set(TRIVIA_LIST.map((t) => normalizeText(t.question)));
  }
  return cachedSoloTriviaSet;
}

let cachedSoloEmojiSet: Set<string> | null = null;
function getSoloEmojiSet(): Set<string> {
  if (!cachedSoloEmojiSet) {
    cachedSoloEmojiSet = new Set(EMOJI_200_LIST.map((e) => normalizeText(e.answer)));
  }
  return cachedSoloEmojiSet;
}

let cachedSoloWyrSet: Set<string> | null = null;
function getSoloWyrSet(): Set<string> {
  if (!cachedSoloWyrSet) {
    cachedSoloWyrSet = new Set(
      WYR_200_LIST.map((w) => normalizeText(`${w.options[0]} ${w.options[1]}`))
    );
  }
  return cachedSoloWyrSet;
}

let cachedSoloNhieSet: Set<string> | null = null;
function getSoloNhieSet(): Set<string> {
  if (!cachedSoloNhieSet) {
    cachedSoloNhieSet = new Set(NEVER_HAVE_I_EVER_LIST.map((s) => normalizeText(s)));
  }
  return cachedSoloNhieSet;
}

// ---------- Deterministic Seeded Helpers ----------

function seedHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const ALPHA_PREFIXES = 'ABCDEFGHJKLMNOPRSTW'.split('');

const WIKI_CATEGORY_POOLS: Record<
  | 'tour-faces-world'
  | 'tour-faces-football'
  | 'tour-logos-brands'
  | 'tour-world-places'
  | 'tour-wild-earth',
  string[]
> = {
  'tour-faces-world': [
    'Category:21st-century_American_male_actors',
    'Category:21st-century_American_actresses',
    'Category:Grammy_Award_winners',
    'Category:Kenyan_musicians',
    'Category:Nigerian_musicians',
    'Category:Olympic_gold_medalists_for_Kenya',
    'Category:Nobel_laureates_in_Physics',
    'Category:20th-century_inventors',
  ],
  'tour-faces-football': [
    'Category:Premier_League_players',
    'Category:La_Liga_players',
  ],
  'tour-logos-brands': [
    'Category:Technology_companies_of_the_United_States',
    'Category:Multinational_companies_headquartered_in_Japan',
    'Category:Multinational_companies_headquartered_in_the_United_States',
  ],
  'tour-world-places': [
    'Category:World_Heritage_Sites_in_Japan',
    'Category:World_Heritage_Sites_in_Italy',
    'Category:National_parks_of_Kenya',
  ],
  'tour-wild-earth': [
    'Category:Birds_of_Africa',
    'Category:Mammals_of_Africa',
  ],
};

interface WikiDiscoveredPage {
  title?: string;
  description?: string;
  thumbnail?: { source?: string; width?: number; height?: number };
}

function cleanWikiTitle(raw: string): string {
  return raw.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

function inferPersonGender(description: string): 'man' | 'woman' | 'group' | undefined {
  const lower = description.toLowerCase();
  if (lower.includes('band') || lower.includes('group') || lower.includes('duo')) return 'group';
  if (lower.includes('actress') || lower.includes('female') || lower.includes('woman')) return 'woman';
  if (lower.includes('actor') || lower.includes('male')) return 'man';
  return undefined;
}

async function fetchLiveWikiCategoryItems(
  categoryTitle: string,
  prefix: string,
  excludeKeys: Set<string>,
  opts: { isPerson?: boolean; isFootballer?: boolean; preferLogo?: boolean }
): Promise<Array<GuessItem & { preResolvedUrl: string }>> {
  const params = new URLSearchParams({
    action: 'query',
    origin: '*',
    format: 'json',
    formatversion: '2',
    generator: 'categorymembers',
    gcmtitle: categoryTitle,
    gcmtype: 'page',
    gcmlimit: '50',
    gcmstartsortkeyprefix: prefix,
    prop: 'pageimages|description',
    piprop: 'thumbnail',
    pilicense: opts.preferLogo ? 'any' : 'free',
    pithumbsize: '500',
  });

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 5500) : null;
  try {
    const res = await fetch(`https://en.wikipedia.org/w/api.php?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
    });
    if (!res.ok) return [];
    const text = await res.text();
    if (!text.trim().startsWith('{')) return [];
    const data = JSON.parse(text) as { query?: { pages?: WikiDiscoveredPage[] } };
    const pages = data.query?.pages ?? [];
    const out: Array<GuessItem & { preResolvedUrl: string }> = [];

    for (const p of pages) {
      const rawTitle = p.title?.trim();
      const thumb = p.thumbnail?.source?.trim();
      const desc = (p.description || '').trim();
      if (!rawTitle || !thumb) continue;
      if (/^(List of|Index of|Category:|Portal:|Template:|Wikipedia:)/i.test(rawTitle)) continue;
      if (desc.toLowerCase().includes('disambiguation')) continue;

      const cleanAnswer = cleanWikiTitle(rawTitle);
      if (cleanAnswer.length < 3 || cleanAnswer.length > 42) continue;
      const key = normalizeText(cleanAnswer);
      const rawKey = normalizeText(rawTitle);
      if (!key || excludeKeys.has(key) || excludeKeys.has(rawKey)) continue;

      out.push({
        id: `wiki-${key.replace(/\s+/g, '-')}`,
        answer: cleanAnswer,
        clue: desc || 'Tournament Live Discovery',
        source: 'wikipedia',
        wikiTitle: rawTitle,
        isPerson: opts.isPerson,
        isFootballer: opts.isFootballer,
        gender: opts.isPerson ? inferPersonGender(desc) : undefined,
        maskMode: opts.preferLogo ? 'wordmark-blur' : undefined,
        preResolvedUrl: thumb,
      });
    }

    return out;
  } catch {
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Generates endless, never-repeating, solo-filtered visual decks using deterministic round_seed
 * across vast Wikipedia categories + Tournament-Exclusive fallback decks.
 */
async function buildVisualTournamentQuestions(
  catId:
    | 'tour-faces-world'
    | 'tour-faces-football'
    | 'tour-logos-brands'
    | 'tour-world-places'
    | 'tour-wild-earth'
    | 'tour-flags-territories',
  seed: string,
  targetCount: number,
  onProgress?: (loaded: number, target: number) => void,
  useLocalHistory = false,
  difficulty: TournamentDifficulty = 'amateur'
): Promise<TournamentQuestion[]> {
  const soloKeys = await getAllSoloGuessKeys();
  const prevUsed = useLocalHistory ? readTournamentUsedKeys() : new Set<string>();
  const combinedExclude = new Set<string>(soloKeys);
  const meta = getTournamentCategoryMeta(catId);

  let discovered: Array<GuessItem & { preResolvedUrl?: string }> = [];
  const preferCuratedFirst = difficulty === 'amateur' || difficulty === 'pro';

  if (catId !== 'tour-flags-territories' && !preferCuratedFirst) {
    const wikiCats = WIKI_CATEGORY_POOLS[catId];
    const h = seedHash(seed);
    const chosenCat = wikiCats[h % wikiCats.length];
    const secondCat = wikiCats[(h + 1) % wikiCats.length];
    const prefix1 = ALPHA_PREFIXES[h % ALPHA_PREFIXES.length];
    const prefix2 = ALPHA_PREFIXES[(h >> 5) % ALPHA_PREFIXES.length];

    const opts = {
      isPerson: catId === 'tour-faces-world' || catId === 'tour-faces-football',
      isFootballer: catId === 'tour-faces-football',
      preferLogo: catId === 'tour-logos-brands',
    };

    const batch1 = await fetchLiveWikiCategoryItems(chosenCat, prefix1, combinedExclude, opts);
    discovered.push(...batch1);
    onProgress?.(Math.min(targetCount, discovered.length), targetCount);

    if (discovered.length < targetCount + 6) {
      const batch2 = await fetchLiveWikiCategoryItems(secondCat, prefix2, combinedExclude, opts);
      discovered.push(...batch2);
      onProgress?.(Math.min(targetCount, discovered.length), targetCount);
    }
  }

  // Deduplicate discovered items & filter out solo keys
  const deduped = new Map<string, GuessItem & { preResolvedUrl?: string }>();
  for (const item of discovered) {
    const k = normalizeText(item.answer);
    if (!k || combinedExclude.has(k) || deduped.has(k)) continue;
    deduped.set(k, item);
  }

  // Fallback Tournament-Exclusive pool (STRICTLY filtered against soloKeys!)
  const fallbackRaw = TOURNAMENT_EXCLUSIVE_FALLBACK_VISUALS[catId].filter((item) => {
    const k = normalizeText(item.answer);
    const wk = item.wikiTitle ? normalizeText(item.wikiTitle) : '';
    return k && !soloKeys.has(k) && (!wk || !soloKeys.has(wk));
  });

  // Sort unseen items ahead of previously used tournament items (while preserving seed determinism)
  const freshLive: Array<GuessItem & { preResolvedUrl?: string }> = [];
  const reusedLive: Array<GuessItem & { preResolvedUrl?: string }> = [];
  for (const item of seededShuffle(Array.from(deduped.values()), `${seed}-live`)) {
    if (prevUsed.has(normalizeText(item.answer))) reusedLive.push(item);
    else freshLive.push(item);
  }

  const freshFallback: GuessItem[] = [];
  const reusedFallback: GuessItem[] = [];
  for (const item of seededShuffle(fallbackRaw, `${seed}-fb`)) {
    if (prevUsed.has(normalizeText(item.answer))) reusedFallback.push(item);
    else freshFallback.push(item);
  }

  const combinedPool: Array<GuessItem & { preResolvedUrl?: string }> = preferCuratedFirst
    ? [...freshFallback, ...reusedFallback, ...freshLive, ...reusedLive].slice(
        0,
        Math.max(targetCount * 2, 36)
      )
    : [...freshLive, ...freshFallback, ...reusedLive, ...reusedFallback].slice(
        0,
        Math.max(targetCount * 2, 36)
      );

  // Separate items that already have verified Wikimedia thumbnails vs fallback items needing resolution
  const preResolvedItems = combinedPool.filter((i) => Boolean(i.preResolvedUrl));
  const needsResolveItems = combinedPool.filter((i) => !i.preResolvedUrl);

  const selectedPre = preResolvedItems.slice(0, targetCount);
  const remainingNeed = Math.max(0, targetCount - selectedPre.length);

  let resolvedFallback: Array<{ item: GuessItem; imageUrl: string }> = [];
  if (remainingNeed > 0 && needsResolveItems.length > 0) {
    const built = await buildSeededRoundDeck(
      needsResolveItems,
      `${seed}-resolve`,
      remainingNeed,
      {
        preferLogo: meta.imageKind === 'crest' || meta.imageKind === 'logo',
        strictOrder: true,
        onProgress: (loaded) =>
          onProgress?.(Math.min(targetCount, selectedPre.length + loaded), targetCount),
      }
    );
    resolvedFallback = built.map((b) => ({ item: b, imageUrl: b.imageUrl }));
  }

  const chosenItems: Array<{ item: GuessItem; imageUrl: string }> = [
    ...selectedPre.map((i) => ({ item: i, imageUrl: i.preResolvedUrl || '' })),
    ...resolvedFallback,
  ].slice(0, targetCount);

  const distractPool: GuessItem[] = [...combinedPool, ...fallbackRaw];

  const questions: TournamentQuestion[] = chosenItems.map((entry, idx) => {
    const options = buildEasyChoices(entry.item, distractPool, {
      seed: `${seed}-opt-${idx}-${entry.item.id}`,
      fallbackPool: fallbackRaw,
    });
    return {
      id: entry.item.id,
      playKind: 'visual-mcq',
      prompt: `Identify this ${meta.shortTitle.replace(/^Fresh\s+/i, '')}:`,
      clue: entry.item.clue,
      imageUrl: entry.imageUrl,
      maskMode: entry.item.maskMode ?? meta.defaultMask ?? 'none',
      answer: entry.item.answer,
      options,
    };
  });

  onProgress?.(questions.length, targetCount);
  return questions;
}

async function buildTriviaTournamentQuestions(
  seed: string,
  targetCount: number,
  onProgress?: (loaded: number, target: number) => void,
  useLocalHistory = false,
  difficulty: TournamentDifficulty = 'amateur'
): Promise<TournamentQuestion[]> {
  const soloTrivia = getSoloTriviaSet();
  const prevUsed = useLocalHistory ? readTournamentUsedKeys() : new Set<string>();

  // Use clean, curated, difficulty-matched questions first (no obscure random Wikipedia clues!)
  const tieredBank = getTieredTriviaForDifficulty(difficulty).filter(
    (q) => !soloTrivia.has(normalizeText(q.question))
  );
  const generalCleanBank = TOURNAMENT_TRIVIA_BANK.filter(
    (q) => !soloTrivia.has(normalizeText(q.question))
  );

  // Deduplicate by normalized question text so rounds never repeat prompts
  const primaryPool = seededShuffle(tieredBank, `${seed}-tier-${difficulty}`);
  const secondaryPool = seededShuffle(generalCleanBank, `${seed}-btr`);

  const unseenPrimary = primaryPool.filter((q) => !prevUsed.has(normalizeText(q.question)));
  const seenPrimary = primaryPool.filter((q) => prevUsed.has(normalizeText(q.question)));
  const unseenSecondary = secondaryPool.filter((q) => !prevUsed.has(normalizeText(q.question)));
  const seenSecondary = secondaryPool.filter((q) => prevUsed.has(normalizeText(q.question)));

  const orderedMap = new Map<
    string,
    { id: string; tag: string; question: string; answer: string; options: [string, string, string, string] }
  >();
  for (const q of [...unseenPrimary, ...seenPrimary, ...unseenSecondary, ...seenSecondary]) {
    const k = normalizeText(q.question);
    if (!orderedMap.has(k)) orderedMap.set(k, q);
    if (orderedMap.size >= targetCount) break;
  }

  const ordered = Array.from(orderedMap.values()).slice(0, targetCount);
  onProgress?.(ordered.length, targetCount);

  return ordered.map((q, idx) => ({
    id: q.id,
    playKind: 'trivia-mcq',
    badgeLabel: q.tag,
    prompt: q.question,
    answer: q.answer,
    options: seededShuffle(q.options, `${seed}-topt-${idx}`),
  }));
}

async function buildShengTournamentQuestions(
  seed: string,
  targetCount: number,
  onProgress?: (loaded: number, target: number) => void,
  useLocalHistory = false,
  difficulty: TournamentDifficulty = 'amateur'
): Promise<TournamentQuestion[]> {
  const entries = await loadCsvShengEntries();
  const prevUsed = useLocalHistory ? readTournamentUsedKeys() : new Set<string>();

  // Filter Sheng complexity gently by difficulty tier so Amateur/Pro get clear everyday slang
  const validEntries = entries.filter(
    (e) => e.word.trim().length >= 2 && e.meaning.trim().length >= 2
  );
  const easySheng = validEntries.filter(
    (e) => e.word.length <= 9 && e.meaning.length <= 24 && !e.meaning.includes('/')
  );
  const midSheng = validEntries.filter((e) => e.word.length <= 12 && e.meaning.length <= 36);

  const primaryPool =
    difficulty === 'amateur'
      ? easySheng.length >= targetCount
        ? easySheng
        : validEntries
      : difficulty === 'pro'
        ? midSheng.length >= targetCount
          ? midSheng
          : validEntries
        : validEntries;

  const shuffled = seededShuffle(primaryPool, `${seed}-sheng-${difficulty}`);
  const unseen = shuffled.filter((e) => !prevUsed.has(normalizeText(`sheng:${e.word}`)));
  const seen = shuffled.filter((e) => prevUsed.has(normalizeText(`sheng:${e.word}`)));
  const picked = [...unseen, ...seen].slice(0, targetCount);

  onProgress?.(picked.length, targetCount);

  return picked.map((entry, idx) => {
    const targetLen = entry.meaning.length;
    // Prefer distractors of a similar meaning length so answers look fair and well-structured
    const similarPool = primaryPool.filter(
      (o) =>
        o.meaning.toLowerCase() !== entry.meaning.toLowerCase() &&
        o.word.toLowerCase() !== entry.word.toLowerCase() &&
        Math.abs(o.meaning.length - targetLen) <= 14
    );
    const distractorSource = similarPool.length >= 6 ? similarPool : validEntries;
    const uniqueMeanings = new Set<string>([entry.meaning.toLowerCase()]);
    const distractors: string[] = [];
    for (const candidate of seededShuffle(distractorSource, `${seed}-shd-${idx}`)) {
      const mk = candidate.meaning.toLowerCase();
      if (uniqueMeanings.has(mk)) continue;
      uniqueMeanings.add(mk);
      distractors.push(candidate.meaning);
      if (distractors.length >= 3) break;
    }

    return {
      id: `sh-${entry.no}-${normalizeText(entry.word)}`,
      playKind: 'trivia-mcq',
      badgeLabel: 'Sheng Slang',
      emojiDisplay: entry.word,
      prompt: `What does the Sheng word "${entry.word}" mean?`,
      answer: entry.meaning,
      options: seededShuffle([entry.meaning, ...distractors], `${seed}-shopts-${idx}`),
    };
  });
}

function buildEmojiTournamentQuestions(
  seed: string,
  targetCount: number,
  onProgress?: (loaded: number, target: number) => void,
  useLocalHistory = false,
  difficulty: TournamentDifficulty = 'amateur'
): TournamentQuestion[] {
  const soloEmojiAnswers = getSoloEmojiSet();
  const prevUsed = useLocalHistory ? readTournamentUsedKeys() : new Set<string>();

  const cleanBank = TOURNAMENT_EMOJI_BANK.filter(
    (e) => !soloEmojiAnswers.has(normalizeText(e.answer))
  );
  // Shorter/familiar answers first on Amateur & Pro for fair pacing
  const sortedByClarity =
    difficulty === 'amateur' || difficulty === 'pro'
      ? [...cleanBank].sort((a, b) => a.answer.length - b.answer.length)
      : cleanBank;

  const poolForOrder =
    difficulty === 'amateur'
      ? seededShuffle(sortedByClarity.slice(0, Math.max(targetCount + 12, 32)), `${seed}-em-easy`)
      : seededShuffle(cleanBank, `${seed}-emoji-${difficulty}`);

  const unseen = poolForOrder.filter((e) => !prevUsed.has(normalizeText(e.answer)));
  const seen = poolForOrder.filter((e) => prevUsed.has(normalizeText(e.answer)));
  const picked = [...unseen, ...seen].slice(0, targetCount);

  onProgress?.(picked.length, targetCount);

  return picked.map((item, idx) => {
    // Keep distractors from the SAME category hint whenever available for fairer choices
    const sameCat = cleanBank.filter(
      (o) =>
        o.id !== item.id &&
        o.answer !== item.answer &&
        o.categoryHint.toLowerCase() === item.categoryHint.toLowerCase()
    );
    const otherCat = cleanBank.filter(
      (o) =>
        o.id !== item.id &&
        o.answer !== item.answer &&
        o.categoryHint.toLowerCase() !== item.categoryHint.toLowerCase()
    );
    const distractors = [
      ...seededShuffle(sameCat, `${seed}-emsc-${idx}`),
      ...seededShuffle(otherCat, `${seed}-emoc-${idx}`),
    ]
      .slice(0, 3)
      .map((o) => o.answer);

    return {
      id: item.id,
      playKind: 'trivia-mcq',
      badgeLabel: item.categoryHint,
      emojiDisplay: item.emojis,
      prompt: `Decode this ${item.categoryHint.toLowerCase()} emoji clue:`,
      answer: item.answer,
      options: seededShuffle([item.answer, ...distractors], `${seed}-emopt-${idx}`),
    };
  });
}

async function buildCaptionTournamentQuestions(
  seed: string,
  targetCount: number,
  onProgress?: (loaded: number, target: number) => void,
  useLocalHistory = false
): Promise<TournamentQuestion[]> {
  const prevUsed = useLocalHistory ? readTournamentUsedKeys() : new Set<string>();
  const shuffled = seededShuffle(TOURNAMENT_CAPTION_BANK, `${seed}-caption`);
  const unseen = shuffled.filter((c) => !prevUsed.has(normalizeText(c.winningCaption)));
  const seen = shuffled.filter((c) => prevUsed.has(normalizeText(c.winningCaption)));
  const picked = [...unseen, ...seen].slice(0, targetCount);

  // Batch fetch scene thumbnails cleanly from Wikipedia in one single HTTP request
  const titles = picked.map((p) => p.wikiTitle);
  const thumbMap = new Map<string, string>();
  try {
    const params = new URLSearchParams({
      action: 'query',
      origin: '*',
      format: 'json',
      formatversion: '2',
      redirects: '1',
      prop: 'pageimages',
      piprop: 'thumbnail',
      pithumbsize: '500',
      titles: titles.join('|'),
    });
    const res = await fetch(`https://en.wikipedia.org/w/api.php?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const json = (await res.json()) as {
        query?: {
          redirects?: Array<{ from: string; to: string }>;
          pages?: Array<{ title?: string; thumbnail?: { source?: string } }>;
        };
      };
      const redirs = new Map<string, string>();
      for (const r of json.query?.redirects ?? []) redirs.set(r.from, r.to);
      const byTitle = new Map<string, string>();
      for (const p of json.query?.pages ?? []) {
        if (p.title && p.thumbnail?.source) byTitle.set(p.title, p.thumbnail.source);
      }
      for (const rawTitle of titles) {
        const cleanRaw = rawTitle.replace(/_/g, ' ');
        const finalT = redirs.get(cleanRaw) ?? cleanRaw;
        const src = byTitle.get(finalT) ?? byTitle.get(cleanRaw);
        if (src) thumbMap.set(rawTitle, src);
      }
    }
  } catch {
    // Graceful text scene fallback if offline
  }

  onProgress?.(picked.length, targetCount);

  return picked.map((item, idx) => ({
    id: item.id,
    playKind: 'caption-mcq',
    badgeLabel: 'Caption This!',
    prompt: 'Pick the punchline that best fits this scene!',
    clue: item.sceneHint,
    imageUrl: thumbMap.get(item.wikiTitle) ?? '',
    answer: item.winningCaption,
    options: seededShuffle(
      [item.winningCaption, ...item.altCaptions],
      `${seed}-capopt-${idx}`
    ),
  }));
}

function buildWyrTournamentQuestions(
  seed: string,
  targetCount: number,
  onProgress?: (loaded: number, target: number) => void,
  useLocalHistory = false
): TournamentQuestion[] {
  const soloWyr = getSoloWyrSet();
  const prevUsed = useLocalHistory ? readTournamentUsedKeys() : new Set<string>();
  const clean = TOURNAMENT_WYR_BANK.filter(
    (w) => !soloWyr.has(normalizeText(`${w.optionA} ${w.optionB}`))
  );
  const shuffled = seededShuffle(clean, `${seed}-wyr`);
  const unseen = shuffled.filter((w) => !prevUsed.has(normalizeText(w.optionA)));
  const seen = shuffled.filter((w) => prevUsed.has(normalizeText(w.optionA)));
  const picked = [...unseen, ...seen].slice(0, targetCount);

  onProgress?.(picked.length, targetCount);

  return picked.map((item) => ({
    id: item.id,
    playKind: 'dilemma-pick',
    badgeLabel: 'Would You Rather',
    prompt: `${item.optionA}  OR  ${item.optionB}`,
    answer: item.optionA,
    options: [item.optionA, item.optionB],
    crowdPctA: item.crowdPctA,
  }));
}

function buildNhieTournamentQuestions(
  seed: string,
  targetCount: number,
  onProgress?: (loaded: number, target: number) => void,
  useLocalHistory = false
): TournamentQuestion[] {
  const soloNhie = getSoloNhieSet();
  const prevUsed = useLocalHistory ? readTournamentUsedKeys() : new Set<string>();
  const clean = TOURNAMENT_NHIE_BANK.filter((n) => !soloNhie.has(normalizeText(n.statement)));
  const shuffled = seededShuffle(clean, `${seed}-nhie`);
  const unseen = shuffled.filter((n) => !prevUsed.has(normalizeText(n.statement)));
  const seen = shuffled.filter((n) => prevUsed.has(normalizeText(n.statement)));
  const picked = [...unseen, ...seen].slice(0, targetCount);

  onProgress?.(picked.length, targetCount);

  return picked.map((item) => ({
    id: item.id,
    playKind: 'confession-pick',
    badgeLabel: 'Never Have I Ever',
    prompt: item.statement,
    answer: 'Confessed',
    options: ['I Have Done It 🙋', 'Never Ever 😇'],
  }));
}

function buildTruthDareTournamentQuestions(
  seed: string,
  targetCount: number,
  onProgress?: (loaded: number, target: number) => void,
  useLocalHistory = false
): TournamentQuestion[] {
  const prevUsed = useLocalHistory ? readTournamentUsedKeys() : new Set<string>();
  const shuffled = seededShuffle(TOURNAMENT_TRUTH_DARE_BANK, `${seed}-td`);
  const unseen = shuffled.filter((t) => !prevUsed.has(normalizeText(t.text)));
  const seen = shuffled.filter((t) => prevUsed.has(normalizeText(t.text)));
  const picked = [...unseen, ...seen].slice(0, targetCount);

  onProgress?.(picked.length, targetCount);

  return picked.map((item) => ({
    id: item.id,
    playKind: 'truth-dare',
    badgeLabel: item.cardKind === 'dare' ? 'DARE CHALLENGE 🔥' : 'TRUTH CARD 🤫',
    prompt: item.text,
    answer: item.cardKind === 'dare' ? 'Completed Dare 🔥' : 'Answered Truth ✅',
    options: [
      item.cardKind === 'dare' ? 'Completed Dare 🔥' : 'Answered Truth ✅',
      'Pass (-0 pts)',
    ],
  }));
}

/**
 * Main entry point used by SuperTournament to generate a full, non-repeating,
 * solo-excluded round deck for EVERY game in the app.
 */
export async function buildTournamentRoundQuestions(
  rawCategoryId: string,
  seed: string,
  targetCount: number,
  onProgress?: (loaded: number, target: number) => void,
  options?: { useLocalHistory?: boolean; difficulty?: TournamentDifficulty }
): Promise<TournamentQuestion[]> {
  const catId = resolveTournamentCategoryId(rawCategoryId);
  const useLocal = Boolean(options?.useLocalHistory);
  const difficulty: TournamentDifficulty = options?.difficulty ?? 'amateur';

  switch (catId) {
    case 'tour-faces-world':
    case 'tour-faces-football':
    case 'tour-logos-brands':
    case 'tour-world-places':
    case 'tour-wild-earth':
    case 'tour-flags-territories':
      return buildVisualTournamentQuestions(
        catId,
        seed,
        targetCount,
        onProgress,
        useLocal,
        difficulty
      );

    case 'game-trivia':
      return buildTriviaTournamentQuestions(seed, targetCount, onProgress, useLocal, difficulty);

    case 'game-sheng':
      return buildShengTournamentQuestions(seed, targetCount, onProgress, useLocal, difficulty);

    case 'game-emoji':
      return buildEmojiTournamentQuestions(seed, targetCount, onProgress, useLocal, difficulty);

    case 'game-caption':
      return buildCaptionTournamentQuestions(seed, targetCount, onProgress, useLocal);

    case 'game-wyr':
      return buildWyrTournamentQuestions(seed, targetCount, onProgress, useLocal);

    case 'game-nhie':
      return buildNhieTournamentQuestions(seed, targetCount, onProgress, useLocal);

    case 'game-truth-dare':
      return buildTruthDareTournamentQuestions(seed, targetCount, onProgress, useLocal);

    case 'game-tap-battle':
      onProgress?.(1, 1);
      return [
        {
          id: `tap-battle-${seed}`,
          playKind: 'tap-battle',
          badgeLabel: '25s Neon Tap Fever',
          prompt: 'Tap as fast as possible for 25 seconds to rack up tournament points!',
          answer: 'Tap Fever Completed',
          options: [],
        },
      ];
  }
}
