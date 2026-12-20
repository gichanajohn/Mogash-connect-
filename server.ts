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

interface NormalizedMusicTrack {
  id: string;
  title: string;
  artist: string;
  artistId: string | null;
  artwork: string | null;
  durationSec: number;
  bpm: number | null;
  energy: null;
  explicit: boolean;
  tags: {
    mood: Array<{ id: string; name: string }>;
    genre: Array<{ id: string; name: string }>;
    characteristic: Array<{ id: string; name: string }>;
    instrument: Array<{ id: string; name: string }>;
  };
  instrumental: boolean;
  previewUrl: string | null;
}

const musicResponseCache = new Map<string, { data: unknown; expiresAt: number }>();

const REGION_SEED_QUERIES: Record<string, Array<{ term: string; country: string }>> = {
  kenya: [
    { term: 'Bien Kenya', country: 'KE' },
    { term: 'Sauti Sol', country: 'KE' },
    { term: 'Nyashinski', country: 'KE' },
    { term: 'Otile Brown', country: 'KE' },
    { term: 'Wakadinali', country: 'KE' },
    { term: 'Nviiri the Storyteller', country: 'KE' },
    { term: 'Khaligraph Jones', country: 'KE' },
    { term: 'Nikita Kering', country: 'KE' },
    { term: 'Bensoul', country: 'KE' },
    { term: 'Mejja', country: 'KE' },
    { term: 'Nadia Mukami', country: 'KE' },
    { term: 'Samidoh', country: 'KE' },
    { term: 'Prince Indah', country: 'KE' },
    { term: 'Bahati Kenya', country: 'KE' },
    { term: 'Buruklyn Boyz', country: 'KE' },
    { term: 'Mercy Masika', country: 'KE' },
  ],
  africa: [
    { term: 'Burna Boy', country: 'NG' },
    { term: 'Wizkid', country: 'NG' },
    { term: 'Davido', country: 'NG' },
    { term: 'Rema', country: 'NG' },
    { term: 'Tyla', country: 'ZA' },
    { term: 'Asake', country: 'NG' },
    { term: 'Ayra Starr', country: 'NG' },
    { term: 'Diamond Platnumz', country: 'TZ' },
    { term: 'Harmonize', country: 'TZ' },
    { term: 'Zuchu', country: 'TZ' },
    { term: 'Kabza De Small', country: 'ZA' },
    { term: 'Fally Ipupa', country: 'CD' },
    { term: 'Black Sherif', country: 'GH' },
    { term: 'Sarkodie', country: 'GH' },
    { term: 'Eddy Kenzo', country: 'UG' },
    { term: 'Bruce Melodie', country: 'RW' },
  ],
  world: [
    { term: 'The Weeknd', country: 'US' },
    { term: 'Kendrick Lamar', country: 'US' },
    { term: 'SZA', country: 'US' },
    { term: 'Drake', country: 'US' },
    { term: 'Billie Eilish', country: 'US' },
    { term: 'Bruno Mars', country: 'US' },
    { term: 'Taylor Swift', country: 'US' },
    { term: 'Rihanna', country: 'US' },
    { term: 'Sabrina Carpenter', country: 'US' },
    { term: 'Travis Scott', country: 'US' },
  ],
};

function normalizeItunesResult(item: Record<string, unknown>): NormalizedMusicTrack | null {
  const trackId = Number(item.trackId);
  const previewUrl = typeof item.previewUrl === 'string' ? item.previewUrl.trim() : '';
  const title = typeof item.trackName === 'string' ? item.trackName.trim() : '';
  const artist = typeof item.artistName === 'string' ? item.artistName.trim() : '';
  if (!Number.isFinite(trackId) || trackId <= 0 || !previewUrl || !title || !artist) {
    return null;
  }

  const rawArt = typeof item.artworkUrl100 === 'string' ? item.artworkUrl100.trim() : '';
  const artwork = rawArt ? rawArt.replace('100x100bb', '300x300bb') : null;
  const genreName = typeof item.primaryGenreName === 'string' ? item.primaryGenreName.trim() : '';
  const explicitStr = String(item.trackExplicitness || '').toLowerCase();

  return {
    id: `itunes:${trackId}`,
    title,
    artist,
    artistId: item.artistId ? String(item.artistId) : null,
    artwork,
    durationSec: 30,
    bpm: null,
    energy: null,
    explicit: explicitStr === 'explicit',
    tags: {
      mood: [],
      genre: genreName ? [{ id: genreName.toLowerCase(), name: genreName }] : [],
      characteristic: [],
      instrument: [],
    },
    instrumental: false,
    previewUrl,
  };
}

function normalizeDeezerResult(item: Record<string, unknown>): NormalizedMusicTrack | null {
  const trackId = Number(item.id);
  const previewUrl = typeof item.preview === 'string' ? item.preview.trim() : '';
  const rawTitle = typeof item.title === 'string' ? item.title.trim() : '';
  const rawTitleShort = typeof item.title_short === 'string' ? item.title_short.trim() : '';
  const title = rawTitle || rawTitleShort;
  const artistObj =
    item.artist && typeof item.artist === 'object' ? (item.artist as Record<string, unknown>) : null;
  const artist = typeof artistObj?.name === 'string' ? artistObj.name.trim() : '';
  if (!Number.isFinite(trackId) || trackId <= 0 || !previewUrl || !title || !artist) {
    return null;
  }

  const albumObj =
    item.album && typeof item.album === 'object' ? (item.album as Record<string, unknown>) : null;
  const rawArt =
    (typeof albumObj?.cover_big === 'string' && albumObj.cover_big.trim()) ||
    (typeof albumObj?.cover_medium === 'string' && albumObj.cover_medium.trim()) ||
    (typeof albumObj?.cover === 'string' && albumObj.cover.trim()) ||
    '';
  const artwork = rawArt || null;

  return {
    id: `deezer:${trackId}`,
    title,
    artist,
    artistId: artistObj?.id ? String(artistObj.id) : null,
    artwork,
    durationSec: 30,
    bpm: typeof item.bpm === 'number' && item.bpm > 0 ? Math.round(item.bpm) : null,
    energy: null,
    explicit: Boolean(item.explicit_lyrics),
    tags: {
      mood: [],
      genre: [],
      characteristic: [],
      instrument: [],
    },
    instrumental: false,
    previewUrl,
  };
}

async function fetchItunesQuery(
  term: string,
  country = 'KE',
  limit = 15
): Promise<NormalizedMusicTrack[]> {
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&country=${encodeURIComponent(country)}&limit=${limit}`;
    const resp = await fetch(url);
    if (!resp.ok) return [];
    const data = (await resp.json()) as { results?: Array<Record<string, unknown>> };
    const out: NormalizedMusicTrack[] = [];
    for (const row of data.results ?? []) {
      const normalized = normalizeItunesResult(row);
      if (normalized) out.push(normalized);
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchDeezerQuery(term: string, limit = 35): Promise<NormalizedMusicTrack[]> {
  try {
    const url = `https://api.deezer.com/search?q=${encodeURIComponent(term)}&limit=${limit}`;
    const resp = await fetch(url);
    if (!resp.ok) return [];
    const data = (await resp.json()) as { data?: Array<Record<string, unknown>> };
    const out: NormalizedMusicTrack[] = [];
    for (const row of data.data ?? []) {
      const normalized = normalizeDeezerResult(row);
      if (normalized) out.push(normalized);
    }
    return out;
  } catch {
    return [];
  }
}

function scoreTrackRelevance(track: NormalizedMusicTrack, queryLower: string, tokens: string[]): number {
  const titleLower = track.title.toLowerCase();
  const artistLower = track.artist.toLowerCase();
  const combined = `${titleLower} ${artistLower}`;
  let score = 0;
  if (titleLower === queryLower || artistLower === queryLower) score += 5;
  if (titleLower.startsWith(queryLower) || artistLower.startsWith(queryLower)) score += 3;
  if (combined.includes(queryLower)) score += 2;
  let tokenMatches = 0;
  for (const tok of tokens) {
    if (combined.includes(tok)) tokenMatches += 1;
  }
  if (tokens.length > 0 && tokenMatches === tokens.length) score += 2;
  return score;
}

async function handleMusicSearchRequest(req: express.Request, res: express.Response): Promise<void> {
  const q = String(req.query.q ?? '').trim().slice(0, 120);
  const region = String(req.query.region ?? 'kenya').trim().toLowerCase();
  const limitRaw = Number(req.query.limit ?? 50);
  const limit = Number.isFinite(limitRaw) ? Math.max(5, Math.min(60, Math.round(limitRaw))) : 50;

  const cacheKey = `search:v2:${region}:${q.toLowerCase()}:${limit}`;
  const cached = musicResponseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.data);
    return;
  }

  let tracks: NormalizedMusicTrack[] = [];
  if (q) {
    const storefronts =
      region === 'africa'
        ? ['NG', 'ZA', 'KE', 'TZ', 'GH', 'US', 'GB']
        : region === 'world'
          ? ['US', 'GB', 'KE', 'FR', 'IN', 'JP']
          : ['KE', 'TZ', 'NG', 'US', 'GB'];

    const [deezerBatch, ...itunesBatches] = await Promise.all([
      fetchDeezerQuery(q, Math.min(40, limit)),
      ...storefronts.map((country, idx) =>
        fetchItunesQuery(q, country, idx === 0 ? 25 : 15)
      ),
    ]);

    const seen = new Set<string>();
    const combined: NormalizedMusicTrack[] = [];
    for (const batch of [...itunesBatches.slice(0, 2), deezerBatch, ...itunesBatches.slice(2)]) {
      for (const t of batch) {
        const dedupeKey = `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`;
        if (seen.has(t.id) || seen.has(dedupeKey)) continue;
        seen.add(t.id);
        seen.add(dedupeKey);
        combined.push(t);
      }
    }

    const qLower = q.toLowerCase();
    const tokens = qLower.split(/\s+/).filter(Boolean);
    tracks = combined
      .map((t, idx) => ({ t, idx, score: scoreTrackRelevance(t, qLower, tokens) }))
      .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
      .map((item) => item.t);
  } else {
    const seeds = REGION_SEED_QUERIES[region] ?? REGION_SEED_QUERIES.kenya;
    const perSeedLimit = 4;
    const batches = await Promise.all(
      seeds.map((s) => fetchItunesQuery(s.term, s.country, perSeedLimit))
    );
    const seen = new Set<string>();
    // Interleave tracks across artists so the feed feels varied and chart-like
    for (let rank = 0; rank < perSeedLimit; rank++) {
      for (const batch of batches) {
        const t = batch[rank];
        if (!t) continue;
        const dedupeKey = `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`;
        if (seen.has(t.id) || seen.has(dedupeKey)) continue;
        seen.add(t.id);
        seen.add(dedupeKey);
        tracks.push(t);
      }
    }
  }

  const payload = { tracks: tracks.slice(0, limit) };
  if (tracks.length > 0) {
    musicResponseCache.set(cacheKey, { data: payload, expiresAt: Date.now() + 10 * 60_000 });
  }
  res.json(payload);
}

async function handleMusicLookupRequest(req: express.Request, res: express.Response): Promise<void> {
  const rawIds = String(req.query.ids ?? '').trim();
  const parsedTokens = rawIds
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 25);

  const itunesIds: string[] = [];
  const deezerIds: string[] = [];
  for (const tok of parsedTokens) {
    if (/^deezer:\d+$/i.test(tok)) {
      deezerIds.push(tok.replace(/^deezer:/i, ''));
    } else if (/^itunes:\d+$/i.test(tok) || /^\d+$/.test(tok)) {
      itunesIds.push(tok.replace(/^itunes:/i, ''));
    }
  }

  if (itunesIds.length === 0 && deezerIds.length === 0) {
    res.json({ tracks: [] });
    return;
  }

  const cacheKey = `lookup:v2:${itunesIds.join(',')}|${deezerIds.join(',')}`;
  const cached = musicResponseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.data);
    return;
  }

  try {
    const tracks: NormalizedMusicTrack[] = [];

    const [itunesRes, ...deezerResults] = await Promise.all([
      itunesIds.length > 0
        ? fetch(`https://itunes.apple.com/lookup?id=${itunesIds.join(',')}`)
            .then((r) => (r.ok ? (r.json() as Promise<{ results?: Array<Record<string, unknown>> }>) : null))
            .catch(() => null)
        : Promise.resolve(null),
      ...deezerIds.map((dzId) =>
        fetch(`https://api.deezer.com/track/${dzId}`)
          .then((r) => (r.ok ? (r.json() as Promise<Record<string, unknown>>) : null))
          .catch(() => null)
      ),
    ]);

    for (const row of itunesRes?.results ?? []) {
      const normalized = normalizeItunesResult(row);
      if (normalized) tracks.push(normalized);
    }
    for (const row of deezerResults) {
      if (!row) continue;
      const normalized = normalizeDeezerResult(row);
      if (normalized) tracks.push(normalized);
    }

    const payload = { tracks };
    if (tracks.length > 0) {
      musicResponseCache.set(cacheKey, { data: payload, expiresAt: Date.now() + 3 * 60_000 });
    }
    res.json(payload);
  } catch {
    res.json({ tracks: [] });
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  app.post('/api/turn-credentials', (req, res) => {
    void handleTurnCredentialsRequest(req, res);
  });

  app.get('/api/music/search', (req, res) => {
    void handleMusicSearchRequest(req, res);
  });

  app.get('/api/music/lookup', (req, res) => {
    void handleMusicLookupRequest(req, res);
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
