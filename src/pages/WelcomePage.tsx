import { AnimatePresence, motion } from 'motion/react';
import { Moon, Radio, ShieldCheck, Sun, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import welcomeHeroImg from '../assets/images/welcome_hero_nairobi_1798091535400.jpg';
import { AuthSplitShell } from '../components/AuthSplitShell';
import { GradientButton } from '../components/GradientButton';
import { Logo } from '../components/Logo';
import { useTheme } from '../hooks/useTheme';
import { savePendingReferral } from '../lib/config';

const HIGHLIGHTS = [
  {
    icon: Radio,
    title: 'Chats, calls & live rooms',
    desc: 'Video calls, voice notes, and multi-guest live streams with your circle.',
  },
  {
    icon: Trophy,
    title: 'Daily challenges & games',
    desc: 'Play Trivia, Sheng Quiz, Guess Arena, and friendly dares together.',
  },
  {
    icon: ShieldCheck,
    title: 'Private by default',
    desc: 'Control who sees your posts, stories, and contact details anytime.',
  },
];

export function WelcomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [mobileImgFailed, setMobileImgFailed] = useState(false);

  const [showSplash, setShowSplash] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    return window.sessionStorage.getItem('tc_splash_seen') !== '1';
  });

  const refParam =
    searchParams.get('ref') ||
    (typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('ref')
      : null);

  useEffect(() => {
    if (refParam) {
      savePendingReferral(refParam);
    }
  }, [refParam]);

  const dismissSplash = () => {
    setShowSplash(false);
    try {
      window.sessionStorage.setItem('tc_splash_seen', '1');
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (!showSplash) return;
    const timer = window.setTimeout(() => {
      dismissSplash();
    }, 1050);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        dismissSplash();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showSplash]);

  return (
    <AnimatePresence mode="wait">
      {showSplash ? (
        <motion.div
          key="splash"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          onClick={dismissSplash}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#FAFAFC] dark:bg-[#0B0B12] px-6 text-center cursor-pointer"
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col items-center gap-4"
          >
            <Logo size="lg" showText={false} />
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-brand-gradient">
              Theophilux Connect
            </h1>
          </motion.div>
          <p className="mt-2.5 text-sm font-medium text-[#76768C] dark:text-[#9898B0]">
            Karibu. Connecting your circle...
          </p>
        </motion.div>
      ) : (
        <motion.div
          key="welcome-main"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* Mobile Full-Bleed Hero Experience (< lg) */}
          <div className="relative flex min-h-dvh w-full flex-col bg-[#FAFAFC] dark:bg-[#0B0B12] md:hidden overflow-x-hidden">
            {/* Full-bleed edge-to-edge hero photograph */}
            <div className="relative h-[54dvh] min-h-[320px] max-h-[500px] w-full shrink-0 overflow-hidden bg-[#12101A]">
              {!mobileImgFailed ? (
                <img
                  src={welcomeHeroImg}
                  alt="Friends laughing on a sunlit Nairobi rooftop at golden hour"
                  referrerPolicy="no-referrer"
                  onError={() => setMobileImgFailed(true)}
                  className="h-full w-full object-cover object-center"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="h-full w-full bg-gradient-to-br from-[#2A1740] via-[#171225] to-[#0B0B12]"
                />
              )}

              {/* Smooth top scrim for utility bar & bottom fade straight into page canvas */}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-b from-black/48 via-transparent to-transparent h-24"
              />
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-[#FAFAFC] via-[#FAFAFC]/65 to-transparent dark:from-[#0B0B12] dark:via-[#0B0B12]/65"
              />

              {/* Overlaid top bar */}
              <div className="absolute inset-x-0 top-0 flex items-center justify-between px-5 pt-5">
                <Logo size="sm" />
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

            {/* Bottom headline & thumb-zone actions */}
            <main className="relative z-10 -mt-10 flex flex-1 flex-col justify-between px-6 pb-8 pb-safe">
              <div className="space-y-3">
                <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#EC4899]">
                  Karibu
                </p>
                <h1 className="font-display text-[2rem] leading-[1.12] font-extrabold tracking-tight text-balance text-[#111118] dark:text-white">
                  Where real friends connect, vibe &amp; go live
                </h1>
                <p className="text-[15px] leading-relaxed text-[#525266] dark:text-[#B4B4C7]">
                  Chats, video calls, live rooms, and daily challenges across all 47 counties.
                </p>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 text-xs font-medium text-[#76768C] dark:text-[#9898B0]">
                  <span>47 Counties</span>
                  <span aria-hidden="true">·</span>
                  <span>Private by default</span>
                  <span aria-hidden="true">·</span>
                  <span>13+ only</span>
                </div>
              </div>

              <div className="mt-8 space-y-3">
                <GradientButton onClick={() => navigate('/signup')}>
                  Create account
                </GradientButton>
                <GradientButton variant="secondary" onClick={() => navigate('/login')}>
                  Log in
                </GradientButton>
                <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 pt-2 text-xs text-[#76768C] dark:text-[#8E8EA8]">
                  <Link to="/terms" className="hover:text-[#111118] dark:hover:text-white whitespace-nowrap">
                    Terms
                  </Link>
                  <span aria-hidden="true">·</span>
                  <Link to="/privacy" className="hover:text-[#111118] dark:hover:text-white whitespace-nowrap">
                    Privacy
                  </Link>
                  <span aria-hidden="true">·</span>
                  <Link to="/support" className="hover:text-[#111118] dark:hover:text-white whitespace-nowrap">
                    Support
                  </Link>
                </div>
              </div>
            </main>
          </div>

          {/* Desktop Split-Screen Editorial Experience (lg+) */}
          <div className="hidden md:block">
            <AuthSplitShell
              imageSrc={welcomeHeroImg}
              imageAlt="Friends laughing together on a sunlit Nairobi rooftop at golden hour"
              showcaseKicker="Kenya's social space"
              showcaseTitle="Built for the friends you actually talk to."
              showcaseSubtitle="Share moments, jump into video calls, host live rooms, and play daily games with your inner circle."
              showcaseMeta={['47 Counties', 'Private by default', '13+ community']}
            >
              <div className="my-auto space-y-8">
                <div className="space-y-3">
                  <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#EC4899]">
                    Karibu
                  </p>
                  <h1 className="font-display text-4xl leading-[1.12] font-extrabold tracking-tight text-balance text-[#111118] dark:text-white">
                    Your circle, all in one place
                  </h1>
                  <p className="text-[15px] leading-relaxed text-[#525266] dark:text-[#B4B4C7]">
                    Start an account in under two minutes or log right back in to catch up.
                  </p>
                </div>

                {/* Clean hairline-divided highlights (no card-in-card clutter or pill boxes) */}
                <div className="divide-y divide-black/6 dark:divide-white/8 border-y border-black/6 dark:border-white/8">
                  {HIGHLIGHTS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.title} className="flex items-start gap-3.5 py-4">
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EC4899]/10 text-[#EC4899]">
                          <Icon size={18} />
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-bold text-[#111118] dark:text-white">
                            {item.title}
                          </p>
                          <p className="text-xs leading-relaxed text-[#525266] dark:text-[#9898B0]">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-3">
                  <GradientButton onClick={() => navigate('/signup')}>
                    Create account
                  </GradientButton>
                  <GradientButton variant="secondary" onClick={() => navigate('/login')}>
                    Log in
                  </GradientButton>
                  <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 pt-1 text-xs text-[#76768C] dark:text-[#8E8EA8]">
                    <span>13+ only · Made for friends in Kenya</span>
                    <span aria-hidden="true">·</span>
                    <Link to="/terms" className="hover:text-[#111118] dark:hover:text-white whitespace-nowrap">
                      Terms
                    </Link>
                    <span aria-hidden="true">·</span>
                    <Link to="/privacy" className="hover:text-[#111118] dark:hover:text-white whitespace-nowrap">
                      Privacy
                    </Link>
                    <span aria-hidden="true">·</span>
                    <Link to="/support" className="hover:text-[#111118] dark:hover:text-white whitespace-nowrap">
                      Support
                    </Link>
                  </div>
                </div>
              </div>
            </AuthSplitShell>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
