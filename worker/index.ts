interface WorkerEnv {
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
  METERED_DOMAIN?: string;
  METERED_APP_NAME?: string;
  METERED_APP?: string;
  METERED_SECRET_KEY?: string;
  METERED_API_KEY?: string;
  METERED_REGION?: string;
  TURN_CREDENTIAL_TTL_SEC?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
}

interface SanitizedIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const DEFAULT_SUPABASE_URL = 'https://ifzhzahchbssmqzkkclp.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_42p6GjkF2uiDWcRHtU2a2A_MGj_qTrM';
const METERED_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.metered\.live$/i;
const REGION_RE = /^[a-z0-9_]{2,24}$/i;

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      ...extraHeaders,
    },
  });
}

function normalizeMeteredHost(rawDomain: string, rawAppName: string): string {
  const candidate = (rawDomain || rawAppName).trim().toLowerCase();
  if (!candidate) return '';
  let host = candidate.replace(/^https?:\/\//i, '').split('/')[0] || '';
  if (!host.includes('.')) {
    host = `${host}.metered.live`;
  }
  return METERED_HOST_RE.test(host) ? host : '';
}

function sanitizeIceServers(rawList: unknown): SanitizedIceServer[] {
  if (!Array.isArray(rawList)) return [];
  const out: SanitizedIceServer[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawUrls = rec.urls;
    const urls = Array.isArray(rawUrls)
      ? rawUrls
          .map((u) => String(u ?? '').trim())
          .filter((u) => /^(stun|turns?):/i.test(u))
      : typeof rawUrls === 'string' && /^(stun|turns?):/i.test(rawUrls.trim())
        ? rawUrls.trim()
        : '';

    if (!urls || (Array.isArray(urls) && urls.length === 0)) continue;
    const entry: SanitizedIceServer = { urls };
    if (typeof rec.username === 'string' && rec.username.trim()) {
      entry.username = rec.username.trim();
    }
    if (typeof rec.credential === 'string' && rec.credential.trim()) {
      entry.credential = rec.credential.trim();
    }
    out.push(entry);
  }
  return out;
}

function buildFallbackMeteredIceServers(username: string, credential: string): SanitizedIceServer[] {
  return [
    { urls: 'stun:stun.relay.metered.ca:80' },
    { urls: 'turn:global.relay.metered.ca:80', username, credential },
    { urls: 'turn:global.relay.metered.ca:80?transport=tcp', username, credential },
    { urls: 'turn:global.relay.metered.ca:443', username, credential },
    { urls: 'turns:global.relay.metered.ca:443?transport=tcp', username, credential },
  ];
}

async function verifySupabaseUser(authHeader: string, env: WorkerEnv): Promise<{ id: string } | null> {
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const supabaseUrl = (env.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim().replace(/\/+$/, '');
  const apiKey = (env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY).trim();
  if (!supabaseUrl || !apiKey) return null;

  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        Authorization: authHeader,
        apikey: apiKey,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string };
    return data?.id ? { id: String(data.id) } : null;
  } catch {
    return null;
  }
}

async function handleTurnCredentials(request: Request, env: WorkerEnv): Promise<Response> {
  const reqUrl = new URL(request.url);
  const reqOrigin = request.headers.get('Origin');
  const corsHeaders: Record<string, string> = {};

  if (reqOrigin) {
    try {
      const parsedOrigin = new URL(reqOrigin);
      if (parsedOrigin.host !== reqUrl.host) {
        return jsonResponse({ error: 'forbidden_origin' }, 403);
      }
      corsHeaders['Access-Control-Allow-Origin'] = parsedOrigin.origin;
    } catch {
      return jsonResponse({ error: 'forbidden_origin' }, 403);
    }
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405, corsHeaders);
  }

  const user = await verifySupabaseUser(request.headers.get('Authorization') || '', env);
  if (!user) {
    return jsonResponse(
      { error: 'unauthorized', message: 'Sign in required for TURN relay.' },
      401,
      corsHeaders
    );
  }

  const meteredHost = normalizeMeteredHost(
    env.METERED_DOMAIN || '',
    env.METERED_APP_NAME || env.METERED_APP || ''
  );
  const secretKey = (env.METERED_SECRET_KEY || '').trim();
  const apiKey = (env.METERED_API_KEY || '').trim();
  const rawRegion = (env.METERED_REGION || '').trim();
  const regionQuery = rawRegion && REGION_RE.test(rawRegion)
    ? `&region=${encodeURIComponent(rawRegion)}`
    : '';

  const envTtl = Number(env.TURN_CREDENTIAL_TTL_SEC || 3600);
  const ttlSeconds = Number.isFinite(envTtl)
    ? Math.max(60, Math.min(14400, Math.round(envTtl)))
    : 3600;

  if (!meteredHost || (!secretKey && !apiKey)) {
    return jsonResponse(
      {
        error: 'turn_not_configured',
        message: 'Set METERED_DOMAIN and METERED_SECRET_KEY in Cloudflare Worker secrets.',
      },
      503,
      corsHeaders
    );
  }

  try {
    if (secretKey) {
      const label = `tc-${user.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16)}`;
      const createRes = await fetch(
        `https://${meteredHost}/api/v1/turn/credential?secretKey=${encodeURIComponent(secretKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            expiryInSeconds: ttlSeconds,
            label,
          }),
        }
      );

      if (!createRes.ok) {
        return jsonResponse({ error: 'metered_create_failed' }, 502, corsHeaders);
      }

      const created = (await createRes.json()) as {
        apiKey?: string;
        username?: string;
        password?: string;
        expiryInSeconds?: number;
      };

      const effectiveTtl =
        typeof created.expiryInSeconds === 'number' && created.expiryInSeconds > 0
          ? created.expiryInSeconds
          : ttlSeconds;

      let iceServers: SanitizedIceServer[] = [];
      if (created.apiKey) {
        const listRes = await fetch(
          `https://${meteredHost}/api/v1/turn/credentials?apiKey=${encodeURIComponent(created.apiKey)}${regionQuery}`
        );
        if (listRes.ok) {
          iceServers = sanitizeIceServers(await listRes.json());
        }
      }

      if (iceServers.length === 0 && created.username && created.password) {
        iceServers = buildFallbackMeteredIceServers(created.username, created.password);
      }

      if (iceServers.length === 0) {
        return jsonResponse({ error: 'metered_empty_ice_servers' }, 502, corsHeaders);
      }

      return jsonResponse(
        {
          iceServers,
          ttlSeconds: effectiveTtl,
          expiresAt: new Date(Date.now() + effectiveTtl * 1000).toISOString(),
          source: 'metered-ephemeral',
        },
        200,
        corsHeaders
      );
    }

    const listRes = await fetch(
      `https://${meteredHost}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}${regionQuery}`
    );
    if (!listRes.ok) {
      return jsonResponse({ error: 'metered_fetch_failed' }, 502, corsHeaders);
    }
    const iceServers = sanitizeIceServers(await listRes.json());
    if (iceServers.length === 0) {
      return jsonResponse({ error: 'metered_empty_ice_servers' }, 502, corsHeaders);
    }

    return jsonResponse(
      {
        iceServers,
        ttlSeconds: Math.min(ttlSeconds, 300),
        expiresAt: new Date(Date.now() + Math.min(ttlSeconds, 300) * 1000).toISOString(),
        source: 'metered-backend',
      },
      200,
      corsHeaders
    );
  } catch {
    return jsonResponse({ error: 'metered_unreachable' }, 502, corsHeaders);
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/turn-credentials') {
      return handleTurnCredentials(request, env);
    }
    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'not_found' }, 404);
    }
    return env.ASSETS.fetch(request);
  },
};
