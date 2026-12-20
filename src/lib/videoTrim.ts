/**
 * Extracts evenly spaced thumbnail frames from a video URL for timeline filmstrips.
 */
export async function extractVideoThumbnails(
  videoUrl: string,
  count = 8,
  targetWidth = 96
): Promise<{ frames: string[]; durationSec: number }> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = videoUrl;

    let finished = false;
    const done = (frames: string[], durationSec: number) => {
      if (finished) return;
      finished = true;
      video.src = '';
      video.load();
      resolve({ frames, durationSec });
    };

    const timeout = window.setTimeout(() => done([], 0), 12000);

    video.onloadedmetadata = async () => {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      if (duration <= 0) {
        window.clearTimeout(timeout);
        done([], 0);
        return;
      }

      const ratio = video.videoWidth && video.videoHeight ? video.videoHeight / video.videoWidth : 16 / 9;
      const w = targetWidth;
      const h = Math.max(54, Math.round(w * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        window.clearTimeout(timeout);
        done([], duration);
        return;
      }

      const frames: string[] = [];
      const safeCount = Math.max(3, Math.min(12, count));

      for (let i = 0; i < safeCount; i++) {
        const t = Math.min(
          Math.max(0.05, (i / Math.max(1, safeCount - 1)) * duration),
          Math.max(0.05, duration - 0.08)
        );
        try {
          await new Promise<void>((resSeek) => {
            const onSeeked = () => {
              video.removeEventListener('seeked', onSeeked);
              resSeek();
            };
            video.addEventListener('seeked', onSeeked);
            video.currentTime = t;
          });
          ctx.drawImage(video, 0, 0, w, h);
          frames.push(canvas.toDataURL('image/jpeg', 0.58));
        } catch {
          // ignore individual frame failure
        }
      }

      window.clearTimeout(timeout);
      done(frames, duration);
    };

    video.onerror = () => {
      window.clearTimeout(timeout);
      done([], 0);
    };
  });
}

export interface TrimVideoOptions {
  videoUrl: string;
  startSec: number;
  endSec: number;
  playbackRate?: number;
  onProgress?: (pct: number) => void;
}

/**
 * Trims a video segment client-side using MediaRecorder + captureStream.
 * Preserves audio when the browser supports captureStream on the video element.
 */
export async function trimVideoSegment({
  videoUrl,
  startSec,
  endSec,
  playbackRate = 1,
  onProgress,
}: TrimVideoOptions): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video trimming is not supported on this browser.');
  }

  const safeStart = Math.max(0, startSec);
  const safeEnd = Math.max(safeStart + 0.5, endSec);
  const trimDuration = safeEnd - safeStart;

  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.preload = 'auto';
  video.muted = false;
  video.volume = 0; // silent during processing where supported
  video.src = videoUrl;

  await new Promise<void>((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error('Could not load video for trimming.')), 10000);
    video.onloadeddata = () => {
      window.clearTimeout(t);
      resolve();
    };
    video.onerror = () => {
      window.clearTimeout(t);
      reject(new Error('Could not read video file.'));
    };
  });

  // Seek to start time first
  await new Promise<void>((resolve) => {
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    video.addEventListener('seeked', onSeeked);
    video.currentTime = Math.min(safeStart, Math.max(0, (video.duration || safeStart) - 0.1));
  });

  const videoAny = video as HTMLVideoElement & {
    captureStream?: () => MediaStream;
    mozCaptureStream?: () => MediaStream;
  };

  let stream: MediaStream | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let rafId = 0;

  if (typeof videoAny.captureStream === 'function') {
    stream = videoAny.captureStream();
  } else if (typeof videoAny.mozCaptureStream === 'function') {
    stream = videoAny.mozCaptureStream();
  } else {
    // Fallback: canvas stream (video only)
    canvas = document.createElement('canvas');
    const maxW = 720;
    const natW = video.videoWidth || 720;
    const natH = video.videoHeight || 1280;
    const scale = natW > maxW ? maxW / natW : 1;
    canvas.width = Math.round(natW * scale);
    canvas.height = Math.round(natH * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas trimming is not available.');
    stream = canvas.captureStream(30);
    const drawLoop = () => {
      if (video.paused || video.ended) return;
      ctx.drawImage(video, 0, 0, canvas!.width, canvas!.height);
      rafId = requestAnimationFrame(drawLoop);
    };
    video.addEventListener('play', () => {
      rafId = requestAnimationFrame(drawLoop);
    });
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
    ? 'video/webm;codecs=vp8,opus'
    : MediaRecorder.isTypeSupported('video/webm')
    ? 'video/webm'
    : '';

  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 })
    : new MediaRecorder(stream);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  video.playbackRate = Math.max(0.5, Math.min(2, playbackRate));

  return new Promise<Blob>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      try {
        video.pause();
      } catch {}
      video.src = '';
      video.load();
    };

    const stopRecording = () => {
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {}
      }
    };

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (chunks.length === 0) {
        reject(new Error('Trimmed video was empty.'));
        return;
      }
      onProgress?.(100);
      resolve(new Blob(chunks, { type: recorder.mimeType || 'video/webm' }));
    };

    recorder.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Recording failed while trimming video.'));
    };

    const pollTimer = window.setInterval(() => {
      const elapsed = Math.max(0, video.currentTime - safeStart);
      const pct = Math.min(99, Math.round((elapsed / trimDuration) * 100));
      onProgress?.(pct);
      if (video.currentTime >= safeEnd - 0.04 || video.ended) {
        window.clearInterval(pollTimer);
        stopRecording();
      }
    }, 100);

    recorder.start(250);
    video.play().catch((err) => {
      window.clearInterval(pollTimer);
      stopRecording();
      if (!settled) {
        settled = true;
        cleanup();
        reject(err instanceof Error ? err : new Error('Playback blocked during trim.'));
      }
    });
  });
}

export function formatTrimTime(sec: number): string {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  const tenths = Math.floor((s - Math.floor(s)) * 10);
  return `${mins}:${String(rem).padStart(2, '0')}.${tenths}`;
}
