import { WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { shouldShowDesktopSidebar } from '../lib/layoutMode';

export function OfflineBanner() {
  const { user } = useAuth();
  const location = useLocation();
  const showDesktopNav = shouldShowDesktopSidebar(location.pathname, Boolean(user));
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const handleOffline = () => setOffline(true);
    const handleOnline = () => setOffline(false);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-0 z-50 flex items-center justify-center gap-2 bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-lg left-1/2 w-full max-w-[480px] -translate-x-1/2 ${
        showDesktopNav
          ? 'md:left-[224px] lg:left-[256px] xl:left-[272px] md:right-0 md:w-auto md:max-w-none md:translate-x-0'
          : ''
      }`}
    >
      <WifiOff size={14} />
      <span>You&apos;re offline 📡 Reconnect to keep vibing</span>
    </div>
  );
}
