import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './useAuth';
import {
  formatDuelError,
  isDuelSchemaMissingError,
  type DuelGameKind,
  type DuelH2H,
  type DuelMoveRow,
  type DuelProfileLite,
  type DuelRoomRow,
  type ImposterRoundPayload,
  type SongClipRoundPayload,
} from '../lib/duelEngine';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export interface DuelBroadcastEvent {
  type: 'clue:drop' | 'move:locked' | 'round:sync' | 'wrong:buzz' | 'rematch:invite' | 'game:hop';
  round?: number;
  userId?: string;
  clue?: string;
  rematchCode?: string;
  rematchRoomId?: string;
  hopLabel?: string;
  hopRoute?: string;
  fromName?: string;
}

export function useDuelRoom(
  gameKind: DuelGameKind,
  initialCode?: string | null,
  onBroadcast?: (evt: DuelBroadcastEvent) => void
) {
  const { user, profile } = useAuth();
  const [room, setRoom] = useState<DuelRoomRow | null>(null);
  const [moves, setMoves] = useState<DuelMoveRow[]>([]);
  const [opponentProfile, setOpponentProfile] = useState<DuelProfileLite | null>(null);
  const [h2h, setH2H] = useState<DuelH2H>({ my_wins: 0, opp_wins: 0, played: 0 });
  const [loading, setLoading] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [error, setError] = useState('');
  const [opponentOnline, setOpponentOnline] = useState(false);
  const [opponentDisconnectedAt, setOpponentDisconnectedAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [rematchOffer, setRematchOffer] = useState<{ code: string; id: string } | null>(null);
  const [incomingHop, setIncomingHop] = useState<{ label: string; route: string; fromName?: string } | null>(null);
  const [spectatorCount, setSpectatorCount] = useState(0);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const onBroadcastRef = useRef(onBroadcast);
  onBroadcastRef.current = onBroadcast;
  const autoJoinedCodeRef = useRef('');

  const needsDuelClock = room?.status === 'countdown' || room?.status === 'active';
  useEffect(() => {
    if (!needsDuelClock) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [needsDuelClock]);

  const myProfile: DuelProfileLite = useMemo(
    () => ({
      id: user?.id ?? '',
      display_name:
        profile?.display_name ||
        String(user?.user_metadata?.display_name ?? user?.email?.split('@')[0] ?? 'You'),
      username: profile?.username || 'player',
      avatar_url: profile?.avatar_url ?? null,
    }),
    [profile?.avatar_url, profile?.display_name, profile?.username, user?.email, user?.id, user?.user_metadata?.display_name]
  );

  const isHost = Boolean(room && user && room.host_id === user.id);
  const opponentId = useMemo(() => {
    if (!room || !user) return null;
    return room.host_id === user.id ? room.guest_id : room.host_id;
  }, [room, user]);

  const loadOpponentAndH2H = useCallback(
    async (oppId: string | null) => {
      if (!oppId || !isSupabaseConfigured) {
        setOpponentProfile(null);
        setH2H({ my_wins: 0, opp_wins: 0, played: 0 });
        return;
      }
      try {
        const [{ data: pRow }, { data: hRow }] = await Promise.all([
          supabase
            .from('profiles')
            .select('id, display_name, username, avatar_url')
            .eq('id', oppId)
            .maybeSingle(),
          supabase.rpc('get_duel_h2h', {
            p_game_kind: gameKind,
            p_opponent_id: oppId,
          }),
        ]);
        if (pRow) {
          setOpponentProfile({
            id: String(pRow.id),
            display_name: String(pRow.display_name || pRow.username || 'Friend'),
            username: String(pRow.username || 'friend'),
            avatar_url: pRow.avatar_url ? String(pRow.avatar_url) : null,
          });
        }
        if (hRow && typeof hRow === 'object') {
          const obj = hRow as { my_wins?: number; opp_wins?: number; played?: number };
          setH2H({
            my_wins: Number(obj.my_wins) || 0,
            opp_wins: Number(obj.opp_wins) || 0,
            played: Number(obj.played) || 0,
          });
        }
      } catch {
        // non-blocking
      }
    },
    [gameKind]
  );

  const refreshRoom = useCallback(
    async (roomId?: string) => {
      const targetId = roomId ?? room?.id;
      if (!targetId || !isSupabaseConfigured) return;
      try {
        const [{ data: rData, error: rErr }, { data: mData }] = await Promise.all([
          supabase.from('duel_rooms').select('*').eq('id', targetId).maybeSingle(),
          supabase
            .from('duel_round_moves')
            .select('*')
            .eq('room_id', targetId)
            .order('round_number', { ascending: true }),
        ]);
        if (rErr) {
          if (isDuelSchemaMissingError(rErr)) setSchemaMissing(true);
          return;
        }
        if (rData) {
          const nextRoom = rData as DuelRoomRow;
          setRoom(nextRoom);
          if (nextRoom.rematch_room_id) {
            setRematchOffer((prev) =>
              prev?.id === nextRoom.rematch_room_id ? prev : { id: nextRoom.rematch_room_id!, code: '' }
            );
          }
        }
        if (Array.isArray(mData)) {
          setMoves(mData as DuelMoveRow[]);
        }
      } catch {
        // ignore transient refresh error
      }
    },
    [room?.id]
  );

  useEffect(() => {
    void loadOpponentAndH2H(opponentId);
  }, [loadOpponentAndH2H, opponentId, room?.status]);

  // Realtime Presence + Broadcast + Postgres Changes
  useEffect(() => {
    if (!room?.id || !user?.id || !isSupabaseConfigured) return;
    const roomId = room.id;

    const ch = supabase.channel(`duel-live-${roomId}`, {
      config: {
        presence: { key: user.id },
        broadcast: { self: false },
      },
    });

    channelRef.current = ch;

    const syncPresence = () => {
      const state = ch.presenceState();
      const onlineKeys = Object.keys(state);
      const onlineIds = new Set(onlineKeys.filter((k) => !k.startsWith('spec_')));
      const specTotal = Math.min(25, onlineKeys.filter((k) => k.startsWith('spec_')).length);
      setSpectatorCount(specTotal);
      const oppKey = room.host_id === user.id ? room.guest_id : room.host_id;
      const isOppHere = Boolean(oppKey && onlineIds.has(oppKey));
      setOpponentOnline(isOppHere);
      if (isOppHere) {
        setOpponentDisconnectedAt(null);
      } else if (oppKey && (room.status === 'active' || room.status === 'countdown' || room.status === 'reveal')) {
        setOpponentDisconnectedAt((prev) => prev ?? Date.now());
      }
    };

    ch.on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence)
      .on('broadcast', { event: 'duel:event' }, ({ payload }) => {
        const evt = payload as DuelBroadcastEvent | null;
        if (!evt) return;
        if (evt.type === 'rematch:invite' && evt.rematchCode && evt.rematchRoomId) {
          setRematchOffer({ code: evt.rematchCode, id: evt.rematchRoomId });
        }
        if (evt.type === 'game:hop' && evt.hopLabel && evt.hopRoute) {
          setIncomingHop({
            label: evt.hopLabel,
            route: evt.hopRoute,
            fromName: evt.fromName,
          });
        }
        onBroadcastRef.current?.(evt);
        void refreshRoom(roomId);
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'duel_rooms', filter: `id=eq.${roomId}` },
        () => void refreshRoom(roomId)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'duel_round_moves', filter: `room_id=eq.${roomId}` },
        () => void refreshRoom(roomId)
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void ch.track({ user_id: user.id, joined_at: Date.now() });
          void refreshRoom(roomId);
        }
      });

    // Safety poll every 4s only while waiting/active so missed events self-heal cleanly
    const pollId = window.setInterval(() => {
      void refreshRoom(roomId);
    }, 4000);

    return () => {
      window.clearInterval(pollId);
      channelRef.current = null;
      void supabase.removeChannel(ch);
    };
  }, [refreshRoom, room?.guest_id, room?.host_id, room?.id, room?.status, user?.id]);

  const broadcastEvent = useCallback((evt: DuelBroadcastEvent) => {
    const ch = channelRef.current;
    if (!ch) return;
    void ch.send({
      type: 'broadcast',
      event: 'duel:event',
      payload: evt,
    });
  }, []);

  const createRoom = useCallback(
    async (
      packKey: string,
      totalRounds: number,
      payload: Array<ImposterRoundPayload | SongClipRoundPayload>
    ): Promise<DuelRoomRow | null> => {
      if (!isSupabaseConfigured || !user) {
        setError('Please sign in to host a live 1v1 duel.');
        return null;
      }
      setLoading(true);
      setError('');
      try {
        const { data, error: err } = await supabase.rpc('create_duel_room', {
          p_game_kind: gameKind,
          p_pack_key: packKey,
          p_total_rounds: totalRounds,
          p_payload_json: payload,
        });
        if (err) throw err;
        const created = data as DuelRoomRow;
        setRoom(created);
        setMoves([]);
        setRematchOffer(null);
        setSchemaMissing(false);
        return created;
      } catch (err) {
        if (isDuelSchemaMissingError(err)) setSchemaMissing(true);
        setError(formatDuelError(err));
        return null;
      } finally {
        setLoading(false);
      }
    },
    [gameKind, user]
  );

  const joinRoomByCode = useCallback(
    async (code: string): Promise<DuelRoomRow | null> => {
      const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (cleaned.length < 4) {
        setError('Enter a valid 6-character duel code.');
        return null;
      }
      if (!isSupabaseConfigured || !user) {
        setError('Please sign in to join a live 1v1 duel.');
        return null;
      }
      setLoading(true);
      setError('');
      try {
        const { data, error: err } = await supabase.rpc('join_duel_room', {
          p_code: cleaned,
        });
        if (err) throw err;
        const joined = data as DuelRoomRow;
        if (joined.game_kind !== gameKind) {
          setError(
            `That code is for ${joined.game_kind === 'song_clip' ? 'Song Clip Duel' : 'Imposter Word Duel'}. Open that game to join.`
          );
          return null;
        }
        setRoom(joined);
        setMoves([]);
        setRematchOffer(null);
        setSchemaMissing(false);
        void refreshRoom(joined.id);
        return joined;
      } catch (err) {
        if (isDuelSchemaMissingError(err)) setSchemaMissing(true);
        setError(formatDuelError(err));
        return null;
      } finally {
        setLoading(false);
      }
    },
    [gameKind, refreshRoom, user]
  );

  // Auto-join when friend taps deep link ?room=CODE
  useEffect(() => {
    const clean = (initialCode ?? '').trim().toUpperCase();
    if (!clean || !user || room || autoJoinedCodeRef.current === clean) return;
    autoJoinedCodeRef.current = clean;
    void joinRoomByCode(clean);
  }, [initialCode, joinRoomByCode, room, user]);

  const setReady = useCallback(
    async (ready: boolean) => {
      if (!room) return;
      setError('');
      try {
        const { data, error: err } = await supabase.rpc('set_duel_ready', {
          p_room_id: room.id,
          p_ready: ready,
        });
        if (err) throw err;
        const next = data as DuelRoomRow;
        setRoom(next);
        broadcastEvent({ type: 'round:sync', round: next.current_round, userId: user?.id });
      } catch (err) {
        setError(formatDuelError(err));
      }
    },
    [broadcastEvent, room, user?.id]
  );

  const startRound = useCallback(
    async (roundNumber: number, durationSec: number) => {
      if (!room) return;
      try {
        const { data, error: err } = await supabase.rpc('start_duel_round', {
          p_room_id: room.id,
          p_round_number: roundNumber,
          p_duration_sec: durationSec,
        });
        if (err) throw err;
        const next = data as DuelRoomRow;
        setRoom(next);
        broadcastEvent({ type: 'round:sync', round: roundNumber, userId: user?.id });
      } catch (err) {
        setError(formatDuelError(err));
      }
    },
    [broadcastEvent, room, user?.id]
  );

  const submitClue = useCallback(
    async (roundNumber: number, clue: string): Promise<boolean> => {
      if (!room || !user) return false;
      const trimmed = clue.trim().slice(0, 24);
      if (!trimmed) return false;
      try {
        const { data, error: err } = await supabase.rpc('submit_duel_clue', {
          p_room_id: room.id,
          p_round_number: roundNumber,
          p_clue: trimmed,
        });
        if (err) throw err;
        if (data) {
          const updated = data as DuelMoveRow;
          setMoves((prev) => {
            const idx = prev.findIndex(
              (m) => m.round_number === updated.round_number && m.user_id === updated.user_id
            );
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = updated;
              return copy;
            }
            return [...prev, updated];
          });
        }
        broadcastEvent({
          type: 'clue:drop',
          round: roundNumber,
          userId: user.id,
          clue: trimmed,
        });
        return true;
      } catch (err) {
        setError(formatDuelError(err));
        return false;
      }
    },
    [broadcastEvent, room, user]
  );

  const submitMove = useCallback(
    async (params: {
      roundNumber: number;
      pickedOption: string;
      isCorrect: boolean;
      responseMs: number;
      wrongAttempts?: number;
      maxDurationMs?: number;
    }): Promise<DuelRoomRow | null> => {
      if (!room || !user) return null;
      try {
        const { data, error: err } = await supabase.rpc('submit_duel_move', {
          p_room_id: room.id,
          p_round_number: params.roundNumber,
          p_picked_option: params.pickedOption,
          p_is_correct: params.isCorrect,
          p_response_ms: Math.round(params.responseMs),
          p_wrong_attempts: params.wrongAttempts ?? 0,
          p_max_duration_ms: params.maxDurationMs ?? 15000,
        });
        if (err) throw err;
        const next = data as DuelRoomRow;
        setRoom(next);
        broadcastEvent({ type: 'move:locked', round: params.roundNumber, userId: user.id });
        void refreshRoom(room.id);
        return next;
      } catch (err) {
        setError(formatDuelError(err));
        return null;
      }
    },
    [broadcastEvent, refreshRoom, room, user]
  );

  const forfeitRoom = useCallback(async () => {
    if (!room) return;
    try {
      const { data, error: err } = await supabase.rpc('forfeit_duel_room', {
        p_room_id: room.id,
      });
      if (err) throw err;
      setRoom(data as DuelRoomRow);
      broadcastEvent({ type: 'round:sync', round: room.current_round, userId: user?.id });
    } catch (err) {
      setError(formatDuelError(err));
    }
  }, [broadcastEvent, room, user?.id]);

  const leaveToLobby = useCallback(() => {
    setRoom(null);
    setMoves([]);
    setOpponentProfile(null);
    setOpponentOnline(false);
    setOpponentDisconnectedAt(null);
    setRematchOffer(null);
    setIncomingHop(null);
    setSpectatorCount(0);
    setError('');
  }, []);

  const countdownSec =
    room?.status === 'countdown' && room.countdown_ends_at
      ? Math.max(0, Math.ceil((new Date(room.countdown_ends_at).getTime() - nowMs) / 1000))
      : 0;

  const roundSecLeft =
    room?.status === 'active' && room.round_ends_at
      ? Math.max(0, Math.ceil((new Date(room.round_ends_at).getTime() - nowMs) / 1000))
      : 0;

  const myReady = room ? (isHost ? room.host_ready : room.guest_ready) : false;
  const oppReady = room ? (isHost ? room.guest_ready : room.host_ready) : false;
  const myTotalPts = room ? (isHost ? room.host_total_pts : room.guest_total_pts) : 0;
  const oppTotalPts = room ? (isHost ? room.guest_total_pts : room.host_total_pts) : 0;
  const myTotalMs = room ? (isHost ? room.host_total_ms : room.guest_total_ms) : 0;
  const oppTotalMs = room ? (isHost ? room.guest_total_ms : room.host_total_ms) : 0;
  const myStreak = room ? (isHost ? room.host_streak : room.guest_streak) : 0;
  const oppStreak = room ? (isHost ? room.guest_streak : room.host_streak) : 0;
  const disconnectSec =
    opponentDisconnectedAt !== null
      ? Math.floor((nowMs - opponentDisconnectedAt) / 1000)
      : 0;

  return {
    user,
    room,
    moves,
    isHost,
    opponentId,
    myProfile,
    opponentProfile,
    h2h,
    loading,
    schemaMissing,
    error,
    setError,
    opponentOnline,
    spectatorCount,
    disconnectSec,
    rematchOffer,
    incomingHop,
    setIncomingHop,
    nowMs,
    countdownSec,
    roundSecLeft,
    myReady,
    oppReady,
    myTotalPts,
    oppTotalPts,
    myTotalMs,
    oppTotalMs,
    myStreak,
    oppStreak,
    createRoom,
    joinRoomByCode,
    setReady,
    startRound,
    submitClue,
    submitMove,
    forfeitRoom,
    refreshRoom,
    broadcastEvent,
    leaveToLobby,
  };
}
