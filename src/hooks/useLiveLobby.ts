import { useEffect, useState } from 'react';
import { LIVE_LOBBY_CHANNEL, type LiveBroadcastMeta } from '../lib/liveBroadcast';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

/**
 * Tracks all real, currently active Live Broadcasts via Supabase Realtime Presence.
 * Rooms disappear automatically if the host ends the stream or disconnects.
 */
export function useLiveLobby(): { activeLives: LiveBroadcastMeta[]; loading: boolean } {
  const [activeLives, setActiveLives] = useState<LiveBroadcastMeta[]>([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setActiveLives([]);
      setLoading(false);
      return;
    }

    const channel = supabase.channel(LIVE_LOBBY_CHANNEL, {
      config: {
        presence: { key: `observer-${Math.random().toString(36).slice(2, 9)}` },
      },
    });

    const syncRooms = () => {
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

      const list = Array.from(byRoom.values()).sort((a, b) => b.startedAtMs - a.startedAtMs);
      setActiveLives(list);
      setLoading(false);
    };

    channel
      .on('presence', { event: 'sync' }, syncRooms)
      .on('presence', { event: 'join' }, syncRooms)
      .on('presence', { event: 'leave' }, syncRooms)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          syncRooms();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setLoading(false);
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  return { activeLives, loading };
}
