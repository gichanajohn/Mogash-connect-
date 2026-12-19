import type { LogoMaskMode } from './guessData';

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

function buildTournamentRtcConfig(): RTCConfiguration {
  const iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  const turnUrl = String(import.meta.env.VITE_TURN_URL ?? '').trim();
  const turnUser = String(import.meta.env.VITE_TURN_USERNAME ?? '').trim();
  const turnCred = String(import.meta.env.VITE_TURN_CREDENTIAL ?? '').trim();
  if (turnUrl) {
    iceServers.push({
      urls: turnUrl.split(',').map((u) => u.trim()).filter(Boolean),
      ...(turnUser ? { username: turnUser } : {}),
      ...(turnCred ? { credential: turnCred } : {}),
    });
  }
  return { iceServers };
}

export const TOURNAMENT_RTC_CONFIG: RTCConfiguration = buildTournamentRtcConfig();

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

export interface LiveRtcSignalPayload {
  fromUserId: string;
  toUserId: string;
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
      const barH = Math.max(20, Math.round(h * 0.14));
      ctx.fillStyle = '#7C3AED';
      ctx.fillRect(x, y, w, barH);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.max(9, Math.round(barH * 0.52))}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(
        `R${challenge.round} Q${challenge.qIdx + 1}/${challenge.totalQ} · ${challenge.categoryEmoji} ${challenge.categoryTitle}`.slice(
          0,
          28
        ),
        x + 8,
        y + barH * 0.68
      );

      const footH = Math.max(20, Math.round(h * 0.13));
      if (challengeImg && challengeImg.complete && challengeImg.naturalWidth > 0) {
        try {
          ctx.drawImage(challengeImg, x + 6, y + barH + 4, w - 12, h - barH - footH - 8);
        } catch {
          // Safe CORS fallback
        }
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.font = `700 ${Math.max(11, Math.round(h * 0.08))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(`${challenge.categoryEmoji} ${challenge.categoryTitle}`, x + w / 2, y + h / 2 - 4);
      }

      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(x, y + h - footH, w, footH);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.max(9, Math.round(footH * 0.52))}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(challenge.playerName.slice(0, 16), x + 8, y + h - footH * 0.3);
      ctx.fillStyle = '#F59E0B';
      ctx.textAlign = 'right';
      ctx.fillText(
        `${challenge.score} pts · ${Math.ceil(challenge.timeLeft)}s`,
        x + w - 8,
        y + h - footH * 0.3
      );
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = `700 ${Math.max(10, Math.round(h * 0.075))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('CHALLENGE / SCREEN STAGE', x + w / 2, y + h / 2 - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.font = `500 ${Math.max(9, Math.round(h * 0.055))}px system-ui, sans-serif`;
      ctx.fillText('Waiting for live round or screen share', x + w / 2, y + h / 2 + 12);
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(236,72,153,0.85)';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, x, y, w, h, 10);
    ctx.stroke();
  };

  if (wholeScreenMode) {
    // Whole-screen primary stage with two compact face cam PiP boxes overlaid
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
    // Portrait 9:16 stacked layout: 2 side-by-side face cams on top + large Challenge Screen below
    const camRowH = Math.round(bodyH * 0.36);
    const camW = (width - pad * 3) / 2;
    drawFaceBox(slot1Video, slot1Label, pad, bodyTop, camW, camRowH, '#EC4899', zoom);
    drawFaceBox(slot2Video, slot2Label, pad * 2 + camW, bodyTop, camW, camRowH, '#7C3AED', zoom);
    const chalTop = bodyTop + camRowH + pad;
    drawChallengeBox(pad, chalTop, width - pad * 2, height - chalTop - pad, 1);
  } else {
    // Landscape 16:9 split cams + small bottom-center Challenge PiP
    const camW = (width - pad * 3) / 2;
    drawFaceBox(slot1Video, slot1Label, pad, bodyTop, camW, bodyH, '#EC4899', zoom);
    drawFaceBox(slot2Video, slot2Label, pad * 2 + camW, bodyTop, camW, bodyH, '#7C3AED', zoom);

    const pipW = Math.round(width * 0.32);
    const pipH = Math.round(height * 0.36);
    const pipX = Math.round((width - pipW) / 2);
    const pipY = height - pipH - pad - 4;
    drawChallengeBox(pipX, pipY, pipW, pipH, 1);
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
