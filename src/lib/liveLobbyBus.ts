import type { RealtimeChannel } from '@supabase/supabase-js';
import { LIVE_LOBBY_CHANNEL, type LiveBroadcastMeta } from './liveBroadcast';
import { isSupabaseConfigured, supabase } from './supabase';

type LobbyMetaListener = (lives: LiveBroadcastMeta[]) => void;
type LobbyAlertListener = (meta: LiveBroadcastMeta) => void;

interface LobbyBusState {
  channel: RealtimeChannel;
  refCount: number;
  subscribed: boolean;
  reconnectTimer: number | null;
  metaListeners: Set<LobbyMetaListener>;
  alertListeners: Set<LobbyAlertListener>;
  hostPayload: (Record<string, unknown> & { kind: 'live_host' }) | null;
  pendingAnnounce: LiveBroadcastMeta | null;
}

let bus: LobbyBusState | null = null;

function parseActiveLives(channel: RealtimeChannel): LiveBroadcastMeta[] {
  const state = channel.presenceState() as Record<string, Array<Record<string, unknown>>>;
  const byRoom = new Map<string, LiveBroadcastMeta>();

  for (const entries of Object.values(state)) {
    for (const raw of entries) {
      if (raw?.kind !== 'live_host' || !raw.roomId || !raw.hostId) continue;
      const roomId = String(raw.roomId);
      const meta: LiveBroadcastMeta = {
        roomId,
        hostId: String(raw.hostId),
        hostUsername: String(raw.hostUsername ?? 'creator'),
        hostDisplayName: String(raw.hostDisplayName ?? raw.hostUsername ?? 'Creator'),
        hostAvatarUrl: raw.hostAvatarUrl ? String(raw.hostAvatarUrl) : null,
        hostVerified: Boolean(raw.hostVerified),
        title: String(raw.title ?? 'Live now'),
        audience: raw.audience === 'close_friends' ? 'close_friends' : 'everyone',
        startedAtMs: Number(raw.startedAtMs ?? Date.now()),
        viewerCount: Math.max(0, Number(raw.viewerCount ?? 0)),
        filterId: String(raw.filterId ?? 'normal'),
        coHostId: raw.coHostId ? String(raw.coHostId) : null,
        coHostDisplayName: raw.coHostDisplayName ? String(raw.coHostDisplayName) : null,
        coHostUsername: raw.coHostUsername ? String(raw.coHostUsername) : null,
        coHostAvatarUrl: raw.coHostAvatarUrl ? String(raw.coHostAvatarUrl) : null,
      };
      const existing = byRoom.get(roomId);
      if (!existing || meta.startedAtMs >= existing.startedAtMs) {
        byRoom.set(roomId, meta);
      }
    }
  }

  return Array.from(byRoom.values()).sort((a, b) => b.startedAtMs - a.startedAtMs);
}

function emitLives(state: LobbyBusState) {
  const list = parseActiveLives(state.channel);
  state.metaListeners.forEach((fn) => {
    try {
      fn(list);
    } catch {
      // keep other subscribers healthy
    }
  });
}

function emitAlert(state: LobbyBusState, meta: LiveBroadcastMeta) {
  state.alertListeners.forEach((fn) => {
    try {
      fn(meta);
    } catch {
      // keep other subscribers healthy
    }
  });
}

function getOrCreateBus(): LobbyBusState {
  if (bus) return bus;

  const channel = supabase.channel(LIVE_LOBBY_CHANNEL, {
    config: {
      broadcast: { self: false },
      presence: { key: `client-${Math.random().toString(36).slice(2, 9)}` },
    },
  });

  const state: LobbyBusState = {
    channel,
    refCount: 0,
    subscribed: false,
    reconnectTimer: null,
    metaListeners: new Set(),
    alertListeners: new Set(),
    hostPayload: null,
    pendingAnnounce: null,
  };
  bus = state;

  const handleStatus = (status: string) => {
    if (bus !== state) return;
    if (status === 'SUBSCRIBED') {
      state.subscribed = true;
      if (state.reconnectTimer !== null) {
        window.clearTimeout(state.reconnectTimer);
        state.reconnectTimer = null;
      }
      if (state.hostPayload) {
        void state.channel.track(state.hostPayload);
      }
      if (state.pendingAnnounce) {
        const meta = state.pendingAnnounce;
        state.pendingAnnounce = null;
        void state.channel.send({
          type: 'broadcast',
          event: 'live-started',
          payload: meta,
        });
      }
      emitLives(state);
    } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      state.subscribed = false;
      if (state.refCount > 0 && state.reconnectTimer === null) {
        state.reconnectTimer = window.setTimeout(() => {
          state.reconnectTimer = null;
          if (bus === state && state.refCount > 0 && !state.subscribed) {
            try {
              void state.channel.subscribe(handleStatus);
            } catch {
              // ignore transient retry failure
            }
          }
        }, 3000);
      }
    }
  };

  channel
    .on('presence', { event: 'sync' }, () => emitLives(state))
    .on('presence', { event: 'join' }, () => emitLives(state))
    .on('presence', { event: 'leave' }, () => emitLives(state))
    .on('broadcast', { event: 'live-started' }, ({ payload }) => {
      const meta = payload as Partial<LiveBroadcastMeta> | undefined;
      if (!meta?.roomId || !meta?.hostId) return;
      emitAlert(state, {
        roomId: String(meta.roomId),
        hostId: String(meta.hostId),
        hostUsername: String(meta.hostUsername ?? 'creator'),
        hostDisplayName: String(meta.hostDisplayName ?? meta.hostUsername ?? 'Creator'),
        hostAvatarUrl: meta.hostAvatarUrl ? String(meta.hostAvatarUrl) : null,
        hostVerified: Boolean(meta.hostVerified),
        title: String(meta.title ?? 'Live now'),
        audience: meta.audience === 'close_friends' ? 'close_friends' : 'everyone',
        startedAtMs: Number(meta.startedAtMs ?? Date.now()),
        viewerCount: Math.max(0, Number(meta.viewerCount ?? 0)),
        filterId: String(meta.filterId ?? 'normal'),
      });
    })
    .subscribe(handleStatus);

  return state;
}

export interface LiveLobbyBusHandle {
  getLives: () => LiveBroadcastMeta[];
  onLives: (fn: LobbyMetaListener) => () => void;
  onLiveStarted: (fn: LobbyAlertListener) => () => void;
  trackHost: (meta: LiveBroadcastMeta) => Promise<void>;
  untrackHost: () => Promise<void>;
  announceLiveStarted: (meta: LiveBroadcastMeta) => Promise<void>;
  release: () => void;
}

/**
 * Shared single-channel bus for `tc-live-lobby-v1`.
 * Prevents same-tab duplicate channel collisions between `useLiveLobby`,
 * `LiveAlertWatcher`, and `LiveStream` host presence/broadcasts.
 */
export function acquireLiveLobbyBus(): LiveLobbyBusHandle | null {
  if (!isSupabaseConfigured) return null;
  const state = getOrCreateBus();
  state.refCount += 1;
  let released = false;

  return {
    getLives: () => parseActiveLives(state.channel),
    onLives: (fn) => {
      state.metaListeners.add(fn);
      if (state.subscribed) {
        fn(parseActiveLives(state.channel));
      }
      return () => {
        state.metaListeners.delete(fn);
      };
    },
    onLiveStarted: (fn) => {
      state.alertListeners.add(fn);
      return () => {
        state.alertListeners.delete(fn);
      };
    },
    trackHost: async (meta) => {
      const payload = { kind: 'live_host' as const, ...meta };
      state.hostPayload = payload;
      if (state.subscribed) {
        await state.channel.track(payload);
      }
    },
    untrackHost: async () => {
      state.hostPayload = null;
      if (state.subscribed) {
        await state.channel.untrack().catch(() => {});
      }
    },
    announceLiveStarted: async (meta) => {
      if (state.subscribed) {
        await state.channel.send({
          type: 'broadcast',
          event: 'live-started',
          payload: meta,
        });
      } else {
        state.pendingAnnounce = meta;
      }
    },
    release: () => {
      if (released) return;
      released = true;
      state.refCount = Math.max(0, state.refCount - 1);
      if (state.refCount === 0 && bus === state) {
        if (state.reconnectTimer !== null) {
          window.clearTimeout(state.reconnectTimer);
          state.reconnectTimer = null;
        }
        bus = null;
        void supabase.removeChannel(state.channel);
      }
    },
  };
}
