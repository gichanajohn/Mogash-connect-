import {
  ArrowRight,
  Clapperboard,
  Moon,
  Plus,
  Radio,
  Search,
  Sparkles,
  Sun,
  Wifi,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useIsAdultUser } from '../hooks/useDating';
import { useIsAdmin } from '../hooks/useIsAdmin';
import { useTheme } from '../hooks/useTheme';
import { useToast } from '../hooks/useToast';
import { getDataSaverEnabled, setDataSaverEnabled } from '../lib/config';
import { FEATURE_LIST } from '../lib/featureList';

interface CommandEntry {
  id: string;
  label: string;
  subtitle: string;
  group: 'Quick Actions' | 'Pages & Features' | 'Search';
  keywords?: string;
  emoji?: string;
  icon?: 'post' | 'live' | 'studio' | 'theme' | 'data' | 'search' | 'reels';
  run: () => void;
}

export function CommandPalette() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { ready: adultReady, isAdult } = useIsAdultUser();
  const { isAdmin } = useIsAdmin();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { showToast } = useToast();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!user) {
      setOpen(false);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        setOpen(false);
      }
    };

    const onOpenCustom = () => setOpen(true);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('tc:open-command', onOpenCustom);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('tc:open-command', onOpenCustom);
    };
  }, [open, user]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, [open]);

  const allEntries = useMemo<CommandEntry[]>(() => {
    const closeAnd = (fn: () => void) => () => {
      setOpen(false);
      fn();
    };

    const dataSaverOn = getDataSaverEnabled();

    const quick: CommandEntry[] = [
      {
        id: 'act-post',
        label: 'Create new post',
        subtitle: 'Share a photo, carousel, or reel',
        group: 'Quick Actions',
        keywords: 'upload photo video share add create',
        icon: 'post',
        run: closeAnd(() => navigate('/add')),
      },
      {
        id: 'act-live',
        label: 'Go Live now',
        subtitle: 'Broadcast with guest boxes & gifts',
        group: 'Quick Actions',
        keywords: 'stream live broadcast camera',
        icon: 'live',
        run: closeAnd(() => navigate('/live/go')),
      },
      {
        id: 'act-studio',
        label: 'Open Video Studio',
        subtitle: 'Edit clips, SFX, trim & remix',
        group: 'Quick Actions',
        keywords: 'edit video capcut studio timeline',
        icon: 'studio',
        run: closeAnd(() => navigate('/studio')),
      },
      {
        id: 'act-reels',
        label: 'Watch Reels',
        subtitle: 'Short Kenyan clips & sounds',
        group: 'Quick Actions',
        keywords: 'reels videos watch shorts',
        icon: 'reels',
        run: closeAnd(() => navigate('/reels')),
      },
      {
        id: 'act-theme',
        label: resolvedTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        subtitle: 'Change app appearance instantly',
        group: 'Quick Actions',
        keywords: 'theme dark light appearance mode color',
        icon: 'theme',
        run: closeAnd(() => {
          toggleTheme();
          showToast(
            resolvedTheme === 'dark' ? 'Switched to Light Mode' : 'Switched to Dark Mode',
            'info'
          );
        }),
      },
      {
        id: 'act-data-saver',
        label: dataSaverOn ? 'Turn off Data Saver' : 'Turn on Data Saver',
        subtitle: 'Save Safaricom/Airtel mobile bundles',
        group: 'Quick Actions',
        keywords: 'bundle safaricom airtel data saver bandwidth',
        icon: 'data',
        run: closeAnd(() => {
          setDataSaverEnabled(!dataSaverOn);
          showToast(
            !dataSaverOn ? 'Data Saver turned on' : 'Data Saver turned off',
            'info'
          );
        }),
      },
    ];

    const pages: CommandEntry[] = FEATURE_LIST.filter((tile) => {
      if (!tile.exists || !tile.route) return false;
      if (tile.adultOnly && !(adultReady && isAdult)) return false;
      if (tile.adminOnly && !isAdmin) return false;
      return true;
    }).map((tile) => ({
      id: `page-${tile.id}`,
      label: tile.label,
      subtitle: tile.group,
      group: 'Pages & Features',
      emoji: tile.emoji,
      keywords: `${tile.group} ${tile.keywords?.join(' ') ?? ''}`,
      run: closeAnd(() => navigate(tile.route!)),
    }));

    return [...quick, ...pages];
  }, [adultReady, isAdmin, isAdult, navigate, resolvedTheme, showToast, toggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = !q
      ? allEntries
      : allEntries.filter(
          (entry) =>
            entry.label.toLowerCase().includes(q) ||
            entry.subtitle.toLowerCase().includes(q) ||
            (entry.keywords?.toLowerCase().includes(q) ?? false)
        );

    if (q) {
      return [
        {
          id: 'live-search',
          label: `Search "${query.trim()}" on Explore`,
          subtitle: 'Find people, posts & hashtags',
          group: 'Search',
          icon: 'search',
          run: () => {
            setOpen(false);
            navigate(`/explore?q=${encodeURIComponent(query.trim())}`);
          },
        } satisfies CommandEntry,
        ...list,
      ];
    }

    return list.slice(0, 14);
  }, [allEntries, navigate, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length));
    } else if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      filtered[activeIndex].run();
    }
  };

  if (!user) return null;

  const renderIcon = (entry: CommandEntry) => {
    if (entry.emoji) {
      return (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/5 dark:bg-white/8 text-base">
          {entry.emoji}
        </span>
      );
    }
    const base = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl';
    switch (entry.icon) {
      case 'post':
        return (
          <span className={`${base} bg-[#EC4899]/15 text-[#EC4899]`}>
            <Plus size={18} strokeWidth={2.5} />
          </span>
        );
      case 'live':
        return (
          <span className={`${base} bg-rose-500/15 text-rose-500`}>
            <Radio size={17} />
          </span>
        );
      case 'studio':
        return (
          <span className={`${base} bg-[#7C3AED]/15 text-[#7C3AED] dark:text-violet-300`}>
            <Sparkles size={17} />
          </span>
        );
      case 'reels':
        return (
          <span className={`${base} bg-amber-500/15 text-amber-600 dark:text-amber-300`}>
            <Clapperboard size={17} />
          </span>
        );
      case 'theme':
        return (
          <span className={`${base} bg-sky-500/15 text-sky-600 dark:text-sky-300`}>
            {resolvedTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </span>
        );
      case 'data':
        return (
          <span className={`${base} bg-emerald-500/15 text-emerald-600 dark:text-emerald-300`}>
            <Wifi size={17} />
          </span>
        );
      default:
        return (
          <span className={`${base} bg-brand-gradient text-white`}>
            <Search size={16} />
          </span>
        );
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Quick command palette"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[80] flex items-start justify-center bg-black/60 backdrop-blur-sm px-4 pt-[12vh]"
        >
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[560px] overflow-hidden rounded-3xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#15151F] shadow-2xl"
          >
            {/* Input Row */}
            <div className="flex items-center gap-3 border-b border-black/8 dark:border-white/10 px-4 py-3.5">
              <Search size={18} className="shrink-0 text-[#76768C] dark:text-[#9898B0]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="Jump to a page, action, person, or #hashtag..."
                className="flex-1 bg-transparent text-sm text-[#111118] dark:text-white placeholder:text-[#76768C] dark:placeholder:text-[#8E8EA8] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close quick search"
                className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-black/6 dark:hover:bg-white/10 text-[#76768C] dark:text-[#9898B0] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Results */}
            <div className="max-h-[58dvh] overflow-y-auto p-2 space-y-0.5">
              {filtered.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#76768C] dark:text-[#9898B0]">
                  No matches found.
                </p>
              ) : (
                filtered.map((entry, idx) => {
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={entry.run}
                      className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#EC4899]/10 dark:bg-white/10'
                          : 'hover:bg-black/4 dark:hover:bg-white/6'
                      }`}
                    >
                      {renderIcon(entry)}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[#111118] dark:text-white">
                          {entry.label}
                        </p>
                        <p className="truncate text-[11px] text-[#76768C] dark:text-[#9898B0]">
                          {entry.subtitle}
                        </p>
                      </div>
                      <ArrowRight
                        size={14}
                        className={`shrink-0 transition-opacity ${
                          active ? 'opacity-100 text-[#EC4899]' : 'opacity-0'
                        }`}
                      />
                    </button>
                  );
                })
              )}
            </div>

            {/* Keyboard hint */}
            <div className="hidden sm:flex items-center justify-between border-t border-black/6 dark:border-white/8 px-4 py-2 text-[11px] text-[#76768C] dark:text-[#8E8EA8]">
              <span>Use ↑ ↓ to navigate · Enter to open</span>
              <span>Esc to close</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
