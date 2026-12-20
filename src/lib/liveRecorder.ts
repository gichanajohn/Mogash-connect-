import type { ActiveGiftBanner, ActiveGiftTakeover } from '../components/live/LiveGiftOverlay';
import { computeFilterValues, DEFAULT_ADJUSTMENTS } from './filters';
import { computeLiveBeautyCss, type LiveBeautyState } from './liveBeauty';
import {
  formatLiveDuration,
  type LiveChatMessage,
  type LiveGoal,
  type LiveHypeCountdown,
  type LivePKBattle,
  type LivePoll,
  type LiveQuestionItem,
  type LiveReactionBurst,
} from './liveBroadcast';
import { formatCompactNumber, getLiveGiftById } from './liveGifts';

export interface LiveRecorderSnapshot {
  stageElement: HTMLElement | null;
  hostUsername: string;
  hostDisplayName: string;
  title?: string;
  elapsedSec: number;
  viewerCount: number;
  likesCount: number;
  totalGiftScore: number;
  filterId: string;
  beauty: LiveBeautyState;
  goal: LiveGoal | null;
  pkBattle: LivePKBattle | null;
  activePoll: LivePoll | null;
  pinnedMessage: LiveChatMessage | null;
  pinnedQuestion: LiveQuestionItem | null;
  announcement: string | null;
  hypeCountdown: LiveHypeCountdown | null;
  messages: LiveChatMessage[];
  giftBanners: ActiveGiftBanner[];
  giftTakeover: ActiveGiftTakeover | null;
  bursts: LiveReactionBurst[];
  localStream: MediaStream | null;
  remoteStreams: MediaStream[];
  micEnabled: boolean;
}

export interface LiveCompositeRecorderHandle {
  stop: () => void;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTextTruncated(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number
) {
  if (!text) return;
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, x, y);
    return;
  }
  let clipped = text;
  while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  ctx.fillText(`${clipped}…`, x, y);
}

export function startLiveCompositeRecording(
  getSnapshot: () => LiveRecorderSnapshot,
  onSaved: (blob: Blob, mimeType: string) => void,
  onError: (message: string) => void
): LiveCompositeRecorderHandle {
  const CANVAS_W = 720;
  const CANVAS_H = 1280;

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
    throw new Error('Screen composite recording is unavailable in this browser.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const canvasStream = canvas.captureStream(30);

  // Mix all live audio tracks (local mic + remote co-host/guest audio)
  let audioCtx: AudioContext | null = null;
  const connectedTracks = new Map<string, MediaStreamAudioSourceNode>();
  let audioDest: MediaStreamAudioDestinationNode | null = null;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {});
      }
      audioDest = audioCtx.createMediaStreamDestination();
      for (const track of audioDest.stream.getAudioTracks()) {
        canvasStream.addTrack(track);
      }
    }
  } catch {
    // Fallback to video-only if AudioContext is blocked
  }

  const syncAudioTracks = (snap: LiveRecorderSnapshot) => {
    if (!audioCtx || !audioDest) return;
    const streams: MediaStream[] = [];
    if (snap.localStream && snap.micEnabled) {
      streams.push(snap.localStream);
    }
    for (const s of snap.remoteStreams) {
      if (s) streams.push(s);
    }
    for (const s of streams) {
      for (const track of s.getAudioTracks()) {
        if (track.readyState !== 'live' || !track.enabled) continue;
        if (!connectedTracks.has(track.id)) {
          try {
            const src = audioCtx.createMediaStreamSource(new MediaStream([track]));
            src.connect(audioDest);
            connectedTracks.set(track.id, src);
          } catch {
            // ignore duplicate/unsupported audio source
          }
        }
      }
    }
  };

  let stopped = false;
  let rafId = 0;
  let fallbackTimer = 0;
  const burstOrigins = new Map<string, number>();

  const renderFrame = () => {
    if (stopped) return;
    const snap = getSnapshot();
    syncAudioTracks(snap);

    // 1. Background
    const bgGrad = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
    bgGrad.addColorStop(0, '#130D24');
    bgGrad.addColorStop(0.5, '#0B0B14');
    bgGrad.addColorStop(1, '#1A0B1B');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const stageEl = snap.stageElement;
    const stageRect = stageEl?.getBoundingClientRect();

    // Precompute CSS filter string for host/applied looks
    const filterVals =
      snap.filterId && snap.filterId !== 'normal'
        ? computeFilterValues({
            presetId: snap.filterId,
            intensity: 100,
            adjustments: DEFAULT_ADJUSTMENTS,
          })
        : null;
    const beautyVals = computeLiveBeautyCss(snap.beauty);
    const activeCssFilter =
      [filterVals?.cssFilter && filterVals.cssFilter !== 'none' ? filterVals.cssFilter : '', beautyVals.filterParts]
        .filter(Boolean)
        .join(' ') || 'none';

    // 2. Capture every visible live slot tile (Host + up to 8 Guests in exact layout geometry!)
    if (stageEl && stageRect && stageRect.width > 10 && stageRect.height > 10) {
      const scaleX = CANVAS_W / stageRect.width;
      const scaleY = CANVAS_H / stageRect.height;

      const slotEls = Array.from(stageEl.querySelectorAll<HTMLElement>('[data-live-slot]'));
      for (const slot of slotEls) {
        const slotRect = slot.getBoundingClientRect();
        if (slotRect.width < 4 || slotRect.height < 4) continue;

        const dx = (slotRect.left - stageRect.left) * scaleX;
        const dy = (slotRect.top - stageRect.top) * scaleY;
        const dw = slotRect.width * scaleX;
        const dh = slotRect.height * scaleY;

        const isRounded = slot.dataset.liveRounded === 'true';
        const isMirrored = slot.dataset.liveMirrored === 'true';
        const slotName = slot.dataset.liveName || 'Participant';
        const isHostSlot = slot.dataset.liveHost === 'true';
        const isEmptySeat = slot.dataset.liveEmpty === 'true';
        const videoEl = slot.querySelector<HTMLVideoElement>('video[data-live-main="true"]');

        ctx.save();
        if (isRounded) {
          roundRectPath(ctx, dx, dy, dw, dh, 22);
          ctx.clip();
        } else {
          ctx.beginPath();
          ctx.rect(dx, dy, dw, dh);
          ctx.clip();
        }

        // Tile base dark background
        ctx.fillStyle = '#11111B';
        ctx.fillRect(dx, dy, dw, dh);

        if (isEmptySeat) {
          ctx.fillStyle = 'rgba(255,255,255,0.04)';
          ctx.fillRect(dx, dy, dw, dh);
          ctx.strokeStyle = 'rgba(255,255,255,0.16)';
          ctx.lineWidth = 2;
          ctx.strokeRect(dx + 2, dy + 2, dw - 4, dh - 4);

          ctx.fillStyle = 'rgba(255,255,255,0.65)';
          ctx.font = '700 18px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(slotName, dx + dw / 2, dy + dh / 2 + 6);
          ctx.textAlign = 'left';
        } else if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
          const vw = videoEl.videoWidth;
          const vh = videoEl.videoHeight;
          const videoAspect = vw / vh;
          const boxAspect = dw / dh;

          // Match balanced cover/contain crop cleanly
          const useContain = Math.max(videoAspect / boxAspect, boxAspect / videoAspect) > 1.32 && dw > 380;
          let drawW = dw;
          let drawH = dh;
          if (useContain) {
            if (videoAspect > boxAspect) {
              drawW = dw;
              drawH = dw / videoAspect;
            } else {
              drawH = dh;
              drawW = dh * videoAspect;
            }
          } else {
            if (videoAspect > boxAspect) {
              drawH = dh;
              drawW = dh * videoAspect;
            } else {
              drawW = dw;
              drawH = dw / videoAspect;
            }
          }
          const drawX = dx + (dw - drawW) / 2;
          const drawY = dy + (dh - drawH) / 2;

          ctx.save();
          if (isHostSlot) {
            ctx.filter = activeCssFilter;
          }
          if (isMirrored) {
            ctx.translate(dx + dw / 2, 0);
            ctx.scale(-1, 1);
            ctx.translate(-(dx + dw / 2), 0);
          }
          ctx.drawImage(videoEl, drawX, drawY, drawW, drawH);
          ctx.restore();

          if (isHostSlot && beautyVals.ringBorderColor !== 'transparent') {
            ctx.strokeStyle = beautyVals.ringBorderColor;
            ctx.lineWidth = 4;
            ctx.strokeRect(dx + 2, dy + 2, dw - 4, dh - 4);
          }
        } else {
          // Camera off fallback card
          const tileGrad = ctx.createLinearGradient(dx, dy, dx, dy + dh);
          tileGrad.addColorStop(0, '#22153A');
          tileGrad.addColorStop(1, '#0F0F19');
          ctx.fillStyle = tileGrad;
          ctx.fillRect(dx, dy, dw, dh);

          ctx.fillStyle = '#EC4899';
          ctx.beginPath();
          ctx.arc(dx + dw / 2, dy + dh / 2 - 12, Math.min(38, dw * 0.14), 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 22px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(slotName.slice(0, 1).toUpperCase(), dx + dw / 2, dy + dh / 2 - 5);
          ctx.font = '700 16px system-ui, -apple-system, sans-serif';
          drawTextTruncated(ctx, slotName, dx + dw / 2, dy + dh / 2 + 40, dw - 24);
          ctx.textAlign = 'left';
        }

        // Participant name tag pill inside box
        if (!isEmptySeat && slotName) {
          ctx.fillStyle = 'rgba(0,0,0,0.62)';
          roundRectPath(ctx, dx + 10, dy + dh - 36, Math.min(dw - 20, 190), 26, 13);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 14px system-ui, -apple-system, sans-serif';
          drawTextTruncated(ctx, slotName, dx + 20, dy + dh - 18, Math.min(dw - 40, 170));
        }

        ctx.restore();
      }
    }

    // 3. Top & Bottom contrast scrims
    const topScrim = ctx.createLinearGradient(0, 0, 0, 180);
    topScrim.addColorStop(0, 'rgba(0,0,0,0.72)');
    topScrim.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, CANVAS_W, 180);

    const botScrim = ctx.createLinearGradient(0, CANVAS_H - 420, 0, CANVAS_H);
    botScrim.addColorStop(0, 'rgba(0,0,0,0)');
    botScrim.addColorStop(1, 'rgba(0,0,0,0.82)');
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, CANVAS_H - 420, CANVAS_W, 420);

    // 4. Top Header HUD (Host Pill, LIVE badge, Viewers, Likes, Duration, Gift score)
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    roundRectPath(ctx, 20, 24, 244, 58, 29);
    ctx.fill();

    ctx.fillStyle = '#EC4899';
    ctx.beginPath();
    ctx.arc(49, 53, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((snap.hostDisplayName || 'H').slice(0, 1).toUpperCase(), 49, 59);
    ctx.textAlign = 'left';

    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    drawTextTruncated(ctx, snap.hostUsername, 78, 49, 172);
    ctx.fillStyle = '#FCD34D';
    ctx.font = '700 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${formatLiveDuration(snap.elapsedSec)} · 💎 ${formatCompactNumber(snap.totalGiftScore)}`,
      78,
      70
    );

    // LIVE badge
    ctx.fillStyle = '#E11D48';
    roundRectPath(ctx, 274, 34, 72, 36, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 15px system-ui, -apple-system, sans-serif';
    ctx.fillText('● LIVE', 284, 57);

    // Viewers Pill
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    roundRectPath(ctx, 354, 34, 92, 36, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(`👁 ${formatCompactNumber(snap.viewerCount)}`, 366, 58);

    // Likes Pill
    ctx.fillStyle = 'rgba(236,72,153,0.28)';
    roundRectPath(ctx, 454, 34, 120, 36, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(244,114,182,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#FFF1F2';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(`❤️ ${formatCompactNumber(snap.likesCount)}`, 466, 58);

    // REC watermark pill
    ctx.fillStyle = 'rgba(225,29,72,0.88)';
    roundRectPath(ctx, CANVAS_W - 118, 34, 96, 36, 18);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 14px system-ui, -apple-system, sans-serif';
    ctx.fillText('● REC HD', CANVAS_W - 104, 57);

    let topStackY = 98;

    // 5. Announcement / Topic Banner
    if (snap.announcement) {
      ctx.fillStyle = 'rgba(124,58,237,0.72)';
      roundRectPath(ctx, 20, topStackY, CANVAS_W - 40, 42, 16);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 16px system-ui, -apple-system, sans-serif';
      drawTextTruncated(ctx, `📢 ${snap.announcement}`, 36, topStackY + 27, CANVAS_W - 72);
      topStackY += 52;
    }

    // 6. Live Goal Bar
    if (snap.goal) {
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      roundRectPath(ctx, 20, topStackY, CANVAS_W - 40, 48, 24);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 15px system-ui, -apple-system, sans-serif';
      drawTextTruncated(ctx, `🎯 ${snap.goal.title}`, 38, topStackY + 22, CANVAS_W - 180);
      ctx.fillStyle = '#FCD34D';
      ctx.textAlign = 'right';
      ctx.fillText(
        `${formatCompactNumber(snap.goal.current)}/${formatCompactNumber(snap.goal.target)}`,
        CANVAS_W - 38,
        topStackY + 22
      );
      ctx.textAlign = 'left';

      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      roundRectPath(ctx, 38, topStackY + 31, CANVAS_W - 76, 8, 4);
      ctx.fill();
      const pct = Math.min(1, snap.goal.current / Math.max(1, snap.goal.target));
      ctx.fillStyle = '#EC4899';
      roundRectPath(ctx, 38, topStackY + 31, Math.max(12, (CANVAS_W - 76) * pct), 8, 4);
      ctx.fill();
      topStackY += 58;
    }

    // 7. PK Battle Bar
    if (snap.pkBattle) {
      const b = snap.pkBattle;
      const total = Math.max(1, b.hostScore + b.coHostScore);
      const hostPct = b.hostScore === 0 && b.coHostScore === 0 ? 0.5 : b.hostScore / total;

      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      roundRectPath(ctx, 20, topStackY, CANVAS_W - 40, 56, 16);
      ctx.fill();

      ctx.fillStyle = '#F43F5E';
      roundRectPath(ctx, 26, topStackY + 30, Math.max(20, (CANVAS_W - 52) * hostPct), 18, 9);
      ctx.fill();
      ctx.fillStyle = '#38BDF8';
      roundRectPath(
        ctx,
        26 + (CANVAS_W - 52) * hostPct,
        topStackY + 30,
        Math.max(20, (CANVAS_W - 52) * (1 - hostPct)),
        18,
        9
      );
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 15px system-ui, -apple-system, sans-serif';
      drawTextTruncated(ctx, `${b.hostName}: ${b.hostScore}`, 32, topStackY + 21, 250);
      ctx.textAlign = 'right';
      drawTextTruncated(ctx, `${b.coHostScore} :${b.coHostName}`, CANVAS_W - 32, topStackY + 21, 250);
      ctx.textAlign = 'left';
      topStackY += 66;
    }

    // 8. Hype Countdown Badge
    if (snap.hypeCountdown && snap.hypeCountdown.endsAtMs > Date.now()) {
      const secsLeft = Math.max(0, Math.ceil((snap.hypeCountdown.endsAtMs - Date.now()) / 1000));
      ctx.fillStyle = 'rgba(245,158,11,0.9)';
      roundRectPath(ctx, 20, topStackY, 270, 38, 19);
      ctx.fill();
      ctx.fillStyle = '#111118';
      ctx.font = '900 15px system-ui, -apple-system, sans-serif';
      drawTextTruncated(ctx, `⚡ ${snap.hypeCountdown.label} · ${secsLeft}s`, 36, topStackY + 24, 240);
      topStackY += 48;
    }

    // 9. Pinned Q&A Question Card
    if (snap.pinnedQuestion) {
      ctx.fillStyle = 'rgba(15,23,42,0.82)';
      roundRectPath(ctx, 20, topStackY, CANVAS_W - 140, 68, 18);
      ctx.fill();
      ctx.strokeStyle = 'rgba(56,189,248,0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#7DD3FC';
      ctx.font = '800 13px system-ui, -apple-system, sans-serif';
      ctx.fillText(`Q&A · @${snap.pinnedQuestion.username}`, 36, topStackY + 24);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 16px system-ui, -apple-system, sans-serif';
      drawTextTruncated(ctx, snap.pinnedQuestion.text, 36, topStackY + 49, CANVAS_W - 176);
      topStackY += 78;
    }

    // 10. Gift Banners
    snap.giftBanners.slice(-2).forEach((banner, idx) => {
      const gift = getLiveGiftById(banner.event.giftId);
      const y = Math.max(topStackY + 6, 220) + idx * 66;
      const grad = ctx.createLinearGradient(20, y, 420, y + 56);
      grad.addColorStop(0, 'rgba(236,72,153,0.88)');
      grad.addColorStop(1, 'rgba(245,158,11,0.85)');
      ctx.fillStyle = grad;
      roundRectPath(ctx, 20, y, 410, 56, 28);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 16px system-ui, -apple-system, sans-serif';
      drawTextTruncated(ctx, `${banner.event.senderDisplayName}`, 40, y + 24, 240);
      ctx.font = '600 14px system-ui, -apple-system, sans-serif';
      drawTextTruncated(ctx, `sent ${gift.name} ${gift.emoji} x${banner.event.comboCount}`, 40, y + 44, 260);
      ctx.font = '900 28px system-ui, -apple-system, sans-serif';
      ctx.fillText(gift.emoji, 368, y + 38);
    });

    // 11. Center Full-Screen Gift Takeover Overlay
    if (snap.giftTakeover) {
      const gift = getLiveGiftById(snap.giftTakeover.event.giftId);
      ctx.fillStyle = 'rgba(0,0,0,0.52)';
      roundRectPath(ctx, 110, 470, CANVAS_W - 220, 210, 32);
      ctx.fill();
      ctx.strokeStyle = 'rgba(253,224,71,0.75)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '76px system-ui, -apple-system, sans-serif';
      ctx.fillText(gift.emoji, CANVAS_W / 2, 565);
      ctx.fillStyle = '#FDE047';
      ctx.font = '900 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(gift.name.toUpperCase(), CANVAS_W / 2, 608);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 16px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        `From @${snap.giftTakeover.event.senderUsername}`,
        CANVAS_W / 2,
        640
      );
      ctx.textAlign = 'left';
    }

    // 12. Floating Reaction Bursts
    const nowMs = Date.now();
    for (const b of snap.bursts) {
      if (!burstOrigins.has(b.id)) {
        burstOrigins.set(b.id, b.createdAtMs || nowMs);
      }
      const age = Math.max(0, Math.min(1, (nowMs - (burstOrigins.get(b.id) || nowMs)) / 2200));
      const bx = (b.xPct / 100) * CANVAS_W;
      const by = CANVAS_H - 180 - age * 460;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - age);
      ctx.font = '38px system-ui, -apple-system, sans-serif';
      ctx.fillText(b.emoji, bx, by);
      ctx.restore();
    }

    // 13. Bottom HUD: Poll + Pinned Comment + Scrolling Live Comments
    let bottomY = CANVAS_H - 54;

    if (snap.title) {
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = '700 16px system-ui, -apple-system, sans-serif';
      drawTextTruncated(ctx, snap.title, 24, bottomY, CANVAS_W - 48);
      bottomY -= 30;
    }

    const visibleMsgs = snap.messages.slice(-5);
    for (let i = visibleMsgs.length - 1; i >= 0; i--) {
      const m = visibleMsgs[i];
      const msgText = `${m.username}: ${m.giftEmoji ? `${m.giftEmoji} ` : ''}${m.text}`;
      ctx.fillStyle = m.kind === 'gift' ? 'rgba(245,158,11,0.34)' : 'rgba(0,0,0,0.52)';
      roundRectPath(ctx, 20, bottomY - 26, Math.min(CANVAS_W - 110, 560), 34, 14);
      ctx.fill();
      ctx.fillStyle = m.kind === 'gift' ? '#FDE68A' : '#FFFFFF';
      ctx.font = '700 16px system-ui, -apple-system, sans-serif';
      drawTextTruncated(ctx, msgText, 34, bottomY - 4, Math.min(CANVAS_W - 140, 530));
      bottomY -= 40;
    }

    if (snap.pinnedMessage) {
      ctx.fillStyle = 'rgba(236,72,153,0.32)';
      roundRectPath(ctx, 20, bottomY - 30, CANVAS_W - 110, 38, 16);
      ctx.fill();
      ctx.strokeStyle = 'rgba(236,72,153,0.75)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 15px system-ui, -apple-system, sans-serif';
      drawTextTruncated(
        ctx,
        `📌 ${snap.pinnedMessage.username}: ${snap.pinnedMessage.text}`,
        34,
        bottomY - 6,
        CANVAS_W - 140
      );
      bottomY -= 46;
    }

    if (snap.activePoll) {
      const totalVotes = snap.activePoll.options.reduce((s, o) => s + o.votes, 0);
      const cardH = 44 + snap.activePoll.options.length * 36;
      const py = bottomY - cardH;
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      roundRectPath(ctx, 20, py, CANVAS_W - 120, cardH, 18);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 16px system-ui, -apple-system, sans-serif';
      drawTextTruncated(ctx, `📊 ${snap.activePoll.question}`, 34, py + 26, CANVAS_W - 150);

      snap.activePoll.options.forEach((opt, idx) => {
        const oy = py + 40 + idx * 34;
        const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        roundRectPath(ctx, 34, oy, CANVAS_W - 150, 28, 10);
        ctx.fill();
        ctx.fillStyle = 'rgba(236,72,153,0.5)';
        roundRectPath(ctx, 34, oy, Math.max(12, ((CANVAS_W - 150) * pct) / 100), 28, 10);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 14px system-ui, -apple-system, sans-serif';
        drawTextTruncated(ctx, `${opt.label} (${pct}%)`, 46, oy + 19, CANVAS_W - 180);
      });
    }

    rafId = window.requestAnimationFrame(renderFrame);
  };

  // Paint initial frame synchronously before starting MediaRecorder
  renderFrame();
  fallbackTimer = window.setInterval(() => {
    if (!stopped && document.hidden) {
      renderFrame();
    }
  }, 100);

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
    ? 'video/webm;codecs=vp8,opus'
    : MediaRecorder.isTypeSupported('video/webm')
    ? 'video/webm'
    : '';

  const chunks: Blob[] = [];
  let rec: MediaRecorder;
  try {
    rec = mimeType
      ? new MediaRecorder(canvasStream, { mimeType, videoBitsPerSecond: 4_500_000 })
      : new MediaRecorder(canvasStream, { videoBitsPerSecond: 4_000_000 });
  } catch {
    onError('Could not initialize live screen recording.');
    stopped = true;
    window.cancelAnimationFrame(rafId);
    window.clearInterval(fallbackTimer);
    return { stop: () => {} };
  }

  rec.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  rec.onstop = () => {
    stopped = true;
    window.cancelAnimationFrame(rafId);
    window.clearInterval(fallbackTimer);
    for (const track of canvasStream.getTracks()) {
      try {
        track.stop();
      } catch {
        // ignore
      }
    }
    for (const node of connectedTracks.values()) {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    connectedTracks.clear();
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    if (chunks.length > 0) {
      const outType = rec.mimeType || mimeType || 'video/webm';
      onSaved(new Blob(chunks, { type: outType }), outType);
    }
  };

  rec.start(1000);

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      window.cancelAnimationFrame(rafId);
      window.clearInterval(fallbackTimer);
      try {
        if (rec.state !== 'inactive') rec.stop();
      } catch {
        // ignore
      }
    },
  };
}
