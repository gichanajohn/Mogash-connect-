import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_SUPABASE_URL = 'https://ifzhzahchbssmqzkkclp.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_42p6GjkF2uiDWcRHtU2a2A_MGj_qTrM';
const METERED_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.metered\.live$/i;
const REGION_RE = /^[a-z0-9_]{2,24}$/i;

interface SanitizedIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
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

async function verifySupabaseUser(authHeader: string): Promise<{ id: string } | null> {
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    DEFAULT_SUPABASE_URL
  )
    .trim()
    .replace(/\/+$/, '');
  const apiKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_ANON_KEY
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

async function handleTurnCredentialsRequest(
  req: express.Request,
  res: express.Response
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin');

  const reqOrigin = req.headers.origin;
  const reqHost = req.headers.host;
  if (typeof reqOrigin === 'string' && reqHost) {
    try {
      const parsedOrigin = new URL(reqOrigin);
      if (parsedOrigin.host !== reqHost) {
        res.status(403).json({ error: 'forbidden_origin' });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', parsedOrigin.origin);
    } catch {
      res.status(403).json({ error: 'forbidden_origin' });
      return;
    }
  }

  const authHeader = String(req.headers.authorization || '');
  const user = await verifySupabaseUser(authHeader);
  if (!user) {
    res.status(401).json({ error: 'unauthorized', message: 'Sign in required for TURN relay.' });
    return;
  }

  const meteredHost = normalizeMeteredHost(
    process.env.METERED_DOMAIN || '',
    process.env.METERED_APP_NAME || process.env.METERED_APP || ''
  );
  const secretKey = (process.env.METERED_SECRET_KEY || '').trim();
  const apiKey = (process.env.METERED_API_KEY || '').trim();
  const rawRegion = (process.env.METERED_REGION || '').trim();
  const regionQuery = rawRegion && REGION_RE.test(rawRegion)
    ? `&region=${encodeURIComponent(rawRegion)}`
    : '';

  const envTtl = Number(process.env.TURN_CREDENTIAL_TTL_SEC || 3600);
  const ttlSeconds = Number.isFinite(envTtl)
    ? Math.max(60, Math.min(14400, Math.round(envTtl)))
    : 3600;

  if (!meteredHost || (!secretKey && !apiKey)) {
    res.status(503).json({
      error: 'turn_not_configured',
      message: 'Set METERED_DOMAIN and METERED_SECRET_KEY in server environment secrets.',
    });
    return;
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
        res.status(502).json({ error: 'metered_create_failed' });
        return;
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
        res.status(502).json({ error: 'metered_empty_ice_servers' });
        return;
      }

      res.json({
        iceServers,
        ttlSeconds: effectiveTtl,
        expiresAt: new Date(Date.now() + effectiveTtl * 1000).toISOString(),
        source: 'metered-ephemeral',
      });
      return;
    }

    const listRes = await fetch(
      `https://${meteredHost}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}${regionQuery}`
    );
    if (!listRes.ok) {
      res.status(502).json({ error: 'metered_fetch_failed' });
      return;
    }
    const iceServers = sanitizeIceServers(await listRes.json());
    if (iceServers.length === 0) {
      res.status(502).json({ error: 'metered_empty_ice_servers' });
      return;
    }

    res.json({
      iceServers,
      ttlSeconds: Math.min(ttlSeconds, 300),
      expiresAt: new Date(Date.now() + Math.min(ttlSeconds, 300) * 1000).toISOString(),
      source: 'metered-backend',
    });
  } catch {
    res.status(502).json({ error: 'metered_unreachable' });
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  app.post('/api/turn-credentials', (req, res) => {
    void handleTurnCredentialsRequest(req, res);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, { index: false }));
      app.use((req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/api/')) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Theophilux Connect server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
