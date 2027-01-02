import { ArrowRight, Radio, Sparkles, Trophy, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import type { LiveBroadcastMeta } from '../lib/liveBroadcast';
import { acquireLiveLobbyBus } from '../lib/liveLobbyBus';
import { isSupabaseConfigured } from '../lib/supabase';
import { Avatar } from './Avatar';

interface DailyPrompt {
  id: string;
  question: string;
  tag: string;
}

const DAILY_PROMPTS: DailyPrompt[] = [
  { id: 'hangout', question: 'Best weekend hangout spot in your county right now?', tag: '#KenyaVibes' },
  { id: 'song', question: 'Which song has been on repeat on your playlist all week?', tag: '#MusicKE' },
  { id: 'food', question: 'Drop your all-time favorite nyama choma or street food spot.', tag: '#FoodieKE' },
  { id: 'fit', question: 'Show your sharpest outfit or sneaker combo today.', tag: '#OOTD254' },
  { id: 'goal', question: 'One win or goal you are proud of this week?', tag: '#LevelUpKE' },
  { id: 'campus', question: 'Funniest campus or matatu moment you have seen lately?', tag: '#CampusLife' },
  { id: 'sunset', question: 'Share the best sky, sunset, or view near you right now.', tag: '#254Views' },
];

const DISMISS_PREFIX = 'tc_pulse_dismissed_';

function getTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function HomePulseCard() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [activeLives, setActiveLives] = useState<LiveBroadcastMeta[]>([]);
  const todayKey = useMemo(() => getTodayKey(), []);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(`${DISMISS_PREFIX}${getTodayKey()}`) === '1';
    } catch {
      return false;
    }
  });

  const prompt = useMemo(() => {
    const dayIndex = Math.floor(Date.now() / 86_400_000) % DAILY_PROMPTS.length;
    return DAILY_PROMPTS[dayIndex];
  }, []);

  useEffect(() => {
    if (!user || !isSupabaseConfigured) return;
    const bus = acquireLiveLobbyBus();
    if (!bus) return;
    setActiveLives(bus.getLives().slice(0, 3));
    const off = bus.onLives((next) => setActiveLives(next.slice(0, 3)));
    return () => {
      off();
      bus.release();
    };
  }, [user]);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(`${DISMISS_PREFIX}${todayKey}`, '1');
    } catch {
      // ignore storage errors
    }
  };

  const handleAnswerPrompt = () => {
    const prefill = `${prompt.question} ${prompt.tag}`;
    navigate(`/add?prompt=${encodeURIComponent(prefill)}`);
  };

  const topLive = activeLives[0] ?? null;

  if (!topLive && dismissed) return null;

  return (
    <div className="px-4 pt-3 pb-1 space-y-2.5">
      {/* Live Now Strip (only shown when real broadcasts are active) */}
      {topLive && (
        <button
          type="button"
          onClick={() => navigate(`/live/${encodeURIComponent(topLive.roomId)}`)}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-gradient-to-r from-rose-500/15 via-[#EC4899]/12 to-[#F59E0B]/10 p-2.5 text-left hover:brightness-105 transition-all cursor-pointer"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="relative flex shrink-0 items-center">
              <div className="relative z-10">
                <Avatar src={topLive.hostAvatarUrl} name={topLive.hostDisplayName} size="sm" ring />
                <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 rounded bg-rose-500 px-1 text-[8px] font-black leading-tight text-white">
                  LIVE
                </span>
              </div>
              {activeLives.length > 1 && (
                <div className="-ml-2.5 opacity-95 ring-2 ring-[#F6F6FA] dark:ring-[#0B0B12] rounded-full">
                  <Avatar
                    src={activeLives[1].hostAvatarUrl}
                    name={activeLives[1].hostDisplayName}
                    size="sm"
                  />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#111118] dark:text-white truncate">
                <Radio size={12} className="shrink-0 text-rose-500 animate-pulse" />
                <span className="truncate">
                  {activeLives.length > 1
                    ? `${topLive.hostDisplayName} & ${activeLives.length - 1} more live`
                    : `${topLive.hostDisplayName} is live`}
                </span>
              </p>
              <p className="truncate text-[11px] text-[#525266] dark:text-[#B4B4C7] tabular-nums">
                {topLive.title} · {topLive.viewerCount} watching
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-rose-500 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-sm">
            Watch
          </span>
        </button>
      )}

      {/* Daily Community Vibe Prompt */}
      {!dismissed && (
        <div className="relative rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3.5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-[#EC4899]">
              <Sparkles size={12} />
              <span>Daily Vibe · {prompt.tag}</span>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Hide daily prompt"
              className="flex h-6 w-6 -mr-1 -mt-1 items-center justify-center rounded-full text-[#76768C] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>
          <p className="mt-1 text-sm font-bold leading-snug text-[#111118] dark:text-white">
            {prompt.question}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAnswerPrompt}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-brand-gradient px-3.5 text-xs font-bold text-white shadow-sm hover:brightness-105 transition-all cursor-pointer"
            >
              <span>Answer &amp; post</span>
              <ArrowRight size={13} />
            </button>
            <button
              type="button"
              onClick={() => navigate('/challenges')}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-black/10 dark:border-white/12 px-3 text-xs font-semibold text-[#525266] dark:text-[#B4B4C7] hover:bg-black/4 dark:hover:bg-white/6 transition-colors cursor-pointer"
            >
              <Trophy size={12} className="text-[#F59E0B]" />
              <span>{profile?.xp ?? 0} XP</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
