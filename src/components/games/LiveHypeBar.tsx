import { ChevronDown, ChevronUp, Eye, Megaphone, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  isTauntMuted,
  MOCKERY_CLIP_MAP,
  MOCKERY_CLIPS,
  playMockeryClip,
  playMockerySendConfirm,
  setTauntMuted,
  stopMockeryPlayback,
  TAUNT_COOLDOWN_MS,
  type MockeryClip,
  type MockeryPhase,
} from '../../lib/audioMockery';
import { playTapSfx } from '../../lib/duelAudio';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

const HYPE_EMOJIS = ['🔥', '👏', '😂', '😱', '💯'] as const;

const PHASE_TABS: Array<{ id: MockeryPhase; label: string }> = [
  { id: 'pre', label: 'Before (6)' },
  { id: 'active', label: 'In-Game (8)' },
  { id: 'post', label: 'After (6)' },
];

interface FloatingHype {
  id: string;
  emoji: string;
  leftPct: number;
}

interface IncomingTauntBanner {
  eventId: string;
  senderName: string;
  label: string;
  fromSelf: boolean;
}

interface LiveHypeBarProps {
  roomKey: string;
  userId?: string;
  senderName?: string;
  matchPhase?: MockeryPhase;
  readOnlyTaunts?: boolean;
}

/**
 * Real Supabase Realtime presence + ephemeral hype reactions + 20 ready-made
 * Swahili/Sheng/English tap-and-send audio mockery taunts (3s anti-spam cooldown).
 */
export function LiveHypeBar({
  roomKey,
  userId,
  senderName,
  matchPhase = 'active',
  readOnlyTaunts = false,
}: LiveHypeBarProps) {
  const [viewerCount, setViewerCount] = useState(0);
  const [bursts, setBursts] = useState<FloatingHype[]>([]);
  const [trayOpen, setTrayOpen] = useState(false);
  const [selectedTab, setSelectedTab] = useState<MockeryPhase>(matchPhase);
  const [tauntMuted, setTauntMutedState] = useState(() => isTauntMuted());
  const [cooldownUntilMs, setCooldownUntilMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeBanner, setActiveBanner] = useState<IncomingTauntBanner | null>(null);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastHypeSentRef = useRef(0);
  const seenEventsRef = useRef<Set<string>>(new Set());
  const senderLastRecvRef = useRef<Map<string, number>>(new Map());
  const bannerTimerRef = useRef<number | null>(null);
  const burstTimersRef = useRef<Set<number>>(new Set());
  const myPresenceKeyRef = useRef(
    userId || `guest-${Math.random().toString(36).slice(2, 8)}`
  );
  if (userId) {
    myPresenceKeyRef.current = userId;
  }

  // Auto-follow the current match phase (Before -> In-Game -> After)
  useEffect(() => {
    setSelectedTab(matchPhase);
  }, [matchPhase]);

  // Close taunt tray on Escape
  useEffect(() => {
    if (!trayOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTrayOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [trayOpen]);

  // Clear burst timers on unmount
  useEffect(() => {
    const timers = burstTimersRef.current;
    return () => {
      for (const id of timers) {
        window.clearTimeout(id);
      }
      timers.clear();
    };
  }, []);

  // Smooth cooldown ticker while cooldown is active
  useEffect(() => {
    if (cooldownUntilMs <= Date.now()) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (t >= cooldownUntilMs) {
        window.clearInterval(id);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [cooldownUntilMs]);

  const showBanner = (banner: IncomingTauntBanner) => {
    setActiveBanner(banner);
    if (bannerTimerRef.current) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setActiveBanner(null);
    }, 3200);
  };

  const spawnBurst = (emoji: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const leftPct = 15 + Math.random() * 70;
    setBursts((prev) => [...prev.slice(-10), { id, emoji, leftPct }]);
    const timerId = window.setTimeout(() => {
      burstTimersRef.current.delete(timerId);
      setBursts((prev) => prev.filter((b) => b.id !== id));
    }, 1500);
    burstTimersRef.current.add(timerId);
  };

  useEffect(() => {
    if (!roomKey || !isSupabaseConfigured) return;
    const key = myPresenceKeyRef.current;
    const ch = supabase.channel(`game-hype-${roomKey}`, {
      config: {
        presence: { key },
        broadcast: { self: false },
      },
    });
    channelRef.current = ch;

    ch.on('presence', { event: 'sync' }, () => {
      const count = Math.min(25, Object.keys(ch.presenceState()).length);
      setViewerCount(count);
    })
      .on('broadcast', { event: 'hype' }, ({ payload }) => {
        const emoji = (payload as { emoji?: string })?.emoji;
        if (emoji && HYPE_EMOJIS.includes(emoji as (typeof HYPE_EMOJIS)[number])) {
          spawnBurst(emoji);
        }
      })
      .on('broadcast', { event: 'taunt:send' }, ({ payload }) => {
        const p = payload as {
          eventId?: string;
          clipId?: string;
          senderId?: string;
          senderName?: string;
        } | null;
        if (!p?.eventId || !p?.clipId) return;
        if (p.senderId && p.senderId === myPresenceKeyRef.current) return;
        if (seenEventsRef.current.has(p.eventId)) return;

        seenEventsRef.current.add(p.eventId);
        if (seenEventsRef.current.size > 120) {
          const oldest = seenEventsRef.current.values().next().value;
          if (oldest) seenEventsRef.current.delete(oldest);
        }

        // Anti-spam throttle on receive per sender
        const senderKey = p.senderId || p.senderName || 'opponent';
        const prevRecv = senderLastRecvRef.current.get(senderKey) ?? 0;
        const now = Date.now();
        if (now - prevRecv < 2400) return;
        senderLastRecvRef.current.set(senderKey, now);

        const clip = MOCKERY_CLIP_MAP.get(p.clipId);
        if (!clip) return;

        const cleanName = (p.senderName || 'Opponent').trim().slice(0, 24);
        showBanner({
          eventId: p.eventId,
          senderName: cleanName,
          label: clip.label,
          fromSelf: false,
        });
        if (!isTauntMuted()) {
          playMockeryClip(clip);
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void ch.track({ uid: key, at: Date.now() });
        }
      });

    return () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      channelRef.current = null;
      void supabase.removeChannel(ch);
    };
  }, [roomKey, userId]);

  const sendHype = (emoji: (typeof HYPE_EMOJIS)[number]) => {
    const now = Date.now();
    if (now - lastHypeSentRef.current < 350) return;
    lastHypeSentRef.current = now;
    playTapSfx(2);
    spawnBurst(emoji);
    void channelRef.current?.send({
      type: 'broadcast',
      event: 'hype',
      payload: { emoji },
    });
  };

  const handleToggleTauntMute = () => {
    const next = !tauntMuted;
    setTauntMuted(next);
    if (next) stopMockeryPlayback();
    setTauntMutedState(next);
  };

  const handleSendTaunt = (clip: MockeryClip) => {
    if (readOnlyTaunts) return;
    const now = Date.now();
    if (now < cooldownUntilMs) return;

    const eventId = `${myPresenceKeyRef.current}-${now}-${Math.random().toString(36).slice(2, 6)}`;
    seenEventsRef.current.add(eventId);
    setCooldownUntilMs(now + TAUNT_COOLDOWN_MS);
    setNowMs(now);

    playMockerySendConfirm();
    showBanner({
      eventId,
      senderName: 'You',
      label: clip.label,
      fromSelf: true,
    });

    void channelRef.current?.send({
      type: 'broadcast',
      event: 'taunt:send',
      payload: {
        eventId,
        clipId: clip.id,
        senderId: myPresenceKeyRef.current,
        senderName: (senderName || 'Opponent').trim().slice(0, 24),
        sentAt: now,
      },
    });
  };

  const handlePreviewTaunt = (clip: MockeryClip) => {
    if (tauntMuted) {
      setTauntMuted(false);
      setTauntMutedState(false);
    }
    playMockeryClip(clip);
  };

  const cooldownLeftMs = Math.max(0, cooldownUntilMs - nowMs);
  const inCooldown = cooldownLeftMs > 0;
  const visibleClips = useMemo(
    () => MOCKERY_CLIPS.filter((c) => c.phase === selectedTab),
    [selectedTab]
  );

  if (!isSupabaseConfigured || !roomKey) return null;

  return (
    <div className="relative space-y-2">
      {/* Floating emoji hype bursts */}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-40 h-40 overflow-hidden">
        {bursts.map((b) => (
          <span
            key={b.id}
            style={{ left: `${b.leftPct}%` }}
            className="absolute bottom-0 text-2xl animate-bounce opacity-90 drop-shadow-lg"
          >
            {b.emoji}
          </span>
        ))}
      </div>

      {/* Live Incoming / Sent Taunt Caption */}
      {activeBanner && (
        <div
          role="status"
          aria-live="polite"
          className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2 text-xs transition-all ${
            activeBanner.fromSelf
              ? 'border-[#ec4899]/35 bg-[#ec4899]/10 text-[#111118] dark:text-[#f5f5fa]'
              : 'border-amber-500/45 bg-amber-500/12 text-[#111118] dark:text-[#f5f5fa]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Megaphone
              size={14}
              className={activeBanner.fromSelf ? 'text-[#ec4899] shrink-0' : 'text-amber-500 shrink-0'}
            />
            <p className="truncate font-semibold">
              <span className="font-extrabold">{activeBanner.senderName}</span>
              <span className="mx-1.5 text-[#76768c] dark:text-[#9898b0]" aria-hidden="true">
                ·
              </span>
              <span>&ldquo;{activeBanner.label}&rdquo;</span>
            </p>
          </div>
          {!activeBanner.fromSelf && (
            <span className="text-[10px] font-bold text-amber-600 dark:text-amber-300 shrink-0">
              {tauntMuted ? 'Muted' : 'Audio'}
            </span>
          )}
        </div>
      )}

      {/* Main Compact Crowd + Taunt Trigger Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/8 dark:border-white/10 bg-white/80 dark:bg-[#141422]/85 px-3 py-1.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#525266] dark:text-[#C4C4D8] tabular-nums">
          <Eye size={13} className="text-amber-500 dark:text-amber-300" />
          <span>
            {viewerCount > 0 ? `${viewerCount} watching live` : 'Live crowd ready'}
          </span>
        </span>

        <div className="flex flex-wrap items-center gap-1">
          {HYPE_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => sendHype(emoji)}
              aria-label={`Send ${emoji} reaction`}
              className="flex h-9 w-8 items-center justify-center rounded-lg text-base hover:bg-black/6 dark:hover:bg-white/10 active:scale-125 transition-transform cursor-pointer"
            >
              {emoji}
            </button>
          ))}

          <button
            type="button"
            onClick={handleToggleTauntMute}
            aria-label={tauntMuted ? 'Unmute audio mockery' : 'Mute audio mockery'}
            title={tauntMuted ? 'Audio taunts muted' : 'Mute audio taunts'}
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer ${
              tauntMuted
                ? 'bg-rose-500/12 text-rose-500'
                : 'text-[#525266] dark:text-[#C4C4D8] hover:bg-black/6 dark:hover:bg-white/10'
            }`}
          >
            {tauntMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>

          {!readOnlyTaunts && (
            <button
              type="button"
              onClick={() => setTrayOpen((v) => !v)}
              aria-expanded={trayOpen}
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                trayOpen
                  ? 'bg-brand-gradient text-white'
                  : 'border border-black/10 dark:border-white/12 bg-[#f6f6fa] dark:bg-[#0b0b12] text-[#111118] dark:text-[#f5f5fa] hover:border-[#ec4899]/50'
              }`}
            >
              <Megaphone size={12} />
              <span>Taunts (20)</span>
              {trayOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          )}
        </div>
      </div>

      {/* Expandable 20 Ready-Made Swahili & Sheng Audio Mockery Tray */}
      {trayOpen && !readOnlyTaunts && (
        <div className="rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151f] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Phase Segmented Control */}
            <div className="flex items-center gap-1 rounded-xl bg-[#f4f4f9] dark:bg-[#0b0b12] p-1">
              {PHASE_TABS.map((tab) => {
                const active = selectedTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedTab(tab.id)}
                    className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#1c1c2a] text-[#111118] dark:text-[#f5f5fa] shadow-sm'
                        : 'text-[#6c6c84] dark:text-[#9898b0] hover:text-[#111118] dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <span className="text-[11px] font-semibold tabular-nums text-[#6c6c84] dark:text-[#9898b0]">
              {inCooldown
                ? `Cooldown ${(cooldownLeftMs / 1000).toFixed(1)}s`
                : 'Tap to send · Preview on right'}
            </span>
          </div>

          {inCooldown && (
            <div className="h-1 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
              <div
                className="h-full rounded-full bg-brand-gradient transition-[width] duration-100 ease-linear"
                style={{ width: `${Math.min(100, (cooldownLeftMs / TAUNT_COOLDOWN_MS) * 100)}%` }}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {visibleClips.map((clip) => (
              <div
                key={clip.id}
                className="flex items-stretch overflow-hidden rounded-xl border border-black/8 dark:border-white/10 bg-[#f6f6fa] dark:bg-[#0b0b12]"
              >
                <button
                  type="button"
                  disabled={inCooldown}
                  onClick={() => handleSendTaunt(clip)}
                  className="flex min-h-[44px] flex-1 items-center gap-2 px-3 py-2 text-left text-xs font-bold text-[#111118] dark:text-[#f5f5fa] hover:bg-[#ec4899]/8 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-50"
                >
                  <Megaphone size={13} className="text-[#ec4899] shrink-0" />
                  <span className="line-clamp-2 leading-snug">{clip.label}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePreviewTaunt(clip)}
                  aria-label={`Preview ${clip.label}`}
                  title="Preview audio locally"
                  className="flex min-w-[42px] items-center justify-center border-l border-black/8 dark:border-white/10 text-[#6c6c84] dark:text-[#9898b0] hover:text-[#111118] dark:hover:text-white cursor-pointer"
                >
                  <Volume2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
