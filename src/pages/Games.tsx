import {
  ArrowRight,
  Brain,
  Camera,
  Disc3,
  Eye,
  Flame,
  Gamepad2,
  Languages,
  Search,
  Send,
  Smile,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import gamesArenaHero from '../assets/images/games_arena_hero_1798373294859.jpg';
import { SendToFriendSheet } from '../components/SendToFriendSheet';
import { useXP } from '../hooks/useXP';
import { ArcadeHubExtras } from '../components/games/ArcadeHubExtras';
import { buildAppShareUrl } from '../lib/cache';

type GameFilter =
  | 'all'
  | 'duel'
  | 'quiz'
  | 'party'
  | 'kenya'
  | 'sports_speed'
  | 'creative';

interface GameCardDef {
  id: string;
  route: string;
  title: string;
  description: string;
  category: string;
  filterTags: GameFilter[];
  accent: string;
  icon: typeof Gamepad2;
  featured?: boolean;
  isLiveDuel?: boolean;
  aiLabel?: string;
}

const FILTER_TABS: Array<{ id: GameFilter; label: string }> = [
  { id: 'all', label: 'All Games' },
  { id: 'duel', label: '1v1 Live' },
  { id: 'quiz', label: 'Brain & Quiz' },
  { id: 'party', label: 'Party' },
  { id: 'kenya', label: 'Kenya Vibes' },
  { id: 'sports_speed', label: 'Sports & Speed' },
  { id: 'creative', label: 'Creative' },
];

const GAMES: GameCardDef[] = [
  {
    id: 'super-tournament',
    route: '/games/super-tournament',
    title: 'Super Tournament',
    description: 'Live knockout cups, bracket trees, 5 difficulty tiers, and Gem prize pools.',
    category: 'Live Cup',
    filterTags: ['duel', 'quiz'],
    accent: 'from-[#F59E0B] via-[#EC4899] to-[#7C3AED]',
    icon: Trophy,
    featured: true,
    aiLabel: 'AI Fresh Quizzes & Forecast',
  },
  {
    id: 'imposter-duel',
    route: '/games/imposter-duel',
    title: 'Imposter Word Duel',
    description: '1v1 live spy bluff game — drop clues, spot lies, and win on speed.',
    category: '1v1 Live',
    filterTags: ['duel', 'party', 'kenya'],
    accent: 'from-rose-500 to-violet-600',
    icon: Eye,
    isLiveDuel: true,
    aiLabel: 'AI Clue Helper',
  },
  {
    id: 'song-clip-duel',
    route: '/games/song-clip-duel',
    title: 'Song Clip Duel',
    description: '1v1 live music race — hear Kenyan & global hits, buzz in first.',
    category: '1v1 Audio',
    filterTags: ['duel', 'kenya', 'sports_speed'],
    accent: 'from-emerald-500 to-cyan-600',
    icon: Disc3,
    isLiveDuel: true,
    aiLabel: 'AI Vibe Hints',
  },
  {
    id: 'caption-this',
    route: '/games/caption-this',
    title: 'Caption This',
    description: 'Drop your funniest Kenyan meme caption and win community votes.',
    category: 'Creative',
    filterTags: ['creative', 'kenya'],
    accent: 'from-[#EC4899] to-[#F43F5E]',
    icon: Camera,
    aiLabel: 'AI Punchlines',
  },
  {
    id: 'guess-arena',
    route: '/games/guess-arena',
    title: 'Guess Arena',
    description: 'Real-time multiplayer guessing showdown with live rounds.',
    category: 'Multiplayer',
    filterTags: ['duel', 'quiz'],
    accent: 'from-[#7C3AED] to-[#6366F1]',
    icon: Swords,
  },
  {
    id: 'guess-footballer',
    route: '/games/guess-footballer',
    title: 'Guess Footballer',
    description: 'Spot football legends from clues and climb the match leaderboard.',
    category: 'Sports',
    filterTags: ['sports_speed', 'quiz'],
    accent: 'from-emerald-500 to-teal-600',
    icon: Flame,
    aiLabel: 'AI Scout Clue',
  },
  {
    id: 'sheng-quiz',
    route: '/games/sheng-quiz',
    title: 'Sheng Quiz',
    description: 'Prove you know Nairobi slang faster than everyone else.',
    category: 'Kenya Vibes',
    filterTags: ['kenya', 'quiz'],
    accent: 'from-amber-500 to-orange-600',
    icon: Languages,
    aiLabel: 'AI Fresh Rounds',
  },
  {
    id: 'trivia-master',
    route: '/games/trivia-master',
    title: 'Trivia Master',
    description: '5 levels of rapid-fire pop culture, history, science & Kenya trivia.',
    category: 'Brain',
    filterTags: ['quiz', 'kenya'],
    accent: 'from-sky-500 to-blue-600',
    icon: Brain,
    aiLabel: 'AI Zero-Repeat',
  },
  {
    id: 'tap-battle',
    route: '/games/tap-battle',
    title: 'Tap Battle',
    description: 'Pure speed reflex duel — out-tap the clock for bragging rights.',
    category: 'Speed',
    filterTags: ['sports_speed'],
    accent: 'from-rose-500 to-pink-600',
    icon: Zap,
  },
  {
    id: 'emoji-guess',
    route: '/games/emoji-guess',
    title: 'Emoji Guess',
    description: 'Decode movies, phrases, and hits from emoji combinations.',
    category: 'Puzzle',
    filterTags: ['quiz', 'creative'],
    accent: 'from-violet-500 to-fuchsia-600',
    icon: Smile,
    aiLabel: 'AI Fresh & Hints',
  },
  {
    id: 'truth-or-dare',
    route: '/games/truth-or-dare',
    title: 'Truth or Dare',
    description: 'Spicy squad prompts built for hangouts, calls, and group chats.',
    category: 'Party',
    filterTags: ['party'],
    accent: 'from-[#EC4899] to-[#7C3AED]',
    icon: Sparkles,
    aiLabel: 'AI Fresh Cards',
  },
  {
    id: 'would-you-rather',
    route: '/games/would-you-rather',
    title: 'Would You Rather',
    description: 'Wild choices that spark instant debates with friends.',
    category: 'Party',
    filterTags: ['party'],
    accent: 'from-cyan-500 to-sky-600',
    icon: Users,
    aiLabel: 'AI Fresh Dilemmas',
  },
  {
    id: 'never-have-i-ever',
    route: '/games/never-have-i-ever',
    title: 'Never Have I Ever',
    description: 'Classic icebreaker game for new friends and late-night chats.',
    category: 'Party',
    filterTags: ['party'],
    accent: 'from-fuchsia-500 to-purple-600',
    icon: Gamepad2,
    aiLabel: 'AI Fresh Cards',
  },
];

export function Games() {
  const navigate = useNavigate();
  const { xp, levelInfo, streak } = useXP();

  const [activeFilter, setActiveFilter] = useState<GameFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [invitePickerOpen, setInvitePickerOpen] = useState(false);
  const [inviteGame, setInviteGame] = useState<GameCardDef | null>(null);

  const featured = GAMES[0];
  const liveDuels = useMemo(() => GAMES.filter((g) => g.isLiveDuel), []);
  const FeaturedIcon = featured.icon;

  const isDefaultView = activeFilter === 'all' && !searchQuery.trim();

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GAMES.filter((game) => {
      if (isDefaultView && (game.featured || game.isLiveDuel)) return false;
      if (activeFilter !== 'all' && !game.filterTags.includes(activeFilter)) {
        return false;
      }
      if (q) {
        const hay = `${game.title} ${game.description} ${game.category} ${game.aiLabel ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeFilter, isDefaultView, searchQuery]);

  const inviteGames = useMemo(
    () =>
      GAMES.filter((g) =>
        ['imposter-duel', 'song-clip-duel', 'super-tournament', 'trivia-master', 'sheng-quiz', 'guess-footballer'].includes(
          g.id
        )
      ),
    []
  );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-6">
      {/* Compact Progression & Quick Challenge Bar */}
      <section className="surface-hd flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-3xl p-4 sm:p-5">
        <div className="min-w-0 space-y-0.5">
          <p className="font-display text-sm sm:text-base font-bold text-[#0D0D14] dark:text-[#F6F6FB] truncate">
            Lv {levelInfo.level} · {levelInfo.name} {levelInfo.emoji}
          </p>
          <p className="text-xs text-[#6C6C84] dark:text-[#9C9CB8] tabular-nums">
            {xp.toLocaleString()} XP · {streak}d streak · {GAMES.length} games ready
          </p>
        </div>

        <button
          type="button"
          onClick={() => setInvitePickerOpen(true)}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-5 text-xs font-bold text-white shadow-brand-glow active:scale-[0.98] transition-transform cursor-pointer"
        >
          <Send size={14} />
          <span>Challenge a Friend</span>
        </button>
      </section>

      {/* Daily Challenge & Global Arcade Leaderboard */}
      {isDefaultView && <ArcadeHubExtras />}

      {/* Search & Category Filters */}
      <div className="space-y-3">
        <div className="surface-hd flex items-center rounded-2xl px-3.5 focus-within:border-[#EC4899]">
          <Search size={16} className="shrink-0 text-[#6C6C84]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search games, duels, or quizzes..."
            className="min-h-[44px] w-full bg-transparent px-2.5 text-sm text-[#0D0D14] dark:text-[#F6F6FB] placeholder:text-[#6C6C84] dark:placeholder:text-[#8484A0] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#76768C] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Game categories"
          className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:px-0"
        >
          {FILTER_TABS.map((tab) => {
            const active = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveFilter(tab.id)}
                className={`min-h-[40px] shrink-0 rounded-full px-4 text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'bg-brand-gradient text-white shadow-brand-glow'
                    : 'border border-black/10 dark:border-white/10 bg-white dark:bg-[#15151F] text-[#525266] dark:text-[#B4B4C7] hover:border-[#EC4899]/45'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Featured Live Cup + 1v1 Live Duels Spotlight (Default View) */}
      {isDefaultView && (
        <>
          <button
            type="button"
            onClick={() => navigate(featured.route)}
            className="group relative flex min-h-[210px] sm:min-h-[240px] w-full items-end overflow-hidden rounded-3xl border border-white/12 bg-[#090912] p-5 sm:p-7 text-left text-white shadow-[0_24px_60px_-20px_rgba(124,58,237,0.5)] cursor-pointer"
          >
            <img
              src={gamesArenaHero}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.03]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#07070E]/92 via-[#07070E]/68 to-[#07070E]/20"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#07070E]/82 via-transparent to-transparent"
            />
            <div className="relative z-10 flex w-full items-end justify-between gap-4">
              <div className="space-y-2 max-w-lg">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300/95">
                  <FeaturedIcon size={14} />
                  <span>{featured.category} · {featured.aiLabel}</span>
                </p>
                <h2 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white drop-shadow-sm">
                  {featured.title}
                </h2>
                <p className="text-xs sm:text-sm text-white/85 leading-relaxed max-w-md">
                  {featured.description}
                </p>
              </div>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/12 backdrop-blur-xl transition-transform duration-200 group-hover:translate-x-0.5">
                <ArrowRight size={22} />
              </span>
            </div>
          </button>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-extrabold text-[#111118] dark:text-white">
                Play 1v1 Live with a Friend
              </h3>
              <span className="text-xs font-medium text-[#76768C] dark:text-[#9898B0]">
                Points &amp; speed decide
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {liveDuels.map((duel) => {
                const Icon = duel.icon;
                return (
                  <button
                    key={duel.id}
                    type="button"
                    onClick={() => navigate(duel.route)}
                    className={`group flex flex-col justify-between gap-4 rounded-3xl bg-gradient-to-br ${duel.accent} p-5 text-left text-white shadow-md hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm">
                        <Icon size={21} />
                      </span>
                      <span className="text-[11px] font-bold text-white/90">
                        {duel.category}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <h4 className="font-display text-lg font-extrabold">{duel.title}</h4>
                      <p className="text-xs text-white/90 leading-relaxed">{duel.description}</p>
                    </div>
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-white/85">{duel.aiLabel}</span>
                      <span className="inline-flex items-center gap-1">
                        <span>Start duel</span>
                        <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* Responsive Game Library Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-extrabold text-[#111118] dark:text-white">
            {isDefaultView
              ? 'More Games & Party Classics'
              : FILTER_TABS.find((t) => t.id === activeFilter)?.label ?? 'Games'}
          </h3>
          <span className="text-xs font-medium text-[#76768C] dark:text-[#9898B0] tabular-nums">
            {filteredGames.length} {filteredGames.length === 1 ? 'game' : 'games'}
          </span>
        </div>

        {filteredGames.length === 0 ? (
          <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-8 text-center space-y-3">
            <p className="font-display text-base font-bold text-[#111118] dark:text-white">
              No games match that search
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveFilter('all');
              }}
              className="inline-flex min-h-[42px] items-center justify-center rounded-full border border-black/12 dark:border-white/15 px-5 text-xs font-bold text-[#111118] dark:text-white hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
            >
              Show all games
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredGames.map((game) => {
              const Icon = game.icon;
              return (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => navigate(game.route)}
                  className="group surface-hd surface-hd-interactive flex flex-col items-start gap-3 rounded-3xl p-4 sm:p-5 text-left cursor-pointer"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${game.accent} text-white shadow-sm group-hover:scale-105 transition-transform`}
                    >
                      <Icon size={20} />
                    </span>
                    <span className="text-[11px] font-bold text-[#76768C] dark:text-[#9898B0]">
                      {game.category}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h4 className="font-display text-base font-bold text-[#111118] dark:text-white">
                      {game.title}
                    </h4>
                    <p className="text-xs leading-relaxed text-[#76768C] dark:text-[#9898B0]">
                      {game.description}
                    </p>
                  </div>

                  <div className="mt-auto flex w-full items-center justify-between gap-2 pt-1">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#EC4899]">
                      <span>Play now</span>
                      <ArrowRight
                        size={13}
                        className="transition-transform group-hover:translate-x-0.5"
                      />
                    </span>
                    {game.aiLabel && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#7C3AED] dark:text-[#C4B5FD]">
                        <Sparkles size={11} />
                        <span className="truncate max-w-[118px]">{game.aiLabel}</span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Pick a Game to Challenge a Friend in DM */}
      <AnimatePresence>
        {invitePickerOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Challenge a friend to a game"
            onClick={() => setInvitePickerOpen(false)}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/65 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[440px] max-h-[80dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] p-5 pb-safe sm:pb-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-[#111118] dark:text-white">
                    Challenge a Friend
                  </h3>
                  <p className="text-xs text-[#76768C] dark:text-[#9898B0]">
                    Drops a playable challenge card right into your DM chat
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInvitePickerOpen(false)}
                  aria-label="Close challenge picker"
                  className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {inviteGames.map((g) => {
                  const Icon = g.icon;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setInvitePickerOpen(false);
                        setInviteGame(g);
                      }}
                      className="flex min-h-[54px] items-center gap-3 rounded-2xl border border-black/8 dark:border-white/10 bg-[#F6F6FA] dark:bg-[#0B0B12] px-3.5 py-2.5 text-left hover:border-[#EC4899]/50 cursor-pointer"
                    >
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${g.accent} text-white`}
                      >
                        <Icon size={18} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-[#111118] dark:text-white">
                          {g.title}
                        </p>
                        <p className="truncate text-xs text-[#76768C] dark:text-[#9898B0]">
                          {g.category} · {g.aiLabel ?? 'Quick match'}
                        </p>
                      </div>
                      <Send size={15} className="shrink-0 text-[#EC4899]" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {inviteGame && (
          <SendToFriendSheet
            title={`Challenge to ${inviteGame.title}`}
            messageText={`⚔️ Challenge! Beat me in ${inviteGame.title} on Theophilux Connect!\n${buildAppShareUrl(inviteGame.route)}`}
            onClose={() => setInviteGame(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
