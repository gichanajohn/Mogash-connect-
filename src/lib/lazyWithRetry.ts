import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const RELOAD_STORAGE_KEY = 'tc_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;
const RETRY_DELAY_MS = 350;

export function isDynamicImportError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|loading chunk [\w-]+ failed|chunkloaderror|unable to preload css/i.test(
    msg
  );
}

export function attemptStaleModuleReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lastAttemptRaw = window.sessionStorage.getItem(RELOAD_STORAGE_KEY);
    const lastAttempt = lastAttemptRaw ? Number(lastAttemptRaw) : 0;
    const now = Date.now();
    if (Number.isFinite(lastAttempt) && now - lastAttempt < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_STORAGE_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

export function clearStaleModuleReloadFlag(): void {
  if (typeof window === 'undefined') return;
  try {
    const lastAttemptRaw = window.sessionStorage.getItem(RELOAD_STORAGE_KEY);
    if (!lastAttemptRaw) return;
    const lastAttempt = Number(lastAttemptRaw);
    if (!Number.isFinite(lastAttempt) || Date.now() - lastAttempt >= RELOAD_COOLDOWN_MS) {
      window.sessionStorage.removeItem(RELOAD_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (firstError) {
      if (!isDynamicImportError(firstError)) {
        throw firstError;
      }

      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));

      try {
        return await factory();
      } catch (secondError) {
        if (isDynamicImportError(secondError) && attemptStaleModuleReload()) {
          // Keep Suspense loader visible while the browser reloads fresh modules
          return new Promise<{ default: T }>(() => {});
        }
        throw secondError;
      }
    }
  });
}
