import dns from 'dns';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

// Prevent Node.js fetch from stalling on unreachable IPv6 routes behind HTTP proxies
dns.setDefaultResultOrder('ipv4first');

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

const FOUNDER_EMAIL = 'mogakatheophilus310@gmail.com';
const FEATURE_FLAGS_DIR = path.resolve(__dirname, '.data');
const FEATURE_FLAGS_FILE = path.resolve(FEATURE_FLAGS_DIR, 'feature_flags.json');

interface GamesLiveStreamFlagRecord {
  enabled: boolean;
  updatedAt: number;
}

let gamesLiveStreamCache: GamesLiveStreamFlagRecord | null = null;

function readGamesLiveStreamFlag(): GamesLiveStreamFlagRecord {
  if (gamesLiveStreamCache) return gamesLiveStreamCache;
  try {
    if (fs.existsSync(FEATURE_FLAGS_FILE)) {
      const raw = fs.readFileSync(FEATURE_FLAGS_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<GamesLiveStreamFlagRecord>;
      if (typeof parsed.enabled === 'boolean') {
        gamesLiveStreamCache = {
          enabled: parsed.enabled,
          updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
        };
        return gamesLiveStreamCache;
      }
    }
  } catch {
    // ignore read/parse error and fallback to default enabled state
  }
  gamesLiveStreamCache = { enabled: true, updatedAt: 0 };
  return gamesLiveStreamCache;
}

function writeGamesLiveStreamFlag(enabled: boolean): GamesLiveStreamFlagRecord {
  const next: GamesLiveStreamFlagRecord = {
    enabled,
    updatedAt: Date.now(),
  };
  gamesLiveStreamCache = next;
  try {
    fs.mkdirSync(FEATURE_FLAGS_DIR, { recursive: true });
    fs.writeFileSync(FEATURE_FLAGS_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // keep in-memory cache if disk write is restricted
  }
  return next;
}

async function verifySupabaseUser(
  authHeader: string
): Promise<{ id: string; email: string } | null> {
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
      signal: AbortSignal.timeout(8_000),
      headers: {
        Authorization: authHeader,
        apikey: apiKey,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string; email?: string };
    return data?.id
      ? {
          id: String(data.id),
          email: typeof data.email === 'string' ? data.email.trim().toLowerCase() : '',
        }
      : null;
  } catch {
    return null;
  }
}

async function handleGetGamesLiveStreamFlag(
  _req: express.Request,
  res: express.Response
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.json(readGamesLiveStreamFlag());
}

async function handleSetGamesLiveStreamFlag(
  req: express.Request,
  res: express.Response
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin');

  const reqOrigin = req.headers.origin;
  if (typeof reqOrigin === 'string') {
    try {
      const parsedOrigin = new URL(reqOrigin);
      const isAllowedScheme =
        parsedOrigin.protocol === 'https:' ||
        parsedOrigin.hostname === 'localhost' ||
        parsedOrigin.hostname === '127.0.0.1';
      if (!isAllowedScheme) {
        res.status(403).json({ error: 'forbidden_origin' });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', parsedOrigin.origin);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    } catch {
      res.status(403).json({ error: 'forbidden_origin' });
      return;
    }
  }

  const authHeader = String(req.headers.authorization || '');
  const user = await verifySupabaseUser(authHeader);
  if (!user) {
    res.status(401).json({ error: 'unauthorized', message: 'Sign in required.' });
    return;
  }
  if (user.email !== FOUNDER_EMAIL) {
    res.status(403).json({ error: 'forbidden', message: 'Founder Admin only.' });
    return;
  }

  const body = req.body as { enabled?: unknown } | undefined;
  if (!body || typeof body.enabled !== 'boolean') {
    res.status(400).json({ error: 'invalid_payload', message: 'Expected boolean enabled flag.' });
    return;
  }

  const saved = writeGamesLiveStreamFlag(body.enabled);
  res.json({ ok: true, enabled: saved.enabled, updatedAt: saved.updatedAt });
}

const MTAA_HUB_FLAG_FILE = path.resolve(FEATURE_FLAGS_DIR, 'mtaa_hub_flag.json');
let mtaaHubFlagCache: GamesLiveStreamFlagRecord | null = null;

function readMtaaHubFlag(): GamesLiveStreamFlagRecord {
  if (mtaaHubFlagCache) return mtaaHubFlagCache;
  try {
    if (fs.existsSync(MTAA_HUB_FLAG_FILE)) {
      const parsed = JSON.parse(
        fs.readFileSync(MTAA_HUB_FLAG_FILE, 'utf8')
      ) as Partial<GamesLiveStreamFlagRecord>;
      if (typeof parsed.enabled === 'boolean') {
        mtaaHubFlagCache = {
          enabled: parsed.enabled,
          updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
        };
        return mtaaHubFlagCache;
      }
    }
  } catch {
    // ignore read error
  }
  mtaaHubFlagCache = { enabled: true, updatedAt: 0 };
  return mtaaHubFlagCache;
}

function writeMtaaHubFlag(enabled: boolean): GamesLiveStreamFlagRecord {
  const next: GamesLiveStreamFlagRecord = { enabled, updatedAt: Date.now() };
  mtaaHubFlagCache = next;
  try {
    fs.mkdirSync(FEATURE_FLAGS_DIR, { recursive: true });
    fs.writeFileSync(MTAA_HUB_FLAG_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // ignore write restriction
  }
  return next;
}

async function handleGetMtaaHubFlag(
  _req: express.Request,
  res: express.Response
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.json(readMtaaHubFlag());
}

async function handleSetMtaaHubFlag(
  req: express.Request,
  res: express.Response
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin');

  const reqOrigin = req.headers.origin;
  if (typeof reqOrigin === 'string') {
    try {
      const parsedOrigin = new URL(reqOrigin);
      const isAllowedScheme =
        parsedOrigin.protocol === 'https:' ||
        parsedOrigin.hostname === 'localhost' ||
        parsedOrigin.hostname === '127.0.0.1';
      if (!isAllowedScheme) {
        res.status(403).json({ error: 'forbidden_origin' });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', parsedOrigin.origin);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    } catch {
      res.status(403).json({ error: 'forbidden_origin' });
      return;
    }
  }

  const user = await verifySupabaseUser(String(req.headers.authorization || ''));
  if (!user) {
    res.status(401).json({ error: 'unauthorized', message: 'Sign in required.' });
    return;
  }
  if (user.email !== FOUNDER_EMAIL) {
    res.status(403).json({ error: 'forbidden', message: 'Founder Admin only.' });
    return;
  }

  const body = req.body as { enabled?: unknown } | undefined;
  if (!body || typeof body.enabled !== 'boolean') {
    res.status(400).json({ error: 'invalid_payload', message: 'Expected boolean enabled flag.' });
    return;
  }

  const saved = writeMtaaHubFlag(body.enabled);
  res.json({ ok: true, enabled: saved.enabled, updatedAt: saved.updatedAt });
}

function quickServerMtaaSafetyCheck(text: string): {
  flagged: boolean;
  severity: 'low' | 'medium' | 'high';
  reason: string;
} {
  const lower = text.toLowerCase();
  const patterns: Array<{ re: RegExp; reason: string }> = [
    {
      re: /send\s+(deposit|fee|fare|mpesa|m-pesa)\s+first|pay\s+before\s+viewing/i,
      reason: 'Asks buyers to send a deposit or fee before viewing.',
    },
    {
      re: /double\s+your\s+money|guaranteed\s+returns?|quick\s+money|wash\s+wash/i,
      reason: 'Matches high-risk money-doubling or investment scam language.',
    },
    {
      re: /fake\s+(id|passport|receipt|mpesa|m-pesa|degrees?)|stolen\s+(phone|iphone|laptop)/i,
      reason: 'References forged documents or stolen electronics.',
    },
    {
      re: /crypto\s+multiplier|whatsapp\s+investment\s+group|send\s+pin|mpesa\s+pin/i,
      reason: 'Contains suspicious financial or credential-harvesting language.',
    },
  ];
  for (const p of patterns) {
    if (p.re.test(lower)) {
      return { flagged: true, severity: 'high', reason: p.reason };
    }
  }
  return { flagged: false, severity: 'low', reason: '' };
}

async function handleAiMtaaPolish(req: express.Request, res: express.Response): Promise<void> {
  const user = await authorizeAiRequest(req, res);
  if (!user) return;

  const body = (req.body ?? {}) as Record<string, unknown>;
  const kind = body.kind === 'event' ? 'event' : 'listing';
  const draftTitle = String(body.title ?? '').trim().slice(0, 120);
  const draftDesc = String(body.description ?? '').trim().slice(0, 900);
  const category = String(body.category ?? 'general').trim().slice(0, 40);
  const county = String(body.county ?? 'Nairobi').trim().slice(0, 40);
  const vibe = body.vibe === 'sheng' ? 'sheng' : 'clean';
  const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : 'image/jpeg';
  const validImage =
    rawBase64.length > 100 &&
    rawBase64.length < 1_400_000 &&
    /^image\/(jpeg|jpg|png|webp)$/.test(rawMime);

  if (!draftTitle && !draftDesc && !validImage) {
    res.status(400).json({
      error: 'invalid_input',
      message: 'Add a quick title, note, or photo first so AI can polish it.',
    });
    return;
  }

  const localSafety = quickServerMtaaSafetyCheck(`${draftTitle} ${draftDesc}`);
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ai_not_configured',
      message: 'AI assistant is not configured yet.',
    });
    return;
  }

  const styleGuide =
    vibe === 'sheng'
      ? 'natural, welcoming Kenyan Sheng blended smoothly with clear English (no profanity or unreadable slang)'
      : 'clean, crisp, trustworthy everyday Kenyan English';

  const promptText = `You are polishing a ${kind === 'event' ? 'local community event' : 'local marketplace listing'} for Mtaa Hub inside Theophilux Connect (Kenya).
County: ${county}
Category: ${category}
Draft title: "${draftTitle || '(not provided)'}"
Draft notes: "${draftDesc || '(not provided)'}"
Tone: ${styleGuide}

Return JSON with:
- title: catchy concise headline (max 70 chars)
- description: clear, honest 2-4 sentence description (max 420 chars) — never invent specs or prices not implied
- tags: 3-4 short lowercase tags without #
- suggestedPriceMin: realistic Kenya Shillings minimum price integer (or 0 if free event / unknown)
- suggestedPriceMax: realistic Kenya Shillings maximum price integer (or 0 if free event / unknown)
- altText: crisp accessibility description of the photo (or brief summary if no photo)
- flagged: true ONLY if clearly fraudulent, illegal, asking deposit before viewing, or unsafe
- flagReason: short explanation if flagged, otherwise empty string`;

  const inputPayload: Parameters<GoogleGenAI['interactions']['create']>[0]['input'] = validImage
    ? [
        { type: 'text', text: promptText },
        { type: 'image', data: rawBase64, mime_type: rawMime },
      ]
    : promptText;

  try {
    const parsed = await runAiJson<{
      title?: unknown;
      description?: unknown;
      tags?: unknown;
      suggestedPriceMin?: unknown;
      suggestedPriceMax?: unknown;
      altText?: unknown;
      flagged?: unknown;
      flagReason?: unknown;
    }>(ai, {
      system_instruction:
        'You are a helpful Kenyan local marketplace editor and safety reviewer. Return ONLY valid JSON matching the requested schema.',
      input: inputPayload,
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } },
          suggestedPriceMin: { type: 'number' },
          suggestedPriceMax: { type: 'number' },
          altText: { type: 'string' },
          flagged: { type: 'boolean' },
          flagReason: { type: 'string' },
        },
        required: ['title', 'description', 'tags', 'flagged', 'flagReason'],
      },
    });

    const aiFlagged = Boolean(parsed.flagged) || localSafety.flagged;
    const aiReason =
      localSafety.flagged
        ? localSafety.reason
        : String(parsed.flagReason ?? '').trim().slice(0, 200);

    res.json({
      title: String(parsed.title ?? draftTitle).trim().slice(0, 90) || draftTitle,
      description: String(parsed.description ?? draftDesc).trim().slice(0, 950) || draftDesc,
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.map((t) => String(t ?? '').trim().toLowerCase().replace(/^#/, '')).filter(Boolean).slice(0, 5)
        : [],
      suggestedPriceMin:
        typeof parsed.suggestedPriceMin === 'number' && Number.isFinite(parsed.suggestedPriceMin) && parsed.suggestedPriceMin > 0
          ? Math.round(parsed.suggestedPriceMin)
          : null,
      suggestedPriceMax:
        typeof parsed.suggestedPriceMax === 'number' && Number.isFinite(parsed.suggestedPriceMax) && parsed.suggestedPriceMax > 0
          ? Math.round(parsed.suggestedPriceMax)
          : null,
      altText: String(parsed.altText ?? '').trim().slice(0, 180),
      safetyFlag: {
        flagged: aiFlagged,
        reason: aiFlagged ? aiReason || 'Flagged for admin safety review.' : '',
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI polish unavailable.';
    res.status(502).json({ error: 'ai_failed', message: msg.includes('TIMEOUT') ? 'AI took too long. Try again.' : 'Could not polish right now. Try again.' });
  }
}

async function handleAiMtaaScan(req: express.Request, res: express.Response): Promise<void> {
  const user = await authorizeAiRequest(req, res);
  if (!user) return;

  const body = (req.body ?? {}) as Record<string, unknown>;
  const kind = body.kind === 'event' ? 'event' : 'listing';
  const title = String(body.title ?? '').trim().slice(0, 120);
  const description = String(body.description ?? '').trim().slice(0, 950);
  const county = String(body.county ?? 'Nairobi').trim().slice(0, 40);
  const category = String(body.category ?? 'general').trim().slice(0, 40);
  const priceKes = Number.isFinite(Number(body.priceKes)) ? Math.max(0, Math.round(Number(body.priceKes))) : 0;

  const localCheck = quickServerMtaaSafetyCheck(`${title} ${description}`);
  if (localCheck.flagged) {
    res.json(localCheck);
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.json(localCheck);
    return;
  }

  try {
    const parsed = await runAiJson<{
      flagged?: unknown;
      severity?: unknown;
      reason?: unknown;
    }>(ai, {
      system_instruction:
        'You are a silent trust-and-safety moderator for Mtaa Hub, a Kenyan local marketplace & events app. Flag ONLY clear scams (deposit/fare-before-viewing, money doubling, fake receipts/M-Pesa messages, stolen electronics, phishing, illegal goods, hate speech, harassment, or explicit adult solicitation). Normal second-hand sales, services, food, housing, and social events must NOT be flagged. Return ONLY valid JSON.',
      input: `Kind: ${kind}\nCounty: ${county}\nCategory: ${category}\nPrice KES: ${priceKes}\nTitle: "${title}"\nDescription: "${description}"`,
      schema: {
        type: 'object',
        properties: {
          flagged: { type: 'boolean' },
          severity: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['flagged', 'severity', 'reason'],
      },
    });
    const flagged = Boolean(parsed.flagged);
    const rawSev = String(parsed.severity ?? 'low').toLowerCase();
    const severity = rawSev === 'high' ? 'high' : rawSev === 'medium' ? 'medium' : 'low';
    res.json({
      flagged,
      severity,
      reason: flagged ? String(parsed.reason ?? 'Flagged for admin safety review.').trim().slice(0, 220) : '',
    });
  } catch {
    res.json(localCheck);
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
  hiphop: [
    { term: 'Kendrick Lamar', country: 'US' },
    { term: 'J Cole', country: 'US' },
    { term: 'Drake', country: 'US' },
    { term: 'Travis Scott', country: 'US' },
    { term: 'Eminem', country: 'US' },
    { term: 'Kanye West', country: 'US' },
    { term: 'Central Cee', country: 'GB' },
    { term: 'Khaligraph Jones', country: 'KE' },
  ],
  rnb: [
    { term: 'SZA', country: 'US' },
    { term: 'Chris Brown', country: 'US' },
    { term: 'Frank Ocean', country: 'US' },
    { term: 'Summer Walker', country: 'US' },
    { term: 'Tems', country: 'NG' },
    { term: 'Usher', country: 'US' },
    { term: 'H.E.R.', country: 'US' },
    { term: 'Otile Brown', country: 'KE' },
  ],
  amapiano: [
    { term: 'Kabza De Small', country: 'ZA' },
    { term: 'DJ Maphorisa', country: 'ZA' },
    { term: 'Tyla', country: 'ZA' },
    { term: 'Uncle Waffles', country: 'ZA' },
    { term: 'Tyler ICU', country: 'ZA' },
    { term: 'Focalistic', country: 'ZA' },
    { term: 'Young Stunna', country: 'ZA' },
    { term: 'Mellow & Sleazy', country: 'ZA' },
  ],
  reggae: [
    { term: 'Bob Marley', country: 'US' },
    { term: 'Chronixx', country: 'US' },
    { term: 'Popcaan', country: 'US' },
    { term: 'Vybz Kartel', country: 'US' },
    { term: 'Burna Boy', country: 'NG' },
    { term: 'Koffee', country: 'US' },
    { term: 'Buju Banton', country: 'US' },
    { term: 'Shenseea', country: 'US' },
  ],
  gospel: [
    { term: 'Mercy Chinwo', country: 'NG' },
    { term: 'Sinach', country: 'NG' },
    { term: 'Nathaniel Bassey', country: 'NG' },
    { term: 'Mercy Masika', country: 'KE' },
    { term: 'Maverick City Music', country: 'US' },
    { term: 'Elevation Worship', country: 'US' },
    { term: 'Nyashinski Malaika', country: 'KE' },
    { term: 'Moses Bliss', country: 'NG' },
  ],
  throwbacks: [
    { term: 'Akon', country: 'US' },
    { term: 'Beyonce', country: 'US' },
    { term: 'P Square', country: 'NG' },
    { term: 'Sauti Sol', country: 'KE' },
    { term: 'Ne-Yo', country: 'US' },
    { term: 'Alicia Keys', country: 'US' },
    { term: '50 Cent', country: 'US' },
    { term: 'Nameless Kenya', country: 'KE' },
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

// ---------------------------------------------------------------------------
// Server-side non-chatbot AI Engine (Gemini via @google/genai Interactions)
// ---------------------------------------------------------------------------
const AI_MODELS = ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
const AI_ATTEMPT_TIMEOUT_MS = 18_000;
const AI_FALLBACK_TIMEOUT_MS = 22_000;
const AI_RATE_WINDOW_MS = 60_000;
const AI_RATE_MAX_REQUESTS = 40;
let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';
const aiRateBuckets = new Map<string, number[]>();
const aiTranslateCache = new Map<string, { data: { translated: string; detectedLanguage: string }; expiresAt: number }>();

const ALLOWED_TONES = new Set(['punchy', 'funny', 'clean', 'sheng']);
const ALLOWED_BIO_VIBES = new Set(['creative', 'funny', 'clean', 'bold', 'sheng']);
const ALLOWED_CHAT_STYLES = new Set(['friendly', 'formal', 'short', 'sheng']);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_LANGS: Record<string, string> = {
  en: 'English',
  sw: 'Swahili',
  sheng: 'natural Kenyan Sheng (light Nairobi street slang)',
};

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (
    process.env.THEOPHILUX_GEMINI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    ''
  ).trim();
  if (!apiKey) return null;
  if (cachedGeminiClient && cachedGeminiKey === apiKey) {
    return cachedGeminiClient;
  }
  cachedGeminiKey = apiKey;
  cachedGeminiClient = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  return cachedGeminiClient;
}

function checkAiRateLimit(userId: string): boolean {
  const now = Date.now();
  const prev = aiRateBuckets.get(userId) ?? [];
  const active = prev.filter((ts) => now - ts < AI_RATE_WINDOW_MS);
  if (active.length >= AI_RATE_MAX_REQUESTS) {
    aiRateBuckets.set(userId, active);
    return false;
  }
  active.push(now);
  aiRateBuckets.set(userId, active);
  if (aiRateBuckets.size > 500) {
    for (const [k, stamps] of aiRateBuckets.entries()) {
      const kept = stamps.filter((ts) => now - ts < AI_RATE_WINDOW_MS);
      if (kept.length === 0) aiRateBuckets.delete(k);
      else aiRateBuckets.set(k, kept);
    }
  }
  return true;
}

async function authorizeAiRequest(
  req: express.Request,
  res: express.Response
): Promise<{ id: string } | null> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin');

  const reqOrigin = req.headers.origin;
  if (typeof reqOrigin === 'string') {
    try {
      const parsedOrigin = new URL(reqOrigin);
      const isAllowedScheme =
        parsedOrigin.protocol === 'https:' ||
        parsedOrigin.protocol === 'capacitor:' ||
        parsedOrigin.protocol === 'ionic:' ||
        parsedOrigin.hostname === 'localhost' ||
        parsedOrigin.hostname === '127.0.0.1';
      if (!isAllowedScheme) {
        res.status(403).json({ error: 'forbidden_origin', message: 'Origin not allowed.' });
        return null;
      }
      res.setHeader('Access-Control-Allow-Origin', parsedOrigin.origin);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    } catch {
      res.status(403).json({ error: 'forbidden_origin', message: 'Invalid origin.' });
      return null;
    }
  }

  const user = await verifySupabaseUser(String(req.headers.authorization || ''));
  if (!user) {
    res.status(401).json({ error: 'unauthorized', message: 'Please sign in to use AI tools.' });
    return null;
  }

  if (!checkAiRateLimit(user.id)) {
    res.status(429).json({
      error: 'rate_limited',
      message: 'Too many AI requests. Please wait a minute and try again.',
    });
    return null;
  }

  return user;
}

function sendAiUpstreamError(res: express.Response, err: unknown): void {
  const status =
    err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 0;
  const rawMsg = err instanceof Error ? err.message : String(err ?? '');

  if (status === 429 || rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')) {
    res.status(429).json({
      error: 'ai_rate_limited',
      message: 'AI quota reached for now. Please try again in a moment.',
    });
    return;
  }
  if (status === 401 || status === 403 || rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED')) {
    res.status(403).json({
      error: 'ai_key_rejected',
      message: 'API key was rejected. Check THEOPHILUX_GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  console.error('AI_ENDPOINT_ERROR', rawMsg.slice(0, 300));
  res.status(502).json({
    error: 'ai_unavailable',
    message: 'AI service is temporarily unavailable. Please try again.',
  });
}

function parseJsonResponse<T>(outputText: string | undefined): T {
  const cleaned = String(outputText ?? '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  if (!cleaned) {
    throw new Error('Empty AI response');
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error('Invalid JSON in AI response');
  }
}

function extractInteractionText(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const rec = interaction as Record<string, unknown>;
  if (typeof rec.output_text === 'string' && rec.output_text.trim()) {
    return rec.output_text;
  }
  if (Array.isArray(rec.outputs)) {
    const joined = rec.outputs
      .map((item) => {
        if (!item || typeof item !== 'object') return '';
        const part = item as Record<string, unknown>;
        if (part.type === 'text' && typeof part.text === 'string') return part.text;
        if (Array.isArray(part.content)) {
          return part.content
            .map((sub) => {
              const s = sub as Record<string, unknown> | undefined;
              return s?.type === 'text' && typeof s.text === 'string' ? s.text : '';
            })
            .join('');
        }
        return '';
      })
      .join('');
    if (joined.trim()) return joined;
  }
  if (Array.isArray(rec.steps)) {
    for (let i = rec.steps.length - 1; i >= 0; i--) {
      const step = rec.steps[i] as Record<string, unknown> | undefined;
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        const joined = step.content
          .map((part) => {
            const p = part as Record<string, unknown> | undefined;
            return p?.type === 'text' && typeof p.text === 'string' ? p.text : '';
          })
          .join('');
        if (joined.trim()) return joined;
      }
    }
  }
  return '';
}

async function runAiJson<T>(
  ai: GoogleGenAI,
  params: {
    system_instruction: string;
    input: Parameters<GoogleGenAI['interactions']['create']>[0]['input'];
    schema: Record<string, unknown>;
  }
): Promise<T> {
  const attempts: Array<{
    model: string;
    thinkingLevel: 'minimal' | 'low';
    useSchema: boolean;
    timeoutMs: number;
  }> = [
    { model: AI_MODELS[0], thinkingLevel: 'minimal', useSchema: true, timeoutMs: AI_ATTEMPT_TIMEOUT_MS },
    { model: AI_MODELS[1], thinkingLevel: 'minimal', useSchema: true, timeoutMs: AI_FALLBACK_TIMEOUT_MS },
    { model: AI_MODELS[0], thinkingLevel: 'low', useSchema: false, timeoutMs: AI_FALLBACK_TIMEOUT_MS },
    { model: AI_MODELS[2], thinkingLevel: 'low', useSchema: false, timeoutMs: AI_FALLBACK_TIMEOUT_MS },
  ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    try {
      const payload: Parameters<GoogleGenAI['interactions']['create']>[0] = {
        model: attempt.model,
        store: false,
        system_instruction: params.system_instruction,
        input: params.input,
        generation_config: { thinking_level: attempt.thinkingLevel },
        response_format: attempt.useSchema
          ? {
              type: 'text',
              mime_type: 'application/json',
              schema: params.schema,
            }
          : {
              type: 'text',
              mime_type: 'application/json',
            },
      };
      const interaction = await Promise.race([
        ai.interactions.create(payload),
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error(`AI_TIMEOUT:${attempt.model}`)), attempt.timeoutMs);
        }),
      ]);
      const text = extractInteractionText(interaction);
      return parseJsonResponse<T>(text);
    } catch (err) {
      lastErr = err;
      const status =
        err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 0;
      const msg = err instanceof Error ? err.message : String(err ?? '');
      // Auth/key errors won't recover on another model
      if (status === 401 || status === 403 || msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
        throw err;
      }
      console.warn('AI_MODEL_FALLBACK', attempt.model, status || msg.slice(0, 120));
    }
  }
  throw lastErr ?? new Error('All AI models unavailable');
}

async function handleAiEnhanceCaption(req: express.Request, res: express.Response): Promise<void> {
  const user = await authorizeAiRequest(req, res);
  if (!user) return;

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ai_not_configured',
      message: 'Set THEOPHILUX_GEMINI_API_KEY in Settings > Secrets to enable AI caption polishing.',
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const draft = String(body.caption ?? '').trim().slice(0, 400);
  const rawTone = String(body.tone ?? 'punchy').trim().toLowerCase();
  const tone = ALLOWED_TONES.has(rawTone) ? rawTone : 'punchy';
  const location = String(body.location ?? '').trim().slice(0, 60);
  const mediaKind = body.mediaKind === 'reel' ? 'short video reel' : 'photo/carousel post';

  if (!draft) {
    res.status(400).json({ error: 'invalid_input', message: 'Write a few words first so AI can polish it.' });
    return;
  }

  const toneGuide: Record<string, string> = {
    punchy: 'short, bold, scroll-stopping social copy with minimal emojis',
    funny: 'witty, lighthearted, relatable Kenyan humor with 1-2 fitting emojis',
    clean: 'warm, polished, clear everyday English suitable for everyone',
    sheng: 'natural, respectful Nairobi Sheng mixed with English (avoid extreme slang or profanity)',
  };

  try {
    const parsed = await runAiJson<{ captions?: unknown; hashtags?: unknown }>(ai, {
      system_instruction:
        'You are an inline caption editor for Theophilux Connect, a Kenyan social app. Return ONLY valid JSON matching the requested schema. Do not include commentary, markdown, or quotation marks wrapping captions. Keep each caption under 220 characters and never invent facts not implied by the draft.',
      input: `Draft caption: "${draft}"\nPost type: ${mediaKind}\nLocation: ${location || 'Kenya'}\nRequested style: ${toneGuide[tone]}\n\nRewrite 3 distinct caption options and suggest 5 relevant hashtags (each starting with #, no spaces).`,
      schema: {
        type: 'object',
        properties: {
          captions: { type: 'array', items: { type: 'string' } },
          hashtags: { type: 'array', items: { type: 'string' } },
        },
        required: ['captions', 'hashtags'],
      },
    });
    const captions = Array.isArray(parsed.captions)
      ? parsed.captions
          .map((c) => String(c ?? '').trim().slice(0, 260))
          .filter(Boolean)
          .slice(0, 3)
      : [];
    const hashtags = Array.isArray(parsed.hashtags)
      ? parsed.hashtags
          .map((h) => String(h ?? '').trim().replace(/\s+/g, ''))
          .filter(Boolean)
          .map((h) => (h.startsWith('#') ? h : `#${h}`))
          .filter((h) => /^#[a-zA-Z0-9_]{2,32}$/.test(h))
          .slice(0, 5)
      : [];

    if (captions.length === 0) {
      res.status(502).json({ error: 'ai_empty', message: 'AI returned no suggestions. Try again.' });
      return;
    }

    res.json({ captions, hashtags });
  } catch (err) {
    sendAiUpstreamError(res, err);
  }
}

async function handleAiModerate(req: express.Request, res: express.Response): Promise<void> {
  const user = await authorizeAiRequest(req, res);
  if (!user) return;

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ai_not_configured',
      message: 'Set THEOPHILUX_GEMINI_API_KEY in Settings > Secrets to enable AI safety checks.',
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const text = String(body.text ?? '').trim().slice(0, 600);
  const context = body.context === 'comment' ? 'comment' : 'post caption';

  if (!text) {
    res.json({ safe: true, severity: 'low', reason: '', suggestion: '' });
    return;
  }

  try {
    const parsed = await runAiJson<{
      safe?: unknown;
      severity?: unknown;
      reason?: unknown;
      suggestion?: unknown;
    }>(ai, {
      system_instruction:
        'You are the silent safety moderator for Theophilux Connect, a Kenyan social app. Evaluate text in English, Swahili, or Sheng for severe harassment/bullying, hate speech, sexual exploitation, self-harm encouragement, scams/phishing (including fake M-Pesa/money doubling scams), credible threats, or spam. Allow normal humor, friendly banter, opinions, slang, and everyday Kenyan expressions. Return ONLY valid JSON.',
      input: `Context: ${context}\nUser text:\n"""\n${text}\n"""\n\nFlag safe=false only for genuinely harmful, abusive, scam, or illegal content. Provide a brief friendly reason and a constructive rewrite suggestion if flagged.`,
      schema: {
        type: 'object',
        properties: {
          safe: { type: 'boolean' },
          severity: { type: 'string', enum: ['low', 'medium', 'high'] },
          reason: { type: 'string' },
          suggestion: { type: 'string' },
        },
        required: ['safe', 'severity', 'reason', 'suggestion'],
      },
    });

    const severityRaw = String(parsed.severity ?? 'low').toLowerCase();
    const severity =
      severityRaw === 'high' || severityRaw === 'medium' || severityRaw === 'low' ? severityRaw : 'low';

    res.json({
      safe: Boolean(parsed.safe),
      severity,
      reason: String(parsed.reason ?? '').trim().slice(0, 220),
      suggestion: String(parsed.suggestion ?? '').trim().slice(0, 260),
    });
  } catch (err) {
    sendAiUpstreamError(res, err);
  }
}

async function handleAiTranslate(req: express.Request, res: express.Response): Promise<void> {
  const user = await authorizeAiRequest(req, res);
  if (!user) return;

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ai_not_configured',
      message: 'Set THEOPHILUX_GEMINI_API_KEY in Settings > Secrets to enable AI translation.',
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const text = String(body.text ?? '').trim().slice(0, 600);
  const targetLangRaw = String(body.targetLang ?? 'en').trim().toLowerCase();
  const targetLang = ALLOWED_LANGS[targetLangRaw] ? targetLangRaw : 'en';

  if (!text) {
    res.status(400).json({ error: 'invalid_input', message: 'No text provided to translate.' });
    return;
  }

  const cacheKey = `${targetLang}::${text}`;
  const cached = aiTranslateCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.data);
    return;
  }

  try {
    const parsed = await runAiJson<{ translated?: unknown; detectedLanguage?: unknown }>(ai, {
      system_instruction:
        'You are an inline translator for Theophilux Connect. Translate naturally while keeping emojis, @mentions, and #hashtags intact. Return ONLY valid JSON.',
      input: `Translate the following social post text into ${ALLOWED_LANGS[targetLang]}:\n"""\n${text}\n"""`,
      schema: {
        type: 'object',
        properties: {
          translated: { type: 'string' },
          detectedLanguage: { type: 'string' },
        },
        required: ['translated', 'detectedLanguage'],
      },
    });
    const translated = String(parsed.translated ?? '').trim().slice(0, 700);
    if (!translated) {
      res.status(502).json({ error: 'ai_empty', message: 'Could not translate this text.' });
      return;
    }

    const payload = {
      translated,
      detectedLanguage: String(parsed.detectedLanguage ?? '').trim().slice(0, 40),
    };
    if (aiTranslateCache.size > 250) {
      const firstKey = aiTranslateCache.keys().next().value;
      if (firstKey) aiTranslateCache.delete(firstKey);
    }
    aiTranslateCache.set(cacheKey, { data: payload, expiresAt: Date.now() + 30 * 60_000 });
    res.json(payload);
  } catch (err) {
    sendAiUpstreamError(res, err);
  }
}

async function handleAiSmartReplies(req: express.Request, res: express.Response): Promise<void> {
  const user = await authorizeAiRequest(req, res);
  if (!user) return;

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ai_not_configured',
      message: 'Set THEOPHILUX_GEMINI_API_KEY in Settings > Secrets to enable AI quick replies.',
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const postCaption = String(body.postCaption ?? '').trim().slice(0, 400);
  const replyTo = String(body.replyTo ?? '').trim().slice(0, 260);
  const recentComments = Array.isArray(body.recentComments)
    ? body.recentComments
        .map((c) => String(c ?? '').trim().slice(0, 140))
        .filter(Boolean)
        .slice(0, 4)
    : [];

  if (!postCaption && !replyTo && recentComments.length === 0) {
    res.status(400).json({ error: 'invalid_input', message: 'Not enough post context for reply ideas.' });
    return;
  }

  try {
    const parsed = await runAiJson<{ replies?: unknown }>(ai, {
      system_instruction:
        'You generate 3 short, natural, friendly comment suggestions for a Kenyan social app. Match the language vibe (English/Swahili/light Sheng) of the post. Max 10 words per reply. No hashtags, no robotic phrasing. Return ONLY valid JSON.',
      input: `Post caption: "${postCaption || '(photo/video post)'}"${
        replyTo ? `\nReplying to comment: "${replyTo}"` : ''
      }${
        recentComments.length > 0 ? `\nRecent comments:\n- ${recentComments.join('\n- ')}` : ''
      }\n\nSuggest 3 distinct short reply chips.`,
      schema: {
        type: 'object',
        properties: {
          replies: { type: 'array', items: { type: 'string' } },
        },
        required: ['replies'],
      },
    });
    const replies = Array.isArray(parsed.replies)
      ? parsed.replies
          .map((r) => String(r ?? '').trim().slice(0, 100))
          .filter(Boolean)
          .slice(0, 3)
      : [];

    if (replies.length === 0) {
      res.status(502).json({ error: 'ai_empty', message: 'Could not generate replies right now.' });
      return;
    }

    res.json({ replies });
  } catch (err) {
    sendAiUpstreamError(res, err);
  }
}

async function handleAiVisionCaption(req: express.Request, res: express.Response): Promise<void> {
  const user = await authorizeAiRequest(req, res);
  if (!user) return;

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ai_not_configured',
      message: 'Set THEOPHILUX_GEMINI_API_KEY in Settings > Secrets to enable AI photo captioning.',
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const rawImage = String(body.imageBase64 ?? '').trim();
  const rawMime = String(body.mimeType ?? 'image/jpeg').trim().toLowerCase();
  const mimeType = ALLOWED_IMAGE_MIMES.has(rawMime) ? rawMime : 'image/jpeg';
  const rawTone = String(body.tone ?? 'punchy').trim().toLowerCase();
  const tone = ALLOWED_TONES.has(rawTone) ? rawTone : 'punchy';
  const hint = String(body.hint ?? '').trim().slice(0, 220);
  const location = String(body.location ?? '').trim().slice(0, 60);

  if (!rawImage || rawImage.length > 900_000 || !/^[A-Za-z0-9+/=]+$/.test(rawImage)) {
    res.status(400).json({
      error: 'invalid_image',
      message: 'Could not read that photo for AI analysis. Try a smaller image.',
    });
    return;
  }

  const toneGuide: Record<string, string> = {
    punchy: 'short, bold, scroll-stopping social captions with minimal emojis',
    funny: 'witty, lighthearted, relatable Kenyan humor with 1-2 fitting emojis',
    clean: 'warm, polished, clear everyday English suitable for everyone',
    sheng: 'natural, respectful Nairobi Sheng mixed with English (no profanity)',
  };

  try {
    const parsed = await runAiJson<{ captions?: unknown; hashtags?: unknown; altText?: unknown }>(ai, {
      system_instruction:
        'You are the inline photo caption engine for Theophilux Connect, a Kenyan social app. Look carefully at the image and write 3 distinct captions matching what is ACTUALLY visible (never invent fake locations, people names, or brands). Suggest 5 relevant hashtags starting with # and one concise accessibility altText under 120 characters. Return ONLY valid JSON.',
      input: [
        {
          type: 'text',
          text: `Style: ${toneGuide[tone]}\nLocation tag: ${location || 'Kenya'}${
            hint ? `\nUser hint/draft: "${hint}"` : ''
          }\n\nGenerate 3 captions, 5 hashtags, and 1 concise altText describing the photo.`,
        },
        {
          type: 'image',
          data: rawImage,
          mime_type: mimeType,
        },
      ],
      schema: {
        type: 'object',
        properties: {
          captions: { type: 'array', items: { type: 'string' } },
          hashtags: { type: 'array', items: { type: 'string' } },
          altText: { type: 'string' },
        },
        required: ['captions', 'hashtags', 'altText'],
      },
    });
    const captions = Array.isArray(parsed.captions)
      ? parsed.captions.map((c) => String(c ?? '').trim().slice(0, 260)).filter(Boolean).slice(0, 3)
      : [];
    const hashtags = Array.isArray(parsed.hashtags)
      ? parsed.hashtags
          .map((h) => String(h ?? '').trim().replace(/\s+/g, ''))
          .filter(Boolean)
          .map((h) => (h.startsWith('#') ? h : `#${h}`))
          .filter((h) => /^#[a-zA-Z0-9_]{2,32}$/.test(h))
          .slice(0, 5)
      : [];
    const altText = String(parsed.altText ?? '').trim().slice(0, 140);

    if (captions.length === 0) {
      res.status(502).json({ error: 'ai_empty', message: 'AI returned no photo captions. Try again.' });
      return;
    }

    res.json({ captions, hashtags, altText });
  } catch (err) {
    sendAiUpstreamError(res, err);
  }
}

async function handleAiEnhanceBio(req: express.Request, res: express.Response): Promise<void> {
  const user = await authorizeAiRequest(req, res);
  if (!user) return;

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ai_not_configured',
      message: 'Set THEOPHILUX_GEMINI_API_KEY in Settings > Secrets to enable AI bio writing.',
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const currentBio = String(body.bio ?? '').trim().slice(0, 200);
  const displayName = String(body.displayName ?? '').trim().slice(0, 50);
  const county = String(body.county ?? '').trim().slice(0, 40);
  const rawVibe = String(body.vibe ?? 'creative').trim().toLowerCase();
  const vibe = ALLOWED_BIO_VIBES.has(rawVibe) ? rawVibe : 'creative';

  if (!currentBio && !displayName) {
    res.status(400).json({
      error: 'invalid_input',
      message: 'Add a short draft or interest in your bio box first.',
    });
    return;
  }

  const vibeGuide: Record<string, string> = {
    creative: 'stylish, memorable, expressive creator bio with 1-2 tasteful emojis',
    funny: 'lighthearted, witty, relatable Kenyan humor',
    clean: 'minimal, confident, warm everyday English',
    bold: 'short, sharp, high-confidence one-liner',
    sheng: 'cool, respectful Nairobi Sheng blended with English',
  };

  try {
    const parsed = await runAiJson<{ bios?: unknown }>(ai, {
      system_instruction:
        'You write standout social media profile bios for Theophilux Connect (Kenya). Keep every bio strictly under 150 characters. Never invent jobs, schools, or achievements not mentioned. Return ONLY valid JSON.',
      input: `Name: ${displayName || 'Member'}\nLocation: ${county || 'Kenya'}\nCurrent draft/interests: "${currentBio || 'Kenyan social creator'}"\nRequested vibe: ${vibeGuide[vibe]}\n\nWrite 3 distinct profile bio options under 150 characters each.`,
      schema: {
        type: 'object',
        properties: {
          bios: { type: 'array', items: { type: 'string' } },
        },
        required: ['bios'],
      },
    });
    const bios = Array.isArray(parsed.bios)
      ? parsed.bios.map((b) => String(b ?? '').trim().slice(0, 155)).filter(Boolean).slice(0, 3)
      : [];

    if (bios.length === 0) {
      res.status(502).json({ error: 'ai_empty', message: 'Could not generate bios right now.' });
      return;
    }
    res.json({ bios });
  } catch (err) {
    sendAiUpstreamError(res, err);
  }
}

async function handleAiChatAssist(req: express.Request, res: express.Response): Promise<void> {
  const user = await authorizeAiRequest(req, res);
  if (!user) return;

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ai_not_configured',
      message: 'Set THEOPHILUX_GEMINI_API_KEY in Settings > Secrets to enable AI chat helpers.',
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const mode = body.mode === 'rewrite' ? 'rewrite' : 'replies';

  try {
    if (mode === 'rewrite') {
      const draft = String(body.draft ?? '').trim().slice(0, 400);
      const rawStyle = String(body.style ?? 'friendly').trim().toLowerCase();
      const style = ALLOWED_CHAT_STYLES.has(rawStyle) ? rawStyle : 'friendly';
      if (!draft) {
        res.status(400).json({ error: 'invalid_input', message: 'Type a message first to rewrite it.' });
        return;
      }

      const styleGuide: Record<string, string> = {
        friendly: 'warm, natural, friendly tone keeping original meaning',
        formal: 'polite, clear, respectful professional tone',
        short: 'crisp and direct in fewer words',
        sheng: 'natural, respectful Nairobi Sheng mixed with English',
      };

      const parsed = await runAiJson<{ rewritten?: unknown }>(ai, {
        system_instruction:
          'You rewrite a user draft DM message for Theophilux Connect. Preserve the exact meaning and never invent promises or facts. Return ONLY valid JSON.',
        input: `Draft message: "${draft}"\nRewrite style: ${styleGuide[style]}`,
        schema: {
          type: 'object',
          properties: {
            rewritten: { type: 'string' },
          },
          required: ['rewritten'],
        },
      });
      const rewritten = String(parsed.rewritten ?? '').trim().slice(0, 450);
      if (!rewritten) {
        res.status(502).json({ error: 'ai_empty', message: 'Could not rewrite that message.' });
        return;
      }
      res.json({ rewritten });
      return;
    }

    const recentMessages = Array.isArray(body.recentMessages)
      ? body.recentMessages
          .map((m) => String(m ?? '').trim().slice(0, 220))
          .filter(Boolean)
          .slice(-6)
      : [];

    if (recentMessages.length === 0) {
      res.status(400).json({ error: 'invalid_input', message: 'No recent messages to suggest replies for.' });
      return;
    }

    const parsed = await runAiJson<{ replies?: unknown }>(ai, {
      system_instruction:
        'You suggest 3 natural, human, short quick-reply messages for a DM chat in Kenya. Match the vibe and language (English/Swahili/light Sheng) of the chat. Max 10 words each. Never sound like an AI assistant. Return ONLY valid JSON.',
      input: `Recent chat turns (oldest to newest):\n${recentMessages.join('\n')}\n\nSuggest 3 short reply options I can tap to send.`,
      schema: {
        type: 'object',
        properties: {
          replies: { type: 'array', items: { type: 'string' } },
        },
        required: ['replies'],
      },
    });
    const replies = Array.isArray(parsed.replies)
      ? parsed.replies.map((r) => String(r ?? '').trim().slice(0, 100)).filter(Boolean).slice(0, 3)
      : [];
    if (replies.length === 0) {
      res.status(502).json({ error: 'ai_empty', message: 'Could not generate replies right now.' });
      return;
    }
    res.json({ replies });
  } catch (err) {
    sendAiUpstreamError(res, err);
  }
}

const ALLOWED_GAME_LEVELS = new Set(['amateur', 'pro', 'legend', 'top-star', 'elite']);
const ALLOWED_QUIZ_CATEGORIES = new Set(['trivia', 'emoji', 'sheng']);
const MAX_SERVER_QUIZ_HISTORY_PER_USER = 250;
const aiQuizHistoryByUser = new Map<string, string[]>();

function normalizeQuizDedupKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\p{Emoji_Presentation}\p{Extended_Pictographic}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getServerQuizHistory(userId: string): string[] {
  return aiQuizHistoryByUser.get(userId) ?? [];
}

function recordServerQuizHistory(userId: string, keys: string[]): void {
  if (!userId || keys.length === 0) return;
  const existing = aiQuizHistoryByUser.get(userId) ?? [];
  const seen = new Set(existing);
  const merged = [...existing];
  for (const raw of keys) {
    const k = normalizeQuizDedupKey(raw);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    merged.push(k);
  }
  const trimmed =
    merged.length > MAX_SERVER_QUIZ_HISTORY_PER_USER
      ? merged.slice(merged.length - MAX_SERVER_QUIZ_HISTORY_PER_USER)
      : merged;
  aiQuizHistoryByUser.set(userId, trimmed);
  if (aiQuizHistoryByUser.size > 500) {
    const firstKey = aiQuizHistoryByUser.keys().next().value;
    if (firstKey) aiQuizHistoryByUser.delete(firstKey);
  }
}

async function handleAiGameQuiz(req: express.Request, res: express.Response): Promise<void> {
  const user = await authorizeAiRequest(req, res);
  if (!user) return;

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({ error: 'ai_unconfigured', message: 'AI quiz service is not configured yet.' });
    return;
  }

  try {
    const body = (req.body ?? {}) as {
      level?: unknown;
      category?: unknown;
      topic?: unknown;
      count?: unknown;
      excludeQuestions?: unknown;
      excludeAnswers?: unknown;
    };

    const rawLevel = String(body.level ?? 'amateur').trim().toLowerCase();
    const level = ALLOWED_GAME_LEVELS.has(rawLevel) ? rawLevel : 'amateur';

    const rawCat = String(body.category ?? 'trivia').trim().toLowerCase();
    const category = ALLOWED_QUIZ_CATEGORIES.has(rawCat) ? rawCat : 'trivia';

    const topic = String(body.topic ?? '').trim().slice(0, 80);
    const requestedCount = Math.max(1, Math.min(30, Math.round(Number(body.count) || 10)));

    const clientExcludes = Array.isArray(body.excludeQuestions)
      ? body.excludeQuestions
          .map((q) => String(q ?? '').trim().slice(0, 180))
          .filter(Boolean)
          .slice(0, 220)
      : [];

    const clientExcludeAnswers = Array.isArray(body.excludeAnswers)
      ? body.excludeAnswers
          .map((a) => String(a ?? '').trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 220)
      : [];

    const serverExcludes = getServerQuizHistory(user.id);
    const excludedSet = new Set<string>();
    const excludePromptList: string[] = [];

    for (const item of [...clientExcludes, ...serverExcludes]) {
      const k = normalizeQuizDedupKey(item);
      if (!k || excludedSet.has(k)) continue;
      excludedSet.add(k);
      if (excludePromptList.length < 110) {
        excludePromptList.push(item.slice(0, 120));
      }
    }

    const excludedAnswersSet = new Set<string>();
    const excludeAnswerPromptList: string[] = [];
    for (const ans of clientExcludeAnswers) {
      const ak = normalizeQuizDedupKey(ans);
      if (!ak || excludedAnswersSet.has(ak)) continue;
      excludedAnswersSet.add(ak);
      if (excludeAnswerPromptList.length < 110) {
        excludeAnswerPromptList.push(ans.slice(0, 90));
      }
    }

    const levelGuide: Record<string, string> = {
      amateur:
        'AMATEUR (Beginner): Easy, fun, everyday questions anyone can enjoy. Clear unambiguous answers with friendly distractors. No obscure dates, treaties, or niche trivia.',
      pro:
        'PRO (Intermediate): Well-known geography, science, sport, culture, Kenya/East Africa & world facts. Balanced distractors that require paying attention.',
      legend:
        'LEGEND (Challenging): Strong general knowledge, deeper history, football stats, African heritage, science concepts, and clever close distractors.',
      'top-star':
        'TOP STAR (Advanced): Fast, competitive championship-grade trivia across global science, history, tech, geography, cinema, and sport with plausible close distractors.',
      elite:
        'ELITE (Master): Expert-level, sharply crafted, 100% factually verifiable questions with zero ambiguity and strong competitive distractors. Never invent dubious facts.',
    };

    const categoryGuide: Record<string, string> = {
      trivia:
        'Standard 4-option multiple-choice trivia question. Keep question concise (max 22 words). Mix global + Kenya/East Africa knowledge unless a specific topic is requested.',
      emoji:
        'Emoji puzzle quiz: put 2 to 5 clear emojis representing a famous movie, food, place, animal, sport, or everyday concept in the `emoji` field. Put "What do these emojis represent?" (or similar short prompt) in `question`. Put 4 distinct plausible guesses in `options` with exact matching `answer`.',
      sheng:
        'Nairobi Sheng / Kenyan street-slang quiz: put ONE authentic, respectful, commonly used Kenyan Sheng word/phrase in `emoji` (e.g. "Mtaa", "Noma", "Mbogi") and put "What does this Sheng word mean?" in `question`. Put 4 short English/Swahili meaning options (similar word length) in `options` with exact matching `answer`.',
    };

    const askCount = Math.min(34, requestedCount + 4);
    const excludeBlock = [
      excludePromptList.length > 0
        ? `\nDO NOT repeat or rephrase ANY of these already-used questions:\n- ${excludePromptList.join('\n- ')}`
        : '',
      excludeAnswerPromptList.length > 0
        ? `\nDO NOT use ANY of these already-used answers:\n- ${excludeAnswerPromptList.join('\n- ')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const parsed = await runAiJson<{
      questions?: Array<{
        question?: unknown;
        emoji?: unknown;
        clue?: unknown;
        options?: unknown;
        answer?: unknown;
        tag?: unknown;
      }>;
    }>(ai, {
      system_instruction:
        'You are a precision quiz author for Theophilux Connect (Kenya & global social gaming app). Every question must be 100% factually accurate, unambiguous, culturally respectful, and strictly matched to the requested difficulty level. Every question MUST have exactly 4 distinct options and an `answer` that matches one of those 4 options character-for-character. Never repeat any excluded question. Return ONLY valid JSON.',
      input: [
        `Generate ${askCount} brand-new unique quiz questions.`,
        `Difficulty: ${levelGuide[level]}`,
        `Category: ${categoryGuide[category]}`,
        topic && topic.toLowerCase() !== 'mixed' ? `Focus Topic: ${topic}` : 'Focus Topic: Diverse mixed topics',
        excludeBlock,
      ]
        .filter(Boolean)
        .join('\n'),
      schema: {
        type: 'object',
        properties: {
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                question: { type: 'string' },
                emoji: { type: 'string' },
                clue: { type: 'string' },
                options: { type: 'array', items: { type: 'string' } },
                answer: { type: 'string' },
                tag: { type: 'string' },
              },
              required: ['question', 'options', 'answer'],
            },
          },
        },
        required: ['questions'],
      },
    });

    const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
    const seenBatch = new Set<string>();
    const validated: Array<{
      id: string;
      question: string;
      emoji?: string;
      clue?: string;
      options: string[];
      answer: string;
      tag: string;
    }> = [];
    const newHistoryKeys: string[] = [];

    for (let i = 0; i < rawQuestions.length && validated.length < requestedCount; i += 1) {
      const item = rawQuestions[i];
      if (!item) continue;

      const questionText = String(item.question ?? '').trim().slice(0, 220);
      const emojiText = String(item.emoji ?? '').trim().slice(0, 48);
      const clueText = String(item.clue ?? '').trim().slice(0, 140);
      const tagText = String(item.tag ?? (category === 'sheng' ? 'Sheng' : category === 'emoji' ? 'Emoji' : topic || 'Trivia'))
        .trim()
        .slice(0, 32);

      if (!questionText) continue;

      const rawOptions = Array.isArray(item.options)
        ? item.options.map((o) => String(o ?? '').trim().slice(0, 90)).filter(Boolean)
        : [];
      const uniqueOptions: string[] = [];
      const optLower = new Set<string>();
      for (const opt of rawOptions) {
        const l = opt.toLowerCase();
        if (!optLower.has(l)) {
          optLower.add(l);
          uniqueOptions.push(opt);
        }
      }
      if (uniqueOptions.length !== 4) continue;

      const rawAnswer = String(item.answer ?? '').trim();
      const matchedAnswer = uniqueOptions.find((o) => o.toLowerCase() === rawAnswer.toLowerCase());
      if (!matchedAnswer) continue;

      const dedupKey = normalizeQuizDedupKey(
        category === 'sheng'
          ? `sheng:${emojiText}`
          : category === 'emoji'
            ? `emoji:${matchedAnswer}`
            : questionText
      );
      const altKey = normalizeQuizDedupKey(questionText);
      const answerKey = normalizeQuizDedupKey(matchedAnswer);
      if (
        !dedupKey ||
        excludedSet.has(dedupKey) ||
        excludedSet.has(altKey) ||
        (answerKey && excludedAnswersSet.has(answerKey)) ||
        seenBatch.has(dedupKey) ||
        seenBatch.has(altKey) ||
        (answerKey && seenBatch.has(`ans:${answerKey}`))
      ) {
        continue;
      }
      if (answerKey) {
        seenBatch.add(`ans:${answerKey}`);
      }

      if (category === 'emoji' && !emojiText) continue;
      if (category === 'sheng' && !emojiText) continue;

      seenBatch.add(dedupKey);
      seenBatch.add(altKey);
      newHistoryKeys.push(dedupKey);

      validated.push({
        id: `ai-${category}-${level}-${Date.now()}-${i}`,
        question: questionText,
        ...(emojiText ? { emoji: emojiText } : {}),
        ...(clueText ? { clue: clueText } : {}),
        options: uniqueOptions,
        answer: matchedAnswer,
        tag: tagText || 'Trivia',
      });
    }

    if (newHistoryKeys.length > 0) {
      recordServerQuizHistory(user.id, newHistoryKeys);
    }

    res.json({
      questions: validated,
      level,
      category,
      count: validated.length,
    });
  } catch (err) {
    sendAiUpstreamError(res, err);
  }
}

async function handleAiGamePredict(req: express.Request, res: express.Response): Promise<void> {
  const user = await authorizeAiRequest(req, res);
  if (!user) return;

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({ error: 'ai_unconfigured', message: 'AI forecast service is not configured yet.' });
    return;
  }

  try {
    const body = (req.body ?? {}) as {
      mode?: unknown;
      level?: unknown;
      currentRound?: unknown;
      totalRounds?: unknown;
      topicSummary?: unknown;
      players?: unknown;
    };

    const mode = String(body.mode ?? 'tournament').trim().toLowerCase() === 'solo' ? 'solo' : 'tournament';
    const rawLevel = String(body.level ?? 'amateur').trim().toLowerCase();
    const level = ALLOWED_GAME_LEVELS.has(rawLevel) ? rawLevel : 'amateur';
    const currentRound = Math.max(0, Math.min(20, Math.round(Number(body.currentRound) || 1)));
    const totalRounds = Math.max(1, Math.min(20, Math.round(Number(body.totalRounds) || 6)));
    const topicSummary = String(body.topicSummary ?? '').trim().slice(0, 200);

    const rawPlayers = Array.isArray(body.players) ? body.players : [];
    const players = rawPlayers
      .slice(0, 12)
      .map((p) => {
        const obj = (p ?? {}) as Record<string, unknown>;
        const roundScores = Array.isArray(obj.roundScores)
          ? obj.roundScores.map((s) => Math.max(0, Math.round(Number(s) || 0))).slice(0, 6)
          : [];
        return {
          name: String(obj.name ?? 'Player').trim().slice(0, 48) || 'Player',
          totalPoints: Math.max(0, Math.round(Number(obj.totalPoints) || 0)),
          roundScores,
          correct: Math.max(0, Math.round(Number(obj.correct) || 0)),
          totalQuestions: Math.max(0, Math.round(Number(obj.totalQuestions) || 0)),
          avgResponseSec: Number.isFinite(Number(obj.avgResponseSec))
            ? Math.max(0, Math.min(60, Number(Number(obj.avgResponseSec).toFixed(1))))
            : 0,
        };
      });

    if (players.length === 0) {
      res.status(400).json({ error: 'invalid_input', message: 'Provide at least one player to analyze.' });
      return;
    }

    const parsed = await runAiJson<{
      predictedWinner?: unknown;
      winChances?: Array<{ name?: unknown; pct?: unknown }>;
      nextRoundTargetScore?: unknown;
      momentumNote?: unknown;
      tacticalTip?: unknown;
      levelRecommendation?: unknown;
      predictedScoreRange?: unknown;
    }>(ai, {
      system_instruction:
        'You are a crisp, encouraging sports-style match analyst and probability forecaster for Theophilux Connect games. Analyze real scores, accuracy, speed, and round trend to output realistic predictions. NEVER sound like a chatbot. All winChances percentages must be integers summing to 100. For levelRecommendation use one of: amateur, pro, legend, top-star, elite. Return ONLY valid JSON.',
      input: JSON.stringify({
        mode,
        level,
        currentRound,
        totalRounds,
        topicSummary,
        players,
      }),
      schema: {
        type: 'object',
        properties: {
          predictedWinner: { type: 'string' },
          winChances: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                pct: { type: 'integer' },
              },
              required: ['name', 'pct'],
            },
          },
          nextRoundTargetScore: { type: 'integer' },
          momentumNote: { type: 'string' },
          tacticalTip: { type: 'string' },
          levelRecommendation: { type: 'string' },
          predictedScoreRange: { type: 'string' },
        },
        required: [
          'predictedWinner',
          'winChances',
          'nextRoundTargetScore',
          'momentumNote',
          'tacticalTip',
        ],
      },
    });

    const predictedWinner =
      String(parsed.predictedWinner ?? players[0].name).trim().slice(0, 60) || players[0].name;

    const rawChances = Array.isArray(parsed.winChances) ? parsed.winChances : [];
    const mappedChances = players.map((pl) => {
      const match = rawChances.find(
        (c) => String(c?.name ?? '').trim().toLowerCase() === pl.name.toLowerCase()
      );
      return {
        name: pl.name,
        pct: Math.max(1, Math.round(Number(match?.pct) || Math.round(100 / players.length))),
      };
    });

    const sumPct = mappedChances.reduce((acc, c) => acc + c.pct, 0);
    const normalizedChances =
      sumPct > 0
        ? mappedChances.map((c) => ({
            name: c.name,
            pct: Math.max(0, Math.round((c.pct / sumPct) * 100)),
          }))
        : mappedChances;
    const adjustedSum = normalizedChances.reduce((acc, c) => acc + c.pct, 0);
    if (normalizedChances.length > 0 && adjustedSum !== 100) {
      let maxIdx = 0;
      for (let i = 1; i < normalizedChances.length; i += 1) {
        if (normalizedChances[i].pct > normalizedChances[maxIdx].pct) maxIdx = i;
      }
      normalizedChances[maxIdx].pct = Math.max(0, normalizedChances[maxIdx].pct + (100 - adjustedSum));
    }

    const rawRec = String(parsed.levelRecommendation ?? '').trim().toLowerCase();
    const levelRecommendation = ALLOWED_GAME_LEVELS.has(rawRec) ? rawRec : level;

    res.json({
      predictedWinner,
      winChances: normalizedChances,
      nextRoundTargetScore: Math.max(0, Math.min(8000, Math.round(Number(parsed.nextRoundTargetScore) || 0))),
      momentumNote: String(parsed.momentumNote ?? '').trim().slice(0, 180),
      tacticalTip: String(parsed.tacticalTip ?? '').trim().slice(0, 200),
      levelRecommendation,
      predictedScoreRange: String(parsed.predictedScoreRange ?? '').trim().slice(0, 60),
    });
  } catch (err) {
    sendAiUpstreamError(res, err);
  }
}

async function handleAiImposter(req: express.Request, res: express.Response): Promise<void> {
  const user = await authorizeAiRequest(req, res);
  if (!user) return;

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({ error: 'ai_unconfigured', message: 'AI word generator is not configured yet.' });
    return;
  }

  try {
    const body = (req.body ?? {}) as {
      pack?: unknown;
      count?: unknown;
      excludeWords?: unknown;
    };

    const pack = String(body.pack ?? 'mixed').trim().toLowerCase().slice(0, 40);
    const count = Math.max(3, Math.min(7, Math.round(Number(body.count) || 5)));
    const clientExcludes = Array.isArray(body.excludeWords)
      ? body.excludeWords
          .map((w) => String(w ?? '').trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 120)
      : [];

    const serverExcludes = getServerQuizHistory(user.id);
    const excludedSet = new Set<string>();
    const promptExcludes: string[] = [];
    for (const item of [...clientExcludes, ...serverExcludes]) {
      const k = normalizeQuizDedupKey(item);
      if (!k || excludedSet.has(k)) continue;
      excludedSet.add(k);
      if (promptExcludes.length < 70) promptExcludes.push(item);
    }

    const packGuide: Record<string, string> = {
      football: 'Football & soccer: famous clubs, legendary & current players, World Cup & Champions League moments, stadiums, positions, referees, tactics, trophies, Kenyan/African football icons.',
      movies: 'Movies & TV series: iconic Hollywood blockbusters, superhero films, anime, Netflix series, Nollywood hits, animation classics, famous movie genres & cinema culture.',
      kenya: 'Kenyan everyday life, food, matatu culture, counties, landmarks, slang, celebrities, sports.',
      music: 'Music & artists: global & African stars, Afrobeats, Gengetone, Amapiano, hip-hop, instruments, concerts, viral hits & studio culture.',
      food: 'Popular dishes, street food, drinks, fruits, snacks (mix East African + global).',
      places: 'Famous cities, landmarks, beaches, countries, stadiums, islands, natural wonders.',
      tech: 'Video games, consoles, social media apps, smartphones, AI, streaming, gadgets & internet culture.',
      animals: 'Safari wildlife, big cats, ocean creatures, birds, reptiles, pets & African nature icons.',
      campus: 'School & university life, hostels, exams, lectures, everyday gadgets, weekend plans & careers.',
      brands: 'Famous global sneakers, cars, fashion labels, sports brands, tech companies & fast food chains.',
      pop: 'Movies, artists, apps, football clubs, viral trends, social media culture.',
      mixed: 'Fun everyday social mix across football, movies & series, Kenya & East Africa culture, music, food, places, tech, gaming, animals, and brands.',
    };

    const parsed = await runAiJson<{
      pairs?: Array<{
        category?: unknown;
        secretWord?: unknown;
        decoyHint?: unknown;
        distractors?: unknown;
      }>;
    }>(ai, {
      system_instruction:
        'You design crisp, clever, culturally respectful word pairs for a 1v1 social deduction game called Imposter Word Duel. Each round has a short concrete `secretWord` (1-3 words), a closely related vague `decoyHint` (2-4 words that fits the theme without revealing the exact word), a short `category`, and 3 `distractors` (same category & plausible length so the Spy faces a real choice). Never repeat excluded words. Return ONLY valid JSON.',
      input: [
        `Generate ${count + 2} brand-new unique secret/decoy word sets.`,
        `Theme pack: ${packGuide[pack] ?? packGuide.mixed}`,
        promptExcludes.length > 0 ? `Avoid repeating these words:\n- ${promptExcludes.join('\n- ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      schema: {
        type: 'object',
        properties: {
          pairs: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                category: { type: 'string' },
                secretWord: { type: 'string' },
                decoyHint: { type: 'string' },
                distractors: { type: 'array', items: { type: 'string' } },
              },
              required: ['category', 'secretWord', 'decoyHint', 'distractors'],
            },
          },
        },
        required: ['pairs'],
      },
    });

    const rawPairs = Array.isArray(parsed.pairs) ? parsed.pairs : [];
    const seenBatch = new Set<string>();
    const validated: Array<{
      id: string;
      category: string;
      secretWord: string;
      decoyHint: string;
      distractors: string[];
    }> = [];
    const usedKeys: string[] = [];

    for (let i = 0; i < rawPairs.length && validated.length < count; i += 1) {
      const p = rawPairs[i];
      if (!p) continue;
      const category = String(p.category ?? 'Everyday').trim().slice(0, 36);
      const secretWord = String(p.secretWord ?? '').trim().slice(0, 42);
      const decoyHint = String(p.decoyHint ?? '').trim().slice(0, 56);
      if (!secretWord || !decoyHint) continue;

      const norm = normalizeQuizDedupKey(`imposter:${secretWord}`);
      const alt = normalizeQuizDedupKey(secretWord);
      if (excludedSet.has(norm) || excludedSet.has(alt) || seenBatch.has(norm)) continue;

      const rawDist = Array.isArray(p.distractors)
        ? p.distractors.map((d) => String(d ?? '').trim().slice(0, 42)).filter(Boolean)
        : [];
      const uniqDist: string[] = [];
      const dSet = new Set<string>([secretWord.toLowerCase()]);
      for (const d of rawDist) {
        const dl = d.toLowerCase();
        if (!dSet.has(dl)) {
          dSet.add(dl);
          uniqDist.push(d);
        }
      }
      if (uniqDist.length < 3) continue;

      seenBatch.add(norm);
      usedKeys.push(norm);
      validated.push({
        id: `imp-${Date.now()}-${i}`,
        category: category || 'Culture',
        secretWord,
        decoyHint,
        distractors: uniqDist.slice(0, 3),
      });
    }

    if (usedKeys.length > 0) recordServerQuizHistory(user.id, usedKeys);
    res.json({ pairs: validated, pack, count: validated.length });
  } catch (err) {
    sendAiUpstreamError(res, err);
  }
}

async function handleAiDuelAssist(req: express.Request, res: express.Response): Promise<void> {
  const user = await authorizeAiRequest(req, res);
  if (!user) return;

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({ error: 'ai_unconfigured', message: 'AI helper is not configured yet.' });
    return;
  }

  try {
    const body = (req.body ?? {}) as {
      mode?: unknown;
      role?: unknown;
      word?: unknown;
      category?: unknown;
      existingClues?: unknown;
      title?: unknown;
      description?: unknown;
      artist?: unknown;
      region?: unknown;
      emojis?: unknown;
      answer?: unknown;
      guessType?: unknown;
      playerName?: unknown;
      club?: unknown;
      league?: unknown;
      nationality?: unknown;
      position?: unknown;
      playingStyle?: unknown;
      partyGame?: unknown;
      avoid?: unknown;
    };

    const mode = String(body.mode ?? 'clue').trim().toLowerCase();

    if (mode === 'caption_ideas') {
      const title = String(body.title ?? '').trim().slice(0, 120);
      const description = String(body.description ?? '').trim().slice(0, 240);
      if (!title) {
        res.status(400).json({ error: 'invalid_input', message: 'Missing challenge title.' });
        return;
      }

      const parsed = await runAiJson<{ ideas?: unknown }>(ai, {
        system_instruction:
          'You write 3 short, punchy, genuinely funny meme caption ideas (each 5-18 words, clean social humor, subtle Kenyan/East African relatability welcome) for a "Caption This" photo competition. No hashtags, no quotes around them. Return ONLY valid JSON.',
        input: `Challenge title: ${title}${description ? `\nContext: ${description}` : ''}`,
        schema: {
          type: 'object',
          properties: {
            ideas: { type: 'array', items: { type: 'string' } },
          },
          required: ['ideas'],
        },
      });

      const ideas = Array.isArray(parsed.ideas)
        ? parsed.ideas
            .map((v) => String(v ?? '').trim().replace(/^["']|["']$/g, '').slice(0, 200))
            .filter((v) => v.length >= 4)
            .slice(0, 3)
        : [];

      if (ideas.length === 0) {
        res.status(502).json({ error: 'ai_empty', message: 'Could not generate caption ideas.' });
        return;
      }
      res.json({ ideas });
      return;
    }

    if (mode === 'footballer_hint') {
      const guessType = String(body.guessType ?? 'name').trim().toLowerCase();
      const playerName = String(body.playerName ?? '').trim().slice(0, 60);
      const club = String(body.club ?? '').trim().slice(0, 60);
      const league = String(body.league ?? '').trim().slice(0, 60);
      const nationality = String(body.nationality ?? '').trim().slice(0, 50);
      const position = String(body.position ?? '').trim().slice(0, 24);
      const playingStyle = String(body.playingStyle ?? '').trim().slice(0, 50);

      if (!playerName) {
        res.status(400).json({ error: 'invalid_input', message: 'Missing player details.' });
        return;
      }

      const secretValue =
        guessType === 'club' ? club : guessType === 'position' ? position : playerName;

      const parsed = await runAiJson<{ hint?: unknown }>(ai, {
        system_instruction:
          'Give ONE clever, authentic football scouting clue (max 15 words) for a guessing game. NEVER mention the hidden secret answer or any word/part of it. Focus on career vibe, trophy aura, signature skill, or tactical role. Return ONLY valid JSON.',
        input: `Guessing: ${guessType.toUpperCase()} (NEVER reveal: "${secretValue}")\nPlayer: ${playerName}\nClub: ${club}\nLeague: ${league}\nNationality: ${nationality}\nPosition: ${position}\nStyle: ${playingStyle}`,
        schema: {
          type: 'object',
          properties: {
            hint: { type: 'string' },
          },
          required: ['hint'],
        },
      });

      let hint = String(parsed.hint ?? '').trim().slice(0, 140);
      const leakTokens = secretValue
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 3);
      const leaked = leakTokens.some((tok) => hint.toLowerCase().includes(tok));
      if (!hint || leaked) {
        hint =
          guessType === 'club'
            ? `Known for competing in ${league || 'top-flight football'} as a ${playingStyle || 'standout'} player.`
            : guessType === 'position'
              ? `Look at that "${playingStyle || 'versatile'}" profile — key role for ${club || 'their side'}.`
              : `${nationality} ${position} known for a ${playingStyle || 'sharp'} style in ${league || 'top football'}.`;
      }
      res.json({ hint });
      return;
    }

    if (mode === 'party_prompt') {
      const partyGame = String(body.partyGame ?? 'truth').trim().toLowerCase();
      const avoid = Array.isArray(body.avoid)
        ? body.avoid.map((v) => String(v ?? '').trim().slice(0, 80)).filter(Boolean).slice(0, 16)
        : [];

      if (partyGame === 'wyr') {
        const parsed = await runAiJson<{ optionA?: unknown; optionB?: unknown }>(ai, {
          system_instruction:
            'Create ONE fresh, hilarious, debate-sparking "Would You Rather" dilemma for young adults and friends (clean, fun, relatable, Kenyan/social life flair welcome). Each option max 14 words. Return ONLY valid JSON.',
          input: avoid.length ? `Avoid repeating topics like: ${avoid.join(' | ')}` : 'Make it bold and funny.',
          schema: {
            type: 'object',
            properties: {
              optionA: { type: 'string' },
              optionB: { type: 'string' },
            },
            required: ['optionA', 'optionB'],
          },
        });
        const optionA = String(parsed.optionA ?? '').trim().slice(0, 120);
        const optionB = String(parsed.optionB ?? '').trim().slice(0, 120);
        if (!optionA || !optionB) {
          res.status(502).json({ error: 'ai_empty', message: 'Could not create dilemma.' });
          return;
        }
        res.json({ prompt: 'Would you rather...', options: [optionA, optionB] });
        return;
      }

      const instruction =
        partyGame === 'dare'
          ? 'Create ONE bold, safe, hilarious Truth-or-Dare DARE challenge (max 20 words, doable over chat/phone/hangout). Return ONLY valid JSON.'
          : partyGame === 'nhie'
            ? 'Create ONE relatable, funny "Never Have I Ever" statement starting with "Never have I ever" (max 18 words, clean social vibe). Return ONLY valid JSON.'
            : 'Create ONE juicy, fun, safe Truth-or-Dare TRUTH question (max 20 words, sparks laughs with friends). Return ONLY valid JSON.';

      const parsed = await runAiJson<{ prompt?: unknown }>(ai, {
        system_instruction: instruction,
        input: avoid.length ? `Avoid repeating: ${avoid.join(' | ')}` : 'Fresh card for a group of friends.',
        schema: {
          type: 'object',
          properties: {
            prompt: { type: 'string' },
          },
          required: ['prompt'],
        },
      });
      const prompt = String(parsed.prompt ?? '').trim().slice(0, 180);
      if (!prompt) {
        res.status(502).json({ error: 'ai_empty', message: 'Could not generate prompt.' });
        return;
      }
      res.json({ prompt });
      return;
    }

    if (mode === 'song_hint') {
      const title = String(body.title ?? '').trim().slice(0, 80);
      const artist = String(body.artist ?? '').trim().slice(0, 80);
      const region = String(body.region ?? '').trim().slice(0, 40);
      if (!title || !artist) {
        res.status(400).json({ error: 'invalid_input', message: 'Missing track details.' });
        return;
      }

      const parsed = await runAiJson<{ hint?: unknown }>(ai, {
        system_instruction:
          'Give ONE crisp, fun, spoiler-free hint (max 14 words) about a song for a guessing duel. Describe its vibe, origin, genre, or era. NEVER include ANY word from the song title or artist name. Return ONLY valid JSON.',
        input: `Song: "${title}" by ${artist} (${region || 'popular music'}).`,
        schema: {
          type: 'object',
          properties: {
            hint: { type: 'string' },
          },
          required: ['hint'],
        },
      });

      let hint = String(parsed.hint ?? '').trim().slice(0, 140);
      // Safety strip if model leaked title/artist words
      const leakWords = `${title} ${artist}`
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4);
      const hintLower = hint.toLowerCase();
      const leaked =
        hintLower.includes(title.toLowerCase()) ||
        hintLower.includes(artist.toLowerCase()) ||
        leakWords.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(hintLower));
      if (!hint || leaked) {
        hint = `Popular ${region || 'hit'} track — listen closely to the vocals and hook!`;
      }
      res.json({ hint });
      return;
    }

    if (mode === 'emoji_hint') {
      const emojis = String(body.emojis ?? '').trim().slice(0, 48);
      const answer = String(body.answer ?? '').trim().slice(0, 80);
      if (!emojis || !answer) {
        res.status(400).json({ error: 'invalid_input', message: 'Missing puzzle details.' });
        return;
      }
      const parsed = await runAiJson<{ hint?: unknown }>(ai, {
        system_instruction:
          'Give ONE short, clever, spoiler-free hint (max 12 words) to help a player solve an emoji puzzle. NEVER mention the exact answer word(s). Return ONLY valid JSON.',
        input: `Emojis: ${emojis}\nAnswer: ${answer}`,
        schema: {
          type: 'object',
          properties: {
            hint: { type: 'string' },
          },
          required: ['hint'],
        },
      });
      let hint = String(parsed.hint ?? '').trim().slice(0, 120);
      if (!hint || hint.toLowerCase().includes(answer.toLowerCase())) {
        hint = `Think about a common phrase or item starting with "${answer.charAt(0).toUpperCase()}".`;
      }
      res.json({ hint });
      return;
    }

    // Default mode: 'clue' for Imposter Word Duel
    const role = String(body.role ?? 'agent').trim().toLowerCase() === 'spy' ? 'spy' : 'agent';
    const word = String(body.word ?? '').trim().slice(0, 60);
    const category = String(body.category ?? 'Everyday').trim().slice(0, 40);
    const existingClues = Array.isArray(body.existingClues)
      ? body.existingClues.map((c) => String(c ?? '').trim().slice(0, 24)).filter(Boolean).slice(0, 6)
      : [];

    if (!word) {
      res.status(400).json({ error: 'invalid_input', message: 'Missing round word.' });
      return;
    }

    const parsed = await runAiJson<{ clues?: unknown }>(ai, {
      system_instruction:
        'You suggest 3 clever, single-word (or 2-word max) clues for Imposter Word Duel. Never say the target word itself or an obvious direct substring of it. Return ONLY valid JSON.',
      input: [
        role === 'spy'
          ? `Player is the SPY holding decoy hint: "${word}" (category: ${category}). Suggest 3 plausible, safe clues to blend in.`
          : `Player is the AGENT holding secret word: "${word}" (category: ${category}). Suggest 3 subtle clues — not too obvious, not too vague.`,
        existingClues.length > 0 ? `Clues already used (avoid repeating): ${existingClues.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      schema: {
        type: 'object',
        properties: {
          clues: { type: 'array', items: { type: 'string' } },
        },
        required: ['clues'],
      },
    });

    const wordLower = word.toLowerCase();
    const existingLower = new Set(existingClues.map((c) => c.toLowerCase()));
    const clues = Array.isArray(parsed.clues)
      ? parsed.clues
          .map((c) => String(c ?? '').trim().split(/\s+/).slice(0, 2).join(' ').slice(0, 22))
          .filter(
            (c) =>
              c.length >= 2 &&
              c.toLowerCase() !== wordLower &&
              !existingLower.has(c.toLowerCase())
          )
          .slice(0, 3)
      : [];

    if (clues.length === 0) {
      res.status(502).json({ error: 'ai_empty', message: 'Could not suggest clues right now.' });
      return;
    }
    res.json({ clues });
  } catch (err) {
    sendAiUpstreamError(res, err);
  }
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (h === '::1' || h === '0.0.0.0') return true;
  if (/^(fe80|fc00|fd00|::ffff:127\.|::ffff:10\.|::ffff:192\.168\.|::ffff:169\.254\.)/i.test(h)) {
    return true;
  }
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num) || 32))
    .trim();
}

function extractMetaTag(html: string, keys: string[]): string {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patterns = [
      new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i'),
      new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i'),
    ];
    for (const re of patterns) {
      const m = html.match(re);
      if (m?.[1]) return decodeHtmlEntities(m[1]);
    }
  }
  return '';
}

async function handleLinkPreviewRequest(
  req: express.Request,
  res: express.Response
): Promise<void> {
  res.setHeader('Cache-Control', 'private, max-age=600');
  const authHeader = String(req.headers.authorization || '');
  const user = await verifySupabaseUser(authHeader);
  if (!user) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const rawUrl = String(req.query.url ?? '').trim();
  if (!rawUrl || rawUrl.length > 1500) {
    res.status(400).json({ error: 'invalid_url' });
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    res.status(400).json({ error: 'invalid_url' });
    return;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    res.status(400).json({ error: 'unsupported_protocol' });
    return;
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    res.status(403).json({ error: 'blocked_host' });
    return;
  }

  try {
    const resolved = await dns.promises.lookup(parsed.hostname, { all: true }).catch(() => []);
    if (resolved.some((r) => isPrivateOrBlockedHost(r.address))) {
      res.status(403).json({ error: 'blocked_host' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const upstream = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TheophiluxLinkPreview/1.0)',
        Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
      },
    }).finally(() => clearTimeout(timer));

    const finalUrl = upstream.url || parsed.toString();
    const finalParsed = new URL(finalUrl);
    if (isPrivateOrBlockedHost(finalParsed.hostname)) {
      res.status(403).json({ error: 'blocked_host' });
      return;
    }

    const xfo = (upstream.headers.get('x-frame-options') || '').toLowerCase();
    const csp = (upstream.headers.get('content-security-policy') || '').toLowerCase();
    const frameBlocked =
      xfo.includes('deny') ||
      xfo.includes('sameorigin') ||
      /frame-ancestors\s+[^;]*(?:'none'|'self')/i.test(csp);

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    if (contentType.startsWith('video/')) {
      res.json({
        url: finalUrl,
        title: decodeURIComponent(finalParsed.pathname.split('/').pop() || finalParsed.hostname),
        description: 'Direct video stream',
        siteName: finalParsed.hostname.replace(/^www\./, ''),
        image: '',
        videoUrl: finalUrl,
        contentKind: 'video',
        frameable: true,
      });
      return;
    }
    if (contentType.startsWith('audio/')) {
      res.json({
        url: finalUrl,
        title: decodeURIComponent(finalParsed.pathname.split('/').pop() || finalParsed.hostname),
        description: 'Direct audio stream',
        siteName: finalParsed.hostname.replace(/^www\./, ''),
        image: '',
        contentKind: 'audio',
        frameable: true,
      });
      return;
    }
    if (contentType.startsWith('image/')) {
      res.json({
        url: finalUrl,
        title: decodeURIComponent(finalParsed.pathname.split('/').pop() || finalParsed.hostname),
        description: 'Image link',
        siteName: finalParsed.hostname.replace(/^www\./, ''),
        image: finalUrl,
        contentKind: 'image',
        frameable: true,
      });
      return;
    }

    if (!contentType.includes('text/html') && !contentType.includes('xhtml')) {
      res.json({
        url: finalUrl,
        title: finalParsed.hostname.replace(/^www\./, ''),
        description: finalParsed.pathname || 'Web link',
        siteName: finalParsed.hostname.replace(/^www\./, ''),
        image: '',
        contentKind: 'webpage',
        frameable: !frameBlocked,
      });
      return;
    }

    const reader = upstream.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder('utf-8', { fatal: false });
      while (html.length < 140_000) {
        const { done, value } = await reader.read();
        if (done) break;
        html += decoder.decode(value, { stream: true });
        if (html.includes('</head>')) break;
      }
      await reader.cancel().catch(() => {});
    }

    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title =
      extractMetaTag(html, ['og:title', 'twitter:title']) ||
      (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ')) : '') ||
      finalParsed.hostname.replace(/^www\./, '');
    const description = extractMetaTag(html, [
      'og:description',
      'twitter:description',
      'description',
    ]);
    const rawImage = extractMetaTag(html, ['og:image', 'og:image:secure_url', 'twitter:image']);
    const rawVideo = extractMetaTag(html, ['og:video:secure_url', 'og:video:url', 'og:video']);
    const siteName =
      extractMetaTag(html, ['og:site_name']) || finalParsed.hostname.replace(/^www\./, '');

    let resolvedImage = '';
    if (rawImage) {
      try {
        resolvedImage = new URL(rawImage, finalUrl).toString();
      } catch {
        resolvedImage = '';
      }
    }
    let resolvedVideo = '';
    if (rawVideo) {
      try {
        resolvedVideo = new URL(rawVideo, finalUrl).toString();
      } catch {
        resolvedVideo = '';
      }
    }

    res.json({
      url: finalUrl,
      title: title.slice(0, 180),
      description: description.slice(0, 320),
      siteName: siteName.slice(0, 80),
      image: resolvedImage,
      videoUrl: resolvedVideo,
      contentKind: resolvedVideo ? 'video' : 'webpage',
      frameable: !frameBlocked,
    });
  } catch {
    res.json({
      url: parsed.toString(),
      title: parsed.hostname.replace(/^www\./, ''),
      description: parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : 'Open link inside room',
      siteName: parsed.hostname.replace(/^www\./, ''),
      image: '',
      contentKind: 'webpage',
      frameable: true,
    });
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  // Larger JSON body limit scoped to multimodal photo endpoints
  app.post('/api/ai/vision-caption', express.json({ limit: '1.5mb' }), (req, res) => {
    void handleAiVisionCaption(req, res);
  });

  app.post('/api/ai/mtaa-polish', express.json({ limit: '1.5mb' }), (req, res) => {
    void handleAiMtaaPolish(req, res);
  });

  // Generous 64kb JSON body limit for all text/game AI routes
  app.use('/api/ai', express.json({ limit: '64kb' }));

  app.post('/api/ai/mtaa-scan', (req, res) => {
    void handleAiMtaaScan(req, res);
  });

  app.post('/api/ai/game-quiz', (req, res) => {
    void handleAiGameQuiz(req, res);
  });

  app.post('/api/ai/imposter', (req, res) => {
    void handleAiImposter(req, res);
  });

  app.post('/api/ai/duel-assist', (req, res) => {
    void handleAiDuelAssist(req, res);
  });

  app.use(express.json({ limit: '16kb' }));

  app.post('/api/turn-credentials', (req, res) => {
    void handleTurnCredentialsRequest(req, res);
  });

  app.get('/api/admin/games-live-stream', (req, res) => {
    void handleGetGamesLiveStreamFlag(req, res);
  });

  app.post('/api/admin/games-live-stream', (req, res) => {
    void handleSetGamesLiveStreamFlag(req, res);
  });

  app.get('/api/admin/mtaa-hub', (req, res) => {
    void handleGetMtaaHubFlag(req, res);
  });

  app.post('/api/admin/mtaa-hub', (req, res) => {
    void handleSetMtaaHubFlag(req, res);
  });

  app.get('/api/music/search', (req, res) => {
    void handleMusicSearchRequest(req, res);
  });

  app.get('/api/music/lookup', (req, res) => {
    void handleMusicLookupRequest(req, res);
  });

  app.get('/api/link-preview', (req, res) => {
    void handleLinkPreviewRequest(req, res);
  });

  app.post('/api/ai/enhance-caption', (req, res) => {
    void handleAiEnhanceCaption(req, res);
  });

  app.post('/api/ai/moderate', (req, res) => {
    void handleAiModerate(req, res);
  });

  app.post('/api/ai/translate', (req, res) => {
    void handleAiTranslate(req, res);
  });

  app.post('/api/ai/smart-replies', (req, res) => {
    void handleAiSmartReplies(req, res);
  });

  app.post('/api/ai/enhance-bio', (req, res) => {
    void handleAiEnhanceBio(req, res);
  });

  app.post('/api/ai/chat-assist', (req, res) => {
    void handleAiChatAssist(req, res);
  });

  app.post('/api/ai/game-predict', (req, res) => {
    void handleAiGamePredict(req, res);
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
