import type { RealtimeChannel } from '@supabase/supabase-js';
import { getTournamentLiveChannelName } from './tournamentLive';
import { isSupabaseConfigured, supabase } from './supabase';

type BroadcastHandler = (payload: unknown) => void;

interface BusEntry {
  tournamentId: string;
  channelName: string;
  channel: RealtimeChannel;
  refCount: number;
  subscribed: boolean;
  listeners: Map<string, Set<BroadcastHandler>>;
  pendingSends: Array<{ event: string; payload: unknown }>;
  registeredEvents: Set<string>;
}

const buses = new Map<string, BusEntry>();

function ensureEventBound(entry: BusEntry, event: string) {
  if (entry.registeredEvents.has(event)) return;
  entry.registeredEvents.add(event);
  entry.channel.on('broadcast', { event }, (msg) => {
    const handlers = entry.listeners.get(event);
    if (!handlers || handlers.size === 0) return;
    handlers.forEach((fn) => {
      try {
        fn(msg.payload);
      } catch {
        // Keep other listeners healthy if one handler throws
      }
    });
  });
}

const KNOWN_SIGNAL_EVENTS = [
  'cam:hello',
  'cam:leave',
  'admin:request-cam',
  'rtc:offer',
  'rtc:answer',
  'rtc:ice',
];

function createOrGetBus(tournamentId: string): BusEntry {
  const existing = buses.get(tournamentId);
  if (existing) {
    return existing;
  }

  const channelName = getTournamentLiveChannelName(tournamentId);
  const channel = supabase.channel(channelName, {
    config: { broadcast: { self: false } },
  });

  const entry: BusEntry = {
    tournamentId,
    channelName,
    channel,
    refCount: 0,
    subscribed: false,
    listeners: new Map(),
    pendingSends: [],
    registeredEvents: new Set(),
  };

  for (const evt of KNOWN_SIGNAL_EVENTS) {
    ensureEventBound(entry, evt);
  }

  buses.set(tournamentId, entry);

  let reconnectTimer: number | null = null;
  const handleStatus = (status: string) => {
    if (status === 'SUBSCRIBED') {
      entry.subscribed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      const queued = entry.pendingSends.splice(0, entry.pendingSends.length);
      for (const item of queued) {
        void entry.channel.send({
          type: 'broadcast',
          event: item.event,
          payload: item.payload,
        });
      }
      const subHandlers = entry.listeners.get('__subscribed__');
      if (subHandlers) {
        subHandlers.forEach((fn) => {
          try {
            fn(null);
          } catch {
            // ignore
          }
        });
      }
    } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      entry.subscribed = false;
      if (entry.refCount > 0 && buses.get(tournamentId) === entry && reconnectTimer === null) {
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          if (entry.refCount > 0 && buses.get(tournamentId) === entry && !entry.subscribed) {
            try {
              void entry.channel.subscribe(handleStatus);
            } catch {
              // ignore transient retry error
            }
          }
        }, 2500);
      }
    }
  };

  void channel.subscribe(handleStatus);

  return entry;
}

export interface TournamentSignalBusHandle {
  on: (event: string, handler: BroadcastHandler) => () => void;
  onSubscribed: (handler: () => void) => () => void;
  send: (event: string, payload: unknown) => Promise<void>;
  isSubscribed: () => boolean;
  release: () => void;
}

/**
 * Shared single-channel WebRTC signaling bus per tournamentId.
 * Prevents same-tab duplicate `supabase.channel(topic)` collisions between outgoing
 * `useTournamentLiveCam` and incoming `useTournamentPeerReceivers` / Studio.
 */
export function acquireTournamentSignalBus(
  tournamentId: string
): TournamentSignalBusHandle | null {
  if (!tournamentId || !isSupabaseConfigured) return null;

  const entry = createOrGetBus(tournamentId);
  entry.refCount += 1;

  let released = false;

  const on = (event: string, handler: BroadcastHandler): (() => void) => {
    ensureEventBound(entry, event);
    let set = entry.listeners.get(event);
    if (!set) {
      set = new Set();
      entry.listeners.set(event, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  };

  const onSubscribed = (handler: () => void): (() => void) => {
    if (entry.subscribed) {
      window.setTimeout(() => {
        if (!released) handler();
      }, 0);
    }
    return on('__subscribed__', handler);
  };

  const send = async (event: string, payload: unknown): Promise<void> => {
    if (!entry.subscribed) {
      entry.pendingSends.push({ event, payload });
      return;
    }
    await entry.channel.send({
      type: 'broadcast',
      event,
      payload,
    });
  };

  const release = () => {
    if (released) return;
    released = true;
    entry.refCount = Math.max(0, entry.refCount - 1);
    if (entry.refCount === 0) {
      buses.delete(tournamentId);
      entry.listeners.clear();
      entry.pendingSends.length = 0;
      void supabase.removeChannel(entry.channel);
    }
  };

  return {
    on,
    onSubscribed,
    send,
    isSubscribed: () => entry.subscribed,
    release,
  };
}
