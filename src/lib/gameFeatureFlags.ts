import { isSupabaseConfigured, supabase } from './supabase';

const STORAGE_KEY = 'tc_games_live_stream_v1';
const WINDOW_EVENT = 'tc:games-live-stream-changed';
const REALTIME_CHANNEL = 'platform:feature_flags';
const FLAG_KEY = 'games_live_stream';

interface StoredFlagState {
  enabled: boolean;
  updatedAt: number;
}

function readStoredState(): StoredFlagState {
  if (typeof window === 'undefined') {
    return { enabled: true, updatedAt: 0 };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { enabled: true, updatedAt: 0 };
    const parsed = JSON.parse(raw) as Partial<StoredFlagState>;
    if (typeof parsed.enabled === 'boolean') {
      return {
        enabled: parsed.enabled,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { enabled: true, updatedAt: 0 };
}

function writeStoredState(enabled: boolean, updatedAt: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ enabled, updatedAt }));
  } catch {
    // ignore storage quota errors
  }
}

let currentState: StoredFlagState = readStoredState();
const listeners = new Set<(enabled: boolean) => void>();
let realtimeChannel: ReturnType<typeof supabase.channel> | null = null;
let realtimeActive = false;
let windowListenerBound = false;

function notifyListeners(enabled: boolean, updatedAt: number): void {
  if (updatedAt > 0 && updatedAt < currentState.updatedAt) {
    return;
  }
  const changed = currentState.enabled !== enabled;
  currentState = {
    enabled,
    updatedAt: Math.max(updatedAt, currentState.updatedAt),
  };
  writeStoredState(currentState.enabled, currentState.updatedAt);

  if (changed && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(WINDOW_EVENT, { detail: { enabled: currentState.enabled } })
    );
  }
  listeners.forEach((cb) => {
    try {
      cb(currentState.enabled);
    } catch {
      // ignore subscriber errors
    }
  });
}

function ensureSharedSubscriptions(): void {
  if (typeof window !== 'undefined' && !windowListenerBound) {
    windowListenerBound = true;
    window.addEventListener('storage', (ev) => {
      if (ev.key !== STORAGE_KEY || !ev.newValue) return;
      try {
        const parsed = JSON.parse(ev.newValue) as Partial<StoredFlagState>;
        if (typeof parsed.enabled === 'boolean') {
          notifyListeners(
            parsed.enabled,
            typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now()
          );
        }
      } catch {
        // ignore
      }
    });
  }

  if (isSupabaseConfigured && !realtimeActive) {
    realtimeActive = true;
    const ch = supabase.channel(REALTIME_CHANNEL, {
      config: { broadcast: { self: false } },
    });
    realtimeChannel = ch;

    ch.on('broadcast', { event: 'games_live_stream:set' }, ({ payload }) => {
      const p = payload as { enabled?: unknown; updatedAt?: unknown } | null;
      if (typeof p?.enabled === 'boolean') {
        const ts = typeof p.updatedAt === 'number' ? p.updatedAt : Date.now();
        notifyListeners(p.enabled, ts);
      }
    })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'platform_feature_flags',
          filter: `key=eq.${FLAG_KEY}`,
        },
        (payload) => {
          const row = payload.new as { enabled?: unknown; updated_at?: unknown } | undefined;
          if (typeof row?.enabled === 'boolean') {
            const ts =
              typeof row.updated_at === 'string'
                ? Date.parse(row.updated_at) || Date.now()
                : Date.now();
            notifyListeners(row.enabled, ts);
          }
        }
      )
      .subscribe();
  }
}

export function getCachedGamesLiveStreamFlag(): boolean {
  return currentState.enabled;
}

export async function fetchGamesLiveStreamFlag(): Promise<boolean> {
  let serverState: StoredFlagState | null = null;
  let dbState: StoredFlagState | null = null;

  const [apiResult, dbResult] = await Promise.allSettled([
    fetch('/api/admin/games-live-stream', { cache: 'no-store' }),
    isSupabaseConfigured
      ? supabase
          .from('platform_feature_flags')
          .select('enabled, updated_at')
          .eq('key', FLAG_KEY)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (apiResult.status === 'fulfilled' && apiResult.value.ok) {
    try {
      const json = (await apiResult.value.json()) as {
        enabled?: unknown;
        updatedAt?: unknown;
      };
      if (typeof json.enabled === 'boolean') {
        serverState = {
          enabled: json.enabled,
          updatedAt: typeof json.updatedAt === 'number' ? json.updatedAt : 0,
        };
      }
    } catch {
      // ignore invalid json
    }
  }

  if (dbResult.status === 'fulfilled') {
    const res = dbResult.value as {
      data?: { enabled?: unknown; updated_at?: unknown } | null;
      error?: unknown;
    };
    if (!res.error && res.data && typeof res.data.enabled === 'boolean') {
      const parsedTs =
        typeof res.data.updated_at === 'string' ? Date.parse(res.data.updated_at) : 0;
      dbState = {
        enabled: res.data.enabled,
        updatedAt: Number.isFinite(parsedTs) ? parsedTs : 0,
      };
    }
  }

  // Pick the most authoritative/recent persisted source:
  // If server was explicitly updated more recently (e.g., before SQL is run), respect it;
  // otherwise prefer DB when present.
  let chosen: StoredFlagState | null = null;
  if (serverState && dbState) {
    chosen = serverState.updatedAt > dbState.updatedAt ? serverState : dbState;
  } else if (serverState && serverState.updatedAt > 0) {
    chosen = serverState;
  } else if (dbState) {
    chosen = dbState;
  } else if (serverState) {
    chosen = serverState;
  }

  if (chosen) {
    notifyListeners(chosen.enabled, chosen.updatedAt || Date.now());
  }

  return currentState.enabled;
}

export async function setGamesLiveStreamFlag(
  nextEnabled: boolean
): Promise<{ ok: boolean; dbSynced: boolean; error?: string }> {
  const prev = { ...currentState };
  const now = Date.now();
  notifyListeners(nextEnabled, now);

  let serverOk = false;
  let dbSynced = false;
  let errMsg = '';

  let accessToken = '';
  if (isSupabaseConfigured) {
    try {
      const { data } = await supabase.auth.getSession();
      accessToken = data.session?.access_token ?? '';
    } catch {
      // ignore
    }
  }

  // 1. Persist via backend admin endpoint (works immediately on the server)
  try {
    const res = await fetch('/api/admin/games-live-stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ enabled: nextEnabled }),
    });
    if (res.ok) {
      serverOk = true;
    } else {
      const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      errMsg = body?.message || body?.error || 'Admin permission required.';
    }
  } catch {
    // ignore network failure and check DB RPC
  }

  // 2. Persist via Supabase Founder Admin RPC (persists across deployments when SQL is installed)
  if (isSupabaseConfigured) {
    try {
      const { error } = await supabase.rpc('admin_set_games_live_stream', {
        p_enabled: nextEnabled,
      });
      if (!error) {
        dbSynced = true;
      }
    } catch {
      // ignore if SQL migration has not been run yet
    }
  }

  if (!serverOk && !dbSynced) {
    currentState = prev;
    writeStoredState(prev.enabled, prev.updatedAt);
    listeners.forEach((cb) => cb(prev.enabled));
    return {
      ok: false,
      dbSynced: false,
      error: errMsg || 'Could not update Games Live Stream switch.',
    };
  }

  // 3. Broadcast instant real-time update to all open game tabs
  if (isSupabaseConfigured) {
    ensureSharedSubscriptions();
    try {
      await realtimeChannel?.send({
        type: 'broadcast',
        event: 'games_live_stream:set',
        payload: { enabled: nextEnabled, updatedAt: now },
      });
    } catch {
      // ignore broadcast errors
    }
  }

  return { ok: true, dbSynced };
}

export function subscribeGamesLiveStreamFlag(onChange: (enabled: boolean) => void): () => void {
  ensureSharedSubscriptions();
  listeners.add(onChange);
  onChange(currentState.enabled);

  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0 && realtimeChannel) {
      const ch = realtimeChannel;
      realtimeChannel = null;
      realtimeActive = false;
      void supabase.removeChannel(ch);
    }
  };
}
