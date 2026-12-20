export const CAMERA_ZOOM_MIN = 0.75;
export const CAMERA_ZOOM_DEFAULT = 1;
export const CAMERA_ZOOM_MAX = 1.75;

export const CAMERA_ZOOM_PRESETS = [
  { value: 0.75, label: '0.8×', title: 'Wide fit' },
  { value: 1, label: '1×', title: 'Normal (default)' },
  { value: 1.3, label: '1.3×', title: 'Closer' },
  { value: 1.6, label: '1.6×', title: 'Zoom in' },
] as const;

export function clampCameraZoom(zoom: number | undefined | null): number {
  if (typeof zoom !== 'number' || !Number.isFinite(zoom)) return CAMERA_ZOOM_DEFAULT;
  return Math.max(CAMERA_ZOOM_MIN, Math.min(CAMERA_ZOOM_MAX, Number(zoom.toFixed(2))));
}

/**
 * Balanced natural camera constraints using the sensor's native ~4:3 geometry.
 * Avoids forcing narrow portrait constraints (e.g. 720x1280) that make laptops
 * and mobile front cameras digitally crop tightly into the center of the face.
 */
export function getNaturalVideoConstraints(
  facingMode: 'user' | 'environment',
  options?: { idealFps?: number; maxFps?: number }
): MediaTrackConstraints {
  const idealFps = options?.idealFps ?? 30;
  const maxFps = options?.maxFps ?? 60;
  return {
    facingMode: { ideal: facingMode },
    width: { ideal: 1920, max: 3840 },
    height: { ideal: 1440, max: 2880 },
    frameRate: { ideal: idealFps, max: maxFps },
  };
}

/**
 * Reset hardware camera zoom to neutral middle (1.0x when supported) so mobile
 * front cameras never open pre-zoomed on the user's face.
 */
export async function normalizeCameraHardwareZoom(track: MediaStreamTrack | null | undefined): Promise<void> {
  if (!track || typeof track.getCapabilities !== 'function' || typeof track.applyConstraints !== 'function') {
    return;
  }
  try {
    const caps = track.getCapabilities() as {
      zoom?: { min?: number; max?: number };
    };
    if (!caps?.zoom || typeof caps.zoom.min !== 'number' || typeof caps.zoom.max !== 'number') {
      return;
    }
    const target = Math.max(caps.zoom.min, Math.min(caps.zoom.max, 1));
    await track.applyConstraints({
      advanced: [{ zoom: target } as MediaTrackConstraintSet],
    });
  } catch {
    // Some browsers/drivers expose zoom capability read-only; ignore gracefully
  }
}

export interface SmartMediaFitResult {
  objectFit: 'contain' | 'cover';
  objectPosition: string;
  scale: number;
  useAmbientBackdrop: boolean;
}

/**
 * Compute natural middle-ground framing for video/image tiles so faces are
 * neither aggressively cropped/zoomed in nor lost far away inside black bars.
 */
export function computeSmartMediaFit(
  mediaW: number,
  mediaH: number,
  boxW: number,
  boxH: number,
  zoomInput = CAMERA_ZOOM_DEFAULT
): SmartMediaFitResult {
  const zoom = clampCameraZoom(zoomInput);

  if (mediaW <= 0 || mediaH <= 0 || boxW <= 0 || boxH <= 0) {
    return {
      objectFit: zoom < 0.96 ? 'contain' : 'cover',
      objectPosition: '50% 30%',
      scale: zoom < 0.96 ? Math.max(0.86, zoom) : zoom,
      useAmbientBackdrop: zoom < 0.96,
    };
  }

  const mediaRatio = mediaW / mediaH;
  const boxRatio = boxW / boxH;
  const mismatch = Math.max(mediaRatio / boxRatio, boxRatio / mediaRatio);

  // Explicit wide / zoom-out mode: always show full uncropped sensor/frame
  if (zoom < 0.96) {
    return {
      objectFit: 'contain',
      objectPosition: '50% 42%',
      scale: Math.max(0.86, zoom / 0.96),
      useAmbientBackdrop: true,
    };
  }

  // Significant aspect mismatch (e.g., 16:9 webcam in 9:16 live stage or tall photo in square card):
  // Default middle (1.0x) avoids aggressive face zoom-in by containing with a gentle balanced fill.
  if (mismatch > 1.32) {
    // Lift scale slightly on extreme mismatch so the subject feels present & centered, not tiny/far away.
    const middleLift = mismatch > 2.2 ? 1.16 : mismatch > 1.65 ? 1.08 : 1.0;
    return {
      objectFit: 'contain',
      objectPosition: '50% 40%',
      scale: Number((middleLift * zoom).toFixed(3)),
      useAmbientBackdrop: true,
    };
  }

  // Matching aspect ratios: clean full-bleed cover biased slightly upward so heads/faces stay framed.
  return {
    objectFit: 'cover',
    objectPosition: '50% 28%',
    scale: zoom,
    useAmbientBackdrop: false,
  };
}

/**
 * Determine whether a static image/video in a feed card or editor preview has a
 * strong aspect mismatch against its container and should use soft-ambient contain
 * framing instead of aggressively cropping into the center of a face.
 */
export function shouldUseAmbientContain(
  mediaW: number,
  mediaH: number,
  containerAspect = 4 / 5,
  threshold = 1.28
): boolean {
  if (mediaW <= 0 || mediaH <= 0 || containerAspect <= 0) return false;
  const mediaRatio = mediaW / mediaH;
  const mismatch = Math.max(mediaRatio / containerAspect, containerAspect / mediaRatio);
  return mismatch > threshold;
}
