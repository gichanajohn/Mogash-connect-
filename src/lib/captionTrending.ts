export type CaptionTrendingCategoryId =
  | 'all'
  | 'animals'
  | 'people-faces'
  | 'tools-tech'
  | 'sports'
  | 'food'
  | 'cars'
  | 'music'
  | 'nature'
  | 'everyday';

export interface CaptionTrendingCategory {
  id: CaptionTrendingCategoryId;
  label: string;
  emoji: string;
  tagline: string;
  queries: string[];
  prompts: string[];
}

export interface CaptionTrendingItem {
  id: string;
  categoryId: Exclude<CaptionTrendingCategoryId, 'all'>;
  categoryLabel: string;
  title: string;
  prompt: string;
  imageUrl: string;
  sourceLabel: string;
}

export const CAPTION_TRENDING_CATEGORIES: CaptionTrendingCategory[] = [
  {
    id: 'all',
    label: 'All Trending',
    emoji: '🔥',
    tagline: 'Hottest viral picks across every category',
    queries: [],
    prompts: ['Drop the funniest one-liner for this moment.'],
  },
  {
    id: 'animals',
    label: 'Animals',
    emoji: '🐵',
    tagline: 'Reaction pets, wild goats, monkeys & dramatic wildlife',
    queries: [
      'funny cat expression closeup',
      'dog funny face portrait',
      'baboon sitting expression',
      'goat standing funny',
      'ostrich face closeup',
      'penguin group walking',
      'giraffe face closeup',
      'llama looking camera',
    ],
    prompts: [
      'When someone eats the last slice without asking…',
      'Caption what this animal is secretly thinking right now.',
      'POV: You heard someone whisper your name in the group chat.',
    ],
  },
  {
    id: 'people-faces',
    label: 'People & Faces',
    emoji: '😲',
    tagline: 'Reaction faces, side-eyes, crowds & pure drama',
    queries: [
      'surprised crowd cheering stadium',
      'laughing portrait expressive face',
      'thinking statue rodin face',
      'man surprised reaction portrait',
      'excited fans celebrating',
      'dramatic stage actor expression',
      'friends laughing candid street',
      'serious chess player thinking',
    ],
    prompts: [
      'That exact face when the Wi-Fi drops at 99%.',
      'Write the inner monologue behind this expression.',
      'What did they just read in the notification bar?',
    ],
  },
  {
    id: 'tools-tech',
    label: 'Tools & Tech',
    emoji: '🛠️',
    tagline: 'Power tools, messy cables, workshops & futuristic gear',
    queries: [
      'hand tools workbench workshop',
      'electric drill carpentry tool',
      'server rack cables tangled',
      'robot humanoid technology',
      'wrench socket mechanics tool',
      'vintage computer desktop',
      'welding sparks metal workshop',
      'smartphone repair circuit board',
    ],
    prompts: [
      'Trust me, I watched a 2-minute tutorial on how to fix it.',
      'Caption the exact moment this DIY project goes sideways.',
      'When the IT friend says "have you tried turning it off and on?"',
    ],
  },
  {
    id: 'sports',
    label: 'Sports & Football',
    emoji: '⚽',
    tagline: 'Goal celebrations, sidelines, athletics & hype moments',
    queries: [
      'football goal celebration crowd',
      'goalkeeper diving save soccer',
      'basketball dunk game action',
      'boxing ring punch action',
      'marathon runners sprint finish',
      'stadium cheering night match',
      'rugby tackle action match',
      'tennis serve dramatic match',
    ],
    prompts: [
      'My face when the referee checks VAR in stoppage time.',
      'Caption this like an iconic football commentator.',
      'Monday morning energy trying to beat the alarm.',
    ],
  },
  {
    id: 'food',
    label: 'Food & Drinks',
    emoji: '🍔',
    tagline: 'Street food, huge plates, spicy dishes & coffee moods',
    queries: [
      'street food grill barbecue',
      'coffee espresso latte art cup',
      'giant burger fries plate',
      'pizza melted cheese slice',
      'nyama choma grilled meat',
      'chef cooking flames wok',
      'chocolate cake dessert slice',
      'spicy peppers market basket',
    ],
    prompts: [
      '“I’m just going to have one small bite.”',
      'Caption this plate like it’s your soulmate.',
      'When payday hits at 5:01 PM on a Friday.',
    ],
  },
  {
    id: 'cars',
    label: 'Cars & Street',
    emoji: '🚗',
    tagline: 'Traffic jams, bold rides, motorbikes & road vibes',
    queries: [
      'sports car street night',
      'nairobi matatu colorful bus',
      'heavy city traffic jam',
      'classic vintage car parked',
      'motorcycle rider stunt road',
      'formula racing car pitstop',
      'monster truck dirt jump',
      'bicycle cargo street market',
    ],
    prompts: [
      'When Google Maps says “shortcut: saves 2 minutes.”',
      'Name this ride’s exact personality in 6 words.',
      'Friday evening traffic looking like a parking lot.',
    ],
  },
  {
    id: 'music',
    label: 'Music & Culture',
    emoji: '🎤',
    tagline: 'Live stages, DJ decks, dance floors & studio heat',
    queries: [
      'dj turntable concert crowd',
      'rock concert stage lights',
      'drummer playing live band',
      'saxophone musician street jazz',
      'microphone recording studio',
      'festival crowd dancing night',
      'electric guitar solo stage',
      'african drum djembe music',
    ],
    prompts: [
      'When the DJ finally drops the song everyone waited for.',
      'Caption this like it’s the album cover of the year.',
      'POV: You insisted you know all the lyrics.',
    ],
  },
  {
    id: 'nature',
    label: 'Nature & Travel',
    emoji: '🌋',
    tagline: 'Dramatic skies, wildlife parks, peaks & wild storms',
    queries: [
      'lightning storm dramatic sky',
      'mount kilimanjaro sunrise',
      'safari jeep lion savanna',
      'ocean waves crashing cliff',
      'aurora borealis night sky',
      'waterfall rainbow canyon',
      'desert sand dunes sunset',
      'volcano eruption glowing lava',
    ],
    prompts: [
      'When you said you just needed “a little fresh air.”',
      'Write the travel caption people pretend is effortless.',
      'Me staring at my bank balance after booking this trip.',
    ],
  },
  {
    id: 'everyday',
    label: 'Everyday Moments',
    emoji: '💼',
    tagline: 'Office life, markets, weddings, exams & pure chaos',
    queries: [
      'busy office desk laptop coffee',
      'graduation hats thrown air',
      'supermarket shopping cart aisle',
      'wedding dance floor celebration',
      'students library studying books',
      'outdoor market colorful stalls',
      'airport luggage departure board',
      'alarm clock morning bed',
    ],
    prompts: [
      'Per my last email… (say what you really meant).',
      'Caption this exact minute of adulthood.',
      'Tell the truth — who in your friend group is this?',
    ],
  },
];

const memoryCache = new Map<string, CaptionTrendingItem[]>();

function isSafePhotoUrl(url: string, title: string): boolean {
  const lower = url.toLowerCase();
  const titleLower = title.toLowerCase();
  if (!lower.startsWith('https://')) return false;
  if (/\.(svg|tif|tiff|pdf|webm|ogv|gif|djvu)(\?|$)/i.test(lower)) return false;
  if (
    /logo|icon|flag|coat of arms|map of|diagram|chart|signature|stamp|coin|banknote|seal of/i.test(
      titleLower
    )
  ) {
    return false;
  }
  return true;
}

function cleanCommonsTitle(rawTitle: string): string {
  return rawTitle
    .replace(/^File:/i, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
}

async function fetchCommonsQuery(
  query: string,
  category: CaptionTrendingCategory,
  limit = 6
): Promise<CaptionTrendingItem[]> {
  const cacheKey = `${category.id}:${query.toLowerCase()}`;
  const cached = memoryCache.get(cacheKey);
  if (cached && cached.length > 0) return cached;

  const url =
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*` +
    `&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(query)}` +
    `&gsrlimit=${Math.min(14, limit * 2)}` +
    `&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=900`;

  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          pageid?: number;
          title?: string;
          imageinfo?: Array<{
            thumburl?: string;
            url?: string;
            width?: number;
            height?: number;
            mime?: string;
          }>;
        }
      >;
    };
  };

  const pages = Object.values(data.query?.pages ?? {});
  const items: CaptionTrendingItem[] = [];

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    const title = page.title ?? '';
    const mime = (info?.mime ?? '').toLowerCase();
    const imgUrl = info?.thumburl || info?.url || '';
    const w = info?.width ?? 0;
    const h = info?.height ?? 0;

    if (!imgUrl || !mime.startsWith('image/')) continue;
    if (mime.includes('svg') || mime.includes('tiff') || mime.includes('gif')) continue;
    if (!isSafePhotoUrl(imgUrl, title)) continue;
    if (w > 0 && w < 380) continue;
    if (h > 0 && w / h > 2.6) continue;
    if (w > 0 && h / w > 2.1) continue;

    const cleanTitle = cleanCommonsTitle(title);
    if (!cleanTitle) continue;
    const prompt = category.prompts[items.length % category.prompts.length];

    items.push({
      id: `trend-${category.id}-${page.pageid ?? items.length}`,
      categoryId: category.id as Exclude<CaptionTrendingCategoryId, 'all'>,
      categoryLabel: category.label,
      title: cleanTitle,
      prompt,
      imageUrl: imgUrl,
      sourceLabel: 'Wikimedia Commons',
    });

    if (items.length >= limit) break;
  }

  memoryCache.set(cacheKey, items);
  return items;
}

function shuffleItems<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Fetches verified high-resolution trending photos across Animals, People & Faces,
 * Tools & Tech, Sports, Food, Cars, Music, Nature, and Everyday Moments.
 */
export async function fetchTrendingCaptionItems(
  categoryId: CaptionTrendingCategoryId,
  options?: { limit?: number; shuffleSeed?: number }
): Promise<CaptionTrendingItem[]> {
  const limit = options?.limit ?? 12;
  const seedShift = Math.abs(options?.shuffleSeed ?? 0);

  if (categoryId === 'all') {
    const cats = CAPTION_TRENDING_CATEGORIES.filter((c) => c.id !== 'all');
    const rotated = cats.map((_, idx) => cats[(idx + seedShift) % cats.length]);
    const pickedCats = rotated.slice(0, 6);
    const batches = await Promise.allSettled(
      pickedCats.map((cat) => {
        const q = cat.queries[seedShift % cat.queries.length];
        return fetchCommonsQuery(q, cat, 3);
      })
    );
    const combined: CaptionTrendingItem[] = [];
    const seenUrls = new Set<string>();
    for (const b of batches) {
      if (b.status !== 'fulfilled') continue;
      for (const item of b.value) {
        if (seenUrls.has(item.imageUrl)) continue;
        seenUrls.add(item.imageUrl);
        combined.push(item);
      }
    }
    return shuffleItems(combined).slice(0, limit);
  }

  const cat =
    CAPTION_TRENDING_CATEGORIES.find((c) => c.id === categoryId) ??
    CAPTION_TRENDING_CATEGORIES[1];

  const q1 = cat.queries[seedShift % cat.queries.length];
  const q2 = cat.queries[(seedShift + 1) % cat.queries.length];
  const q3 = cat.queries[(seedShift + 2) % cat.queries.length];

  const batches = await Promise.allSettled([
    fetchCommonsQuery(q1, cat, 6),
    fetchCommonsQuery(q2, cat, 6),
    fetchCommonsQuery(q3, cat, 4),
  ]);

  const combined: CaptionTrendingItem[] = [];
  const seenUrls = new Set<string>();
  for (const b of batches) {
    if (b.status !== 'fulfilled') continue;
    for (const item of b.value) {
      if (seenUrls.has(item.imageUrl)) continue;
      seenUrls.add(item.imageUrl);
      combined.push(item);
    }
  }
  return shuffleItems(combined).slice(0, limit);
}
