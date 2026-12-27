import { Megaphone, MessageCircle, Send } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import {
  getTournamentLiveChatChannelName,
  type LiveAnnouncementPayload,
  type LiveChatMessagePayload,
  type LiveReactionPayload,
} from '../../lib/tournamentLive';

const REACTIONS = ['🔥', '👏', '😱', '🏆', '😂'] as const;

interface LiveSpectatorBarProps {
  tournamentId: string;
  userId: string;
  displayName: string;
  canAnnounce?: boolean;
}

/**
 * Real-time spectator reaction bursts, lightweight tournament chat,
 * and live Host/Co-Host announcement banner over Supabase Realtime Broadcast.
 */
export function LiveSpectatorBar({
  tournamentId,
  userId,
  displayName,
  canAnnounce = false,
}: LiveSpectatorBarProps) {
  const [messages, setMessages] = useState<LiveChatMessagePayload[]>([]);
  const [draft, setDraft] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const [announcement, setAnnouncement] = useState<LiveAnnouncementPayload | null>(null);
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [bursts, setBursts] = useState<Array<LiveReactionPayload & { x: number }>>([]);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  useEffect(() => {
    if (!tournamentId || !isSupabaseConfigured) return;

    const ch = supabase.channel(getTournamentLiveChatChannelName(tournamentId), {
      config: { broadcast: { self: true } },
    });
    channelRef.current = ch;

    ch.on('broadcast', { event: 'chat:msg' }, (msg) => {
      const payload = msg.payload as LiveChatMessagePayload;
      if (!payload?.id || !payload.text) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === payload.id)) return prev;
        return [...prev.slice(-29), payload];
      });
    })
      .on('broadcast', { event: 'chat:reaction' }, (msg) => {
        const payload = msg.payload as LiveReactionPayload;
        if (!payload?.id || !payload.emoji) return;
        const x = 12 + Math.floor(Math.random() * 76);
        setBursts((prev) => [...prev.slice(-10), { ...payload, x }]);
        window.setTimeout(() => {
          setBursts((prev) => prev.filter((b) => b.id !== payload.id));
        }, 1800);
      })
      .on('broadcast', { event: 'host:announcement' }, (msg) => {
        const payload = msg.payload as LiveAnnouncementPayload;
        if (!payload?.text) return;
        setAnnouncement(payload);
      });

    void ch.subscribe();
    return () => {
      void supabase.removeChannel(ch);
      channelRef.current = null;
    };
  }, [tournamentId]);

  const sendReaction = (emoji: string) => {
    if (!channelRef.current) return;
    const payload: LiveReactionPayload = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId,
      displayName,
      emoji,
      at: Date.now(),
    };
    void channelRef.current.send({ type: 'broadcast', event: 'chat:reaction', payload });
  };

  const sendMessage = () => {
    const clean = draft.trim().slice(0, 160);
    if (!clean || !channelRef.current) return;
    const payload: LiveChatMessagePayload = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId,
      displayName,
      text: clean,
      at: Date.now(),
    };
    setDraft('');
    void channelRef.current.send({ type: 'broadcast', event: 'chat:msg', payload });
  };

  const sendAnnouncement = () => {
    const clean = announcementDraft.trim().slice(0, 140);
    if (!clean || !channelRef.current) return;
    const payload: LiveAnnouncementPayload = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderName: displayName,
      text: clean,
      at: Date.now(),
    };
    setAnnouncementDraft('');
    void channelRef.current.send({ type: 'broadcast', event: 'host:announcement', payload });
  };

  return (
    <div className="relative space-y-2">
      {/* Floating Emoji Reaction Bursts */}
      <div className="pointer-events-none fixed inset-x-0 md:left-[224px] lg:left-[256px] xl:left-[272px] bottom-20 z-40 mx-auto max-w-[480px] md:max-w-[680px] h-40 overflow-hidden">
        <AnimatePresence>
          {bursts.map((b) => (
            <motion.div
              key={b.id}
              initial={{ opacity: 0, y: 30, scale: 0.7 }}
              animate={{ opacity: 1, y: -120, scale: 1.25 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.6, ease: 'easeOut' }}
              style={{ left: `${b.x}%` }}
              className="absolute bottom-0 text-2xl drop-shadow-lg"
            >
              {b.emoji}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Live Host Announcement Banner */}
      {announcement && (
        <div className="flex items-start justify-between gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-100">
          <div className="flex items-start gap-2 min-w-0">
            <Megaphone size={15} className="mt-0.5 shrink-0 text-amber-500" />
            <p className="leading-snug">
              <span className="font-extrabold">{announcement.senderName}: </span>
              <span>{announcement.text}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAnnouncement(null)}
            className="text-[10px] font-bold opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            Hide
          </button>
        </div>
      )}

      {/* Reactions Row + Chat Toggle */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-3 py-2">
        <div className="flex items-center gap-1">
          {REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => sendReaction(emoji)}
              aria-label={`Send ${emoji} reaction`}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/4 dark:bg-white/6 text-base transition-transform active:scale-125 hover:scale-110 cursor-pointer"
            >
              {emoji}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setChatOpen((o) => !o)}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#7C3AED]/12 px-3 text-[11px] font-bold text-[#7C3AED] dark:text-violet-300 cursor-pointer"
        >
          <MessageCircle size={13} />
          <span>{chatOpen ? 'Hide Chat' : `Live Chat${messages.length > 0 ? ` (${messages.length})` : ''}`}</span>
        </button>
      </div>

      {/* Host Broadcast Announcement Composer */}
      {canAnnounce && (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={announcementDraft}
            onChange={(e) => setAnnouncementDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') sendAnnouncement();
            }}
            placeholder="Broadcast live banner (e.g. Finals start in 30s!)"
            className="min-h-[38px] flex-1 rounded-xl border border-amber-500/30 bg-white dark:bg-[#15151F] px-3 text-xs outline-none focus:border-amber-500"
          />
          <button
            type="button"
            onClick={sendAnnouncement}
            disabled={!announcementDraft.trim()}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl bg-amber-500 px-3 text-[11px] font-extrabold text-black cursor-pointer disabled:opacity-50"
          >
            <Megaphone size={13} />
            <span>Announce</span>
          </button>
        </div>
      )}

      {/* Expandable Live Spectator Chat */}
      {chatOpen && (
        <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3 space-y-2">
          <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
            {messages.length === 0 ? (
              <p className="py-3 text-center text-[11px] text-[#76768C]">
                No messages yet — cheer on the players! 🔥
              </p>
            ) : (
              messages.map((m) => (
                <p key={m.id} className="text-xs leading-snug">
                  <span
                    className={`font-extrabold ${
                      m.userId === userId ? 'text-[#EC4899]' : 'text-[#7C3AED] dark:text-violet-300'
                    }`}
                  >
                    {m.displayName}:{' '}
                  </span>
                  <span className="text-[#111118] dark:text-[#F5F5FA]">{m.text}</span>
                </p>
              ))
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') sendMessage();
              }}
              placeholder="Write a live cheer or message…"
              className="min-h-[38px] flex-1 rounded-xl border border-black/10 dark:border-white/12 bg-[#F6F6FA] dark:bg-[#0B0B12] px-3 text-xs outline-none focus:border-[#EC4899]"
            />
            <button
              type="button"
              onClick={sendMessage}
              disabled={!draft.trim()}
              aria-label="Send message"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white cursor-pointer disabled:opacity-50"
            >
              <Send size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
