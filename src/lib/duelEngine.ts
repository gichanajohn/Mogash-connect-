import {
  generateAiImposterPairs,
  getAiUsedQuestions,
  recordAiUsedQuestions,
} from './aiEngine';

export type DuelGameKind = 'imposter' | 'song_clip';
export type DuelStatus = 'waiting' | 'countdown' | 'active' | 'reveal' | 'finished' | 'abandoned';
export type DuelRoundPhase = 'clues' | 'decision' | 'audio' | 'reveal';

export interface ImposterRoundPayload {
  id: string;
  roundNumber: number;
  category: string;
  secretWord: string;
  decoyHint: string;
  options: string[]; // shuffled 4 options containing secretWord
  spyRole: 'host' | 'guest'; // who plays Spy this round (swaps every round!)
}

export interface SongClipRoundPayload {
  id: string;
  roundNumber: number;
  trackId: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  previewUrl: string;
  answerLabel: string; // e.g. "Title — Artist"
  options: string[]; // shuffled 4 choices
  regionLabel: string;
}

export interface DuelRoomRow {
  id: string;
  code: string;
  game_kind: DuelGameKind;
  pack_key: string;
  host_id: string;
  guest_id: string | null;
  host_ready: boolean;
  guest_ready: boolean;
  status: DuelStatus;
  current_round: number;
  total_rounds: number;
  round_phase: DuelRoundPhase;
  payload_json: Array<ImposterRoundPayload | SongClipRoundPayload>;
  countdown_ends_at: string | null;
  round_started_at: string | null;
  round_ends_at: string | null;
  host_total_pts: number;
  guest_total_pts: number;
  host_total_ms: number;
  guest_total_ms: number;
  host_streak: number;
  guest_streak: number;
  winner_id: string | null;
  rematch_room_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface DuelMoveRow {
  id: string;
  room_id: string;
  round_number: number;
  user_id: string;
  clues: string[];
  picked_option: string | null;
  is_correct: boolean;
  wrong_attempts: number;
  response_ms: number;
  points_awarded: number;
  submitted_at: string | null;
}

export interface DuelProfileLite {
  id: string;
  display_name: string;
  username: string;
  avatar_url: string | null;
}

export interface DuelH2H {
  my_wins: number;
  opp_wins: number;
  played: number;
}

export interface DuelPackOption {
  id: string;
  label: string;
  subtitle: string;
}

export const IMPOSTER_PACKS: DuelPackOption[] = [
  { id: 'mixed', label: 'Mixed Social', subtitle: 'Kenya vibes, food, places & pop culture' },
  { id: 'kenya', label: 'Kenya & East Africa', subtitle: 'Local dishes, landmarks, matatu & slang' },
  { id: 'food', label: 'Food & Street Eats', subtitle: 'Dishes, snacks, drinks & classics' },
  { id: 'pop', label: 'Music, Football & Pop', subtitle: 'Clubs, artists, apps & viral trends' },
  { id: 'places', label: 'Places & Travel', subtitle: 'Cities, beaches, countries & stadiums' },
];

export const SONG_CLIP_PACKS: DuelPackOption[] = [
  { id: 'kenya', label: 'Kenya & Gengetone', subtitle: 'Kenyan hits, Arbantone, Afro-pop & classics' },
  { id: 'africa', label: 'Afrobeats Heat', subtitle: 'Naija, Amapiano, Bongo & continental anthems' },
  { id: 'world', label: 'Global Hits', subtitle: 'Chart-topping pop, hip-hop & throwbacks' },
  { id: 'mixed', label: 'World & Africa Mix', subtitle: 'Cross-border playlist surprises' },
];

export function shuffleArr<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function isDuelSchemaMissingError(err: unknown): boolean {
  const msg = String(
    (err as { message?: string; details?: string; code?: string } | null)?.message ?? err ?? ''
  ).toLowerCase();
  const code = String((err as { code?: string } | null)?.code ?? '').toLowerCase();
  return (
    code === '42p01' ||
    code === 'pgrst205' ||
    code === 'pgrst202' ||
    msg.includes('duel_rooms') && msg.includes('does not exist') ||
    msg.includes('create_duel_room') && msg.includes('not find')
  );
}

export function formatDuelError(err: unknown): string {
  if (!err) return 'Something went wrong. Please try again.';
  if (isDuelSchemaMissingError(err)) {
    return 'Run the 1v1 Duels SQL migration in Supabase to enable live friend rooms.';
  }
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message;
  const obj = err as { message?: unknown };
  if (typeof obj.message === 'string' && obj.message.trim()) return obj.message;
  return 'Could not complete that action.';
}

export function formatMsAsSeconds(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  return `${(ms / 1000).toFixed(2)}s`;
}

// Curated offline bank for Imposter Word Duel (never stalls if AI is unavailable)
interface RawImposterEntry {
  pack: string;
  category: string;
  secretWord: string;
  decoyHint: string;
  distractors: [string, string, string];
}

const IMPOSTER_BANK: RawImposterEntry[] = [
  { pack: 'kenya', category: 'Kenyan Food', secretWord: 'Nyama Choma', decoyHint: 'Weekend grill dish', distractors: ['Chapati', 'Pilau', 'Mutura'] },
  { pack: 'kenya', category: 'Kenyan Food', secretWord: 'Ugali Sukuma', decoyHint: 'Daily home plate', distractors: ['Githeri', 'Mukimo', 'Omena'] },
  { pack: 'kenya', category: 'Street Food', secretWord: 'Smokie Pasua', decoyHint: 'Roadside trolley snack', distractors: ['Mahamri', 'Bhajia', 'Samosa'] },
  { pack: 'kenya', category: 'Transport', secretWord: 'Matatu', decoyHint: 'Loud city ride', distractors: ['Boda Boda', 'SGR Train', 'Tuk Tuk'] },
  { pack: 'kenya', category: 'Landmark', secretWord: 'Maasai Mara', decoyHint: 'Famous wild park', distractors: ['Amboseli', 'Tsavo', 'Mount Kenya'] },
  { pack: 'kenya', category: 'City', secretWord: 'Mombasa', decoyHint: 'Sunny coastal hub', distractors: ['Kisumu', 'Nakuru', 'Malindi'] },
  { pack: 'kenya', category: 'Money & Tech', secretWord: 'M-Pesa', decoyHint: 'Mobile phone cash', distractors: ['Fuliza', 'Bank ATM', 'Debit Card'] },
  { pack: 'kenya', category: 'Culture', secretWord: 'Kikoy', decoyHint: 'Colorful coastal cloth', distractors: ['Lessos', 'Kitenge', 'Shuka'] },
  { pack: 'kenya', category: 'Drink', secretWord: 'Chai Masala', decoyHint: 'Warm spiced cup', distractors: ['Stoney Tangawizi', 'Mursik', 'Busaa'] },
  { pack: 'food', category: 'Fast Food', secretWord: 'Shawarma', decoyHint: 'Late night wrap', distractors: ['Burger', 'Kebab', 'Taco'] },
  { pack: 'food', category: 'Dessert', secretWord: 'Ice Cream', decoyHint: 'Cold sweet treat', distractors: ['Gelato', 'Milkshake', 'Cupcake'] },
  { pack: 'food', category: 'Breakfast', secretWord: 'Pancakes', decoyHint: 'Morning flat stack', distractors: ['Waffles', 'Mandazi', 'Toast'] },
  { pack: 'food', category: 'Dinner', secretWord: 'Pizza', decoyHint: 'Shared hot slices', distractors: ['Lasagna', 'Burrito', 'Pasta'] },
  { pack: 'food', category: 'Fruit', secretWord: 'Mango', decoyHint: 'Juicy yellow fruit', distractors: ['Pineapple', 'Pawpaw', 'Passion Fruit'] },
  { pack: 'pop', category: 'Social App', secretWord: 'TikTok', decoyHint: 'Short vertical clips', distractors: ['Instagram', 'Snapchat', 'YouTube'] },
  { pack: 'pop', category: 'Football Club', secretWord: 'Arsenal', decoyHint: 'North London red', distractors: ['Liverpool', 'Chelsea', 'Manchester United'] },
  { pack: 'pop', category: 'Music Genre', secretWord: 'Amapiano', decoyHint: 'Heavy log-drum beat', distractors: ['Afrobeats', 'Gengetone', 'Bongo Flava'] },
  { pack: 'pop', category: 'Movie', secretWord: 'Black Panther', decoyHint: 'Royal superhero film', distractors: ['Avengers', 'Lion King', 'Inception'] },
  { pack: 'pop', category: 'Gadget', secretWord: 'AirPods', decoyHint: 'Tiny wireless audio', distractors: ['Headphones', 'Smartwatch', 'Speaker'] },
  { pack: 'pop', category: 'Sport', secretWord: 'Marathon', decoyHint: 'Long road race', distractors: ['Sprint', 'Relay', 'Cycling'] },
  { pack: 'places', category: 'Landmark', secretWord: 'Eiffel Tower', decoyHint: 'Tall iron view', distractors: ['Big Ben', 'Colosseum', 'Statue of Liberty'] },
  { pack: 'places', category: 'Island', secretWord: 'Zanzibar', decoyHint: 'White sand spices', distractors: ['Diani', 'Maldives', 'Seychelles'] },
  { pack: 'places', category: 'City', secretWord: 'Dubai', decoyHint: 'Desert glass towers', distractors: ['Doha', 'London', 'Tokyo'] },
  { pack: 'places', category: 'Stadium', secretWord: 'Kasarani', decoyHint: 'Big Kenyan arena', distractors: ['Nyayo', 'Wembley', 'Camp Nou'] },
  { pack: 'places', category: 'Landmark', secretWord: 'Pyramids', decoyHint: 'Ancient stone tombs', distractors: ['Sphinx', 'Petra', 'Acropolis'] },
  { pack: 'mixed', category: 'Everyday', secretWord: 'Power Bank', decoyHint: 'Pocket battery life', distractors: ['Charger', 'USB Cable', 'Laptop'] },
  { pack: 'mixed', category: 'Weekend', secretWord: 'Road Trip', decoyHint: 'Playlist highway escape', distractors: ['Camping', 'Picnic', 'Concert'] },
  { pack: 'mixed', category: 'Celebration', secretWord: 'Wedding', decoyHint: 'Suits vows dance', distractors: ['Graduation', 'Birthday', 'Baby Shower'] },
];

export async function buildImposterDuelDeck(
  packKey: string,
  totalRounds = 5
): Promise<ImposterRoundPayload[]> {
  const usedList = getAiUsedQuestions();
  const usedSet = new Set(usedList.map((w) => w.toLowerCase().trim()));
  const rawList: Array<{
    id: string;
    category: string;
    secretWord: string;
    decoyHint: string;
    distractors: string[];
  }> = [];

  try {
    const aiRes = await Promise.race([
      generateAiImposterPairs({
        pack: packKey,
        count: totalRounds,
        excludeWords: usedList.slice(-80),
      }),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6500)),
    ]);
    if (aiRes && Array.isArray(aiRes.pairs)) {
      for (const pair of aiRes.pairs) {
        rawList.push(pair);
      }
    }
  } catch {
    // fallback seamlessly to curated bank
  }

  if (rawList.length < totalRounds) {
    const matching =
      packKey === 'mixed'
        ? IMPOSTER_BANK
        : IMPOSTER_BANK.filter((e) => e.pack === packKey);
    const pool = matching.length >= totalRounds ? matching : [...matching, ...IMPOSTER_BANK];
    const fresh = shuffleArr(
      pool.filter((e) => !usedSet.has(e.secretWord.toLowerCase().trim()))
    );
    const fallbackPool = fresh.length >= totalRounds ? fresh : shuffleArr(pool);
    const seen = new Set(rawList.map((r) => r.secretWord.toLowerCase()));
    for (const item of fallbackPool) {
      if (rawList.length >= totalRounds) break;
      if (seen.has(item.secretWord.toLowerCase())) continue;
      seen.add(item.secretWord.toLowerCase());
      rawList.push({
        id: `bank-${item.secretWord.toLowerCase().replace(/\s+/g, '-')}`,
        category: item.category,
        secretWord: item.secretWord,
        decoyHint: item.decoyHint,
        distractors: [...item.distractors],
      });
    }
  }

  const deck = rawList.slice(0, totalRounds).map((entry, idx) => ({
    id: entry.id || `imp-r${idx + 1}`,
    roundNumber: idx + 1,
    category: entry.category,
    secretWord: entry.secretWord,
    decoyHint: entry.decoyHint,
    options: shuffleArr([entry.secretWord, ...entry.distractors.slice(0, 3)]),
    // Alternate Spy role every round so both players experience Spy and Agent fairly!
    spyRole: (idx % 2 === 0 ? 'guest' : 'host') as 'host' | 'guest',
  }));

  recordAiUsedQuestions(deck.map((d) => `imposter:${d.secretWord}`));
  return deck;
}

interface MusicApiTrack {
  id: string;
  title: string;
  artist: string;
  artworkUrl?: string | null;
  previewUrl?: string | null;
}

const SONG_SEARCH_SEEDS: Record<string, string[]> = {
  kenya: ['Sauti Sol', 'Nyashinski', 'Bien', 'Otile Brown', 'Nviiri', 'Bensoul', 'Wakadinali', 'Khaligraph Jones'],
  africa: ['Burna Boy', 'Wizkid', 'Diamond Platnumz', 'Rema', 'Asake', 'Tyla', 'Ayra Starr', 'Davido'],
  world: ['The Weeknd', 'Drake', 'Rihanna', 'Ed Sheeran', 'Bruno Mars', 'Doja Cat', 'Dua Lipa', 'Kendrick Lamar'],
  mixed: ['Sauti Sol', 'Burna Boy', 'Tyla', 'The Weeknd', 'Nyashinski', 'Rema', 'Drake', 'Diamond Platnumz'],
};

const SONG_REGION_MAP: Record<string, string> = {
  kenya: 'kenya',
  africa: 'africa',
  world: 'world',
  mixed: 'africa',
};

const SONG_REGION_LABELS: Record<string, string> = {
  kenya: 'Kenya Hits',
  africa: 'Afrobeats',
  world: 'Global Hits',
  mixed: 'World Mix',
};

function cleanSongLabel(title: string): string {
  return title
    .replace(/\((feat|ft\.|with|prod)[^)]*\)/gi, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 44);
}

export async function buildSongClipDuelDeck(
  packKey: string,
  totalRounds = 7
): Promise<SongClipRoundPayload[]> {
  const region = SONG_REGION_MAP[packKey] ?? 'kenya';
  const seeds = shuffleArr(SONG_SEARCH_SEEDS[packKey] ?? SONG_SEARCH_SEEDS.kenya).slice(0, 4);
  const usedList = getAiUsedQuestions();
  const usedSet = new Set(usedList.map((s) => s.toLowerCase()));

  const batches = await Promise.all(
    seeds.map(async (q) => {
      try {
        const res = await fetch(
          `/api/music/search?q=${encodeURIComponent(q)}&region=${encodeURIComponent(region)}&limit=20`
        );
        if (!res.ok) return [] as MusicApiTrack[];
        const data = (await res.json()) as { tracks?: MusicApiTrack[] };
        return Array.isArray(data.tracks) ? data.tracks : [];
      } catch {
        return [] as MusicApiTrack[];
      }
    })
  );

  // Fallback to default regional feed if keyword search was sparse
  let flat = batches.flat().filter((t) => Boolean(t?.previewUrl && t.title && t.artist));
  if (flat.length < 10) {
    try {
      const res = await fetch(`/api/music/search?region=${encodeURIComponent(region)}&limit=40`);
      if (res.ok) {
        const data = (await res.json()) as { tracks?: MusicApiTrack[] };
        flat = [
          ...flat,
          ...(Array.isArray(data.tracks) ? data.tracks : []).filter(
            (t) => Boolean(t?.previewUrl && t.title && t.artist)
          ),
        ];
      }
    } catch {
      // handled below
    }
  }

  // Deduplicate tracks by cleaned title + artist
  const uniqueTracks: MusicApiTrack[] = [];
  const seenKeys = new Set<string>();
  for (const t of shuffleArr(flat)) {
    const cleanTitle = cleanSongLabel(t.title);
    const key = `${cleanTitle.toLowerCase()}::${t.artist.toLowerCase()}`;
    if (!cleanTitle || seenKeys.has(key)) continue;
    seenKeys.add(key);
    uniqueTracks.push({ ...t, title: cleanTitle });
  }

  if (uniqueTracks.length < 4) {
    throw new Error('Could not load enough song previews right now. Please try another vibe pack.');
  }

  const fresh = uniqueTracks.filter((t) => !usedSet.has(`song:${t.title.toLowerCase()}`));
  const selectedSource = fresh.length >= totalRounds ? fresh : uniqueTracks;
  const chosen = selectedSource.slice(0, Math.min(totalRounds, selectedSource.length));
  const regionLabel = SONG_REGION_LABELS[packKey] ?? 'Top Hits';

  const deck: SongClipRoundPayload[] = chosen.map((track, idx) => {
    const answerLabel = `${track.title} — ${track.artist}`.slice(0, 68);
    const distractors: string[] = [];
    const dUsed = new Set<string>([answerLabel.toLowerCase()]);

    // Pick 3 distinct distractor tracks (prefer different title & varied artists)
    for (const cand of shuffleArr(uniqueTracks)) {
      if (distractors.length >= 3) break;
      const candLabel = `${cand.title} — ${cand.artist}`.slice(0, 68);
      if (cand.title.toLowerCase() === track.title.toLowerCase() || dUsed.has(candLabel.toLowerCase())) {
        continue;
      }
      dUsed.add(candLabel.toLowerCase());
      distractors.push(candLabel);
    }

    return {
      id: `song-r${idx + 1}-${track.id}`,
      roundNumber: idx + 1,
      trackId: String(track.id),
      title: track.title,
      artist: track.artist,
      artworkUrl: track.artworkUrl ?? null,
      previewUrl: String(track.previewUrl),
      answerLabel,
      options: shuffleArr([answerLabel, ...distractors]),
      regionLabel,
    };
  });

  recordAiUsedQuestions(deck.map((d) => `song:${d.title.toLowerCase()}`));
  return deck;
}
