// Lightweight next-round media preloader so images/audio clips appear instantly with zero stall

const preloadedUrls = new Set<string>();

export function preloadGameImage(url: string | null | undefined): void {
  if (!url || typeof window === 'undefined' || preloadedUrls.has(url)) return;
  preloadedUrls.add(url);
  const img = new Image();
  img.referrerPolicy = 'no-referrer';
  img.decoding = 'async';
  img.src = url;
}

export function preloadGameAudio(url: string | null | undefined): void {
  if (!url || typeof window === 'undefined' || preloadedUrls.has(url)) return;
  preloadedUrls.add(url);
  try {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.src = url;
  } catch {
    // ignore audio preload restrictions
  }
}

export function preloadGameImages(urls: (string | null | undefined)[]): void {
  for (const u of urls.slice(0, 3)) {
    preloadGameImage(u);
  }
}
