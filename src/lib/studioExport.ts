import {
  computeFilterValues,
  drawFilterOverlaysOnCanvas,
  isFilterActive,
  type ActiveFilterState,
} from './filters';
import {
  computeTimelineOffsets,
  findActiveClipAtTime,
  type StudioBgStyle,
  type StudioClip,
  type StudioDuetLayout,
  type StudioEffect,
  type StudioMusicTrack,
  type StudioPipLayer,
  type StudioStickerLayer,
  type StudioTextLayer,
  type StudioVoiceover,
} from './studio';

export interface ExportStudioProjectOptions {
  clips: StudioClip[];
  remixClip?: StudioClip | null;
  duetLayout?: StudioDuetLayout;
  filter: ActiveFilterState;
  effect?: StudioEffect;
  bgStyle?: StudioBgStyle;
  textLayers: StudioTextLayer[];
  stickerLayers: StudioStickerLayer[];
  pipLayers?: StudioPipLayer[];
  music?: StudioMusicTrack | null;
  voiceover?: StudioVoiceover | null;
  originalVolume: number;
  width?: number;
  height?: number;
  fps?: number;
  onProgress?: (pct: number, statusLabel: string) => void;
  signal?: AbortSignal;
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const sw =
    source instanceof HTMLVideoElement ? source.videoWidth || 720 : source.naturalWidth || 720;
  const sh =
    source instanceof HTMLVideoElement ? source.videoHeight || 1280 : source.naturalHeight || 1280;
  if (sw <= 0 || sh <= 0) return;

  const scale = Math.max(dw / sw, dh / sh);
  const cw = dw / scale;
  const ch = dh / scale;
  const sx = (sw - cw) / 2;
  const sy = (sh - ch) / 2;

  ctx.drawImage(source, sx, sy, cw, ch, dx, dy, dw, dh);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [text];
}

function drawTextLayer(
  ctx: CanvasRenderingContext2D,
  layer: StudioTextLayer,
  timeSec: number,
  width: number,
  height: number
) {
  const age = Math.max(0, timeSec - layer.startSec);
  const remaining = Math.max(0, layer.endSec - timeSec);
  const scaleFactor = width / 360;
  const fontSize = Math.round(layer.fontSize * scaleFactor);

  let opacity = 1;
  let tx = 0;
  let ty = 0;
  let scale = 1;

  if (layer.motion === 'pop') {
    const t = Math.min(1, age / 0.18);
    scale = t < 0.7 ? 0.6 + (t / 0.7) * 0.52 : 1.12 - ((t - 0.7) / 0.3) * 0.12;
    opacity = Math.min(1, age / 0.08);
  } else if (layer.motion === 'slide') {
    const t = Math.min(1, age / 0.25);
    const ease = 1 - Math.pow(1 - t, 3);
    ty = (1 - ease) * 34 * scaleFactor;
    opacity = ease;
  } else if (layer.motion === 'fade') {
    opacity = Math.min(1, age / 0.28, remaining < 0.2 ? remaining / 0.2 : 1);
  } else if (layer.motion === 'pulse') {
    scale = 1 + Math.sin(age * 6) * 0.05;
  }

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
  ctx.translate((layer.x / 100) * width + tx, (layer.y / 100) * height + ty);
  ctx.scale(scale, scale);

  const fontWeight = layer.style === 'headline' || layer.style === 'karaoke' ? 800 : 700;
  ctx.font = `${fontWeight} ${fontSize}px "Plus Jakarta Sans", "Outfit", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const maxTextW = width * 0.82;
  const lines = wrapTextLines(ctx, layer.text, maxTextW);
  const lineHeight = fontSize * 1.24;
  const totalH = lines.length * lineHeight;

  if (layer.style === 'boxed' || layer.style === 'karaoke') {
    let maxLineW = 0;
    for (const l of lines) {
      maxLineW = Math.max(maxLineW, ctx.measureText(l).width);
    }
    const padX = 14 * scaleFactor;
    const padY = 8 * scaleFactor;
    const bx = -maxLineW / 2 - padX;
    const by = -totalH / 2 - padY;
    const bw = maxLineW + padX * 2;
    const bh = totalH + padY * 2;
    const r = 10 * scaleFactor;
    ctx.fillStyle = layer.style === 'karaoke' ? 'rgba(236, 72, 153, 0.92)' : 'rgba(15, 15, 22, 0.82)';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, r);
    ctx.fill();
  }

  if (layer.style === 'neon') {
    ctx.shadowColor = layer.color === '#FFFFFF' ? '#EC4899' : layer.color;
    ctx.shadowBlur = 18 * scaleFactor;
  } else if (layer.style === 'classic' || layer.style === 'headline') {
    ctx.shadowColor = 'rgba(0,0,0,0.72)';
    ctx.shadowBlur = 8 * scaleFactor;
    ctx.shadowOffsetY = 2 * scaleFactor;
  }

  lines.forEach((line, i) => {
    const ly = -totalH / 2 + lineHeight / 2 + i * lineHeight;
    if (layer.style === 'outline' || layer.style === 'headline') {
      ctx.lineWidth = 4 * scaleFactor;
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.lineJoin = 'round';
      ctx.strokeText(line, 0, ly);
    }
    ctx.fillStyle = layer.style === 'karaoke' ? '#FFFFFF' : layer.color;
    ctx.fillText(line, 0, ly);
  });

  ctx.restore();
}

function drawStickerLayer(
  ctx: CanvasRenderingContext2D,
  sticker: StudioStickerLayer,
  timeSec: number,
  width: number,
  height: number
) {
  const scaleFactor = width / 360;
  const age = Math.max(0, timeSec - sticker.startSec);
  const pop = Math.min(1, age / 0.16);
  const scale = pop < 1 ? 0.55 + pop * 0.5 : 1;

  ctx.save();
  ctx.translate((sticker.x / 100) * width, (sticker.y / 100) * height);
  ctx.scale(scale, scale);
  ctx.font = `${Math.round(sticker.size * scaleFactor)}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(sticker.emoji, 0, 0);
  ctx.restore();
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image clip for export.'));
    img.src = url;
  });
}

async function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.playsInline = true;
    v.preload = 'auto';
    v.muted = true;
    v.src = url;
    const t = window.setTimeout(() => reject(new Error('Video load timed out during export.')), 15000);
    v.onloadeddata = () => {
      window.clearTimeout(t);
      resolve(v);
    };
    v.onerror = () => {
      window.clearTimeout(t);
      reject(new Error('Could not read video clip (check CORS or format).'));
    };
  });
}

export async function exportStudioProject({
  clips,
  remixClip,
  duetLayout = 'none',
  filter,
  effect = 'none',
  bgStyle = 'black',
  textLayers,
  stickerLayers,
  pipLayers = [],
  music,
  voiceover,
  originalVolume,
  width = 720,
  height = 1280,
  fps = 30,
  onProgress,
  signal,
}: ExportStudioProjectOptions): Promise<Blob> {
  if (clips.length === 0) {
    throw new Error('Add at least one photo or video clip before exporting.');
  }
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video export is not supported in this browser.');
  }

  onProgress?.(5, 'Preparing media clips...');

  const { items: offsets, totalDurationSec } = computeTimelineOffsets(clips);
  const loadedMedia = new Map<string, HTMLImageElement | HTMLVideoElement>();
  const failedCleanup: HTMLVideoElement[] = [];

  for (const clip of clips) {
    if (signal?.aborted) throw new Error('Export cancelled.');
    if (clip.kind === 'image') {
      loadedMedia.set(clip.id, await loadImage(clip.url));
    } else {
      const vid = await loadVideo(clip.url);
      loadedMedia.set(clip.id, vid);
      failedCleanup.push(vid);
    }
  }

  let remixEl: HTMLVideoElement | HTMLImageElement | null = null;
  if (remixClip && duetLayout !== 'none') {
    try {
      if (remixClip.kind === 'video') {
        const rv = await loadVideo(remixClip.url);
        remixEl = rv;
        failedCleanup.push(rv);
      } else {
        remixEl = await loadImage(remixClip.url);
      }
    } catch {
      remixEl = null;
    }
  }

  const pipMedia = new Map<string, HTMLImageElement | HTMLVideoElement>();
  for (const pip of pipLayers) {
    try {
      if (pip.kind === 'image') {
        pipMedia.set(pip.id, await loadImage(pip.url));
      } else {
        const pv = await loadVideo(pip.url);
        pv.play().catch(() => {});
        pipMedia.set(pip.id, pv);
        failedCleanup.push(pv);
      }
    } catch {
      // skip broken pip
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas rendering unavailable.');

  const canvasStream = canvas.captureStream(fps);

  // Best-effort AudioContext mixing for music & voiceover
  let audioCtx: AudioContext | null = null;
  const audioEls: HTMLAudioElement[] = [];
  let mixedStream = canvasStream;

  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AC) {
      audioCtx = new AC();
      const dest = audioCtx.createMediaStreamDestination();
      let hasAnyAudio = false;

      if (music?.previewUrl) {
        try {
          const a = new Audio();
          a.crossOrigin = 'anonymous';
          a.src = music.previewUrl;
          a.loop = true;
          a.currentTime = music.startSec || 0;
          const srcNode = audioCtx.createMediaElementSource(a);
          const gain = audioCtx.createGain();
          gain.gain.value = Math.max(0, Math.min(1, music.volume));
          srcNode.connect(gain);
          gain.connect(dest);
          audioEls.push(a);
          hasAnyAudio = true;
        } catch {
          // ignore CORS audio error
        }
      }

      if (voiceover?.url) {
        try {
          const vo = new Audio();
          vo.crossOrigin = 'anonymous';
          vo.src = voiceover.url;
          const voNode = audioCtx.createMediaElementSource(vo);
          const gain = audioCtx.createGain();
          gain.gain.value = Math.max(0, Math.min(1, voiceover.volume));
          voNode.connect(gain);
          gain.connect(dest);
          audioEls.push(vo);
          hasAnyAudio = true;
        } catch {
          // ignore
        }
      }

      if (originalVolume > 0.02) {
        // Attach active first video track audio if possible
        for (const v of failedCleanup) {
          try {
            v.muted = false;
            v.volume = Math.max(0, Math.min(1, originalVolume));
            const vNode = audioCtx.createMediaElementSource(v);
            const gain = audioCtx.createGain();
            gain.gain.value = originalVolume;
            vNode.connect(gain);
            gain.connect(dest);
            hasAnyAudio = true;
          } catch {
            // cross-origin video without CORS headers
          }
        }
      }

      if (hasAnyAudio) {
        mixedStream = new MediaStream([
          ...canvasStream.getVideoTracks(),
          ...dest.stream.getAudioTracks(),
        ]);
      }
    }
  } catch {
    mixedStream = canvasStream;
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
    ? 'video/webm;codecs=vp8,opus'
    : MediaRecorder.isTypeSupported('video/webm')
    ? 'video/webm'
    : '';

  const recorder = mimeType
    ? new MediaRecorder(mixedStream, { mimeType, videoBitsPerSecond: 3_200_000 })
    : new MediaRecorder(mixedStream);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const filterActive = isFilterActive(filter);
  const computedFilter = filterActive ? computeFilterValues(filter) : null;

  onProgress?.(12, 'Rendering your edit...');

  return new Promise<Blob>((resolve, reject) => {
    let finished = false;
    let rafId = 0;
    let currentClipId = '';
    const startedAt = performance.now();

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      audioEls.forEach((a) => {
        try {
          a.pause();
          a.src = '';
        } catch {}
      });
      failedCleanup.forEach((v) => {
        try {
          v.pause();
          v.src = '';
        } catch {}
      });
      if (audioCtx) {
        audioCtx.close().catch(() => {});
      }
    };

    const fail = (err: Error) => {
      if (finished) return;
      finished = true;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {}
      }
      cleanup();
      reject(err);
    };

    signal?.addEventListener('abort', () => fail(new Error('Export cancelled.')), { once: true });

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      cleanup();
      if (chunks.length === 0) {
        reject(new Error('Export produced an empty video.'));
        return;
      }
      onProgress?.(100, 'Ready to share!');
      resolve(new Blob(chunks, { type: recorder.mimeType || 'video/webm' }));
    };

    recorder.onerror = () => fail(new Error('Recording failed while exporting your edit.'));

    // Start auxiliary audio
    audioEls.forEach((a) => {
      a.play().catch(() => {});
    });
    if (remixEl instanceof HTMLVideoElement) {
      remixEl.currentTime = 0;
      remixEl.play().catch(() => {});
    }

    recorder.start(200);

    const drawFrame = () => {
      if (finished) return;
      if (signal?.aborted) {
        fail(new Error('Export cancelled.'));
        return;
      }

      const elapsedSec = (performance.now() - startedAt) / 1000;
      if (elapsedSec >= totalDurationSec) {
        onProgress?.(98, 'Finalizing video...');
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }

      const pct = Math.min(96, Math.round(12 + (elapsedSec / totalDurationSec) * 84));
      onProgress?.(pct, 'Rendering your edit...');

      const active = findActiveClipAtTime(offsets, elapsedSec);

      // Canvas Background Fill
      if (bgStyle === 'dark-grad') {
        const g = ctx.createLinearGradient(0, 0, width, height);
        g.addColorStop(0, '#181827');
        g.addColorStop(1, '#050508');
        ctx.fillStyle = g;
      } else if (bgStyle === 'pink-grad') {
        const g = ctx.createLinearGradient(0, 0, width, height);
        g.addColorStop(0, '#4C1D95');
        g.addColorStop(1, '#831843');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = '#000000';
      }
      ctx.fillRect(0, 0, width, height);

      if (active) {
        const { item, localTimeSec, sourceTimeSec } = active;
        const mediaEl = loadedMedia.get(item.clip.id);

        if (currentClipId !== item.clip.id) {
          failedCleanup.forEach((v) => {
            if (v !== mediaEl && v !== remixEl && !Array.from(pipMedia.values()).includes(v)) {
              v.pause();
            }
          });
          currentClipId = item.clip.id;
          if (mediaEl instanceof HTMLVideoElement) {
            mediaEl.currentTime = item.clip.trimStartSec;
            mediaEl.playbackRate = Math.max(0.5, Math.min(2, item.clip.speed || 1));
            mediaEl.play().catch(() => {});
          }
        } else if (mediaEl instanceof HTMLVideoElement && mediaEl.paused) {
          mediaEl.currentTime = sourceTimeSec;
          mediaEl.play().catch(() => {});
        }

        const transDur = 0.35;
        const transT = item.clip.transitionIn === 'none' ? 1 : Math.min(1, localTimeSec / transDur);
        const clipProgress = Math.max(0, Math.min(1, localTimeSec / Math.max(0.1, item.durationSec)));

        ctx.save();
        if (computedFilter) {
          ctx.filter = computedFilter.cssFilter;
        }
        if (effect === 'bw-pulse') {
          const gVal = 0.5 + Math.sin(elapsedSec * 4) * 0.5;
          ctx.filter = `${ctx.filter === 'none' ? '' : ctx.filter} grayscale(${gVal.toFixed(2)})`.trim();
        }

        if (item.clip.transitionIn === 'fade') {
          ctx.globalAlpha = transT;
        } else if (item.clip.transitionIn === 'slide') {
          ctx.translate((1 - transT) * width * 0.25, 0);
          ctx.globalAlpha = Math.max(0.25, transT);
        } else if (item.clip.transitionIn === 'zoom') {
          const z = 1.18 - transT * 0.18;
          ctx.translate(width / 2, height / 2);
          ctx.scale(z, z);
          ctx.translate(-width / 2, -height / 2);
        }

        // Ken Burns Motion + Flip + Rotate + Shake FX
        ctx.translate(width / 2, height / 2);
        if (effect === 'shake') {
          ctx.translate(Math.sin(elapsedSec * 45) * 6, Math.cos(elapsedSec * 38) * 5);
        }
        if (item.clip.rotation) {
          ctx.rotate((item.clip.rotation * Math.PI) / 180);
        }
        if (item.clip.flipX) {
          ctx.scale(-1, 1);
        }
        const motion = item.clip.motion ?? 'none';
        if (motion === 'zoom-in') {
          const s = 1 + clipProgress * 0.16;
          ctx.scale(s, s);
        } else if (motion === 'zoom-out') {
          const s = 1.16 - clipProgress * 0.16;
          ctx.scale(s, s);
        } else if (motion === 'pan-left') {
          ctx.scale(1.12, 1.12);
          ctx.translate((0.5 - clipProgress) * width * 0.08, 0);
        } else if (motion === 'pan-right') {
          ctx.scale(1.12, 1.12);
          ctx.translate((clipProgress - 0.5) * width * 0.08, 0);
        }
        ctx.translate(-width / 2, -height / 2);

        if (mediaEl) {
          if (remixEl && duetLayout === 'side-by-side') {
            drawCover(ctx, mediaEl, 0, 0, width / 2, height);
            ctx.filter = 'none';
            drawCover(ctx, remixEl, width / 2, 0, width / 2, height);
          } else if (remixEl && duetLayout === 'top-bottom') {
            drawCover(ctx, mediaEl, 0, 0, width, height / 2);
            ctx.filter = 'none';
            drawCover(ctx, remixEl, 0, height / 2, width, height / 2);
          } else {
            drawCover(ctx, mediaEl, 0, 0, width, height);
          }
        }

        ctx.restore();

        if (item.clip.transitionIn === 'flash' && localTimeSec < 0.22) {
          const flashAlpha = (1 - localTimeSec / 0.22) * 0.85;
          ctx.save();
          ctx.fillStyle = `rgba(255,255,255,${flashAlpha.toFixed(3)})`;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
      }

      if (filterActive) {
        drawFilterOverlaysOnCanvas(ctx, filter, width, height);
      }

      // Visual FX Overlays
      if (effect === 'vhs') {
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        for (let y = 0; y < height; y += 6) {
          ctx.fillRect(0, y, width, 1);
        }
        ctx.fillStyle = 'rgba(255, 190, 90, 0.07)';
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      } else if (effect === 'rgb') {
        ctx.save();
        ctx.fillStyle = 'rgba(236, 72, 153, 0.09)';
        ctx.fillRect(-4, 0, width, height);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.fillRect(4, 0, width, height);
        ctx.restore();
      } else if (effect === 'glow') {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const grd = ctx.createRadialGradient(width / 2, height / 2, width * 0.1, width / 2, height / 2, width * 0.75);
        grd.addColorStop(0, 'rgba(255,235,215,0.22)');
        grd.addColorStop(1, 'rgba(236,72,153,0.08)');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      } else if (effect === 'cinema') {
        const barH = Math.round(height * 0.11);
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, barH);
        ctx.fillRect(0, height - barH, width, barH);
      }

      // Picture-in-Picture Overlays
      for (const pip of pipLayers) {
        if (elapsedSec < pip.startSec || elapsedSec > pip.endSec) continue;
        const pel = pipMedia.get(pip.id);
        if (!pel) continue;
        const pw = (pip.sizePct / 100) * width;
        const ph = pw * 1.25;
        const px = (pip.x / 100) * width - pw / 2;
        const py = (pip.y / 100) * height - ph / 2;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(px, py, pw, ph, pip.rounded ? 18 : 4);
        ctx.clip();
        drawCover(ctx, pel, px, py, pw, ph);
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(px, py, pw, ph, pip.rounded ? 18 : 4);
        ctx.stroke();
      }

      for (const sticker of stickerLayers) {
        if (elapsedSec >= sticker.startSec && elapsedSec <= sticker.endSec) {
          drawStickerLayer(ctx, sticker, elapsedSec, width, height);
        }
      }

      for (const textLayer of textLayers) {
        if (elapsedSec >= textLayer.startSec && elapsedSec <= textLayer.endSec) {
          drawTextLayer(ctx, textLayer, elapsedSec, width, height);
        }
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
  });
}
