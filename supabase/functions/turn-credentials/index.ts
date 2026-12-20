// ============================================================================
// THEOPHILUX CONNECT - SUPABASE EDGE FUNCTION: turn-credentials
// Issues temporary, auto-expiring Metered TURN credentials strictly to
// authenticated Supabase users. Permanent Metered keys never touch the browser.
//
// Required Secrets (Supabase -> Edge Functions -> Secrets):
//   METERED_DOMAIN      (e.g. "myapp.metered.live" or "myapp")
//   METERED_SECRET_KEY  (Recommended: mints short-lived credentials via Metered API)
//     -- OR --
//   METERED_API_KEY     (Fetched server-side if using a Metered TURN API key)
//
// Optional Secrets:
//   TURN_CREDENTIAL_TTL_SEC  (Default: 3600 seconds / 1 hour, clamped 60..14400)
//   METERED_REGION           (e.g. "eu", "us_east", "asia")
//   ALLOWED_ORIGIN           (Optional comma-separated origins to permit)
// ============================================================================

interface SanitizedIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const METERED_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.metered\.live$/i;
const REGION_RE = /^[a-z0-9_]{2,24}$/i;

function resolveAllowedOrigin(req: Request): string | null {
  const origin = req.headers.get('origin') || req.headers.get('Origin');
  if (!origin) return null;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return null;
  }

  const configured = (Deno.env.get('ALLOWED_ORIGIN') || '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

  if (configured.includes(parsed.origin)) {
    return parsed.origin;
  }

  const host = parsed.hostname.toLowerCase();
  const isDevLocal =
    parsed.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1');
  const isTrustedHost =
    parsed.protocol === 'https:' &&
    (host.endsWith('.run.app') ||
      host.endsWith('.workers.dev') ||
      host.endsWith('.pages.dev') ||
      host.endsWith('.supabase.co'));

  if (isDevLocal || isTrustedHost) {
    return parsed.origin;
  }

  const reqHost = new URL(req.url).host.toLowerCase();
  if (parsed.host.toLowerCase() === reqHost) {
    return parsed.origin;
  }
  return null;
}

function buildCorsHeaders(allowedOrigin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
  }
  return headers;
}

function json(body: unknown, status = 200, corsHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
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

async function verifyAuthUser(req: Request): Promise<{ id: string } | null> {
  const authHeader = req.headers.get('Authorization') || req.headers.get('authorization') || '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;

  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim().replace(/\/+$/, '');
  const apiKey = (
    Deno.env.get('SUPABASE_ANON_KEY') ||
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
    ''
  ).trim();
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

Deno.serve(async (req: Request) => {
  const allowedOrigin = resolveAllowedOrigin(req);
  const corsHeaders = buildCorsHeaders(allowedOrigin);

  if (req.headers.get('origin') && !allowedOrigin) {
    return json({ error: 'forbidden_origin' }, 403);
  }

  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405, corsHeaders);
  }

  const user = await verifyAuthUser(req);
  if (!user) {
    return json({ error: 'unauthorized', message: 'Please log in again.' }, 401, corsHeaders);
  }

  const meteredHost = normalizeMeteredHost(
    Deno.env.get('METERED_DOMAIN') || '',
    Deno.env.get('METERED_APP_NAME') || Deno.env.get('METERED_APP') || ''
  );
  const secretKey = (Deno.env.get('METERED_SECRET_KEY') || '').trim();
  const apiKey = (Deno.env.get('METERED_API_KEY') || '').trim();
  const rawRegion = (Deno.env.get('METERED_REGION') || '').trim();
  const regionQuery = rawRegion && REGION_RE.test(rawRegion)
    ? `&region=${encodeURIComponent(rawRegion)}`
    : '';

  const envTtl = Number(Deno.env.get('TURN_CREDENTIAL_TTL_SEC') || 3600);
  const ttlSeconds = Number.isFinite(envTtl)
    ? Math.max(60, Math.min(14400, Math.round(envTtl)))
    : 3600;

  if (!meteredHost || (!secretKey && !apiKey)) {
    return json(
      {
        error: 'turn_not_configured',
        message: 'Set METERED_DOMAIN and METERED_SECRET_KEY in Supabase Edge Function secrets.',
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
        return json({ error: 'metered_create_failed' }, 502, corsHeaders);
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
        return json({ error: 'metered_empty_ice_servers' }, 502, corsHeaders);
      }

      return json(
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
      return json({ error: 'metered_fetch_failed' }, 502, corsHeaders);
    }
    const iceServers = sanitizeIceServers(await listRes.json());
    if (iceServers.length === 0) {
      return json({ error: 'metered_empty_ice_servers' }, 502, corsHeaders);
    }

    return json(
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
    return json({ error: 'metered_unreachable' }, 502, corsHeaders);
  }
});
