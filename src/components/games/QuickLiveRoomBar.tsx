import {
  Check,
  Copy,
  Crown,
  Eye,
  RotateCcw,
  Send,
  Swords,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { SendToFriendSheet } from '../SendToFriendSheet';
import { LobbyGameHopBar, type HopGameTarget } from './LobbyGameHopBar';
import { LiveHypeBar } from './LiveHypeBar';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { buildAppShareUrl } from '../../lib/cache';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

const MAX_SPECTATORS = 25;

interface RoomParticipant {
  id: string;
  name: string;
  score: number;
  streak: number;
  finished: boolean;
  role: 'player' | 'spectator';
  updatedAt: number;
}

interface QuickLiveRoomBarProps {
  gameId: string;
  gameTitle: string;
  gameRoute: string;
  myScore: number;
  myStreak?: number;
  isFinished?: boolean;
  onRematch?: () => void;
  compact?: boolean;
}

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

/**
 * Lightweight Supabase Realtime 1v1 / group room bar for ANY game.
 * Supports: Create / Join by 6-char code, Live Score Race, Spectate (<=25 real viewers),
 * Instant Rematch broadcast, DM invite, and Lobby Game-Hopping. Zero fake players.
 */
export function QuickLiveRoomBar({
  gameId,
  gameTitle,
  gameRoute,
  myScore,
  myStreak = 0,
  isFinished = false,
  onRematch,
  compact = false,
}: QuickLiveRoomBarProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const urlCode = (searchParams.get('live') ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const urlWatch = (searchParams.get('watch') ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

  const [panelOpen, setPanelOpen] = useState(false);
  const [roomCode, setRoomCode] = useState(urlCode || urlWatch);
  const [isSpectator, setIsSpectator] = useState(Boolean(urlWatch && !urlCode));
  const [joinInput, setJoinInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [participants, setParticipants] = useState<RoomParticipant[]>([]);
  const [rematchPingFrom, setRematchPingFrom] = useState<string | null>(null);
  const [incomingHop, setIncomingHop] = useState<{ label: string; route: string; fromName?: string } | null>(null);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const myKey = user?.id ?? 'guest';
  const myName =
    profile?.display_name ||
    String(user?.user_metadata?.display_name ?? user?.email?.split('@')[0] ?? 'Player');

  useEffect(() => {
    if (urlCode && urlCode !== roomCode) {
      setRoomCode(urlCode);
      setIsSpectator(false);
    } else if (urlWatch && urlWatch !== roomCode) {
      setRoomCode(urlWatch);
      setIsSpectator(true);
    }
  }, [roomCode, urlCode, urlWatch]);

  const myPayloadRef = useRef<RoomParticipant>({
    id: myKey,
    name: myName,
    score: myScore,
    streak: myStreak,
    finished: isFinished,
    role: isSpectator ? 'spectator' : 'player',
    updatedAt: Date.now(),
  });
  myPayloadRef.current = {
    id: myKey,
    name: myName,
    score: myScore,
    streak: myStreak,
    finished: isFinished,
    role: isSpectator ? 'spectator' : 'player',
    updatedAt: Date.now(),
  };

  useEffect(() => {
    if (!roomCode || !isSupabaseConfigured || !user?.id) {
      setParticipants([]);
      return;
    }

    const ch = supabase.channel(`tc-quick-room-${roomCode}`, {
      config: {
        presence: { key: isSpectator ? `spec_${user.id}` : user.id },
        broadcast: { self: false },
      },
    });
    channelRef.current = ch;

    const rebuildFromPresence = () => {
      const state = ch.presenceState();
      const list: RoomParticipant[] = [];
      let specCount = 0;
      for (const [key, metas] of Object.entries(state)) {
        const latest = Array.isArray(metas) ? (metas[metas.length - 1] as Partial<RoomParticipant> | undefined) : undefined;
        if (!latest) continue;
        const role: 'player' | 'spectator' = key.startsWith('spec_') || latest.role === 'spectator' ? 'spectator' : 'player';
        if (role === 'spectator') {
          if (specCount >= MAX_SPECTATORS) continue;
          specCount += 1;
        }
        list.push({
          id: String(latest.id ?? key),
          name: String(latest.name ?? 'Player'),
          score: Number(latest.score ?? 0) || 0,
          streak: Number(latest.streak ?? 0) || 0,
          finished: Boolean(latest.finished),
          role,
          updatedAt: Number(latest.updatedAt ?? Date.now()) || Date.now(),
        });
      }
      setParticipants(list);
    };

    ch.on('presence', { event: 'sync' }, rebuildFromPresence)
      .on('presence', { event: 'join' }, rebuildFromPresence)
      .on('presence', { event: 'leave' }, rebuildFromPresence)
      .on('broadcast', { event: 'room:rematch' }, ({ payload }) => {
        const p = payload as { fromName?: string } | null;
        setRematchPingFrom(p?.fromName || 'Opponent');
        showToast(`${p?.fromName || 'Your rival'} wants a rematch!`, 'info');
      })
      .on('broadcast', { event: 'room:hop' }, ({ payload }) => {
        const p = payload as { label?: string; route?: string; fromName?: string } | null;
        if (p?.label && p?.route) {
          setIncomingHop({
            label: p.label,
            route: `${p.route}?live=${encodeURIComponent(roomCode)}`,
            fromName: p.fromName,
          });
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void ch.track(myPayloadRef.current);
        }
      });

    return () => {
      channelRef.current = null;
      void supabase.removeChannel(ch);
    };
  }, [isSpectator, roomCode, showToast, user?.id]);

  // Push live score/streak updates cleanly
  useEffect(() => {
    const ch = channelRef.current;
    if (!ch || !roomCode || isSpectator) return;
    void ch.track(myPayloadRef.current);
  }, [isFinished, isSpectator, myScore, myStreak, roomCode]);

  const players = useMemo(
    () =>
      participants
        .filter((p) => p.role === 'player')
        .sort((a, b) => b.score - a.score || b.streak - a.streak),
    [participants]
  );
  const spectatorCount = useMemo(
    () => participants.filter((p) => p.role === 'spectator').length,
    [participants]
  );

  const handleCreate = useCallback(() => {
    if (!user) {
      showToast('Sign in to host a live room.', 'error');
      return;
    }
    const code = makeRoomCode();
    setRoomCode(code);
    setIsSpectator(false);
    setPanelOpen(false);
    setRematchPingFrom(null);
    const next = new URLSearchParams(searchParams);
    next.set('live', code);
    next.delete('watch');
    setSearchParams(next, { replace: true });
    showToast(`Live room ${code} created! Share it with a friend.`, 'success');
  }, [searchParams, setSearchParams, showToast, user]);

  const handleJoin = useCallback(
    (spectate: boolean) => {
      if (!user) {
        showToast('Sign in to join a live room.', 'error');
        return;
      }
      const clean = joinInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      if (clean.length < 4) {
        showToast('Enter a valid 6-character room code.', 'error');
        return;
      }
      setRoomCode(clean);
      setIsSpectator(spectate);
      setPanelOpen(false);
      const next = new URLSearchParams(searchParams);
      if (spectate) {
        next.set('watch', clean);
        next.delete('live');
      } else {
        next.set('live', clean);
        next.delete('watch');
      }
      setSearchParams(next, { replace: true });
    },
    [joinInput, searchParams, setSearchParams, showToast, user]
  );

  const handleLeave = useCallback(() => {
    setRoomCode('');
    setIsSpectator(false);
    setRematchPingFrom(null);
    setIncomingHop(null);
    const next = new URLSearchParams(searchParams);
    next.delete('live');
    next.delete('watch');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const handleCopyInvite = useCallback(() => {
    const param = isSpectator ? `watch=${roomCode}` : `live=${roomCode}`;
    const url = buildAppShareUrl(`${gameRoute}?${param}`);
    void navigator.clipboard?.writeText(url);
    setCopied(true);
    showToast('Room invite link copied!', 'success');
    window.setTimeout(() => setCopied(false), 1800);
  }, [gameRoute, isSpectator, roomCode, showToast]);

  const handleRematch = useCallback(() => {
    setRematchPingFrom(null);
    void channelRef.current?.send({
      type: 'broadcast',
      event: 'room:rematch',
      payload: { fromName: myName },
    });
    onRematch?.();
  }, [myName, onRematch]);

  const handleHop = useCallback(
    (target: HopGameTarget) => {
      void channelRef.current?.send({
        type: 'broadcast',
        event: 'room:hop',
        payload: { label: target.label, route: target.route, fromName: myName },
      });
      navigate(`${target.route}?live=${encodeURIComponent(roomCode)}`);
    },
    [myName, navigate, roomCode]
  );

  if (!isSupabaseConfigured) return null;

  if (!roomCode) {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/8 dark:border-white/10 bg-white/80 dark:bg-[#15151f]/80 px-3 py-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#525266] dark:text-[#b4b4c7]">
            <Swords size={14} className="text-[#ec4899]" />
            <span>{compact ? 'Play Live' : 'Challenge friends live · Rematch & Spectate'}</span>
          </div>
          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            className="min-h-[36px] rounded-xl bg-brand-gradient px-3 text-xs font-bold text-white cursor-pointer"
          >
            {panelOpen ? 'Close' : 'Live Room'}
          </button>
        </div>

        {panelOpen && (
          <div className="rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151f] p-3.5 space-y-3">
            <button
              type="button"
              onClick={handleCreate}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-gradient text-xs font-bold text-white cursor-pointer"
            >
              <Users size={15} />
              <span>Create Live Room Code</span>
            </button>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={joinInput}
                onChange={(e) =>
                  setJoinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                }
                placeholder="ROOM CODE"
                maxLength={6}
                className="min-h-[44px] flex-1 rounded-xl border border-black/10 dark:border-white/12 bg-[#f6f6fa] dark:bg-[#0b0b12] px-3 text-center font-mono text-sm font-bold tracking-[0.2em] text-[#111118] dark:text-[#f5f5fa] focus:border-[#ec4899] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleJoin(false)}
                className="min-h-[44px] rounded-xl border border-black/12 dark:border-white/15 px-4 text-xs font-bold text-[#111118] dark:text-[#f5f5fa] cursor-pointer"
              >
                Join
              </button>
              <button
                type="button"
                onClick={() => handleJoin(true)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-black/12 dark:border-white/15 px-3 text-xs font-bold text-[#525266] dark:text-[#b4b4c7] cursor-pointer"
              >
                <Eye size={13} />
                <span>Watch</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const leaderId = players[0]?.id;

  return (
    <div className="rounded-2xl border border-[#ec4899]/30 bg-white dark:bg-[#15151f] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 font-mono text-xs font-extrabold tracking-[0.18em] text-[#ec4899]">
            {isSpectator ? <Eye size={13} /> : <Swords size={13} />}
            {roomCode}
          </span>
          <span className="text-[11px] font-medium text-[#76768c] dark:text-[#9898b0] tabular-nums">
            · {players.length} playing
            {spectatorCount > 0 ? ` · ${spectatorCount} watching` : ''}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyInvite}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-black/10 dark:border-white/12 px-2.5 text-[11px] font-bold text-[#111118] dark:text-[#f5f5fa] cursor-pointer"
          >
            {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
            <span>Link</span>
          </button>
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-black/10 dark:border-white/12 px-2.5 text-[11px] font-bold text-[#111118] dark:text-[#f5f5fa] cursor-pointer"
          >
            <Send size={12} />
            <span>Invite</span>
          </button>
          <button
            type="button"
            aria-label="Leave live room"
            onClick={handleLeave}
            className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg text-[#76768c] hover:text-rose-500 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {players.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {players.slice(0, 6).map((p) => {
            const isLeader = players.length > 1 && p.id === leaderId && p.score > 0;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-xs ${
                  p.id === user?.id
                    ? 'bg-[#ec4899]/10 text-[#111118] dark:text-[#f5f5fa]'
                    : 'bg-[#f6f6fa] dark:bg-[#0b0b12] text-[#525266] dark:text-[#b4b4c7]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 min-w-0 font-semibold truncate">
                  {isLeader && <Crown size={12} className="text-amber-500 shrink-0" />}
                  <span className="truncate">{p.id === user?.id ? `${p.name} (You)` : p.name}</span>
                </span>
                <span className="font-bold tabular-nums shrink-0">
                  {p.score.toLocaleString()}
                  {p.streak >= 3 ? ` · ${p.streak}🔥` : ''}
                  {p.finished ? ' ✓' : ''}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {rematchPingFrom && onRematch && (
        <button
          type="button"
          onClick={handleRematch}
          className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/12 text-xs font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer"
        >
          <RotateCcw size={13} />
          <span>Accept {rematchPingFrom}&apos;s Rematch</span>
        </button>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!isSpectator && onRematch && isFinished && (
          <button
            type="button"
            onClick={handleRematch}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-gradient px-3 text-xs font-bold text-white cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>Instant Rematch</span>
          </button>
        )}
        <div className="flex-1 min-w-[200px]">
          <LiveHypeBar
            roomKey={`qr-${roomCode}`}
            userId={user?.id}
            senderName={myName}
            matchPhase={isFinished ? 'post' : myScore > 0 ? 'active' : 'pre'}
            readOnlyTaunts={isSpectator}
          />
        </div>
      </div>

      <LobbyGameHopBar
        currentGameId={gameId}
        roomCode={roomCode}
        onHop={handleHop}
        incomingHop={incomingHop}
        onDismissIncomingHop={() => setIncomingHop(null)}
      />

      {inviteOpen && (
        <SendToFriendSheet
          onClose={() => setInviteOpen(false)}
          title={`Invite to ${gameTitle} (${roomCode})`}
          messageText={`⚔️ Join my live ${gameTitle} room (${roomCode})!\n${buildAppShareUrl(`${gameRoute}?live=${roomCode}`)}`}
        />
      )}
    </div>
  );
}
