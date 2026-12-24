const PUBLIC_PREFIXES = [
  '/login',
  '/signup',
  '/terms',
  '/privacy',
  '/guidelines',
  '/dating-rules',
  '/safety-tips',
  '/support',
  '/music-terms',
  '/live/',
];

/**
 * Determines whether the persistent desktop left sidebar (and matching content
 * offset) should be active for the current route and auth state.
 * Never affects mobile/tablet (< 1024px / lg).
 */
export function shouldShowDesktopSidebar(pathname: string, hasUser: boolean): boolean {
  if (!hasUser) return false;
  if (pathname === '/') return false;
  return !PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export const DESKTOP_SIDEBAR_OFFSET_CLASS = 'lg:pl-[256px] xl:pl-[272px]';
