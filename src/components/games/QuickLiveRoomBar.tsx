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
import { copyTextSafe } from '../../lib/clipboard';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

const MAX_SPECTATORS = 25;

interface RoomParticipant {
  id: string;
  name: string;
  score: number;
  streak: number;
  finished: boolean;
  ready: boolean;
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
 * Ready check, Instant Rematch broadcast, DM invite, and Lobby Game-Hopping. Zero fake players.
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
  const [roomCode, setRoomCode] = useState(() => urlCode || urlWatch);
  const [isSpectator, setIsSpectator] = useState(() => Boolean(urlWatch && !urlCode));
  const [isReady, setIsReady] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [participants, setParticipants] = useState<RoomParticipant[]>([]);
  const [rematchPingFrom, setRematchPingFrom] = useState<string | null>(null);
  const [incomingHop, setIncomingHop] = useState<{ label: string; route: string; fromName?: string } | null>(null);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const subscribedRef = useRef(false);
  const broadcastMapRef = useRef<Map<string, RoomParticipant>>(new Map());
  const prevUrlKeyRef = useRef(`${urlCode}|${urlWatch}`);
  const copyCodeTimerRef = useRef<number | null>(null);
  const copyLinkTimerRef = useRef<number | null>(null);
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  useEffect(() => {
    return () => {
      if (copyCodeTimerRef.current) window.clearTimeout(copyCodeTimerRef.current);
      if (copyLinkTimerRef.current) window.clearTimeout(copyLinkTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!panelOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPanelOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [panelOpen]);

  const myKey = user?.id ?? 'guest';
  const myName =
    profile?.display_name ||
    String(user?.user_metadata?.display_name ?? user?.email?.split('@')[0] ?? 'Player');

  // Sync only when URL query parameters actually change (prevents handleLeave bounce-back)
  useEffect(() => {
    const nextUrlKey = `${urlCode}|${urlWatch}`;
    if (nextUrlKey === prevUrlKeyRef.current) return;
    prevUrlKeyRef.current = nextUrlKey;

    if (urlCode) {
      setRoomCode(urlCode);
      setIsSpectator(false);
    } else if (urlWatch) {
      setRoomCode(urlWatch);
      setIsSpectator(true);
    } else {
      setRoomCode('');
      setIsSpectator(false);
    }
  }, [urlCode, urlWatch]);

  const myPayloadRef = useRef<RoomParticipant>({
    id: myKey,
    name: myName,
    score: myScore,
    streak: myStreak,
    finished: isFinished,
    ready: isReady,
    role: isSpectator ? 'spectator' : 'player',
    updatedAt: Date.now(),
  });
  myPayloadRef.current = {
    id: myKey,
    name: myName,
    score: myScore,
    streak: myStreak,
    finished: isFinished,
    ready: isReady,
    role: isSpectator ? 'spectator' : 'player',
    updatedAt: Date.now(),
  };

  useEffect(() => {
    if (!roomCode || !isSupabaseConfigured || !user?.id) {
      subscribedRef.current = false;
      broadcastMapRef.current.clear();
      setParticipants([]);
      return;
    }

    subscribedRef.current = false;
    broadcastMapRef.current.clear();
    // Seed self optimistically while Realtime connects
    broadcastMapRef.current.set(myPayloadRef.current.id, { ...myPayloadRef.current });

    const ch = supabase.channel(`tc-quick-room-${roomCode}`, {
      config: {
        presence: { key: isSpectator ? `spec_${user.id}` : user.id },
        broadcast: { self: false },
      },
    });
    channelRef.current = ch;

    const mergeParticipants = () => {
      const state = ch.presenceState();
      const merged = new Map<string, RoomParticipant>();

      // Seed from active presence
      for (const [key, metas] of Object.entries(state)) {
        const latest = Array.isArray(metas) ? (metas[metas.length - 1] as Partial<RoomParticipant> | undefined) : undefined;
        if (!latest) continue;
        const role: 'player' | 'spectator' = key.startsWith('spec_') || latest.role === 'spectator' ? 'spectator' : 'player';
        const participantId = String(latest.id ?? key);
        merged.set(`${role}:${participantId}`, {
          id: participantId,
          name: String(latest.name ?? 'Player'),
          score: Number(latest.score ?? 0) || 0,
          streak: Number(latest.streak ?? 0) || 0,
          finished: Boolean(latest.finished),
          ready: Boolean(latest.ready),
          role,
          updatedAt: Number(latest.updatedAt ?? Date.now()) || Date.now(),
        });
      }

      // Overlay newer broadcast states (fast-path score/ready updates)
      const now = Date.now();
      for (const [key, entry] of broadcastMapRef.current.entries()) {
        if (now - entry.updatedAt > 120_000 && entry.id !== myPayloadRef.current.id) {
          broadcastMapRef.current.delete(key);
          continue;
        }
        const mapKey = `${entry.role}:${entry.id}`;
        const existing = merged.get(mapKey);
        if (!existing || entry.updatedAt >= existing.updatedAt) {
          merged.set(mapKey, entry);
        }
      }

      // Always reflect freshest local player state
      const selfEntry = { ...myPayloadRef.current };
      merged.set(`${selfEntry.role}:${selfEntry.id}`, selfEntry);

      const out: RoomParticipant[] = [];
      let specCount = 0;
      for (const item of merged.values()) {
        if (item.role === 'spectator') {
          if (specCount >= MAX_SPECTATORS) continue;
          specCount += 1;
        }
        out.push(item);
      }
      setParticipants(out);
    };

    mergeParticipants();

    ch.on('presence', { event: 'sync' }, mergeParticipants)
      .on('presence', { event: 'join' }, mergeParticipants)
      .on('presence', { event: 'leave' }, ({ leftPresences }) => {
        if (Array.isArray(leftPresences)) {
          for (const p of leftPresences as Array<Record<string, unknown>>) {
            const leftId = String(p?.id ?? '');
            if (leftId) broadcastMapRef.current.delete(leftId);
          }
        }
        mergeParticipants();
      })
      .on('broadcast', { event: 'room:state' }, ({ payload }) => {
        const p = payload as Partial<RoomParticipant> | null;
        if (!p?.id) return;
        const entry: RoomParticipant = {
          id: String(p.id),
          name: String(p.name ?? 'Player'),
          score: Number(p.score ?? 0) || 0,
          streak: Number(p.streak ?? 0) || 0,
          finished: Boolean(p.finished),
          ready: Boolean(p.ready),
          role: p.role === 'spectator' ? 'spectator' : 'player',
          updatedAt: Number(p.updatedAt ?? Date.now()) || Date.now(),
        };
        broadcastMapRef.current.set(entry.id, entry);
        mergeParticipants();
      })
      .on('broadcast', { event: 'room:leave' }, ({ payload }) => {
        const p = payload as { id?: string } | null;
        if (p?.id) {
          broadcastMapRef.current.delete(String(p.id));
          mergeParticipants();
        }
      })
      .on('broadcast', { event: 'room:rematch' }, ({ payload }) => {
        const p = payload as { fromName?: string } | null;
        setRematchPingFrom(p?.fromName || 'Opponent');
        showToastRef.current(`${p?.fromName || 'Your rival'} wants a rematch!`, 'info');
      })
      .on('broadcast', { event: 'room:hop' }, ({ payload }) => {
        const p = payload as { label?: string; route?: string; fromName?: string } | null;
        if (p?.label && p?.route) {
          const qsKey = isSpectator ? 'watch' : 'live';
          setIncomingHop({
            label: p.label,
            route: `${p.route}?${qsKey}=${encodeURIComponent(roomCode)}`,
            fromName: p.fromName,
          });
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          subscribedRef.current = true;
          const snapshot = { ...myPayloadRef.current, updatedAt: Date.now() };
          void ch.track(snapshot);
          void ch.send({ type: 'broadcast', event: 'room:state', payload: snapshot });
        }
      });

    return () => {
      subscribedRef.current = false;
      void ch.untrack();
      void ch.send({ type: 'broadcast', event: 'room:leave', payload: { id: myPayloadRef.current.id } });
      channelRef.current = null;
      void supabase.removeChannel(ch);
    };
  }, [isSpectator, roomCode, user?.id]);

  // Push live score/streak/ready updates cleanly once subscribed
  useEffect(() => {
    const ch = channelRef.current;
    if (!ch || !subscribedRef.current || !roomCode) return;
    const snapshot = { ...myPayloadRef.current, updatedAt: Date.now() };
    broadcastMapRef.current.set(snapshot.id, snapshot);
    void ch.track(snapshot);
    void ch.send({ type: 'broadcast', event: 'room:state', payload: snapshot });
  }, [isFinished, isReady, isSpectator, myScore, myStreak, roomCode]);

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
  const readyCount = useMemo(
    () => players.filter((p) => p.ready).length,
    [players]
  );

  const handleCreate = useCallback(() => {
    if (!user) {
      showToast('Sign in to host a live room.', 'error');
      return;
    }
    const code = makeRoomCode();
    prevUrlKeyRef.current = `${code}|`;
    setRoomCode(code);
    setIsSpectator(false);
    setIsReady(false);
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
      prevUrlKeyRef.current = spectate ? `|${clean}` : `${clean}|`;
      setRoomCode(clean);
      setIsSpectator(spectate);
      setIsReady(false);
      setPanelOpen(false);
      setJoinInput('');
      const next = new URLSearchParams(searchParams);
      if (spectate) {
        next.set('watch', clean);
        next.delete('live');
      } else {
        next.set('live', clean);
        next.delete('watch');
      }
      setSearchParams(next, { replace: true });
      showToast(spectate ? `Watching room ${clean}` : `Joined live room ${clean}!`, 'success');
    },
    [joinInput, searchParams, setSearchParams, showToast, user]
  );

  const handleLeave = useCallback(() => {
    subscribedRef.current = false;
    prevUrlKeyRef.current = '|';
    if (channelRef.current) {
      void channelRef.current.send({
        type: 'broadcast',
        event: 'room:leave',
        payload: { id: myKey },
      });
      void channelRef.current.untrack();
    }
    broadcastMapRef.current.clear();
    setParticipants([]);
    setRoomCode('');
    setIsSpectator(false);
    setIsReady(false);
    setRematchPingFrom(null);
    setIncomingHop(null);
    const next = new URLSearchParams(searchParams);
    next.delete('live');
    next.delete('watch');
    setSearchParams(next, { replace: true });
    showToast('Left live room.', 'info');
  }, [myKey, searchParams, setSearchParams, showToast]);

  const handleCopyCode = useCallback(async () => {
    if (!roomCode) return;
    const ok = await copyTextSafe(roomCode);
    if (ok) {
      setCopiedCode(true);
      showToast(`Room code ${roomCode} copied!`, 'success');
      if (copyCodeTimerRef.current) window.clearTimeout(copyCodeTimerRef.current);
      copyCodeTimerRef.current = window.setTimeout(() => setCopiedCode(false), 1800);
    } else {
      showToast(`Room code: ${roomCode}`, 'info');
    }
  }, [roomCode, showToast]);

  const handleCopyInvite = useCallback(async () => {
    const param = isSpectator ? `watch=${roomCode}` : `live=${roomCode}`;
    const url = buildAppShareUrl(`${gameRoute}?${param}`);
    const ok = await copyTextSafe(url);
    if (ok) {
      setCopiedLink(true);
      showToast('Room invite link copied!', 'success');
      if (copyLinkTimerRef.current) window.clearTimeout(copyLinkTimerRef.current);
      copyLinkTimerRef.current = window.setTimeout(() => setCopiedLink(false), 1800);
    } else {
      showToast('Could not copy link automatically — share the room code instead.', 'info');
    }
  }, [gameRoute, isSpectator, roomCode, showToast]);

  const handleRematch = useCallback(() => {
    setRematchPingFrom(null);
    setIsReady(false);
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
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleJoin(false);
                  }
                }}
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
          <button
            type="button"
            onClick={handleCopyCode}
            title="Copy room code"
            className="inline-flex items-center gap-1 rounded-lg bg-[#ec4899]/10 px-2 py-1 font-mono text-xs font-extrabold tracking-[0.18em] text-[#ec4899] hover:bg-[#ec4899]/15 cursor-pointer"
          >
            {isSpectator ? <Eye size={13} /> : <Swords size={13} />}
            <span>{roomCode}</span>
            {copiedCode ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
          </button>
          <span className="text-[11px] font-medium text-[#76768c] dark:text-[#9898b0] tabular-nums">
            {players.length} playing
            {players.length > 0 && readyCount > 0 ? ` · ${readyCount}/${players.length} ready` : ''}
            {spectatorCount > 0 ? ` · ${spectatorCount} watching` : ''}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {!isSpectator && (
            <button
              type="button"
              onClick={() => setIsReady((r) => !r)}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold cursor-pointer ${
                isReady
                  ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                  : 'border-black/10 dark:border-white/12 text-[#111118] dark:text-[#f5f5fa]'
              }`}
            >
              <Check size={12} />
              <span>{isReady ? 'Ready' : 'Ready?'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyInvite}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-black/10 dark:border-white/12 px-2.5 text-[11px] font-bold text-[#111118] dark:text-[#f5f5fa] cursor-pointer"
          >
            {copiedLink ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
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

      {players.length <= 1 && (
        <p className="text-[11px] text-[#76768c] dark:text-[#9898b0]">
          Share code <span className="font-mono font-bold text-[#ec4899]">{roomCode}</span> or tap Invite so friends can race live with you.
        </p>
      )}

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
                  {p.ready && !p.finished && (
                    <span className="text-[10px] font-bold text-emerald-500 shrink-0">Ready</span>
                  )}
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
