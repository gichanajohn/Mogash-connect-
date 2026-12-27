import {
  generateAiImposterPairs,
  getAiUsedQuestions,
  recordAiUsedQuestions,
} from './aiEngine';
import {
  searchGlobalMusicCatalog,
  type MusicRegion,
  type SoundstripeTrack,
} from './music';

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
  { id: 'mixed', label: 'Mixed Social', subtitle: 'Football, movies, Kenya, music, tech & more' },
  { id: 'football', label: 'Football & Soccer', subtitle: 'Clubs, legends, tactics, stadiums & trophies' },
  { id: 'movies', label: 'Movies & Series', subtitle: 'Blockbusters, anime, Nollywood & TV hits' },
  { id: 'kenya', label: 'Kenya & East Africa', subtitle: 'Local dishes, landmarks, matatu & slang' },
  { id: 'music', label: 'Music & Artists', subtitle: 'Afrobeats, Gengetone, hip-hop & icons' },
  { id: 'food', label: 'Food & Street Eats', subtitle: 'Dishes, snacks, drinks & desserts' },
  { id: 'places', label: 'Places & Travel', subtitle: 'Cities, beaches, countries & wonders' },
  { id: 'tech', label: 'Tech, Apps & Gaming', subtitle: 'Games, consoles, apps & gadgets' },
  { id: 'animals', label: 'Animals & Nature', subtitle: 'Safari wildlife, ocean life & birds' },
  { id: 'campus', label: 'School & Everyday', subtitle: 'Campus life, daily items & careers' },
  { id: 'brands', label: 'Brands & Lifestyle', subtitle: 'Sneakers, cars, fashion & luxury' },
];

export const SONG_CLIP_PACKS: DuelPackOption[] = [
  { id: 'kenya', label: 'Kenya & Gengetone', subtitle: 'Kenyan hits, Arbantone, Afro-pop & classics' },
  { id: 'africa', label: 'Afrobeats Heat', subtitle: 'Naija, Bongo, East & West African anthems' },
  { id: 'world', label: 'Global Hits', subtitle: 'Chart-topping worldwide pop & crossover smashes' },
  { id: 'hiphop', label: 'Hip-Hop & Rap', subtitle: 'Bars, trap, drill & classic rap favorites' },
  { id: 'rnb', label: 'R&B & Soul', subtitle: 'Smooth vocals, slow jams & late-night vibes' },
  { id: 'amapiano', label: 'Amapiano & SA', subtitle: 'Log-drum bangers straight out of Mzansi' },
  { id: 'reggae', label: 'Reggae & Dancehall', subtitle: 'Roots, island vibes & bashment riddims' },
  { id: 'gospel', label: 'Gospel & Worship', subtitle: 'Uplifting African & global praise hits' },
  { id: 'throwbacks', label: 'Throwbacks', subtitle: '2000s & 2010s classics everyone sings along' },
  { id: 'mixed', label: 'World & Africa Mix', subtitle: 'Every border, every genre, pure surprises' },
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
    (msg.includes('duel_rooms') && msg.includes('does not exist')) ||
    (msg.includes('create_duel_room') && msg.includes('not find'))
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
  // Football & Soccer
  { pack: 'football', category: 'Football Club', secretWord: 'Arsenal', decoyHint: 'North London red', distractors: ['Liverpool', 'Chelsea', 'Manchester United'] },
  { pack: 'football', category: 'Football Club', secretWord: 'Real Madrid', decoyHint: 'White royal kings', distractors: ['Barcelona', 'AC Milan', 'Bayern Munich'] },
  { pack: 'football', category: 'Football Club', secretWord: 'Barcelona', decoyHint: 'Catalan passing style', distractors: ['Real Madrid', 'Atletico Madrid', 'PSG'] },
  { pack: 'football', category: 'Football Legend', secretWord: 'Lionel Messi', decoyHint: 'Left-foot magician', distractors: ['Cristiano Ronaldo', 'Neymar', 'Ronaldinho'] },
  { pack: 'football', category: 'Football Legend', secretWord: 'Cristiano Ronaldo', decoyHint: 'Siuu goal machine', distractors: ['Lionel Messi', 'Karim Benzema', 'Kylian Mbappe'] },
  { pack: 'football', category: 'African Star', secretWord: 'Mohamed Salah', decoyHint: 'Egyptian wing king', distractors: ['Sadio Mane', 'Victor Osimhen', 'Riyad Mahrez'] },
  { pack: 'football', category: 'Kenyan Football', secretWord: 'Gor Mahia', decoyHint: 'Green army giants', distractors: ['AFC Leopards', 'Tusker FC', 'Harambee Stars'] },
  { pack: 'football', category: 'Trophy', secretWord: 'World Cup', decoyHint: 'Every four years', distractors: ['Champions League', 'Ballon d Or', 'AFCON'] },
  { pack: 'football', category: 'Football Rule', secretWord: 'Penalty Kick', decoyHint: 'Twelve yard spot', distractors: ['Free Kick', 'Corner Kick', 'Offside Trap'] },
  { pack: 'football', category: 'Match Moment', secretWord: 'VAR Check', decoyHint: 'Screen replay pause', distractors: ['Red Card', 'Extra Time', 'Hat Trick'] },
  { pack: 'football', category: 'Football Position', secretWord: 'Goalkeeper', decoyHint: 'Gloves in box', distractors: ['Striker', 'Defender', 'Winger'] },
  { pack: 'football', category: 'Stadium', secretWord: 'Old Trafford', decoyHint: 'Theatre of dreams', distractors: ['Anfield', 'Emirates', 'Santiago Bernabeu'] },

  // Movies & Series
  { pack: 'movies', category: 'Superhero Film', secretWord: 'Black Panther', decoyHint: 'Royal hidden nation', distractors: ['Avengers', 'Spider-Man', 'Aquaman'] },
  { pack: 'movies', category: 'Sci-Fi Movie', secretWord: 'Inception', decoyHint: 'Dreams inside dreams', distractors: ['Interstellar', 'The Matrix', 'Tenet'] },
  { pack: 'movies', category: 'TV Series', secretWord: 'Money Heist', decoyHint: 'Red jumpsuits masks', distractors: ['Squid Game', 'Breaking Bad', 'Peaky Blinders'] },
  { pack: 'movies', category: 'TV Series', secretWord: 'Squid Game', decoyHint: 'Risky childhood games', distractors: ['Money Heist', 'Alice in Borderland', 'Stranger Things'] },
  { pack: 'movies', category: 'Animation', secretWord: 'Lion King', decoyHint: 'Savannah royal cub', distractors: ['Madagascar', 'Finding Nemo', 'Kung Fu Panda'] },
  { pack: 'movies', category: 'Action Movie', secretWord: 'Fast & Furious', decoyHint: 'Street cars family', distractors: ['John Wick', 'Mission Impossible', 'Transformers'] },
  { pack: 'movies', category: 'Anime', secretWord: 'Naruto', decoyHint: 'Orange ninja dream', distractors: ['One Piece', 'Dragon Ball Z', 'Attack on Titan'] },
  { pack: 'movies', category: 'TV Series', secretWord: 'Game of Thrones', decoyHint: 'Iron chair battles', distractors: ['House of the Dragon', 'The Witcher', 'Vikings'] },
  { pack: 'movies', category: 'Movie Classic', secretWord: 'Titanic', decoyHint: 'Icy ocean romance', distractors: ['Avatar', 'The Notebook', 'Pearl Harbor'] },
  { pack: 'movies', category: 'Crime Series', secretWord: 'Breaking Bad', decoyHint: 'Blue chemistry lab', distractors: ['Narcos', 'Ozark', 'Better Call Saul'] },
  { pack: 'movies', category: 'Cinema Vibe', secretWord: 'Plot Twist', decoyHint: 'Shocking ending turn', distractors: ['Cliffhanger', 'Post Credits', 'Flashback'] },
  { pack: 'movies', category: 'Movie Snack', secretWord: 'Popcorn', decoyHint: 'Buttered cinema bucket', distractors: ['Nachos', 'Soda', 'Pretzels'] },

  // Kenya & East Africa
  { pack: 'kenya', category: 'Kenyan Food', secretWord: 'Nyama Choma', decoyHint: 'Weekend grill dish', distractors: ['Chapati', 'Pilau', 'Mutura'] },
  { pack: 'kenya', category: 'Kenyan Food', secretWord: 'Ugali Sukuma', decoyHint: 'Daily home plate', distractors: ['Githeri', 'Mukimo', 'Omena'] },
  { pack: 'kenya', category: 'Street Food', secretWord: 'Smokie Pasua', decoyHint: 'Roadside trolley snack', distractors: ['Mahamri', 'Bhajia', 'Samosa'] },
  { pack: 'kenya', category: 'Transport', secretWord: 'Matatu', decoyHint: 'Loud city ride', distractors: ['Boda Boda', 'SGR Train', 'Tuk Tuk'] },
  { pack: 'kenya', category: 'Landmark', secretWord: 'Maasai Mara', decoyHint: 'Famous wild park', distractors: ['Amboseli', 'Tsavo', 'Mount Kenya'] },
  { pack: 'kenya', category: 'City', secretWord: 'Mombasa', decoyHint: 'Sunny coastal hub', distractors: ['Kisumu', 'Nakuru', 'Malindi'] },
  { pack: 'kenya', category: 'Money & Tech', secretWord: 'M-Pesa', decoyHint: 'Mobile phone cash', distractors: ['Fuliza', 'Bank ATM', 'Debit Card'] },
  { pack: 'kenya', category: 'Culture', secretWord: 'Kikoy', decoyHint: 'Colorful coastal cloth', distractors: ['Leso', 'Kitenge', 'Shuka'] },
  { pack: 'kenya', category: 'Drink', secretWord: 'Chai Masala', decoyHint: 'Warm spiced cup', distractors: ['Stoney Tangawizi', 'Mursik', 'Uji'] },
  { pack: 'kenya', category: 'Landmark', secretWord: 'KICC Rooftop', decoyHint: 'City skyline tower', distractors: ['Uhuru Park', 'Times Tower', 'Bomas of Kenya'] },

  // Music & Artists
  { pack: 'music', category: 'Music Genre', secretWord: 'Amapiano', decoyHint: 'Heavy log-drum beat', distractors: ['Afrobeats', 'Gengetone', 'Bongo Flava'] },
  { pack: 'music', category: 'Music Genre', secretWord: 'Gengetone', decoyHint: 'Nairobi club energy', distractors: ['Bongo Flava', 'Dancehall', 'Drill'] },
  { pack: 'music', category: 'Artist', secretWord: 'Burna Boy', decoyHint: 'African giant stage', distractors: ['Wizkid', 'Davido', 'Asake'] },
  { pack: 'music', category: 'Group', secretWord: 'Sauti Sol', decoyHint: 'Kenyan soulful quartet', distractors: ['H_Art the Band', 'Bensoul', 'Elani'] },
  { pack: 'music', category: 'Concert', secretWord: 'DJ Booth', decoyHint: 'Turntables spinning hits', distractors: ['Soundcheck', 'Backstage', 'Microphone'] },
  { pack: 'music', category: 'Instrument', secretWord: 'Guitar', decoyHint: 'Six strings acoustic', distractors: ['Piano', 'Drums', 'Saxophone'] },
  { pack: 'music', category: 'Music Culture', secretWord: 'Freestyle', decoyHint: 'Off the dome', distractors: ['Chorus', 'Remix', 'Acapella'] },
  { pack: 'music', category: 'Audio Gear', secretWord: 'Headphones', decoyHint: 'Over ear sound', distractors: ['AirPods', 'Speaker', 'Studio Mic'] },
  { pack: 'music', category: 'Streaming', secretWord: 'Spotify', decoyHint: 'Green playlist app', distractors: ['Apple Music', 'Boomplay', 'Audiomack'] },

  // Food & Street Eats
  { pack: 'food', category: 'Fast Food', secretWord: 'Shawarma', decoyHint: 'Late night wrap', distractors: ['Burger', 'Kebab', 'Taco'] },
  { pack: 'food', category: 'Dessert', secretWord: 'Ice Cream', decoyHint: 'Cold sweet treat', distractors: ['Gelato', 'Milkshake', 'Cupcake'] },
  { pack: 'food', category: 'Breakfast', secretWord: 'Pancakes', decoyHint: 'Morning flat stack', distractors: ['Waffles', 'Mandazi', 'Toast'] },
  { pack: 'food', category: 'Dinner', secretWord: 'Pizza', decoyHint: 'Shared hot slices', distractors: ['Lasagna', 'Burrito', 'Pasta'] },
  { pack: 'food', category: 'Fruit', secretWord: 'Mango', decoyHint: 'Juicy yellow fruit', distractors: ['Pineapple', 'Pawpaw', 'Passion Fruit'] },
  { pack: 'food', category: 'Dish', secretWord: 'Biryani', decoyHint: 'Spiced layered rice', distractors: ['Pilau', 'Fried Rice', 'Jollof Rice'] },
  { pack: 'food', category: 'Drink', secretWord: 'Smoothie', decoyHint: 'Blended cold fruit', distractors: ['Milkshake', 'Fresh Juice', 'Soda'] },
  { pack: 'food', category: 'Snack', secretWord: 'Samosa', decoyHint: 'Crispy triangle bite', distractors: ['Spring Roll', 'Bhajia', 'Mandazi'] },
  { pack: 'food', category: 'Breakfast', secretWord: 'Rolex', decoyHint: 'Rolled egg chapati', distractors: ['Smokie', 'Sausage', 'Omelette'] },

  // Places & Travel
  { pack: 'places', category: 'Landmark', secretWord: 'Eiffel Tower', decoyHint: 'Tall iron view', distractors: ['Big Ben', 'Colosseum', 'Statue of Liberty'] },
  { pack: 'places', category: 'Island', secretWord: 'Zanzibar', decoyHint: 'White sand spices', distractors: ['Diani', 'Maldives', 'Seychelles'] },
  { pack: 'places', category: 'City', secretWord: 'Dubai', decoyHint: 'Desert glass towers', distractors: ['Doha', 'London', 'Tokyo'] },
  { pack: 'places', category: 'Stadium', secretWord: 'Kasarani', decoyHint: 'Big Kenyan arena', distractors: ['Nyayo', 'Wembley', 'Camp Nou'] },
  { pack: 'places', category: 'Landmark', secretWord: 'Pyramids', decoyHint: 'Ancient stone tombs', distractors: ['Sphinx', 'Petra', 'Acropolis'] },
  { pack: 'places', category: 'Travel', secretWord: 'Airport', decoyHint: 'Gates and boarding', distractors: ['Passport', 'Bus Station', 'Hotel Lobby'] },
  { pack: 'places', category: 'City', secretWord: 'Tokyo', decoyHint: 'Neon bullet trains', distractors: ['Seoul', 'New York', 'Singapore'] },
  { pack: 'places', category: 'Beach', secretWord: 'Diani', decoyHint: 'South coast palms', distractors: ['Watamu', 'Nyali', 'Malindi'] },
  { pack: 'places', category: 'Mountain', secretWord: 'Kilimanjaro', decoyHint: 'Snowy African peak', distractors: ['Mount Kenya', 'Mount Everest', 'Table Mountain'] },

  // Tech, Apps & Gaming
  { pack: 'tech', category: 'Social App', secretWord: 'TikTok', decoyHint: 'Short vertical clips', distractors: ['Instagram', 'Snapchat', 'YouTube'] },
  { pack: 'tech', category: 'Gadget', secretWord: 'AirPods', decoyHint: 'Tiny wireless audio', distractors: ['Headphones', 'Smartwatch', 'Speaker'] },
  { pack: 'tech', category: 'Gaming', secretWord: 'PlayStation', decoyHint: 'Living room console', distractors: ['Xbox', 'Nintendo Switch', 'Gaming PC'] },
  { pack: 'tech', category: 'Video Game', secretWord: 'EA FC', decoyHint: 'Ultimate team pitch', distractors: ['Call of Duty', 'GTA V', 'Fortnite'] },
  { pack: 'tech', category: 'Video Game', secretWord: 'GTA V', decoyHint: 'Open world heist', distractors: ['Fortnite', 'Minecraft', 'Red Dead'] },
  { pack: 'tech', category: 'App', secretWord: 'WhatsApp', decoyHint: 'Blue tick chats', distractors: ['Telegram', 'Messenger', 'Signal'] },
  { pack: 'tech', category: 'Gadget', secretWord: 'Power Bank', decoyHint: 'Pocket battery life', distractors: ['Charger', 'USB Cable', 'Laptop'] },
  { pack: 'tech', category: 'Streaming', secretWord: 'Netflix', decoyHint: 'Are you watching', distractors: ['Showmax', 'Prime Video', 'Disney+'] },
  { pack: 'tech', category: 'Everyday Tech', secretWord: 'Wi-Fi', decoyHint: 'Ask for password', distractors: ['Hotspot', 'Bluetooth', 'Mobile Data'] },

  // Animals & Nature
  { pack: 'animals', category: 'Big Cat', secretWord: 'Lion', decoyHint: 'Savannah proud mane', distractors: ['Leopard', 'Cheetah', 'Tiger'] },
  { pack: 'animals', category: 'Safari Giant', secretWord: 'Elephant', decoyHint: 'Heavy memory trunk', distractors: ['Rhino', 'Hippo', 'Giraffe'] },
  { pack: 'animals', category: 'Wildlife', secretWord: 'Giraffe', decoyHint: 'Tree top browser', distractors: ['Zebra', 'Ostrich', 'Gazelle'] },
  { pack: 'animals', category: 'Ocean', secretWord: 'Dolphin', decoyHint: 'Smart ocean jumper', distractors: ['Whale', 'Shark', 'Seal'] },
  { pack: 'animals', category: 'Bird', secretWord: 'Flamingo', decoyHint: 'Pink lake crowd', distractors: ['Peacock', 'Ostrich', 'Eagle'] },
  { pack: 'animals', category: 'Speedster', secretWord: 'Cheetah', decoyHint: 'Fastest land sprint', distractors: ['Leopard', 'Lion', 'Gazelle'] },
  { pack: 'animals', category: 'Nature', secretWord: 'Waterfall', decoyHint: 'Loud misty drop', distractors: ['River', 'Lake', 'Volcano'] },
  { pack: 'animals', category: 'Reptile', secretWord: 'Crocodile', decoyHint: 'Silent river jaws', distractors: ['Hippo', 'Monitor Lizard', 'Python'] },

  // School, Campus & Everyday
  { pack: 'campus', category: 'Campus', secretWord: 'Exam Hall', decoyHint: 'Quiet nervous rows', distractors: ['Library', 'Lecture Hall', 'Computer Lab'] },
  { pack: 'campus', category: 'Campus', secretWord: 'Hostel', decoyHint: 'Shared student beds', distractors: ['Bedsitter', 'Apartment', 'Dormitory'] },
  { pack: 'campus', category: 'Weekend', secretWord: 'Road Trip', decoyHint: 'Playlist highway escape', distractors: ['Camping', 'Picnic', 'Concert'] },
  { pack: 'campus', category: 'Celebration', secretWord: 'Wedding', decoyHint: 'Suits vows dance', distractors: ['Graduation', 'Birthday', 'Baby Shower'] },
  { pack: 'campus', category: 'Everyday', secretWord: 'Alarm Clock', decoyHint: 'Snooze five minutes', distractors: ['Calendar', 'Timer', 'Wristwatch'] },
  { pack: 'campus', category: 'Routine', secretWord: 'Deadline', decoyHint: 'Midnight rush panic', distractors: ['Presentation', 'Group Work', 'Revision'] },
  { pack: 'campus', category: 'Career', secretWord: 'Pilot', decoyHint: 'Above the clouds', distractors: ['Captain', 'Astronaut', 'Engineer'] },
  { pack: 'campus', category: 'Sport', secretWord: 'Marathon', decoyHint: 'Long road race', distractors: ['Sprint', 'Relay', 'Cycling'] },

  // Brands & Lifestyle
  { pack: 'brands', category: 'Sneakers', secretWord: 'Nike', decoyHint: 'Just do it', distractors: ['Adidas', 'Puma', 'New Balance'] },
  { pack: 'brands', category: 'Sneakers', secretWord: 'Air Jordan', decoyHint: 'Jumpman high tops', distractors: ['Yeezy', 'Air Force 1', 'Dunks'] },
  { pack: 'brands', category: 'Cars', secretWord: 'Mercedes', decoyHint: 'Three point star', distractors: ['BMW', 'Audi', 'Range Rover'] },
  { pack: 'brands', category: 'Cars', secretWord: 'Toyota', decoyHint: 'Reliable daily ride', distractors: ['Subaru', 'Nissan', 'Honda'] },
  { pack: 'brands', category: 'Phone Brand', secretWord: 'iPhone', decoyHint: 'Bitten fruit logo', distractors: ['Samsung', 'Pixel', 'Tecno'] },
  { pack: 'brands', category: 'Fast Food', secretWord: 'KFC', decoyHint: 'Bucket crispy chicken', distractors: ['McDonalds', 'Burger King', 'Java House'] },
  { pack: 'brands', category: 'Luxury', secretWord: 'Rolex', decoyHint: 'Crown wrist status', distractors: ['Gucci', 'Patek Philippe', 'Omega'] },
  { pack: 'brands', category: 'Drink Brand', secretWord: 'Coca-Cola', decoyHint: 'Red fizzy classic', distractors: ['Pepsi', 'Fanta', 'Sprite'] },
];

export async function buildImposterDuelDeck(
  packKey: string,
  totalRounds = 5
): Promise<ImposterRoundPayload[]> {
  const usedList = getAiUsedQuestions();
  // Filter to only imposter keys so payload stays tiny and bank dedup actually works
  const usedImposterWords = usedList
    .filter((w) => w.toLowerCase().startsWith('imposter:'))
    .map((w) => w.replace(/^imposter:/i, '').trim())
    .filter(Boolean);
  const usedSet = new Set(usedImposterWords.map((w) => w.toLowerCase()));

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
        excludeWords: usedImposterWords.slice(-50),
      }),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 13500)),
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

const FALLBACK_CLUES_BY_THEME: Array<{ match: RegExp; clues: string[] }> = [
  { match: /football|soccer|club|player|legend|trophy|stadium|match|rule|position|african star/i, clues: ['Pitch', 'Fans', 'Derby', 'Glory', 'Score', 'Jersey'] },
  { match: /movie|film|series|anime|superhero|sci-fi|cinema|action|crime|animation/i, clues: ['Screen', 'Trailer', 'Binge', 'Scene', 'Director', 'Classic'] },
  { match: /music|genre|artist|concert|instrument|audio|streaming|group/i, clues: ['Vibe', 'Bass', 'Chorus', 'Speaker', 'Replay', 'Stage'] },
  { match: /food|dish|snack|fruit|drink|breakfast|dinner|dessert|street/i, clues: ['Hot', 'Spicy', 'Plate', 'Weekend', 'Fresh', 'Tasty'] },
  { match: /place|city|island|landmark|beach|mountain|travel/i, clues: ['Trip', 'Photo', 'Map', 'Horizon', 'Crowded', 'Ticket'] },
  { match: /tech|app|game|gaming|gadget|video|streaming/i, clues: ['Battery', 'WiFi', 'Screen', 'Scroll', 'Update', 'Viral'] },
  { match: /animal|wildlife|cat|safari|ocean|bird|reptile|nature/i, clues: ['Wild', 'Trail', 'Fast', 'Spots', 'Roam', 'Forest'] },
  { match: /brand|sneaker|car|phone|luxury/i, clues: ['Logo', 'Flex', 'Store', 'Drop', 'Classic', 'Price'] },
  { match: /campus|school|career|weekend|routine|everyday|celebration/i, clues: ['Late', 'Squad', 'Notes', 'Morning', 'Stress', 'Energy'] },
  { match: /kenya|transport|culture|money/i, clues: ['Nairobi', 'Daily', 'Loud', 'Hustle', 'Local', 'Iconic'] },
];

export function buildLocalImposterClues(
  role: 'agent' | 'spy',
  word: string,
  category: string,
  existingClues: string[] = []
): string[] {
  const existing = new Set(existingClues.map((c) => c.toLowerCase()));
  const wordLower = word.toLowerCase();
  const matched = FALLBACK_CLUES_BY_THEME.find((item) => item.match.test(`${category} ${word}`));
  const basePool = matched
    ? [...matched.clues, 'Popular', 'Iconic', 'Famous', 'Classic']
    : ['Classic', 'Popular', 'Famous', 'Weekend', 'Loud', 'Modern'];

  const roleExtras =
    role === 'spy' ? ['Trendy', 'Known', 'Common', 'Big'] : ['Unique', 'Mood', 'Signature', 'Style'];

  const candidates = shuffleArr([...basePool, ...roleExtras]).filter(
    (c) =>
      c.toLowerCase() !== wordLower &&
      !wordLower.includes(c.toLowerCase()) &&
      !existing.has(c.toLowerCase())
  );

  return candidates.slice(0, 3);
}

const SONG_SEARCH_SEEDS: Record<string, string[]> = {
  kenya: ['Sauti Sol', 'Nyashinski', 'Bien', 'Otile Brown', 'Nviiri', 'Bensoul', 'Wakadinali', 'Khaligraph Jones', 'Mejja', 'Nikita Kering'],
  africa: ['Burna Boy', 'Wizkid', 'Diamond Platnumz', 'Rema', 'Asake', 'Tyla', 'Ayra Starr', 'Davido', 'Harmonize', 'Black Sherif'],
  world: ['The Weeknd', 'Drake', 'Rihanna', 'Ed Sheeran', 'Bruno Mars', 'Doja Cat', 'Dua Lipa', 'Kendrick Lamar', 'Taylor Swift', 'SZA'],
  hiphop: ['Kendrick Lamar', 'Drake', 'J Cole', 'Travis Scott', 'Eminem', 'Kanye West', 'Central Cee', 'Future', 'Khaligraph Jones'],
  rnb: ['SZA', 'Chris Brown', 'Frank Ocean', 'Summer Walker', 'Tems', 'Usher', 'H.E.R.', 'Giveon', 'Otile Brown'],
  amapiano: ['Kabza De Small', 'DJ Maphorisa', 'Tyla', 'Tyler ICU', 'Uncle Waffles', 'Focalistic', 'Young Stunna', 'Kelvin Momo'],
  reggae: ['Bob Marley', 'Chronixx', 'Popcaan', 'Vybz Kartel', 'Koffee', 'Buju Banton', 'Shenseea', 'Damian Marley'],
  gospel: ['Mercy Chinwo', 'Sinach', 'Nathaniel Bassey', 'Mercy Masika', 'Maverick City Music', 'Moses Bliss', 'Elevation Worship'],
  throwbacks: ['Akon', 'Beyonce', 'Ne-Yo', 'Alicia Keys', '50 Cent', 'P Square', 'Sauti Sol', 'Usher', 'Rihanna'],
  mixed: ['Sauti Sol', 'Burna Boy', 'Tyla', 'The Weeknd', 'Nyashinski', 'Rema', 'Drake', 'Diamond Platnumz', 'Kendrick Lamar', 'SZA'],
};

const SONG_REGION_MAP: Record<string, MusicRegion> = {
  kenya: 'kenya',
  africa: 'africa',
  world: 'world',
  hiphop: 'world',
  rnb: 'world',
  amapiano: 'africa',
  reggae: 'world',
  gospel: 'africa',
  throwbacks: 'world',
  mixed: 'africa',
};

const SONG_REGION_LABELS: Record<string, string> = {
  kenya: 'Kenya Hits',
  africa: 'Afrobeats',
  world: 'Global Hits',
  hiphop: 'Hip-Hop & Rap',
  rnb: 'R&B & Soul',
  amapiano: 'Amapiano',
  reggae: 'Reggae & Dancehall',
  gospel: 'Gospel & Worship',
  throwbacks: 'Throwbacks',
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

export async function searchSongClipPreview(query: string): Promise<SoundstripeTrack[]> {
  const clean = query.trim().slice(0, 100);
  if (!clean) return [];
  return searchGlobalMusicCatalog({ q: clean, region: 'world', limit: 24 });
}

export async function buildSongClipDuelDeck(
  packKey: string,
  totalRounds = 7,
  customQuery?: string
): Promise<SongClipRoundPayload[]> {
  const trimmedCustom = (customQuery ?? '').trim().slice(0, 100);
  const region: MusicRegion = trimmedCustom ? 'world' : (SONG_REGION_MAP[packKey] ?? 'kenya');
  const usedList = getAiUsedQuestions();
  const usedSet = new Set(usedList.map((s) => s.toLowerCase()));

  let flat: SoundstripeTrack[] = [];

  if (trimmedCustom) {
    // Search worldwide catalog just like attaching songs to posts (tries server proxy + direct iTunes fallback)
    const [worldHits, kenyaHits, africaHits] = await Promise.all([
      searchGlobalMusicCatalog({ q: trimmedCustom, region: 'world', limit: 35 }),
      searchGlobalMusicCatalog({ q: trimmedCustom, region: 'kenya', limit: 20 }),
      searchGlobalMusicCatalog({ q: trimmedCustom, region: 'africa', limit: 20 }),
    ]);
    flat = [...worldHits, ...africaHits, ...kenyaHits].filter((t) =>
      Boolean(t?.previewUrl && t.title && t.artist)
    );
  } else {
    const seeds = shuffleArr(SONG_SEARCH_SEEDS[packKey] ?? SONG_SEARCH_SEEDS.kenya).slice(0, 5);
    const batches = await Promise.all(
      seeds.map((q) => searchGlobalMusicCatalog({ q, region, limit: 18 }))
    );
    flat = batches.flat().filter((t) => Boolean(t?.previewUrl && t.title && t.artist));
  }

  // Fallback to default regional/global catalog feed if search returned fewer than 10 playable clips
  if (flat.length < 10) {
    const [fallbackReg, fallbackWorld] = await Promise.all([
      searchGlobalMusicCatalog({ region, limit: 35 }),
      searchGlobalMusicCatalog({ region: 'world', limit: 30 }),
    ]);
    flat = [
      ...flat,
      ...fallbackReg.filter((t) => Boolean(t?.previewUrl && t.title && t.artist)),
      ...fallbackWorld.filter((t) => Boolean(t?.previewUrl && t.title && t.artist)),
    ];
  }

  // Prefer Apple Music / iTunes .m4a previews (highest browser compatibility) while keeping Deezer if needed
  const sortedCandidates = [
    ...shuffleArr(flat.filter((t) => t.id.startsWith('itunes:'))),
    ...shuffleArr(flat.filter((t) => !t.id.startsWith('itunes:'))),
  ];

  // Deduplicate tracks by cleaned title + artist
  const uniqueTracks: SoundstripeTrack[] = [];
  const seenKeys = new Set<string>();
  for (const t of sortedCandidates) {
    const cleanTitle = cleanSongLabel(t.title);
    const key = `${cleanTitle.toLowerCase()}::${t.artist.toLowerCase()}`;
    if (!cleanTitle || !t.previewUrl || seenKeys.has(key)) continue;
    seenKeys.add(key);
    uniqueTracks.push({ ...t, title: cleanTitle });
  }

  if (uniqueTracks.length < 4) {
    throw new Error('Could not load enough song previews right now. Try searching another artist or vibe.');
  }

  const fresh = uniqueTracks.filter((t) => !usedSet.has(`song:${t.title.toLowerCase()}`));
  const selectedSource = fresh.length >= totalRounds ? fresh : uniqueTracks;
  const chosen = selectedSource.slice(0, Math.min(totalRounds, selectedSource.length));
  const regionLabel = trimmedCustom
    ? trimmedCustom.slice(0, 26)
    : (SONG_REGION_LABELS[packKey] ?? 'Top Hits');

  const deck: SongClipRoundPayload[] = chosen.map((track, idx) => {
    const answerLabel = `${track.title} — ${track.artist}`.slice(0, 68);
    const distractors: string[] = [];
    const dUsed = new Set<string>([answerLabel.toLowerCase()]);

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
      artworkUrl: track.artwork ?? null,
      previewUrl: String(track.previewUrl),
      answerLabel,
      options: shuffleArr([answerLabel, ...distractors]),
      regionLabel,
    };
  });

  recordAiUsedQuestions(deck.map((d) => `song:${d.title.toLowerCase()}`));
  return deck;
}

export function buildLocalSongHint(round: SongClipRoundPayload): string {
  const titleWords = round.title.trim().split(/\s+/).filter(Boolean).length;
  const artistWords = round.artist.trim().split(/\s+/).filter(Boolean).length;
  const firstLetter = round.title.trim().charAt(0).toUpperCase();
  const isCollab = /\b(feat|ft|&|x)\b/i.test(round.artist);
  const parts = [
    `${round.regionLabel} pick`,
    `${titleWords}-word title starting with "${firstLetter}"`,
    isCollab
      ? 'collaboration track'
      : artistWords === 1
        ? 'solo one-word artist'
        : 'focus on the chorus vocals',
  ];
  return parts.join(' · ');
}
