import { useEffect, useState } from 'react';
import type { LiveBroadcastMeta } from '../lib/liveBroadcast';
import { acquireLiveLobbyBus } from '../lib/liveLobbyBus';
import { isSupabaseConfigured } from '../lib/supabase';

/**
 * Tracks all real, currently active Live Broadcasts via the shared Live Lobby bus.
 * Rooms disappear automatically if the host ends the stream or disconnects.
 */
export function useLiveLobby(): { activeLives: LiveBroadcastMeta[]; loading: boolean } {
  const [activeLives, setActiveLives] = useState<LiveBroadcastMeta[]>([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    const bus = acquireLiveLobbyBus();
    if (!bus) {
      setActiveLives([]);
      setLoading(false);
      return;
    }

    const unsub = bus.onLives((lives) => {
      setActiveLives(lives);
      setLoading(false);
    });

    const fallbackTimer = window.setTimeout(() => {
      setLoading(false);
    }, 2500);

    return () => {
      window.clearTimeout(fallbackTimer);
      unsub();
      bus.release();
    };
  }, []);

  return { activeLives, loading };
}
