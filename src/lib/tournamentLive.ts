import type { LogoMaskMode } from './guessData';
import { isSupabaseConfigured, supabase } from './supabase';

export type CompressionPresetId = 'ultra' | 'balanced' | 'clear';
export type StudioLayoutMode = 'landscape' | 'portrait';

export interface CompressionPreset {
  id: CompressionPresetId;
  label: string;
  shortLabel: string;
  /** Video bitrate for composite MediaRecorder output (bps) */
  recordBitrate: number;
  /** Max video bitrate per player live WebRTC camera stream (bps) */
  liveCamBitrate: number;
  /** Capture & recording FPS */
  fps: number;
  /** Requested player camera resolution */
  camWidth: number;
  camHeight: number;
  /** Landscape 16:9 recording canvas resolution */
  canvasWidth: number;
  canvasHeight: number;
  /** Portrait 9:16 recording canvas resolution */
  portraitWidth: number;
  portraitHeight: number;
}

export const COMPRESSION_PRESETS: CompressionPreset[] = [
  {
    id: 'ultra',
    label: 'Ultra Light (220 kbps)',
    shortLabel: '220 kbps',
    recordBitrate: 220_000,
    liveCamBitrate: 120_000,
    fps: 10,
    camWidth: 240,
    camHeight: 180,
    canvasWidth: 640,
    canvasHeight: 360,
    portraitWidth: 360,
    portraitHeight: 640,
  },
  {
    id: 'balanced',
    label: 'Balanced (400 kbps)',
    shortLabel: '400 kbps',
    recordBitrate: 400_000,
    liveCamBitrate: 200_000,
    fps: 12,
    camWidth: 320,
    camHeight: 240,
    canvasWidth: 640,
    canvasHeight: 360,
    portraitWidth: 360,
    portraitHeight: 640,
  },
  {
    id: 'clear',
    label: 'Clear (700 kbps)',
    shortLabel: '700 kbps',
    recordBitrate: 700_000,
    liveCamBitrate: 320_000,
    fps: 15,
    camWidth: 426,
    camHeight: 240,
    canvasWidth: 854,
    canvasHeight: 480,
    portraitWidth: 480,
    portraitHeight: 854,
  },
];

export function getCompressionPreset(id: CompressionPresetId): CompressionPreset {
  return COMPRESSION_PRESETS.find((p) => p.id === id) ?? COMPRESSION_PRESETS[1];
}

const DEFAULT_STUN_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export const TOURNAMENT_RTC_CONFIG: RTCConfiguration = {
  iceServers: DEFAULT_STUN_ICE_SERVERS,
  iceCandidatePoolSize: 4,
};

interface CachedRtcServers {
  iceServers: RTCIceServer[];
  expiresAtMs: number;
}

let cachedRtcServers: CachedRtcServers | null = null;
let turnUnavailableUntilMs = 0;
let inFlightRtcFetch: Promise<RTCConfiguration> | null = null;

function normalizeClientIceServers(raw: unknown): RTCIceServer[] {
  if (!Array.isArray(raw)) return [];
  const valid: RTCIceServer[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawUrls = rec.urls;
    const urls = Array.isArray(rawUrls)
      ? rawUrls.map((u) => String(u ?? '').trim()).filter((u) => /^(stun|turns?):/i.test(u))
      : typeof rawUrls === 'string' && /^(stun|turns?):/i.test(rawUrls.trim())
        ? rawUrls.trim()
        : '';
    if (!urls || (Array.isArray(urls) && urls.length === 0)) continue;
    const server: RTCIceServer = { urls };
    if (typeof rec.username === 'string' && rec.username) server.username = rec.username;
    if (typeof rec.credential === 'string' && rec.credential) server.credential = rec.credential;
    valid.push(server);
  }
  return valid;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Fetches temporary Metered TURN + STUN ICE server credentials from the backend
 * (`/api/turn-credentials` first, then Supabase Edge Function `turn-credentials`),
 * keeping credentials strictly in memory until 90s before expiry. Uses fast 2.5s
 * timeouts and brief negative caching so call/live setup never stalls if backend
 * TURN secrets have not been configured yet.
 */
export async function fetchTournamentRtcConfig(forceRefresh = false): Promise<RTCConfiguration> {
  const now = Date.now();
  if (!forceRefresh && cachedRtcServers && cachedRtcServers.expiresAtMs - now > 90_000) {
    return { iceServers: cachedRtcServers.iceServers, iceCandidatePoolSize: 4 };
  }

  if (!forceRefresh && now < turnUnavailableUntilMs) {
    return TOURNAMENT_RTC_CONFIG;
  }

  if (!forceRefresh && inFlightRtcFetch) {
    return inFlightRtcFetch;
  }

  const run = async (): Promise<RTCConfiguration> => {
    try {
      if (!isSupabaseConfigured) {
        return TOURNAMENT_RTC_CONFIG;
      }

      const {
        data: { session },
      } = await withTimeout(supabase.auth.getSession(), 2000).catch(() => ({
        data: { session: null },
      }));
      const accessToken = session?.access_token;
      if (!accessToken) {
        return TOURNAMENT_RTC_CONFIG;
      }

      // 1. Primary backend route (Express server.ts in preview/Node or Cloudflare Worker)
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2500);
        try {
          const res = await fetch('/api/turn-credentials', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({}),
            signal: controller.signal,
          });
          if (res.ok) {
            const payload = (await res.json()) as {
              iceServers?: unknown;
              ttlSeconds?: number;
            };
            const servers = normalizeClientIceServers(payload?.iceServers);
            if (servers.length > 0) {
              const ttlMs = Math.max(60, Math.min(14_400, Number(payload?.ttlSeconds) || 3600)) * 1000;
              cachedRtcServers = {
                iceServers: [...DEFAULT_STUN_ICE_SERVERS, ...servers],
                expiresAtMs: Date.now() + ttlMs,
              };
              turnUnavailableUntilMs = 0;
              return { iceServers: cachedRtcServers.iceServers, iceCandidatePoolSize: 4 };
            }
          }
        } finally {
          clearTimeout(timer);
        }
      } catch {
        // Ignore network/timeout errors and try Edge Function fallback next
      }

      // 2. Fallback: Supabase Edge Function (`turn-credentials`)
      try {
        const { data, error } = await withTimeout(
          supabase.functions.invoke('turn-credentials', {
            body: {},
          }),
          2500
        );
        if (!error && data && typeof data === 'object') {
          const payload = data as { iceServers?: unknown; ttlSeconds?: number };
          const servers = normalizeClientIceServers(payload.iceServers);
          if (servers.length > 0) {
            const ttlMs = Math.max(60, Math.min(14_400, Number(payload.ttlSeconds) || 3600)) * 1000;
            cachedRtcServers = {
              iceServers: [...DEFAULT_STUN_ICE_SERVERS, ...servers],
              expiresAtMs: Date.now() + ttlMs,
            };
            turnUnavailableUntilMs = 0;
            return { iceServers: cachedRtcServers.iceServers, iceCandidatePoolSize: 4 };
          }
        }
      } catch {
        // Safe fallback to STUN below
      }

      turnUnavailableUntilMs = Date.now() + 60_000;
      return TOURNAMENT_RTC_CONFIG;
    } finally {
      inFlightRtcFetch = null;
    }
  };

  inFlightRtcFetch = run();
  return inFlightRtcFetch;
}

export interface LiveTabSwitchAlertPayload {
  userId: string;
  displayName: string;
  round: number;
  qIdx: number;
  count: number;
  at: number;
}

export interface LiveAnnouncementPayload {
  id: string;
  senderName: string;
  text: string;
  at: number;
}

export interface LiveChatMessagePayload {
  id: string;
  userId: string;
  displayName: string;
  text: string;
  at: number;
}

export interface LiveReactionPayload {
  id: string;
  userId: string;
  displayName: string;
  emoji: string;
  at: number;
}

export interface LiveChallengeSnapshot {
  playerId: string;
  playerName: string;
  categoryTitle: string;
  categoryEmoji: string;
  round: number;
  qIdx: number;
  totalQ: number;
  timeLeft: number;
  score: number;
  imageUrl?: string;
  maskMode?: LogoMaskMode;
  choices: string[];
  feedback?: {
    correct: boolean;
    answer: string;
    choice?: string;
    pts: number;
  } | null;
  updatedAt: number;
}

export interface LiveCamHelloPayload {
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
  presetId: CompressionPresetId;
}

export interface RemoteCamPeer {
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
  stream: MediaStream | null;
  connected: boolean;
}

export interface LiveRtcSignalPayload {
  fromUserId: string;
  toUserId: string;
  forSide?: 'offerer' | 'answerer';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export function getTournamentLiveChannelName(tournamentId: string): string {
  return `tournament-live-cam:${tournamentId}`;
}

export function getTournamentLiveScreenChannelName(tournamentId: string): string {
  return `tournament-live-screen:${tournamentId}`;
}

export function getTournamentLiveChatChannelName(tournamentId: string): string {
  return `tournament-live-chat:${tournamentId}`;
}

export async function applyCompressedSenderParams(
  pc: RTCPeerConnection,
  preset: CompressionPreset
): Promise<void> {
  const senders = pc.getSenders().filter((s) => s.track && s.track.kind === 'video');
  for (const sender of senders) {
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = preset.liveCamBitrate;
      params.encodings[0].maxFramerate = preset.fps;
      await sender.setParameters(params);
    } catch {
      // Some mobile browsers ignore manual encoding caps; capture constraints still compress.
    }
  }
}

export function pickSupportedRecorderMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // continue checking next codec
    }
  }
  return undefined;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCoverVideo(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1
) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;
  const videoRatio = vw / vh;
  const boxRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;
  if (videoRatio > boxRatio) {
    sw = vh * boxRatio;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / boxRatio;
    sy = (vh - sh) / 2;
  }
  const safeZoom = Math.max(1, Math.min(3, zoom));
  if (safeZoom > 1) {
    const newW = sw / safeZoom;
    const newH = sh / safeZoom;
    sx += (sw - newW) / 2;
    sy += (sh - newH) / 2;
    sw = newW;
    sh = newH;
  }
  ctx.drawImage(video, sx, sy, sw, sh, x, y, w, h);
}

function drawContainVideo(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1
) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;
  const safeZoom = Math.max(1, Math.min(3, zoom));
  const scale = Math.min(w / vw, h / vh) * safeZoom;
  const dw = vw * scale;
  const dh = vh * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.drawImage(video, dx, dy, dw, dh);
}

export interface CompositeFrameInput {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  layout: StudioLayoutMode;
  wholeScreenMode: boolean;
  zoom: number;
  tournamentTitle: string;
  slot1Label: string;
  slot2Label: string;
  slot1Video: HTMLVideoElement | null;
  slot2Video: HTMLVideoElement | null;
  screenVideo: HTMLVideoElement | null;
  challenge: LiveChallengeSnapshot | null;
  challengeImg: HTMLImageElement | null;
  isRecording: boolean;
  recSeconds: number;
  bitrateLabel: string;
}

/**
 * Draws the live composite broadcast onto a canvas:
 *   • Supports Landscape (16:9) & Portrait (9:16) layouts
 *   • Supports Split Face Cams + small Challenge PiP OR Whole-Screen stage + floating Face Cams
 *   • Applies live zoom safely to the active visual stage
 * Never taints canvas because challengeImg is only passed when loaded cleanly with CORS.
 */
export function drawCompositeFrame(input: CompositeFrameInput): void {
  const {
    ctx,
    width,
    height,
    layout,
    wholeScreenMode,
    zoom,
    tournamentTitle,
    slot1Label,
    slot2Label,
    slot1Video,
    slot2Video,
    screenVideo,
    challenge,
    challengeImg,
    isRecording,
    recSeconds,
    bitrateLabel,
  } = input;

  ctx.fillStyle = '#090910';
  ctx.fillRect(0, 0, width, height);

  const isPortrait = layout === 'portrait';
  const headerH = Math.round(isPortrait ? height * 0.065 : height * 0.11);
  const pad = Math.round(Math.min(width, height) * 0.022);
  const bodyTop = headerH + pad;
  const bodyH = height - bodyTop - pad;

  const drawFaceBox = (
    video: HTMLVideoElement | null,
    label: string,
    x: number,
    y: number,
    w: number,
    h: number,
    accent: string,
    useZoom = 1
  ) => {
    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, 10);
    ctx.clip();

    const ready = video && video.readyState >= 2 && video.videoWidth > 0;
    if (ready && video) {
      drawCoverVideo(ctx, video, x, y, w, h, useZoom);
    } else {
      ctx.fillStyle = '#151522';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = `700 ${Math.max(10, Math.round(h * 0.09))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('Cam Off', x + w / 2, y + h / 2 + 2);
    }

    const pillH = Math.max(18, Math.min(22, Math.round(h * 0.16)));
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    drawRoundedRect(ctx, x + 6, y + h - pillH - 5, Math.min(w - 12, 160), pillH, 999);
    ctx.fill();
    ctx.fillStyle = ready ? '#10B981' : accent;
    ctx.beginPath();
    ctx.arc(x + 15, y + h - pillH / 2 - 5, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.max(9, Math.round(pillH * 0.52))}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(label.slice(0, 18), x + 23, y + h - pillH / 2 - 1.5);
    ctx.restore();

    ctx.strokeStyle = ready ? 'rgba(16,185,129,0.65)' : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, x, y, w, h, 10);
    ctx.stroke();
  };

  const drawChallengeBox = (x: number, y: number, w: number, h: number, useZoom = 1) => {
    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, 10);
    ctx.clip();
    ctx.fillStyle = '#11111A';
    ctx.fillRect(x, y, w, h);

    const screenReady = screenVideo && screenVideo.readyState >= 2 && screenVideo.videoWidth > 0;
    if (screenReady && screenVideo) {
      drawContainVideo(ctx, screenVideo, x, y, w, h, useZoom);
    } else if (challenge) {
      const barH = Math.max(18, Math.min(28, Math.round(h * 0.14)));
      const footH = Math.max(18, Math.min(26, Math.round(h * 0.13)));
      const innerY = y + barH + 4;
      const innerH = Math.max(24, h - barH - footH - 8);

      ctx.fillStyle = '#7C3AED';
      ctx.fillRect(x, y, w, barH);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.max(9, Math.round(barH * 0.5))}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(
        `R${challenge.round} Q${challenge.qIdx + 1}/${challenge.totalQ} · ${challenge.categoryEmoji} ${challenge.categoryTitle}`.slice(
          0,
          36
        ),
        x + 8,
        y + barH * 0.68
      );

      // Left media box + Right choices grid when box is wide enough
      const hasChoices = Array.isArray(challenge.choices) && challenge.choices.length > 0;
      const splitInner = hasChoices && w >= 220;
      const imgBoxW = splitInner ? Math.round(w * 0.44) : w - 12;

      if (challengeImg && challengeImg.complete && challengeImg.naturalWidth > 0) {
        try {
          ctx.drawImage(challengeImg, x + 6, innerY, imgBoxW, innerH);
        } catch {
          // Safe CORS fallback
        }
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        drawRoundedRect(ctx, x + 6, innerY, imgBoxW, innerH, 6);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.font = `700 ${Math.max(11, Math.round(innerH * 0.14))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(
          `${challenge.categoryEmoji} ${challenge.categoryTitle}`.slice(0, 22),
          x + 6 + imgBoxW / 2,
          innerY + innerH / 2 + 4
        );
      }

      if (splitInner) {
        const rightX = x + 6 + imgBoxW + 8;
        const rightW = w - (6 + imgBoxW + 14);
        const choices = challenge.choices.slice(0, 4);
        const btnGap = 4;
        const btnH = Math.max(14, Math.floor((innerH - btnGap * 3) / 4));
        ctx.font = `700 ${Math.max(8, Math.min(11, Math.round(btnH * 0.48)))}px system-ui, sans-serif`;
        ctx.textAlign = 'left';
        choices.forEach((choice, idx) => {
          const by = innerY + idx * (btnH + btnGap);
          const isAns = challenge.feedback && choice === challenge.feedback.answer;
          const isWrong =
            challenge.feedback &&
            challenge.feedback.choice === choice &&
            !challenge.feedback.correct;
          ctx.fillStyle = isAns
            ? 'rgba(16,185,129,0.38)'
            : isWrong
              ? 'rgba(244,63,94,0.38)'
              : 'rgba(255,255,255,0.10)';
          drawRoundedRect(ctx, rightX, by, rightW, btnH, 6);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(String(choice).slice(0, 22), rightX + 6, by + btnH * 0.66);
        });
      }

      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillRect(x, y + h - footH, w, footH);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.max(9, Math.round(footH * 0.5))}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(challenge.playerName.slice(0, 18), x + 8, y + h - footH * 0.3);
      ctx.fillStyle = '#F59E0B';
      ctx.textAlign = 'right';
      ctx.fillText(
        `${challenge.score} pts · ${Math.ceil(challenge.timeLeft)}s`,
        x + w - 8,
        y + h - footH * 0.3
      );
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.48)';
      ctx.font = `700 ${Math.max(10, Math.round(h * 0.08))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('CHALLENGE / SCREEN STAGE', x + w / 2, y + h / 2 - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.font = `500 ${Math.max(9, Math.round(h * 0.058))}px system-ui, sans-serif`;
      ctx.fillText('Share Challenge Screen or start round', x + w / 2, y + h / 2 + 12);
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(236,72,153,0.85)';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, x, y, w, h, 10);
    ctx.stroke();
  };

  if (wholeScreenMode) {
    // Whole-screen primary stage with two compact face cam PiP boxes overlaid in corners
    drawChallengeBox(pad, bodyTop, width - pad * 2, bodyH, zoom);
    const pipW = Math.round(isPortrait ? (width - pad * 3) / 2 : width * 0.24);
    const pipH = Math.round(isPortrait ? height * 0.17 : height * 0.24);
    const pipY = height - pipH - pad - 6;
    drawFaceBox(slot1Video, slot1Label, pad + 4, pipY, pipW - 4, pipH, '#EC4899', 1);
    drawFaceBox(
      slot2Video,
      slot2Label,
      width - pipW - pad,
      pipY,
      pipW - 4,
      pipH,
      '#7C3AED',
      1
    );
  } else if (isPortrait) {
    // Portrait 9:16 3-box layout: 2 side-by-side face cams on top + unobstructed Challenge Screen below
    const camRowH = Math.round(bodyH * 0.36);
    const camW = (width - pad * 3) / 2;
    drawFaceBox(slot1Video, slot1Label, pad, bodyTop, camW, camRowH, '#EC4899', zoom);
    drawFaceBox(slot2Video, slot2Label, pad * 2 + camW, bodyTop, camW, camRowH, '#7C3AED', zoom);
    const chalTop = bodyTop + camRowH + pad;
    drawChallengeBox(pad, chalTop, width - pad * 2, height - chalTop - pad, 1);
  } else {
    // Landscape 16:9 unobstructed 3-box layout: 2 side-by-side face cams on top + dedicated Challenge Screen below
    const camRowH = Math.round(bodyH * 0.44);
    const camW = (width - pad * 3) / 2;
    drawFaceBox(slot1Video, slot1Label, pad, bodyTop, camW, camRowH, '#EC4899', zoom);
    drawFaceBox(slot2Video, slot2Label, pad * 2 + camW, bodyTop, camW, camRowH, '#7C3AED', zoom);
    const chalTop = bodyTop + camRowH + pad;
    drawChallengeBox(pad, chalTop, width - pad * 2, height - chalTop - pad, zoom);
  }

  // Top Header Bar
  ctx.fillStyle = 'rgba(15,15,24,0.94)';
  ctx.fillRect(0, 0, width, headerH);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.max(11, Math.round(headerH * 0.42))}px system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(`🏆 ${tournamentTitle}`.slice(0, isPortrait ? 20 : 34), pad, headerH * 0.64);

  const pillText = isRecording
    ? `● REC ${formatDuration(recSeconds)} · ${bitrateLabel}`
    : `${isPortrait ? '9:16' : '16:9'} · ${bitrateLabel}`;
  ctx.font = `700 ${Math.max(9, Math.round(headerH * 0.34))}px system-ui, sans-serif`;
  const pillW = ctx.measureText(pillText).width + 16;
  ctx.fillStyle = isRecording ? 'rgba(225,29,72,0.9)' : 'rgba(124,58,237,0.78)';
  drawRoundedRect(ctx, width - pillW - pad, headerH * 0.18, pillW, headerH * 0.64, 999);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(pillText, width - pillW / 2 - pad, headerH * 0.6);
}
