import { Radio, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import type { LiveBroadcastMeta } from '../../lib/liveBroadcast';
import { acquireLiveLobbyBus } from '../../lib/liveLobbyBus';
import { Avatar } from '../Avatar';

interface LiveAlertItem {
  roomId: string;
  hostId: string;
  hostUsername: string;
  hostDisplayName: string;
  hostAvatarUrl: string | null;
  title: string;
}

const ALERT_DISMISS_MS = 10_000;

/**
 * Watches global live broadcast events via the shared Live Lobby bus so users
 * immediately receive a clickable "is LIVE now — Join" alert anywhere in the app.
 */
export function LiveAlertWatcher() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [alert, setAlert] = useState<LiveAlertItem | null>(null);
  const seenRoomsRef = useRef<Set<string>>(new Set());
  const initialSyncedRef = useRef(false);
  const dismissTimerRef = useRef<number | null>(null);
  const locationRef = useRef(location.pathname);
  locationRef.current = location.pathname;

  useEffect(() => {
    if (!user) return;
    const bus = acquireLiveLobbyBus();
    if (!bus) return;

    const showLiveAlert = (meta: LiveBroadcastMeta) => {
      if (!meta.roomId || meta.hostId === user.id) return;
      if (locationRef.current.startsWith('/live/')) return;
      if (seenRoomsRef.current.has(meta.roomId)) return;
      seenRoomsRef.current.add(meta.roomId);

      setAlert({
        roomId: meta.roomId,
        hostId: meta.hostId,
        hostUsername: meta.hostUsername,
        hostDisplayName: meta.hostDisplayName,
        hostAvatarUrl: meta.hostAvatarUrl,
        title: meta.title,
      });

      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
      }
      dismissTimerRef.current = window.setTimeout(() => {
        setAlert((prev) => (prev?.roomId === meta.roomId ? null : prev));
        dismissTimerRef.current = null;
      }, ALERT_DISMISS_MS);
    };

    const unsubLives = bus.onLives((lives) => {
      if (!initialSyncedRef.current) {
        initialSyncedRef.current = true;
        for (const live of lives) {
          seenRoomsRef.current.add(live.roomId);
        }
        return;
      }
      for (const live of lives) {
        showLiveAlert(live);
      }
    });

    const unsubAlerts = bus.onLiveStarted((meta) => {
      showLiveAlert(meta);
    });

    return () => {
      unsubLives();
      unsubAlerts();
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
      }
      bus.release();
    };
  }, [user]);

  useEffect(() => {
    if (location.pathname.startsWith('/live/')) {
      setAlert(null);
    }
  }, [location.pathname]);

  const handleJoin = () => {
    if (!alert) return;
    const roomId = alert.roomId;
    setAlert(null);
    navigate(`/live/${encodeURIComponent(roomId)}`);
  };

  return (
    <AnimatePresence>
      {alert && (
        <motion.div
          key={alert.roomId}
          initial={{ opacity: 0, y: -24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -20, scale: 0.96 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-x-0 md:left-[224px] lg:left-[256px] xl:left-[272px] top-3 z-[70] mx-auto flex w-[calc(100%-24px)] max-w-[440px] items-center justify-between gap-2.5 rounded-2xl border border-rose-500/40 bg-[#15151F]/95 p-2.5 text-white shadow-[0_12px_36px_rgba(244,63,94,0.35)] backdrop-blur-md"
        >
          <button
            type="button"
            onClick={handleJoin}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="relative shrink-0">
              <Avatar
                src={alert.hostAvatarUrl}
                name={alert.hostDisplayName}
                size="md"
                ring
              />
              <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 ring-2 ring-[#15151F]">
                <Radio size={9} className="animate-pulse text-white" />
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-extrabold text-white">
                @{alert.hostUsername}{' '}
                <span className="font-semibold text-rose-400">is LIVE now</span>
              </p>
              <p className="truncate text-[11px] text-white/75">{alert.title}</p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleJoin}
              className="min-h-[34px] rounded-full bg-gradient-to-r from-rose-500 to-pink-600 px-3.5 text-xs font-extrabold text-white shadow-sm cursor-pointer active:scale-95"
            >
              Join
            </button>
            <button
              type="button"
              onClick={() => setAlert(null)}
              aria-label="Dismiss live alert"
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
