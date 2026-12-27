export type TournamentDifficulty = 'amateur' | 'pro' | 'legend' | 'top-star' | 'elite';

export interface TournamentDifficultyMeta {
  id: TournamentDifficulty;
  label: string;
  shortLabel: string;
  emoji: string;
  tagline: string;
  questionSeconds: number;
  revealSeconds: number;
  slotSeconds: number;
  roundDurationSec: number; // 20 * slotSeconds
  pointsMultiplier: number;
  basePoints: number;
  speedBonusMax: number;
  streakBonus: number;
  tierOrder: number; // 1..5
  accentClass: string;
  badgeClass: string;
  selectedCardClass: string;
}

export const TOURNAMENT_QUESTIONS_PER_ROUND = 20;
export const TOURNAMENT_REVEAL_SECONDS = 5;
export const TOURNAMENT_INTERMISSION_SECONDS = 6;
export const TOURNAMENT_LOBBY_COUNTDOWN_SECONDS = 6;
export const TOURNAMENT_MIN_ROUNDS = 1;
export const TOURNAMENT_MAX_ROUNDS = 15;
export const TOURNAMENT_DEFAULT_ROUNDS = 6;
export const TOURNAMENT_MIN_QUESTIONS = 10;
export const TOURNAMENT_MAX_QUESTIONS = 30;

export const TOURNAMENT_DIFFICULTIES: TournamentDifficultyMeta[] = [
  {
    id: 'amateur',
    label: 'Amateur',
    shortLabel: 'Amateur',
    emoji: '🌱',
    tagline: 'Easy, fun everyday questions · generous timer',
    questionSeconds: 20,
    revealSeconds: TOURNAMENT_REVEAL_SECONDS,
    slotSeconds: 20 + TOURNAMENT_REVEAL_SECONDS,
    roundDurationSec: TOURNAMENT_QUESTIONS_PER_ROUND * (20 + TOURNAMENT_REVEAL_SECONDS),
    pointsMultiplier: 1.0,
    basePoints: 100,
    speedBonusMax: 50,
    streakBonus: 25,
    tierOrder: 1,
    accentClass: 'text-emerald-600 dark:text-emerald-300',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    selectedCardClass:
      'border-emerald-500 bg-emerald-500/12 text-emerald-700 dark:text-emerald-200 ring-1 ring-emerald-500/35',
  },
  {
    id: 'pro',
    label: 'Pro',
    shortLabel: 'Pro',
    emoji: '⚡',
    tagline: 'Balanced challenge · sharper options & pace',
    questionSeconds: 16,
    revealSeconds: TOURNAMENT_REVEAL_SECONDS,
    slotSeconds: 16 + TOURNAMENT_REVEAL_SECONDS,
    roundDurationSec: TOURNAMENT_QUESTIONS_PER_ROUND * (16 + TOURNAMENT_REVEAL_SECONDS),
    pointsMultiplier: 1.25,
    basePoints: 125,
    speedBonusMax: 65,
    streakBonus: 35,
    tierOrder: 2,
    accentClass: 'text-sky-600 dark:text-sky-300',
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    selectedCardClass:
      'border-sky-500 bg-sky-500/12 text-sky-700 dark:text-sky-200 ring-1 ring-sky-500/35',
  },
  {
    id: 'legend',
    label: 'Legend',
    shortLabel: 'Legend',
    emoji: '🔥',
    tagline: 'Strong knowledge & quick thinking required',
    questionSeconds: 14,
    revealSeconds: TOURNAMENT_REVEAL_SECONDS,
    slotSeconds: 14 + TOURNAMENT_REVEAL_SECONDS,
    roundDurationSec: TOURNAMENT_QUESTIONS_PER_ROUND * (14 + TOURNAMENT_REVEAL_SECONDS),
    pointsMultiplier: 1.5,
    basePoints: 150,
    speedBonusMax: 75,
    streakBonus: 45,
    tierOrder: 3,
    accentClass: 'text-amber-600 dark:text-amber-300',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    selectedCardClass:
      'border-amber-500 bg-amber-500/12 text-amber-700 dark:text-amber-200 ring-1 ring-amber-500/35',
  },
  {
    id: 'top-star',
    label: 'Top Star',
    shortLabel: 'Top Star',
    emoji: '⭐',
    tagline: 'High-speed showdown · tough multi-topic mix',
    questionSeconds: 12,
    revealSeconds: TOURNAMENT_REVEAL_SECONDS,
    slotSeconds: 12 + TOURNAMENT_REVEAL_SECONDS,
    roundDurationSec: TOURNAMENT_QUESTIONS_PER_ROUND * (12 + TOURNAMENT_REVEAL_SECONDS),
    pointsMultiplier: 1.8,
    basePoints: 180,
    speedBonusMax: 90,
    streakBonus: 55,
    tierOrder: 4,
    accentClass: 'text-violet-600 dark:text-violet-300',
    badgeClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30',
    selectedCardClass:
      'border-violet-500 bg-violet-500/12 text-violet-700 dark:text-violet-200 ring-1 ring-violet-500/35',
  },
  {
    id: 'elite',
    label: 'Elite',
    shortLabel: 'Elite',
    emoji: '👑',
    tagline: 'Championship mastery · blazing 10s clock',
    questionSeconds: 10,
    revealSeconds: TOURNAMENT_REVEAL_SECONDS,
    slotSeconds: 10 + TOURNAMENT_REVEAL_SECONDS,
    roundDurationSec: TOURNAMENT_QUESTIONS_PER_ROUND * (10 + TOURNAMENT_REVEAL_SECONDS),
    pointsMultiplier: 2.2,
    basePoints: 220,
    speedBonusMax: 110,
    streakBonus: 70,
    tierOrder: 5,
    accentClass: 'text-rose-600 dark:text-rose-300',
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    selectedCardClass:
      'border-rose-500 bg-rose-500/12 text-rose-700 dark:text-rose-200 ring-1 ring-rose-500/35',
  },
];

export function getTournamentDifficultyMeta(
  id: TournamentDifficulty | string | null | undefined
): TournamentDifficultyMeta {
  const normalized = String(id ?? '').trim().toLowerCase();
  return (
    TOURNAMENT_DIFFICULTIES.find(
      (d) =>
        d.id === normalized ||
        d.label.toLowerCase() === normalized ||
        (normalized === 'top star' && d.id === 'top-star') ||
        (normalized === 'topstar' && d.id === 'top-star')
    ) ?? TOURNAMENT_DIFFICULTIES[0]
  );
}

const LEVEL_RULE_PREFIX = 'Difficulty Level:';

export function formatDifficultyRule(level: TournamentDifficulty): string {
  const meta = getTournamentDifficultyMeta(level);
  return `${LEVEL_RULE_PREFIX} ${meta.label} (${meta.pointsMultiplier.toFixed(2).replace(/\.00$/, '.0')}× pts · ${meta.questionSeconds}s/Q)`;
}

/**
 * Safely extracts the tournament difficulty stored inside `super_tournaments.rules`
 * so existing rooms and databases work with zero SQL migration required.
 */
export function parseTournamentDifficulty(rules: string[] | null | undefined): TournamentDifficulty {
  if (!Array.isArray(rules)) return 'amateur';
  for (const raw of rules) {
    const line = String(raw ?? '').trim();
    if (/^difficulty(?:\s+level)?\s*:/i.test(line)) {
      const value = line.replace(/^difficulty(?:\s+level)?\s*:/i, '').trim().toLowerCase();
      if (value.startsWith('elite')) return 'elite';
      if (value.startsWith('top star') || value.startsWith('top-star') || value.startsWith('topstar')) {
        return 'top-star';
      }
      if (value.startsWith('legend')) return 'legend';
      if (value.startsWith('pro')) return 'pro';
      if (value.startsWith('amateur')) return 'amateur';
    }
  }
  return 'amateur';
}

export function stripDifficultyRule(rules: string[] | null | undefined): string[] {
  if (!Array.isArray(rules)) return [];
  return rules.filter((r) => !/^difficulty(?:\s+level)?\s*:/i.test(String(r ?? '').trim()));
}

const QUESTIONS_RULE_PREFIX = 'Questions Per Round:';

export function clampTournamentRounds(n: number | null | undefined): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return TOURNAMENT_DEFAULT_ROUNDS;
  return Math.max(TOURNAMENT_MIN_ROUNDS, Math.min(TOURNAMENT_MAX_ROUNDS, Math.round(num)));
}

export function clampQuestionsPerRound(n: number | null | undefined): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return TOURNAMENT_QUESTIONS_PER_ROUND;
  return Math.max(TOURNAMENT_MIN_QUESTIONS, Math.min(TOURNAMENT_MAX_QUESTIONS, Math.round(num)));
}

export function computeTournamentRoundDurationSec(
  difficulty: TournamentDifficulty | string | null | undefined,
  questionsPerRound: number = TOURNAMENT_QUESTIONS_PER_ROUND
): number {
  const meta = getTournamentDifficultyMeta(difficulty);
  const safeQ = clampQuestionsPerRound(questionsPerRound);
  return safeQ * meta.slotSeconds;
}

export function formatQuestionsPerRoundRule(count: number): string {
  const safeQ = clampQuestionsPerRound(count);
  return `${QUESTIONS_RULE_PREFIX} ${safeQ}`;
}

/**
 * Safely extracts the custom questions-per-round count stored inside `super_tournaments.rules`
 * so existing rooms and databases work cleanly with zero extra schema columns.
 */
export function parseQuestionsPerRound(rules: string[] | null | undefined): number {
  if (!Array.isArray(rules)) return TOURNAMENT_QUESTIONS_PER_ROUND;
  for (const raw of rules) {
    const line = String(raw ?? '').trim();
    const match = line.match(/^questions?\s*(?:per\s*round)?\s*:\s*(\d+)/i);
    if (match?.[1]) {
      return clampQuestionsPerRound(Number(match[1]));
    }
  }
  return TOURNAMENT_QUESTIONS_PER_ROUND;
}

export function stripQuestionsPerRoundRule(rules: string[] | null | undefined): string[] {
  if (!Array.isArray(rules)) return [];
  return rules.filter((r) => !/^questions?\s*(?:per\s*round)?\s*:/i.test(String(r ?? '').trim()));
}

export function calculateTournamentQuestionPoints(params: {
  difficulty: TournamentDifficulty;
  timeLeft: number;
  nextStreak: number;
}): {
  total: number;
  base: number;
  speedBonus: number;
  streakBonus: number;
} {
  const meta = getTournamentDifficultyMeta(params.difficulty);
  const ratio = Math.max(
    0,
    Math.min(1, meta.questionSeconds > 0 ? params.timeLeft / meta.questionSeconds : 0)
  );
  const base = meta.basePoints;
  const speedBonus = Math.round(meta.speedBonusMax * ratio);
  const streakBonus = params.nextStreak >= 3 ? meta.streakBonus : 0;
  return {
    total: base + speedBonus + streakBonus,
    base,
    speedBonus,
    streakBonus,
  };
}

export interface TieredTriviaQuestion {
  id: string;
  difficulty: TournamentDifficulty;
  tag: string;
  question: string;
  options: [string, string, string, string];
  answer: string;
}

/**
 * Clean, well-structured, unambiguous trivia questions organized across all 5 levels.
 * Every question has crisp wording, fair distractors from the same category, and accurate answers.
 */
export const TIERED_TOURNAMENT_TRIVIA: TieredTriviaQuestion[] = [
  // ===================== AMATEUR (Easy, everyday & fun) =====================
  {
    id: 'am-01',
    difficulty: 'amateur',
    tag: 'Kenya',
    question: 'What is the capital city of Kenya?',
    options: ['Mombasa', 'Nairobi', 'Kisumu', 'Nakuru'],
    answer: 'Nairobi',
  },
  {
    id: 'am-02',
    difficulty: 'amateur',
    tag: 'Geography',
    question: 'How many continents are there on Earth?',
    options: ['5', '6', '7', '8'],
    answer: '7',
  },
  {
    id: 'am-03',
    difficulty: 'amateur',
    tag: 'Science',
    question: 'Which planet is known as the Red Planet?',
    options: ['Venus', 'Mars', 'Jupiter', 'Saturn'],
    answer: 'Mars',
  },
  {
    id: 'am-04',
    difficulty: 'amateur',
    tag: 'Sport',
    question: 'How many players are on the field for one football (soccer) team?',
    options: ['9', '10', '11', '12'],
    answer: '11',
  },
  {
    id: 'am-05',
    difficulty: 'amateur',
    tag: 'Nature',
    question: 'Which animal is the tallest land animal in the world?',
    options: ['Elephant', 'Giraffe', 'Camel', 'Ostrich'],
    answer: 'Giraffe',
  },
  {
    id: 'am-06',
    difficulty: 'amateur',
    tag: 'Everyday',
    question: 'How many minutes are in one full hour?',
    options: ['30', '45', '60', '90'],
    answer: '60',
  },
  {
    id: 'am-07',
    difficulty: 'amateur',
    tag: 'Kenya',
    question: 'Which ocean borders the coast of Kenya?',
    options: ['Atlantic Ocean', 'Indian Ocean', 'Pacific Ocean', 'Arctic Ocean'],
    answer: 'Indian Ocean',
  },
  {
    id: 'am-08',
    difficulty: 'amateur',
    tag: 'Food',
    question: 'Ugali in Kenya is mainly made from which ingredient?',
    options: ['Rice flour', 'Maize flour', 'Wheat flour', 'Cassava chips'],
    answer: 'Maize flour',
  },
  {
    id: 'am-09',
    difficulty: 'amateur',
    tag: 'Science',
    question: 'What gas do humans need to breathe in to stay alive?',
    options: ['Carbon Dioxide', 'Nitrogen', 'Oxygen', 'Helium'],
    answer: 'Oxygen',
  },
  {
    id: 'am-10',
    difficulty: 'amateur',
    tag: 'Africa',
    question: 'Which country is famous for the Great Pyramids of Giza?',
    options: ['Morocco', 'Egypt', 'Nigeria', 'South Africa'],
    answer: 'Egypt',
  },
  {
    id: 'am-11',
    difficulty: 'amateur',
    tag: 'Sport',
    question: 'In which sport do players score points by shooting a ball through a hoop?',
    options: ['Volleyball', 'Basketball', 'Rugby', 'Tennis'],
    answer: 'Basketball',
  },
  {
    id: 'am-12',
    difficulty: 'amateur',
    tag: 'Everyday',
    question: 'Which color do you get when you mix blue and yellow paint?',
    options: ['Purple', 'Green', 'Orange', 'Brown'],
    answer: 'Green',
  },
  {
    id: 'am-13',
    difficulty: 'amateur',
    tag: 'Geography',
    question: 'What is the largest ocean in the world?',
    options: ['Indian Ocean', 'Atlantic Ocean', 'Pacific Ocean', 'Southern Ocean'],
    answer: 'Pacific Ocean',
  },
  {
    id: 'am-14',
    difficulty: 'amateur',
    tag: 'Kenya',
    question: 'What is the currency used in Kenya?',
    options: ['Tanzanian Shilling', 'Ugandan Shilling', 'Kenyan Shilling', 'South African Rand'],
    answer: 'Kenyan Shilling',
  },
  {
    id: 'am-15',
    difficulty: 'amateur',
    tag: 'Nature',
    question: 'Which big cat is famously called the "King of the Jungle"?',
    options: ['Cheetah', 'Leopard', 'Lion', 'Tiger'],
    answer: 'Lion',
  },
  {
    id: 'am-16',
    difficulty: 'amateur',
    tag: 'Tech',
    question: 'Which company makes the iPhone?',
    options: ['Samsung', 'Apple', 'Google', 'Nokia'],
    answer: 'Apple',
  },
  {
    id: 'am-17',
    difficulty: 'amateur',
    tag: 'Space',
    question: 'What is the closest star to Earth?',
    options: ['The Moon', 'Polaris', 'The Sun', 'Mars'],
    answer: 'The Sun',
  },
  {
    id: 'am-18',
    difficulty: 'amateur',
    tag: 'Everyday',
    question: 'How many days are there in a normal (non-leap) year?',
    options: ['360', '364', '365', '366'],
    answer: '365',
  },
  {
    id: 'am-19',
    difficulty: 'amateur',
    tag: 'Music',
    question: 'How many black and white keys does a standard grand piano have?',
    options: ['64', '76', '88', '100'],
    answer: '88',
  },
  {
    id: 'am-20',
    difficulty: 'amateur',
    tag: 'Africa',
    question: 'Which mountain is the highest peak in Africa?',
    options: ['Mount Kenya', 'Mount Kilimanjaro', 'Mount Elgon', 'Atlas Mountains'],
    answer: 'Mount Kilimanjaro',
  },
  {
    id: 'am-21',
    difficulty: 'amateur',
    tag: 'Language',
    question: 'What does the Swahili greeting "Karibu" mean in English?',
    options: ['Goodbye', 'Thank you', 'Welcome', 'Sorry'],
    answer: 'Welcome',
  },
  {
    id: 'am-22',
    difficulty: 'amateur',
    tag: 'Nature',
    question: 'What is the fastest land animal in the world?',
    options: ['Lion', 'Cheetah', 'Gazelle', 'Horse'],
    answer: 'Cheetah',
  },

  // ===================== PRO (Balanced, engaging challenge) =====================
  {
    id: 'pr-01',
    difficulty: 'pro',
    tag: 'Africa',
    question: 'Which city is the capital of Tanzania?',
    options: ['Dar es Salaam', 'Dodoma', 'Arusha', 'Zanzibar City'],
    answer: 'Dodoma',
  },
  {
    id: 'pr-02',
    difficulty: 'pro',
    tag: 'Geography',
    question: 'Which country is shaped like a boot in southern Europe?',
    options: ['Greece', 'Spain', 'Italy', 'Portugal'],
    answer: 'Italy',
  },
  {
    id: 'pr-03',
    difficulty: 'pro',
    tag: 'Science',
    question: 'At what temperature does pure water boil at sea level?',
    options: ['80°C', '90°C', '100°C', '120°C'],
    answer: '100°C',
  },
  {
    id: 'pr-04',
    difficulty: 'pro',
    tag: 'Sport',
    question: 'Which country has won the most FIFA Men’s World Cup titles?',
    options: ['Germany', 'Argentina', 'Italy', 'Brazil'],
    answer: 'Brazil',
  },
  {
    id: 'pr-05',
    difficulty: 'pro',
    tag: 'Kenya',
    question: 'Which Kenyan marathoner became the first human to run a marathon under 2 hours?',
    options: ['David Rudisha', 'Eliud Kipchoge', 'Samuel Wanjiru', 'Faith Kipyegon'],
    answer: 'Eliud Kipchoge',
  },
  {
    id: 'pr-06',
    difficulty: 'pro',
    tag: 'Tech',
    question: 'What does "USB" stand for?',
    options: [
      'Universal Serial Bus',
      'United System Bridge',
      'Ultra Speed Backup',
      'Universal Signal Box',
    ],
    answer: 'Universal Serial Bus',
  },
  {
    id: 'pr-07',
    difficulty: 'pro',
    tag: 'Africa',
    question: 'Which African country has the largest population?',
    options: ['Egypt', 'Ethiopia', 'Nigeria', 'DR Congo'],
    answer: 'Nigeria',
  },
  {
    id: 'pr-08',
    difficulty: 'pro',
    tag: 'Science',
    question: 'Which organ in the human body pumps blood to the rest of the body?',
    options: ['Lungs', 'Brain', 'Heart', 'Liver'],
    answer: 'Heart',
  },
  {
    id: 'pr-09',
    difficulty: 'pro',
    tag: 'History',
    question: 'Who became South Africa’s first Black president in 1994?',
    options: ['Desmond Tutu', 'Nelson Mandela', 'Thabo Mbeki', 'Steve Biko'],
    answer: 'Nelson Mandela',
  },
  {
    id: 'pr-10',
    difficulty: 'pro',
    tag: 'Geography',
    question: 'Which desert is the largest hot desert in the world?',
    options: ['Gobi Desert', 'Kalahari Desert', 'Sahara Desert', 'Arabian Desert'],
    answer: 'Sahara Desert',
  },
  {
    id: 'pr-11',
    difficulty: 'pro',
    tag: 'Sport',
    question: 'How many rings are on the official Olympic Games flag?',
    options: ['4', '5', '6', '7'],
    answer: '5',
  },
  {
    id: 'pr-12',
    difficulty: 'pro',
    tag: 'Music',
    question: 'Which country is the birthplace of the Reggae music genre?',
    options: ['Nigeria', 'Jamaica', 'Brazil', 'United States'],
    answer: 'Jamaica',
  },
  {
    id: 'pr-13',
    difficulty: 'pro',
    tag: 'Kenya',
    question: 'In which year did Kenya gain independence?',
    options: ['1957', '1960', '1963', '1968'],
    answer: '1963',
  },
  {
    id: 'pr-14',
    difficulty: 'pro',
    tag: 'Science',
    question: 'What is the chemical symbol for Iron?',
    options: ['Ir', 'In', 'Fe', 'Fr'],
    answer: 'Fe',
  },
  {
    id: 'pr-15',
    difficulty: 'pro',
    tag: 'Culture',
    question: 'Which city is famous for the Eiffel Tower?',
    options: ['London', 'Rome', 'Paris', 'Berlin'],
    answer: 'Paris',
  },
  {
    id: 'pr-16',
    difficulty: 'pro',
    tag: 'Space',
    question: 'Which is the largest planet in our solar system?',
    options: ['Saturn', 'Neptune', 'Jupiter', 'Earth'],
    answer: 'Jupiter',
  },
  {
    id: 'pr-17',
    difficulty: 'pro',
    tag: 'Sport',
    question: 'Which sport uses a shuttlecock instead of a ball?',
    options: ['Table Tennis', 'Badminton', 'Squash', 'Golf'],
    answer: 'Badminton',
  },
  {
    id: 'pr-18',
    difficulty: 'pro',
    tag: 'Geography',
    question: 'Lake Victoria is shared by Kenya, Uganda, and which other country?',
    options: ['Rwanda', 'Tanzania', 'Burundi', 'Ethiopia'],
    answer: 'Tanzania',
  },
  {
    id: 'pr-19',
    difficulty: 'pro',
    tag: 'Food',
    question: 'Sushi originally comes from which country?',
    options: ['China', 'Thailand', 'Japan', 'South Korea'],
    answer: 'Japan',
  },
  {
    id: 'pr-20',
    difficulty: 'pro',
    tag: 'Tech',
    question: 'Which social platform is known for its short vertical videos and "For You" feed?',
    options: ['LinkedIn', 'TikTok', 'Reddit', 'Pinterest'],
    answer: 'TikTok',
  },
  {
    id: 'pr-21',
    difficulty: 'pro',
    tag: 'Nature',
    question: 'Which mammal is the largest living animal on Earth?',
    options: ['African Elephant', 'Blue Whale', 'Orca', 'Great White Shark'],
    answer: 'Blue Whale',
  },
  {
    id: 'pr-22',
    difficulty: 'pro',
    tag: 'Math',
    question: 'What is 15% of 200?',
    options: ['20', '25', '30', '35'],
    answer: '30',
  },

  // ===================== LEGEND (Tougher, well-rounded skill) =====================
  {
    id: 'lg-01',
    difficulty: 'legend',
    tag: 'Africa',
    question: 'Which African country has three official capital cities?',
    options: ['Nigeria', 'South Africa', 'Morocco', 'Egypt'],
    answer: 'South Africa',
  },
  {
    id: 'lg-02',
    difficulty: 'legend',
    tag: 'Science',
    question: 'Which element has atomic number 6 and forms the basis of all known life?',
    options: ['Oxygen', 'Nitrogen', 'Carbon', 'Hydrogen'],
    answer: 'Carbon',
  },
  {
    id: 'lg-03',
    difficulty: 'legend',
    tag: 'History',
    question: 'In which year did the Berlin Wall fall?',
    options: ['1985', '1987', '1989', '1991'],
    answer: '1989',
  },
  {
    id: 'lg-04',
    difficulty: 'legend',
    tag: 'Sport',
    question: 'Which Kenyan runner broke the women’s 1,500m world record multiple times and won 3 Olympic golds?',
    options: ['Vivian Cheruiyot', 'Faith Kipyegon', 'Beatrice Chebet', 'Hellen Obiri'],
    answer: 'Faith Kipyegon',
  },
  {
    id: 'lg-05',
    difficulty: 'legend',
    tag: 'Geography',
    question: 'What is the capital city of Australia?',
    options: ['Sydney', 'Melbourne', 'Canberra', 'Perth'],
    answer: 'Canberra',
  },
  {
    id: 'lg-06',
    difficulty: 'legend',
    tag: 'Tech',
    question: 'Who is credited with inventing the World Wide Web in 1989?',
    options: ['Bill Gates', 'Tim Berners-Lee', 'Steve Jobs', 'Vint Cerf'],
    answer: 'Tim Berners-Lee',
  },
  {
    id: 'lg-07',
    difficulty: 'legend',
    tag: 'Africa',
    question: 'Which country is known as the "Land of a Thousand Hills"?',
    options: ['Burundi', 'Rwanda', 'Uganda', 'Malawi'],
    answer: 'Rwanda',
  },
  {
    id: 'lg-08',
    difficulty: 'legend',
    tag: 'Space',
    question: 'Which planet has the hottest surface temperature in our solar system?',
    options: ['Mercury', 'Venus', 'Mars', 'Jupiter'],
    answer: 'Venus',
  },
  {
    id: 'lg-09',
    difficulty: 'legend',
    tag: 'Music',
    question: 'Which legendary Afrobeat pioneer founded the band Africa ’70?',
    options: ['King Sunny Adé', 'Fela Kuti', 'Youssou N’Dour', 'Hugh Masekela'],
    answer: 'Fela Kuti',
  },
  {
    id: 'lg-10',
    difficulty: 'legend',
    tag: 'Science',
    question: 'What part of a plant cell performs photosynthesis?',
    options: ['Mitochondria', 'Chloroplast', 'Nucleus', 'Ribosome'],
    answer: 'Chloroplast',
  },
  {
    id: 'lg-11',
    difficulty: 'legend',
    tag: 'Geography',
    question: 'Which mountain range separates Europe from Asia?',
    options: ['Alps', 'Andes', 'Ural Mountains', 'Pyrenees'],
    answer: 'Ural Mountains',
  },
  {
    id: 'lg-12',
    difficulty: 'legend',
    tag: 'Sport',
    question: 'Which African club has won the most CAF Champions League titles?',
    options: ['TP Mazembe', 'Al Ahly', 'Espérance de Tunis', 'Zamalek'],
    answer: 'Al Ahly',
  },
  {
    id: 'lg-13',
    difficulty: 'legend',
    tag: 'Kenya',
    question: 'Who was the first African woman to win the Nobel Peace Prize?',
    options: ['Ellen Johnson Sirleaf', 'Wangari Maathai', 'Chimamanda Adichie', 'Ngozi Okonjo-Iweala'],
    answer: 'Wangari Maathai',
  },
  {
    id: 'lg-14',
    difficulty: 'legend',
    tag: 'Economy',
    question: 'Which currency is used in Japan?',
    options: ['Won', 'Yuan', 'Yen', 'Ringgit'],
    answer: 'Yen',
  },
  {
    id: 'lg-15',
    difficulty: 'legend',
    tag: 'History',
    question: 'Which empire built the ancient city of Petra in present-day Jordan?',
    options: ['Roman Empire', 'Nabataeans', 'Persians', 'Phoenicians'],
    answer: 'Nabataeans',
  },
  {
    id: 'lg-16',
    difficulty: 'legend',
    tag: 'Science',
    question: 'What is the SI unit of electrical resistance?',
    options: ['Volt', 'Ampere', 'Watt', 'Ohm'],
    answer: 'Ohm',
  },
  {
    id: 'lg-17',
    difficulty: 'legend',
    tag: 'Cinema',
    question: 'Which movie won the first-ever Best Picture Oscar for a non-English language film?',
    options: ['Roma', 'Parasite', 'Crouching Tiger', 'Amour'],
    answer: 'Parasite',
  },
  {
    id: 'lg-18',
    difficulty: 'legend',
    tag: 'Geography',
    question: 'Which South American country has La Paz as its seat of government?',
    options: ['Peru', 'Chile', 'Bolivia', 'Ecuador'],
    answer: 'Bolivia',
  },
  {
    id: 'lg-19',
    difficulty: 'legend',
    tag: 'Biology',
    question: 'Which human blood type is known as the universal recipient?',
    options: ['O-', 'O+', 'AB+', 'A-'],
    answer: 'AB+',
  },
  {
    id: 'lg-20',
    difficulty: 'legend',
    tag: 'Sport',
    question: 'In athletics, how high is a men’s standard basketball hoop from the floor?',
    options: ['8 feet', '9 feet', '10 feet', '11 feet'],
    answer: '10 feet',
  },

  // ===================== TOP STAR (Fast, high-skill showdown) =====================
  {
    id: 'ts-01',
    difficulty: 'top-star',
    tag: 'Africa',
    question: 'Which African country was never formally colonized by a European power (aside from a brief Italian occupation)?',
    options: ['Kenya', 'Ethiopia', 'Ghana', 'Senegal'],
    answer: 'Ethiopia',
  },
  {
    id: 'ts-02',
    difficulty: 'top-star',
    tag: 'Science',
    question: 'Which noble gas gives reddish-orange glow in classic electric signs?',
    options: ['Argon', 'Neon', 'Xenon', 'Krypton'],
    answer: 'Neon',
  },
  {
    id: 'ts-03',
    difficulty: 'top-star',
    tag: 'Geography',
    question: 'Which sea is actually the world’s largest inland body of water by area?',
    options: ['Black Sea', 'Caspian Sea', 'Aral Sea', 'Red Sea'],
    answer: 'Caspian Sea',
  },
  {
    id: 'ts-04',
    difficulty: 'top-star',
    tag: 'History',
    question: 'Who was the famed 14th-century Mali Empire ruler known for his legendary wealth on his Hajj?',
    options: ['Sundiata Keita', 'Mansa Musa', 'Askia Muhammad', 'Shaka Zulu'],
    answer: 'Mansa Musa',
  },
  {
    id: 'ts-05',
    difficulty: 'top-star',
    tag: 'Tech',
    question: 'In computer science, what is the base of the hexadecimal number system?',
    options: ['Base 2', 'Base 8', 'Base 10', 'Base 16'],
    answer: 'Base 16',
  },
  {
    id: 'ts-06',
    difficulty: 'top-star',
    tag: 'Sport',
    question: 'Which country won the UEFA Euro 2004 championship in one of football’s biggest upsets?',
    options: ['Portugal', 'Greece', 'Denmark', 'Czech Republic'],
    answer: 'Greece',
  },
  {
    id: 'ts-07',
    difficulty: 'top-star',
    tag: 'Astronomy',
    question: 'What is the nearest major spiral galaxy to our Milky Way?',
    options: ['Whirlpool Galaxy', 'Andromeda Galaxy', 'Sombrero Galaxy', 'Triangulum Galaxy'],
    answer: 'Andromeda Galaxy',
  },
  {
    id: 'ts-08',
    difficulty: 'top-star',
    tag: 'Geography',
    question: 'What is the capital city of Kazakhstan?',
    options: ['Almaty', 'Astana', 'Tashkent', 'Bishkek'],
    answer: 'Astana',
  },
  {
    id: 'ts-09',
    difficulty: 'top-star',
    tag: 'Science',
    question: 'Which metal is liquid at standard room temperature?',
    options: ['Gallium', 'Mercury', 'Cesium', 'Lead'],
    answer: 'Mercury',
  },
  {
    id: 'ts-10',
    difficulty: 'top-star',
    tag: 'Literature',
    question: 'Who wrote the classic African novel "Things Fall Apart"?',
    options: ['Wole Soyinka', 'Chinua Achebe', 'Ngũgĩ wa Thiong’o', 'Ben Okri'],
    answer: 'Chinua Achebe',
  },
  {
    id: 'ts-11',
    difficulty: 'top-star',
    tag: 'Physics',
    question: 'Approximately how fast does light travel in a vacuum?',
    options: ['30,000 km/s', '150,000 km/s', '300,000 km/s', '1,000,000 km/s'],
    answer: '300,000 km/s',
  },
  {
    id: 'ts-12',
    difficulty: 'top-star',
    tag: 'Kenya',
    question: 'Which Kenyan author wrote "Petals of Blood" and "Weep Not, Child"?',
    options: ['Binyavanga Wainaina', 'Ngũgĩ wa Thiong’o', 'Meja Mwangi', 'Grace Ogot'],
    answer: 'Ngũgĩ wa Thiong’o',
  },
  {
    id: 'ts-13',
    difficulty: 'top-star',
    tag: 'Sport',
    question: 'Which Formula 1 driver holds the joint record of 7 World Drivers’ Championships with Michael Schumacher?',
    options: ['Ayrton Senna', 'Lewis Hamilton', 'Sebastian Vettel', 'Max Verstappen'],
    answer: 'Lewis Hamilton',
  },
  {
    id: 'ts-14',
    difficulty: 'top-star',
    tag: 'Geography',
    question: 'Through which European capital does the Danube River NOT flow?',
    options: ['Vienna', 'Budapest', 'Belgrade', 'Prague'],
    answer: 'Prague',
  },
  {
    id: 'ts-15',
    difficulty: 'top-star',
    tag: 'Biology',
    question: 'Which molecule carries genetic instructions in almost all living organisms?',
    options: ['ATP', 'DNA', 'Lipid', 'Hemoglobin'],
    answer: 'DNA',
  },
  {
    id: 'ts-16',
    difficulty: 'top-star',
    tag: 'History',
    question: 'Which ancient library in Egypt was famous as the greatest center of learning?',
    options: ['Library of Ashurbanipal', 'Library of Alexandria', 'Library of Pergamum', 'Library of Celsus'],
    answer: 'Library of Alexandria',
  },
  {
    id: 'ts-17',
    difficulty: 'top-star',
    tag: 'Economy',
    question: 'Which country is the largest producer of coffee in the world?',
    options: ['Colombia', 'Ethiopia', 'Vietnam', 'Brazil'],
    answer: 'Brazil',
  },
  {
    id: 'ts-18',
    difficulty: 'top-star',
    tag: 'Math',
    question: 'What is the value of 2 raised to the power of 8 (2⁸)?',
    options: ['128', '192', '256', '512'],
    answer: '256',
  },
  {
    id: 'ts-19',
    difficulty: 'top-star',
    tag: 'Africa',
    question: 'Which African country has both French and English as official languages?',
    options: ['Cameroon', 'Senegal', 'Angola', 'Tunisia'],
    answer: 'Cameroon',
  },
  {
    id: 'ts-20',
    difficulty: 'top-star',
    tag: 'Space',
    question: 'Which moon of Saturn is larger than the planet Mercury and has a thick atmosphere?',
    options: ['Europa', 'Enceladus', 'Titan', 'Ganymede'],
    answer: 'Titan',
  },

  // ===================== ELITE (Championship mastery, crisp & fair) =====================
  {
    id: 'el-01',
    difficulty: 'elite',
    tag: 'Science',
    question: 'Which chemical element has the symbol "W"?',
    options: ['Silver', 'Tungsten', 'Tin', 'Vanadium'],
    answer: 'Tungsten',
  },
  {
    id: 'el-02',
    difficulty: 'elite',
    tag: 'Geography',
    question: 'What is the deepest known point in Earth’s oceans?',
    options: ['Tonga Trench', 'Challenger Deep', 'Java Trench', 'Puerto Rico Trench'],
    answer: 'Challenger Deep',
  },
  {
    id: 'el-03',
    difficulty: 'elite',
    tag: 'History',
    question: 'In which year was the African Union (AU) officially launched, replacing the OAU?',
    options: ['1999', '2000', '2002', '2004'],
    answer: '2002',
  },
  {
    id: 'el-04',
    difficulty: 'elite',
    tag: 'Physics',
    question: 'What phenomenon bends light as it passes from air into water?',
    options: ['Diffraction', 'Refraction', 'Polarization', 'Dispersion'],
    answer: 'Refraction',
  },
  {
    id: 'el-05',
    difficulty: 'elite',
    tag: 'Geography',
    question: 'Which landlocked country lies between China and Russia?',
    options: ['Nepal', 'Mongolia', 'Kazakhstan', 'Laos'],
    answer: 'Mongolia',
  },
  {
    id: 'el-06',
    difficulty: 'elite',
    tag: 'Tech',
    question: 'Which cryptographic algorithm relies on the difficulty of factoring large prime numbers?',
    options: ['AES', 'RSA', 'SHA-256', 'MD5'],
    answer: 'RSA',
  },
  {
    id: 'el-07',
    difficulty: 'elite',
    tag: 'Literature',
    question: 'Who was the first African writer to win the Nobel Prize in Literature (1986)?',
    options: ['Chinua Achebe', 'Nadine Gordimer', 'Wole Soyinka', 'Naguib Mahfouz'],
    answer: 'Wole Soyinka',
  },
  {
    id: 'el-08',
    difficulty: 'elite',
    tag: 'Biology',
    question: 'What is the powerhouse organelle responsible for producing most cellular ATP?',
    options: ['Golgi apparatus', 'Mitochondrion', 'Lysosome', 'Endoplasmic reticulum'],
    answer: 'Mitochondrion',
  },
  {
    id: 'el-09',
    difficulty: 'elite',
    tag: 'Geography',
    question: 'What is the capital city of Burkina Faso?',
    options: ['Bamako', 'Niamey', 'Ouagadougou', 'Lomé'],
    answer: 'Ouagadougou',
  },
  {
    id: 'el-10',
    difficulty: 'elite',
    tag: 'Sport',
    question: 'Which nation won the inaugural Africa Cup of Nations (AFCON) in 1957?',
    options: ['Sudan', 'Egypt', 'Ethiopia', 'Ghana'],
    answer: 'Egypt',
  },
  {
    id: 'el-11',
    difficulty: 'elite',
    tag: 'Chemistry',
    question: 'Which gas makes up roughly 78% of Earth’s dry atmosphere?',
    options: ['Oxygen', 'Nitrogen', 'Argon', 'Carbon Dioxide'],
    answer: 'Nitrogen',
  },
  {
    id: 'el-12',
    difficulty: 'elite',
    tag: 'Astronomy',
    question: 'What is the approximate age of the Universe according to modern cosmology?',
    options: ['4.5 billion years', '9.2 billion years', '13.8 billion years', '21.4 billion years'],
    answer: '13.8 billion years',
  },
  {
    id: 'el-13',
    difficulty: 'elite',
    tag: 'History',
    question: 'The Great Zimbabwe ruins were built by ancestors of which present-day people?',
    options: ['Zulu', 'Shona', 'Maasai', 'Yoruba'],
    answer: 'Shona',
  },
  {
    id: 'el-14',
    difficulty: 'elite',
    tag: 'Math',
    question: 'What is the sum of the first 10 positive integers (1 + 2 + … + 10)?',
    options: ['45', '50', '55', '60'],
    answer: '55',
  },
  {
    id: 'el-15',
    difficulty: 'elite',
    tag: 'Geography',
    question: 'Which river is the deepest measured river in the world?',
    options: ['Amazon River', 'Congo River', 'Yangtze River', 'Mississippi River'],
    answer: 'Congo River',
  },
  {
    id: 'el-16',
    difficulty: 'elite',
    tag: 'Science',
    question: 'Which scientist first formulated the three laws of motion?',
    options: ['Galileo Galilei', 'Isaac Newton', 'Albert Einstein', 'Nikola Tesla'],
    answer: 'Isaac Newton',
  },
  {
    id: 'el-17',
    difficulty: 'elite',
    tag: 'World',
    question: 'Which city serves as the headquarters of the United Nations Environment Programme (UNEP)?',
    options: ['Geneva', 'New York', 'Nairobi', 'Vienna'],
    answer: 'Nairobi',
  },
  {
    id: 'el-18',
    difficulty: 'elite',
    tag: 'Sport',
    question: 'What is the standard length of a modern Olympic marathon?',
    options: ['40.195 km', '41.195 km', '42.195 km', '43.195 km'],
    answer: '42.195 km',
  },
  {
    id: 'el-19',
    difficulty: 'elite',
    tag: 'Tech',
    question: 'What protocol secures web traffic with encryption (the "S" in HTTPS)?',
    options: ['SSH', 'TLS', 'FTP', 'SMTP'],
    answer: 'TLS',
  },
  {
    id: 'el-20',
    difficulty: 'elite',
    tag: 'World',
    question: 'Which strait connects the Mediterranean Sea directly to the Atlantic Ocean?',
    options: ['Bosphorus Strait', 'Strait of Gibraltar', 'Strait of Hormuz', 'Strait of Malacca'],
    answer: 'Strait of Gibraltar',
  },
];

/**
 * Returns a balanced trivia pool prioritized by the chosen tournament difficulty.
 * Lower tiers strictly avoid obscure ultra-hard questions.
 */
export function getTieredTriviaForDifficulty(difficulty: TournamentDifficulty): TieredTriviaQuestion[] {
  const tierMap: Record<TournamentDifficulty, TournamentDifficulty[]> = {
    amateur: ['amateur'],
    pro: ['pro', 'amateur'],
    legend: ['legend', 'pro'],
    'top-star': ['top-star', 'legend'],
    elite: ['elite', 'top-star'],
  };
  const allowed = tierMap[difficulty];
  const primary = TIERED_TOURNAMENT_TRIVIA.filter((q) => q.difficulty === allowed[0]);
  const secondary = allowed[1]
    ? TIERED_TOURNAMENT_TRIVIA.filter((q) => q.difficulty === allowed[1])
    : [];
  return [...primary, ...secondary];
}
