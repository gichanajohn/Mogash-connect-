import {
  ArrowLeft,
  Check,
  ChevronRight,
  Heart,
  MessageCircle,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { BottomNav } from '../components/BottomNav';
import { GradientButton } from '../components/GradientButton';
import { MobileShell } from '../components/MobileShell';
import { PushPermissionCard } from '../components/PushPermissionCard';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useNotifications } from '../hooks/useNotifications';
import { formatTimeAgo } from '../lib/timeUtils';
import type { NotificationItem } from '../lib/types';

function NotificationRow({
  item,
  isRequested,
  onOpen,
  onDelete,
  onToggleFollow,
  onRespondFollowRequest,
}: {
  item: NotificationItem;
  isRequested: boolean;
  onOpen: (item: NotificationItem) => void;
  onDelete: (id: string) => void;
  onToggleFollow: (actorId: string, currentlyFollowing: boolean) => void;
  onRespondFollowRequest: (notificationId: string, requesterId: string, accept: boolean) => void;
}) {
  const [dragX, setDragX] = useState(0);
  const draggedRef = useRef(false);
  const dragResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (dragResetTimerRef.current !== null) {
        window.clearTimeout(dragResetTimerRef.current);
      }
    };
  }, []);

  const renderDescription = () => {
    switch (item.type) {
      case 'like':
        return 'liked your post';
      case 'comment':
        return item.message ? `commented: ${item.message}` : 'commented on your post';
      case 'reply':
        return 'replied to your comment';
      case 'follow':
        return 'started following you';
      case 'follow_request':
        return 'requested to follow you';
      case 'follow_accepted':
        return 'accepted your follow request';
      case 'mention':
        return 'mentioned you';
      case 'tag':
        return 'tagged you in a post';
      case 'comment_like':
        return 'liked your comment';
      case 'dare':
        return item.message ? `challenged you: ${item.message} 🎯` : 'challenged you 🎯';
      case 'dare_submitted':
        return item.message
          ? `sent proof for ${item.message}, review it ✅`
          : 'sent proof for a dare, review it ✅';
      case 'dare_approved':
        return item.message
          ? `approved your dare 🎉 ${item.message}`
          : 'approved your dare 🎉';
      case 'dare_rejected':
        return item.message ? `asked you to redo ${item.message}` : 'asked you to redo your dare';
      case 'dare_verify':
        return item.message
          ? `asked you to verify ${item.message}`
          : 'asked you to verify them';
      case 'message':
        return item.message ? `sent you a message: ${item.message}` : 'sent you a message';
      case 'dating_match':
        return item.message || 'matched with you! Say hi 💕';
      case 'tournament':
        return item.message || 'Super Tournament update 🏆';
      case 'broadcast':
        return item.message || 'sent an announcement';
      default:
        return item.message || 'interacted with you';
    }
  };

  const renderBadgeIcon = () => {
    if (item.type === 'like' || item.type === 'comment_like') {
      return <Heart size={10} className="fill-[#EC4899] text-[#EC4899]" />;
    }
    if (item.type === 'comment' || item.type === 'reply') {
      return <MessageCircle size={10} className="fill-sky-500 text-sky-500" />;
    }
    if (item.type === 'follow' || item.type === 'follow_request' || item.type === 'follow_accepted') {
      return <UserPlus size={10} className="text-emerald-500" />;
    }
    if (
      item.type === 'dare' ||
      item.type === 'dare_submitted' ||
      item.type === 'dare_approved' ||
      item.type === 'dare_rejected' ||
      item.type === 'dare_verify'
    ) {
      return <Zap size={10} className="fill-amber-500 text-amber-500" />;
    }
    return <Heart size={10} className="fill-[#7C3AED] text-[#7C3AED]" />;
  };

  return (
    <div className="relative overflow-hidden">
      {/* Swipe delete background */}
      <div className="absolute inset-y-0 right-0 flex items-center justify-end bg-rose-600 px-5 text-white">
        <Trash2 size={18} />
      </div>

      <motion.div
        drag="x"
        dragConstraints={{ left: -96, right: 0 }}
        dragElastic={0.1}
        onDrag={(_e, info) => {
          if (Math.abs(info.offset.x) > 10) draggedRef.current = true;
          setDragX(info.offset.x);
        }}
        onDragEnd={(_e, info) => {
          if (info.offset.x < -72) {
            onDelete(item.id);
          } else {
            setDragX(0);
          }
          if (dragResetTimerRef.current !== null) {
            window.clearTimeout(dragResetTimerRef.current);
          }
          dragResetTimerRef.current = window.setTimeout(() => {
            draggedRef.current = false;
            dragResetTimerRef.current = null;
          }, 80);
        }}
        animate={{ x: dragX < -72 ? -300 : 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        onPointerDown={() => {
          draggedRef.current = false;
        }}
        onClick={() => {
          if (draggedRef.current) return;
          onOpen(item);
        }}
        className={`group/notif relative z-10 flex min-h-[64px] items-center justify-between gap-3 px-4 py-3 transition-colors cursor-pointer ${
          !item.is_read
            ? 'bg-[#EC4899]/[0.07] dark:bg-[#EC4899]/[0.11]'
            : 'bg-[#F6F6FA] dark:bg-[#0B0B12] hover:bg-black/[0.03] dark:hover:bg-white/[0.03]'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpen({ ...item, type: 'follow' });
            }}
            className="relative shrink-0 cursor-pointer"
            aria-label={`Open ${item.actor_username}'s profile`}
          >
            <Avatar
              src={item.actor_avatar}
              name={item.actor_name || item.actor_username}
              size="md"
              ring={!item.is_read}
            />
            <span className="absolute -right-0.5 -bottom-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-black/8 dark:border-white/12 bg-white dark:bg-[#15151F] shadow-sm">
              {renderBadgeIcon()}
            </span>
          </button>

          <div className="min-w-0 flex-1 text-[13px] leading-snug">
            <span className="inline-flex items-center gap-1 font-bold text-[#111118] dark:text-white">
              @{item.actor_username}
              {item.actor_verified && <VerifiedBadge size={12} />}
            </span>{' '}
            <span className="text-[#111118] dark:text-[#E8E8F2] break-words">
              {renderDescription()}
            </span>{' '}
            <span className="text-xs text-[#76768C] dark:text-[#9898B0] tabular-nums">
              {formatTimeAgo(item.created_at)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {item.type === 'follow_request' ? (
            <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => onRespondFollowRequest(item.id, item.actor_id, true)}
                className="flex min-h-[34px] items-center gap-1 rounded-xl bg-brand-gradient px-2.5 text-xs font-bold text-white shadow-sm cursor-pointer"
              >
                <Check size={13} />
                <span>Confirm</span>
              </button>
              <button
                type="button"
                onClick={() => onRespondFollowRequest(item.id, item.actor_id, false)}
                aria-label="Delete request"
                className="flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#15151F] text-[#525266] dark:text-[#B4B4C7] cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          ) : item.type === 'follow' || item.type === 'follow_accepted' ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFollow(item.actor_id, item.i_follow_actor);
              }}
              className={`min-h-[36px] rounded-xl px-3.5 text-xs font-bold transition-all cursor-pointer ${
                item.i_follow_actor || isRequested
                  ? 'border border-black/12 dark:border-white/15 bg-white dark:bg-[#15151F] text-[#111118] dark:text-[#F5F5FA]'
                  : 'bg-brand-gradient text-white shadow-brand-glow'
              }`}
            >
              {isRequested ? 'Requested' : item.i_follow_actor ? 'Following' : 'Follow back'}
            </button>
          ) : item.post_thumb ? (
            <div className="h-11 w-11 overflow-hidden rounded-lg border border-black/8 dark:border-white/10 bg-black/10">
              <img
                src={item.post_thumb}
                alt="Post preview"
                loading="lazy"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          ) : null}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(item.id);
            }}
            aria-label="Remove notification"
            title="Remove"
            className="hidden md:flex h-8 w-8 items-center justify-center rounded-full text-[#76768C] opacity-0 group-hover/notif:opacity-100 hover:bg-rose-500/12 hover:text-rose-500 transition-all cursor-pointer"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </motion.div>
    </div>
  );
}

export function Notifications() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    notifications,
    followRequestCount,
    requestedActors,
    loading,
    error,
    refresh,
    markAllRead,
    deleteNotification,
    clearAllNotifications,
    toggleFollowBack,
    respondToFollowRequestNotification,
  } = useNotifications();

  const rawTab = searchParams.get('tab');
  const notifTab: 'all' | 'social' | 'follows' | 'games' =
    rawTab === 'social' || rawTab === 'follows' || rawTab === 'games' ? rawTab : 'all';

  const setNotifTab = (next: 'all' | 'social' | 'follows' | 'games') => {
    if (next === 'all') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab: next }, { replace: true });
    }
  };

  const [query, setQuery] = useState('');
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const markedRef = useRef(false);
  useEffect(() => {
    if (!markedRef.current) {
      markedRef.current = true;
      markAllRead();
    }
  }, [markAllRead]);

  useEffect(() => {
    if (!clearModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !clearingAll) {
        setClearModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearModalOpen, clearingAll]);

  const tabCounts = useMemo(() => {
    let social = 0;
    let follows = 0;
    let games = 0;
    for (const item of notifications) {
      if (
        item.type === 'follow' ||
        item.type === 'follow_request' ||
        item.type === 'follow_accepted'
      ) {
        follows += 1;
      } else if (
        item.type === 'dare' ||
        item.type === 'dare_submitted' ||
        item.type === 'dare_approved' ||
        item.type === 'dare_rejected' ||
        item.type === 'dare_verify' ||
        item.type === 'tournament'
      ) {
        games += 1;
      } else if (
        item.type === 'like' ||
        item.type === 'comment' ||
        item.type === 'reply' ||
        item.type === 'mention' ||
        item.type === 'tag' ||
        item.type === 'comment_like'
      ) {
        social += 1;
      }
    }
    return { all: notifications.length, social, follows, games };
  }, [notifications]);

  const filteredNotifications = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notifications.filter((item) => {
      if (notifTab === 'follows') {
        if (
          item.type !== 'follow' &&
          item.type !== 'follow_request' &&
          item.type !== 'follow_accepted'
        ) {
          return false;
        }
      } else if (notifTab === 'games') {
        if (
          item.type !== 'dare' &&
          item.type !== 'dare_submitted' &&
          item.type !== 'dare_approved' &&
          item.type !== 'dare_rejected' &&
          item.type !== 'dare_verify' &&
          item.type !== 'tournament'
        ) {
          return false;
        }
      } else if (notifTab === 'social') {
        if (
          item.type !== 'like' &&
          item.type !== 'comment' &&
          item.type !== 'reply' &&
          item.type !== 'mention' &&
          item.type !== 'tag' &&
          item.type !== 'comment_like'
        ) {
          return false;
        }
      }

      if (q) {
        const hay = `${item.actor_username} ${item.actor_name} ${item.message ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notifTab, notifications, query]);

  const handleConfirmClearAll = async () => {
    if (clearingAll) return;
    setClearingAll(true);
    try {
      await clearAllNotifications();
      setClearModalOpen(false);
    } finally {
      setClearingAll(false);
    }
  };

  const grouped = useMemo(() => {
    const now = Date.now();
    const oneDayMs = 24 * 60 * 60 * 1000;
    const sevenDaysMs = 7 * oneDayMs;

    const newItems: NotificationItem[] = [];
    const thisWeekItems: NotificationItem[] = [];
    const earlierItems: NotificationItem[] = [];

    for (const item of filteredNotifications) {
      const age = now - new Date(item.created_at).getTime();
      if (!item.is_read || age < oneDayMs) {
        newItems.push(item);
      } else if (age < sevenDaysMs) {
        thisWeekItems.push(item);
      } else {
        earlierItems.push(item);
      }
    }

    return [
      { title: 'New', items: newItems },
      { title: 'This week', items: thisWeekItems },
      { title: 'Earlier', items: earlierItems },
    ].filter((g) => g.items.length > 0);
  }, [filteredNotifications]);

  const handleOpenNotification = (item: NotificationItem) => {
    if (
      item.type === 'follow' ||
      item.type === 'follow_accepted' ||
      item.type === 'follow_request'
    ) {
      navigate(`/profile/${item.actor_id}`);
      return;
    }
    if (item.type === 'dare_submitted' || item.type === 'dare_verify') {
      navigate('/challenges?sub=sent');
      return;
    }
    if (item.type === 'dare' || item.type === 'dare_approved' || item.type === 'dare_rejected') {
      navigate('/challenges?filter=for_me');
      return;
    }
    if (item.type === 'message') {
      navigate('/chats');
      return;
    }
    if (item.type === 'dating_match') {
      navigate('/dating?tab=connections');
      return;
    }
    if (item.type === 'tournament') {
      navigate('/games/super-tournament');
      return;
    }
    if (item.message) {
      const liveMatch = item.message.match(/\/live\/([A-Za-z0-9_-]+)/);
      if (liveMatch?.[1]) {
        navigate(`/live/${encodeURIComponent(liveMatch[1])}`);
        return;
      }
      if (item.message.includes('/mtaa')) {
        navigate('/mtaa');
        return;
      }
    }
    if (item.post_id) {
      const commentQuery = item.comment_id ? `?comment=${encodeURIComponent(item.comment_id)}` : '';
      navigate(`/post/${item.post_id}${commentQuery}`);
      return;
    }
    navigate(`/profile/${item.actor_id}`);
  };

  return (
    <MobileShell withBottomNavPadding>
      <div className="flex flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-black/6 dark:border-white/8 bg-[#F6F6FA]/95 dark:bg-[#0B0B12]/95 px-4 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/home'))}
                aria-label="Go back"
                className="flex h-11 w-11 -ml-2 items-center justify-center rounded-full text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <ArrowLeft size={20} />
              </button>
              <h1 className="font-display text-base font-bold">Notifications</h1>
            </div>

            <div className="flex items-center gap-1.5">
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={() => setClearModalOpen(true)}
                  className="min-h-[34px] rounded-full px-2.5 text-xs font-semibold text-[#76768C] hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                >
                  Clear all
                </button>
              )}
              <button
                type="button"
                onClick={() => void refresh()}
                disabled={loading}
                aria-label="Refresh notifications"
                title="Refresh"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <RefreshCw size={16} className={loading ? 'animate-spin text-[#EC4899]' : ''} />
              </button>
            </div>
          </div>

          <div role="tablist" aria-label="Notification filter" className="grid grid-cols-4">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'social', label: 'Social' },
                { id: 'follows', label: 'Follows' },
                { id: 'games', label: 'Games' },
              ] as const
            ).map((tab) => {
              const active = notifTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setNotifTab(tab.id)}
                  className={`relative flex min-h-[40px] items-center justify-center text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'text-[#111118] dark:text-white'
                      : 'text-[#76768C] dark:text-[#9898B0] hover:text-[#111118] dark:hover:text-white'
                  }`}
                >
                  <span>
                    {tab.label}
                    {tabCounts[tab.id] > 0 && (
                      <span className="ml-1 text-[10px] opacity-65 tabular-nums">
                        {tabCounts[tab.id]}
                      </span>
                    )}
                  </span>
                  {active && (
                    <motion.span
                      layoutId="notifications-tab-indicator"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      className="absolute bottom-0 left-4 right-4 h-[2.5px] rounded-full bg-brand-gradient"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </header>

        <main className="flex-1">
          <PushPermissionCard variant="banner" />
          {(notifications.length > 6 || query.trim().length > 0) && (
            <div className="border-b border-black/6 dark:border-white/8 bg-[#F6F6FA] dark:bg-[#0B0B12] px-4 py-2.5">
              <div className="flex items-center rounded-full border border-black/10 dark:border-white/10 bg-white dark:bg-[#15151F] px-3 focus-within:border-[#EC4899]">
                <Search size={14} className="shrink-0 text-[#76768C]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search notifications…"
                  className="min-h-[38px] w-full bg-transparent px-2 text-sm focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-[#76768C] hover:text-[#111118] dark:hover:text-white cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>
          )}
          {followRequestCount > 0 && (
            <button
              type="button"
              onClick={() => navigate('/follow-requests')}
              className="flex w-full items-center justify-between gap-3 border-b border-black/6 dark:border-white/8 bg-white dark:bg-[#15151F] px-4 py-3.5 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-white shadow-sm">
                  <Users size={18} />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-[#111118] dark:text-white">
                    Follow requests ({followRequestCount})
                  </p>
                  <p className="text-xs text-[#76768C] dark:text-[#9898B0]">
                    Approve or decline people wanting to follow you
                  </p>
                </div>
              </div>
              <ChevronRight size={18} className="shrink-0 text-[#76768C]" />
            </button>
          )}

          {loading ? (
            <div className="p-4 space-y-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="flex items-center gap-3 animate-pulse">
                  <div className="h-11 w-11 shrink-0 rounded-full bg-black/8 dark:bg-white/10" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-3/4 rounded bg-black/8 dark:bg-white/10" />
                    <div className="h-2.5 w-16 rounded bg-black/6 dark:bg-white/8" />
                  </div>
                  <div className="h-11 w-11 shrink-0 rounded-lg bg-black/8 dark:bg-white/10" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="m-5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center space-y-3">
              <p className="text-sm text-rose-500 dark:text-rose-200">{error}</p>
              <GradientButton variant="secondary" fullWidth={false} onClick={refresh}>
                <span className="inline-flex items-center gap-1.5">
                  <RefreshCw size={15} />
                  <span>Retry</span>
                </span>
              </GradientButton>
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="m-5 rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-10 text-center space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-gradient text-white shadow-brand-glow">
                <Heart size={24} />
              </div>
              <p className="font-display text-base font-bold">
                {query.trim()
                  ? 'No matching notifications'
                  : notifTab === 'all'
                    ? 'Nothing yet. Post something fire'
                    : `No ${notifTab} updates yet`}
              </p>
              <p className="text-xs text-[#76768C] dark:text-[#9898B0]">
                {query.trim()
                  ? 'Try a different keyword or clear your search.'
                  : notifTab === 'all'
                    ? "When people like, comment, tag you, or challenge you, you'll see it here."
                    : 'Switch back to All to check everything else.'}
              </p>
              <div className="pt-2 flex justify-center">
                {query.trim() ? (
                  <GradientButton variant="secondary" fullWidth={false} onClick={() => setQuery('')}>
                    Clear search
                  </GradientButton>
                ) : notifTab === 'all' ? (
                  <GradientButton fullWidth={false} onClick={() => navigate('/add')}>
                    Create a post
                  </GradientButton>
                ) : (
                  <GradientButton variant="secondary" fullWidth={false} onClick={() => setNotifTab('all')}>
                    View all
                  </GradientButton>
                )}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-black/6 dark:divide-white/8 pb-6">
              {grouped.map((group) => (
                <section key={group.title} className="pt-3">
                  <h2 className="px-4 pb-1.5 text-xs font-bold uppercase tracking-wider text-[#76768C] dark:text-[#9898B0]">
                    {group.title}
                  </h2>
                  <div className="divide-y divide-black/[0.04] dark:divide-white/[0.05]">
                    {group.items.map((item) => (
                      <NotificationRow
                        key={item.id}
                        item={item}
                        isRequested={Boolean(requestedActors[item.actor_id])}
                        onOpen={handleOpenNotification}
                        onDelete={deleteNotification}
                        onToggleFollow={toggleFollowBack}
                        onRespondFollowRequest={respondToFollowRequestNotification}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </main>
      </div>

      <BottomNav />

      {clearModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Clear all notifications"
          onClick={() => !clearingAll && setClearModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[360px] rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] p-5 text-center shadow-2xl space-y-4"
          >
            <h3 className="font-display text-base font-bold">Clear all notifications?</h3>
            <p className="text-xs text-[#525266] dark:text-[#B4B4C7] leading-relaxed">
              This removes all {notifications.length} notifications from your list. This cannot be undone.
            </p>
            <div className="flex gap-2.5">
              <GradientButton
                variant="secondary"
                disabled={clearingAll}
                onClick={() => setClearModalOpen(false)}
              >
                Cancel
              </GradientButton>
              <button
                type="button"
                disabled={clearingAll}
                onClick={() => void handleConfirmClearAll()}
                className="min-h-[48px] w-full rounded-full bg-rose-600 px-5 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
              >
                {clearingAll ? 'Clearing…' : 'Clear all'}
              </button>
            </div>
          </div>
        </div>
      )}
    </MobileShell>
  );
}
