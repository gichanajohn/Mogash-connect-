import { ArrowLeft, Moon, Sun } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTheme } from '../hooks/useTheme';
import { Logo } from './Logo';

interface AuthSplitShellProps {
  /** Imported local image path shown in the full-height desktop showcase panel (and optional mobile banner) */
  imageSrc: string;
  imageAlt: string;
  /** Optional editorial kicker/headline overlaid on the desktop showcase photograph */
  showcaseKicker?: string;
  showcaseTitle?: string;
  showcaseSubtitle?: string;
  showcaseMeta?: string[];
  /** Show compact photographic banner on mobile/tablet (< lg) */
  showMobileBanner?: boolean;
  /** Navigation controls above the form */
  onBack?: () => void;
  backLabel?: string;
  topRightAction?: ReactNode;
  /** Optional progress bar rendered below the form header */
  headerExtra?: ReactNode;
  /** Main form / content column */
  children: ReactNode;
  /** Hide quiet legal footer links when undesired */
  hideFooter?: boolean;
}

export function AuthSplitShell({
  imageSrc,
  imageAlt,
  showcaseKicker,
  showcaseTitle,
  showcaseSubtitle,
  showcaseMeta,
  showMobileBanner = false,
  onBack,
  backLabel = 'Go back',
  topRightAction,
  headerExtra,
  children,
  hideFooter = false,
}: AuthSplitShellProps) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-dvh w-full bg-[#FAFAFC] dark:bg-[#0B0B12] text-[#111118] dark:text-[#F5F5FA] md:grid md:grid-cols-12 overflow-x-hidden">
      {/* Desktop Full-Bleed Editorial Photo Panel */}
      <aside
        aria-label="Community showcase"
        className="relative hidden md:flex md:col-span-5 lg:col-span-6 xl:col-span-7 flex-col justify-between overflow-hidden bg-[#12101A]"
      >
        {!imgFailed ? (
          <img
            src={imageSrc}
            alt={imageAlt}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-[#2A1740] via-[#171225] to-[#0B0B12]"
          />
        )}

        {/* Measured scrim for WCAG AA+ contrast */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/32 to-black/35"
        />

        {/* Top brand mark */}
        <div className="relative z-10 flex items-center justify-between px-10 pt-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <Logo size="sm" />
          </Link>
        </div>

        {/* Bottom editorial narrative */}
        <div className="relative z-10 max-w-xl px-10 pb-12 space-y-4">
          {showcaseKicker && (
            <p className="text-xs font-semibold tracking-[0.14em] uppercase text-amber-300">
              {showcaseKicker}
            </p>
          )}
          {showcaseTitle && (
            <h2 className="font-display text-[clamp(2rem,3vw,2.85rem)] leading-[1.12] font-extrabold tracking-tight text-balance text-white">
              {showcaseTitle}
            </h2>
          )}
          {showcaseSubtitle && (
            <p className="text-[15px] leading-relaxed text-white/82 max-w-md">
              {showcaseSubtitle}
            </p>
          )}
          {showcaseMeta && showcaseMeta.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 text-xs font-medium text-white/75">
              {showcaseMeta.map((item, idx) => (
                <span key={item} className="inline-flex items-center gap-3">
                  {idx > 0 && <span aria-hidden="true" className="text-white/40">·</span>}
                  <span>{item}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* Right Interactive Form / Welcome Column */}
      <div className="relative flex min-h-dvh flex-col md:col-span-7 lg:col-span-6 xl:col-span-5 md:border-l md:border-black/6 dark:md:border-white/8 bg-[#FAFAFC] dark:bg-[#0B0B12]">
        {/* Very subtle ambient wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed md:absolute inset-x-0 top-0 h-56 overflow-hidden opacity-60 dark:opacity-40"
        >
          <div className="absolute -top-24 -right-16 h-64 w-64 rounded-full bg-[#7C3AED]/16 blur-3xl" />
          <div className="absolute -top-20 left-8 h-52 w-52 rounded-full bg-[#EC4899]/12 blur-3xl" />
        </div>

        {/* Optional compact mobile photo banner */}
        {showMobileBanner && (
          <div className="relative h-44 sm:h-52 w-full shrink-0 overflow-hidden bg-[#12101A] md:hidden">
            {!imgFailed ? (
              <img
                src={imageSrc}
                alt={imageAlt}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover object-center"
              />
            ) : (
              <div
                aria-hidden="true"
                className="h-full w-full bg-gradient-to-br from-[#2A1740] via-[#171225] to-[#0B0B12]"
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/15 to-[#FAFAFC] dark:to-[#0B0B12]"
            />

            {/* Overlaid mobile header controls */}
            <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-4">
              {onBack ? (
                <button
                  type="button"
                  onClick={onBack}
                  aria-label={backLabel}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md transition-colors hover:bg-black/55 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <ArrowLeft size={20} />
                </button>
              ) : (
                <div className="w-11" aria-hidden="true" />
              )}

              <div className="flex items-center gap-2">
                {topRightAction}
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md transition-colors hover:bg-black/55 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Inner column wrapper */}
        <div
          className={`relative z-10 mx-auto flex w-full max-w-[460px] flex-1 flex-col px-6 pb-8 ${
            showMobileBanner ? 'pt-2 md:pt-8' : 'pt-5 md:pt-8'
          }`}
        >
          {/* Desktop / Non-banner top bar */}
          <header
            className={`flex items-center justify-between gap-4 ${
              showMobileBanner ? 'hidden md:flex' : 'flex'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {onBack ? (
                <button
                  type="button"
                  onClick={onBack}
                  aria-label={backLabel}
                  className="flex h-11 w-11 -ml-2 items-center justify-center rounded-full text-[#525266] dark:text-[#B4B4C7] transition-colors hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#111118] dark:hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899]"
                >
                  <ArrowLeft size={20} />
                </button>
              ) : (
                <span className="md:hidden">
                  <Logo size="sm" />
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {topRightAction}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-black/10 dark:border-white/10 bg-white dark:bg-[#15151F] text-[#525266] dark:text-[#B4B4C7] transition-colors hover:text-[#111118] dark:hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899]"
              >
                {resolvedTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              </button>
            </div>
          </header>

          {headerExtra && <div className="mt-4">{headerExtra}</div>}

          <motion.main
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-1 flex-col pt-4 md:pt-8"
          >
            {children}
          </motion.main>

          {!hideFooter && (
            <footer className="mt-8 pt-4 border-t border-black/6 dark:border-white/8 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#76768C] dark:text-[#8E8EA8]">
              <Link to="/terms" className="hover:text-[#111118] dark:hover:text-white transition-colors whitespace-nowrap">
                Terms
              </Link>
              <span aria-hidden="true">·</span>
              <Link to="/privacy" className="hover:text-[#111118] dark:hover:text-white transition-colors whitespace-nowrap">
                Privacy
              </Link>
              <span aria-hidden="true">·</span>
              <Link to="/guidelines" className="hover:text-[#111118] dark:hover:text-white transition-colors whitespace-nowrap">
                Guidelines
              </Link>
              <span aria-hidden="true">·</span>
              <Link to="/support" className="hover:text-[#111118] dark:hover:text-white transition-colors whitespace-nowrap">
                Support
              </Link>
            </footer>
          )}
        </div>
      </div>
    </div>
  );
}
