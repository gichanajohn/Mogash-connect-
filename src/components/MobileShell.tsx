import { AlertTriangle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { DESKTOP_SIDEBAR_OFFSET_CLASS, shouldShowDesktopSidebar } from '../lib/layoutMode';
import { isSupabaseConfigured } from '../lib/supabase';

export type DesktopShellWidth = 'feed' | 'wide' | 'full' | 'compact';

interface MobileShellProps {
  children: ReactNode;
  withBottomNavPadding?: boolean;
  desktopWidth?: DesktopShellWidth;
}

const DESKTOP_WIDTH_MAP: Record<DesktopShellWidth, string> = {
  feed: 'md:max-w-[760px] lg:max-w-[820px] xl:max-w-[880px] md:mx-auto',
  wide: 'md:max-w-none',
  full: 'md:max-w-none',
  compact: 'md:max-w-[520px] md:mx-auto',
};

export function MobileShell({
  children,
  withBottomNavPadding = false,
  desktopWidth = 'wide',
}: MobileShellProps) {
  const { user } = useAuth();
  const location = useLocation();
  const showDesktopNav = shouldShowDesktopSidebar(location.pathname, Boolean(user));

  return (
    <div
      className={`relative min-h-dvh w-full bg-[#F4F4F9] dark:bg-[#07070C] text-[#0D0D14] dark:text-[#F6F6FB] flex justify-center ${
        showDesktopNav
          ? `sm:py-4 sm:px-4 md:py-0 md:px-0 md:block ${DESKTOP_SIDEBAR_OFFSET_CLASS}`
          : 'sm:py-6 sm:px-6'
      }`}
    >
      {/* Subtle ambient glow on public/legal desktop frames */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 hidden overflow-hidden sm:block ${
          showDesktopNav ? 'md:hidden' : ''
        }`}
      >
        <div className="absolute -top-32 left-1/2 h-[28rem] w-[28rem] -translate-x-1/2 rounded-full bg-[#7C3AED]/14 blur-[130px]" />
        <div className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-[#EC4899]/11 blur-[130px]" />
      </div>

      <div
        className={`relative z-10 flex min-h-dvh sm:min-h-[calc(100dvh-2rem)] w-full max-w-[480px] flex-col bg-[#F4F4F9]/95 dark:bg-[#07070C]/95 sm:rounded-[28px] sm:border sm:border-black/8 dark:sm:border-white/10 sm:shadow-2xl overflow-x-clip ${
          showDesktopNav
            ? `${DESKTOP_WIDTH_MAP[desktopWidth]} md:min-h-dvh md:rounded-none md:border-0 md:shadow-none md:bg-transparent md:dark:bg-transparent`
            : 'md:max-w-[780px] lg:max-w-[860px] md:min-h-[calc(100dvh-3rem)]'
        } ${
          withBottomNavPadding
            ? 'pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:pb-8'
            : ''
        }`}
      >
        {!isSupabaseConfigured && (
          <div className="mx-4 mt-3 flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-500" aria-hidden="true" />
            <p className="leading-relaxed">
              Connect Supabase by pasting your Project URL and anon key in{' '}
              <code className="rounded bg-black/10 dark:bg-white/10 px-1 py-0.5 font-mono text-[11px]">
                src/lib/supabase.ts
              </code>
              .
            </p>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
