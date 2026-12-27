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
 * Applies at md+ (768px+), never affecting mobile phones (< 768px).
 */
export function shouldShowDesktopSidebar(pathname: string, hasUser: boolean): boolean {
  if (!hasUser) return false;
  if (pathname === '/') return false;
  return !PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export const DESKTOP_SIDEBAR_WIDTH_CLASS = 'md:w-[224px] lg:w-[256px] xl:w-[272px]';
export const DESKTOP_SIDEBAR_OFFSET_CLASS = 'md:pl-[224px] lg:pl-[256px] xl:pl-[272px]';
export const DESKTOP_SIDEBAR_LEFT_CLASS = 'md:left-[224px] lg:left-[256px] xl:left-[272px]';
