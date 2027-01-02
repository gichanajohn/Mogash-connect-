import { CheckCircle2, RefreshCw, WifiOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { shouldShowDesktopSidebar } from '../lib/layoutMode';
import {
  flushOfflineQueue,
  getOfflineQueueCount,
  subscribeOfflineQueue,
} from '../lib/offlineQueue';

export function OfflineBanner() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const location = useLocation();
  const isOnline = useOnlineStatus();
  const showDesktopNav = shouldShowDesktopSidebar(location.pathname, Boolean(user));

  const [pendingCount, setPendingCount] = useState(() => getOfflineQueueCount(userId));
  const [syncing, setSyncing] = useState(false);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const wasOfflineRef = useRef(!isOnline);
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setPendingCount(getOfflineQueueCount(userId));
    return subscribeOfflineQueue((uid, count) => {
      if (uid === userId) {
        setPendingCount(count);
      }
    });
  }, [userId]);

  useEffect(() => {
    const showTemporary = (text: string, ms = 3200) => {
      setBannerNotice(text);
      if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current);
      clearTimerRef.current = window.setTimeout(() => {
        setBannerNotice(null);
      }, ms);
    };

    if (!isOnline) {
      wasOfflineRef.current = true;
      setBannerNotice(null);
      setSyncing(false);
      return;
    }

    const cameBackOnline = wasOfflineRef.current;
    wasOfflineRef.current = false;

    if (userId && getOfflineQueueCount(userId) > 0) {
      setSyncing(true);
      void flushOfflineQueue(userId).then((res) => {
        setSyncing(false);
        setPendingCount(res.remaining);
        if (res.synced > 0) {
          showTemporary(
            `Back online · Synced ${res.synced} ${res.synced === 1 ? 'change' : 'changes'}`
          );
        } else if (cameBackOnline) {
          showTemporary('Back online', 2200);
        }
      });
    } else if (cameBackOnline) {
      showTemporary('Back online', 2200);
    }

    return () => {
      if (clearTimerRef.current) {
        window.clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
      }
    };
  }, [isOnline, userId]);

  if (isOnline && !syncing && !bannerNotice) return null;

  const basePos = `fixed top-0 z-50 flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold text-white shadow-lg left-1/2 w-full max-w-[480px] -translate-x-1/2 transition-colors ${
    showDesktopNav
      ? 'md:left-[224px] lg:left-[256px] xl:left-[272px] md:right-0 md:w-auto md:max-w-none md:translate-x-0'
      : ''
  }`;

  if (!isOnline) {
    return (
      <div role="status" aria-live="polite" className={`${basePos} bg-rose-600`}>
        <WifiOff size={14} className="shrink-0" />
        <span className="truncate">
          You&apos;re offline · Showing saved feed &amp; chats
          {pendingCount > 0 ? ` · ${pendingCount} queued` : ''}
        </span>
      </div>
    );
  }

  if (syncing) {
    return (
      <div role="status" aria-live="polite" className={`${basePos} bg-amber-600`}>
        <RefreshCw size={14} className="shrink-0 animate-spin" />
        <span>
          Syncing {pendingCount > 0 ? `${pendingCount} queued ` : ''}
          {pendingCount === 1 ? 'change' : 'changes'}...
        </span>
      </div>
    );
  }

  return (
    <div role="status" aria-live="polite" className={`${basePos} bg-emerald-600`}>
      <CheckCircle2 size={14} className="shrink-0" />
      <span>{bannerNotice}</span>
    </div>
  );
}
