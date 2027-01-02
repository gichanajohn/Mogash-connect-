import {
  Bell,
  Check,
  Clapperboard,
  Copy,
  GraduationCap,
  Heart,
  Home,
  Lock,
  Menu,
  MessageCircle,
  Moon,
  Plus,
  Radio,
  Search,
  Settings,
  Shield,
  Store,
  Sun,
  Trophy,
  User,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useIsAdultUser } from '../hooks/useDating';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useIsAdmin } from '../hooks/useIsAdmin';
import { useProfileStyle } from '../hooks/useProfileStyles';
import { useTheme } from '../hooks/useTheme';
import { useToast } from '../hooks/useToast';
import { buildAppShareUrl, getBadgeCounts, subscribeBadgeCounts } from '../lib/cache';
import { copyTextSafe } from '../lib/clipboard';
import { shouldShowDesktopSidebar } from '../lib/layoutMode';
import { AvatarRing } from './AvatarRing';
import { CreateSheet } from './CreateSheet';
import { GemsChip } from './GemsChip';
import { GradientButton } from './GradientButton';
import { Logo } from './Logo';
import { MoreSheet } from './MoreSheet';
import { CloseFriendsManager } from './stories/CloseFriendsManager';
import { StoryCreator } from './stories/StoryCreator';

interface SidebarNavItem {
  to: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  badge?: number;
  highlight?: 'live' | 'admin';
}

export function DesktopSidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { ready: adultReady, isAdult } = useIsAdultUser();
  const { isAdmin } = useIsAdmin();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const myStyle = useProfileStyle(user?.id, {
    ring_style: profile?.ring_style,
    custom_title: profile?.custom_title,
  });

  const [badges, setBadges] = useState(() => getBadgeCounts());
  const [createOpen, setCreateOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [storyCreatorOpen, setStoryCreatorOpen] = useState(false);
  const [closeFriendsOpen, setCloseFriendsOpen] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteQrUrl, setInviteQrUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  useEffect(() => {
    setBadges(getBadgeCounts());
    return subscribeBadgeCounts(setBadges);
  }, []);

  useEscapeKey(inviteModalOpen, () => setInviteModalOpen(false));

  const inviteShareUrl = profile?.username
    ? buildAppShareUrl(`/?ref=${encodeURIComponent(profile.username)}`)
    : user
      ? buildAppShareUrl(`/profile/${user.id}`)
      : '';

  useEffect(() => {
    if (!inviteModalOpen || !inviteShareUrl) return;
    let active = true;
    import('qrcode')
      .then((mod) =>
        mod.default.toDataURL(inviteShareUrl, {
          width: 240,
          margin: 2,
          color: { dark: '#111118', light: '#FFFFFF' },
        })
      )
      .then((url) => {
        if (active) setInviteQrUrl(url);
      })
      .catch(() => {
        if (active) setInviteQrUrl(null);
      });
    return () => {
      active = false;
    };
  }, [inviteModalOpen, inviteShareUrl]);

  const handleCloseCreate = useCallback(() => setCreateOpen(false), []);
  const handleCloseMore = useCallback(() => setMoreOpen(false), []);
  const handleOpenStoryCreator = useCallback(() => setStoryCreatorOpen(true), []);
  const handleOpenCloseFriends = useCallback(() => setCloseFriendsOpen(true), []);
  const handleOpenInviteFriends = useCallback(() => setInviteModalOpen(true), []);

  const showSidebar = shouldShowDesktopSidebar(location.pathname, Boolean(user));
  if (!showSidebar) {
    return null;
  }

  const p = location.pathname;
  const navItems: SidebarNavItem[] = [
    {
      to: '/home',
      label: 'Home',
      icon: <Home size={20} strokeWidth={p === '/home' ? 2.4 : 1.9} />,
      active: p === '/home',
    },
    {
      to: '/reels',
      label: 'Reels',
      icon: <Clapperboard size={20} strokeWidth={p.startsWith('/reels') ? 2.4 : 1.9} />,
      active: p.startsWith('/reels'),
    },
    {
      to: '/explore',
      label: 'Search',
      icon: (
        <Search
          size={20}
          strokeWidth={
            p.startsWith('/explore') || p.startsWith('/search') || p.startsWith('/hashtag')
              ? 2.5
              : 1.9
          }
        />
      ),
      active: p.startsWith('/explore') || p.startsWith('/search') || p.startsWith('/hashtag'),
    },
    {
      to: '/chats',
      label: 'Chats',
      icon: <MessageCircle size={20} strokeWidth={p.startsWith('/chats') ? 2.4 : 1.9} />,
      active: p.startsWith('/chats'),
      badge: badges.unreadChats,
    },
    {
      to: '/notifications',
      label: 'Notifications',
      icon: <Bell size={20} strokeWidth={p.startsWith('/notifications') ? 2.4 : 1.9} />,
      active: p.startsWith('/notifications') || p.startsWith('/follow-requests'),
      badge: badges.unreadNotifications + badges.pendingFollowRequests,
    },
    {
      to: '/challenges',
      label: 'Challenges',
      icon: (
        <Trophy
          size={20}
          strokeWidth={p.startsWith('/challenges') || p.startsWith('/games') ? 2.4 : 1.9}
        />
      ),
      active: p.startsWith('/challenges') || p.startsWith('/games'),
      badge: badges.pendingDares,
    },
    {
      to: '/mtaa',
      label: 'Mtaa Hub',
      icon: <Store size={20} strokeWidth={p.startsWith('/mtaa') ? 2.4 : 1.9} />,
      active: p.startsWith('/mtaa'),
    },
    {
      to: '/classes',
      label: 'Classes',
      icon: <GraduationCap size={20} strokeWidth={p.startsWith('/classes') ? 2.4 : 1.9} />,
      active: p.startsWith('/classes'),
    },
    {
      to: '/live/go',
      label: 'Go Live',
      icon: <Radio size={20} strokeWidth={2.1} />,
      active: p.startsWith('/live'),
      highlight: 'live',
    },
    ...(adultReady && isAdult
      ? [
          {
            to: '/dating',
            label: 'Dating',
            icon: <Heart size={20} strokeWidth={p.startsWith('/dating') ? 2.4 : 1.9} />,
            active: p.startsWith('/dating'),
          } satisfies SidebarNavItem,
          {
            to: '/secret-room',
            label: 'Secret Room',
            icon: <Lock size={20} strokeWidth={p.startsWith('/secret-room') ? 2.4 : 1.9} />,
            active: p.startsWith('/secret-room'),
          } satisfies SidebarNavItem,
        ]
      : []),
    {
      to: '/profile',
      label: 'Profile',
      icon: <User size={20} strokeWidth={p === '/profile' ? 2.4 : 1.9} />,
      active: p === '/profile',
    },
    ...(isAdmin
      ? [
          {
            to: '/admin',
            label: 'Admin',
            icon: <Shield size={20} strokeWidth={p.startsWith('/admin') ? 2.4 : 1.9} />,
            active: p.startsWith('/admin'),
            highlight: 'admin',
          } satisfies SidebarNavItem,
        ]
      : []),
    {
      to: '/settings',
      label: 'Settings',
      icon: <Settings size={20} strokeWidth={p.startsWith('/settings') ? 2.4 : 1.9} />,
      active: p.startsWith('/settings'),
    },
  ];

  const handleCopyInvite = async () => {
    if (!inviteShareUrl) return;
    const ok = await copyTextSafe(inviteShareUrl);
    if (ok) {
      setCopiedInvite(true);
      showToast('Profile link copied!', 'success');
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } else {
      showToast('Copy failed. Share manually.', 'error');
    }
  };

  return (
    <>
      <aside
        aria-label="Desktop navigation"
        className="hidden md:flex fixed inset-y-0 left-0 z-40 md:w-[224px] lg:w-[256px] xl:w-[272px] flex-col border-r glass-hd select-none"
      >
        {/* Brand Header */}
        <div className="flex h-16 shrink-0 items-center px-5 border-b border-black/6 dark:border-white/8">
          <button
            type="button"
            onClick={() => navigate('/home')}
            className="flex items-center gap-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899] cursor-pointer"
          >
            <Logo size="sm" />
          </button>
        </div>

        {/* Quick Command Search */}
        <div className="px-3 pt-3">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('tc:open-command'))}
            className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-2xl border border-black/8 dark:border-white/10 bg-black/3 dark:bg-white/5 px-3 text-xs font-semibold text-[#76768C] dark:text-[#9898B0] hover:border-[#EC4899]/40 hover:text-[#111118] dark:hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899]"
          >
            <span className="flex items-center gap-2 truncate">
              <Search size={14} className="shrink-0" />
              <span className="truncate">Quick jump...</span>
            </span>
            <kbd className="hidden lg:inline shrink-0 rounded-md border border-black/10 dark:border-white/15 px-1.5 py-0.5 font-mono text-[10px]">
              Ctrl K
            </kbd>
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1 no-scrollbar">
          {navItems.map((item) => {
            const isLive = item.highlight === 'live';
            const isAdminItem = item.highlight === 'admin';
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={`group flex min-h-[44px] items-center justify-between gap-3 rounded-2xl px-3.5 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899] ${
                  item.active
                    ? 'bg-gradient-to-r from-[#7C3AED]/14 via-[#EC4899]/12 to-[#F59E0B]/10 text-[#111118] dark:text-white font-bold'
                    : isLive
                      ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                      : isAdminItem
                        ? 'text-[#7C3AED] dark:text-violet-300 hover:bg-[#7C3AED]/10'
                        : 'text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#111118] dark:hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={`shrink-0 transition-transform group-hover:scale-105 ${
                      item.active ? 'text-[#EC4899]' : ''
                    }`}
                  >
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && item.badge > 0 ? (
                  <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold leading-none text-white tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}

          {/* Primary Create Button */}
          <div className="pt-3 px-0.5 space-y-1.5">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-4 text-sm font-bold text-white shadow-brand-glow transition-transform active:scale-[0.98] hover:brightness-105 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899]"
            >
              <Plus size={19} strokeWidth={2.6} />
              <span>Create</span>
            </button>

            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="flex min-h-[42px] w-full items-center gap-3 rounded-2xl px-3.5 text-sm font-semibold text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#111118] dark:hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899]"
            >
              <Menu size={19} />
              <span>More features</span>
            </button>
          </div>
        </nav>

        {/* Bottom Profile Card + Theme Toggle */}
        <div className="shrink-0 border-t border-black/6 dark:border-white/8 p-3 space-y-2.5">
          {profile && (
            <div className="flex w-full items-center gap-2 rounded-2xl p-1.5 hover:bg-black/5 dark:hover:bg-white/6 transition-colors">
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-0.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899]"
              >
                <AvatarRing
                  src={profile.avatar_url}
                  name={profile.display_name || profile.username}
                  size="sm"
                  ringStyle={myStyle.ring_style}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-[#111118] dark:text-white">
                    {profile.display_name || profile.username}
                  </p>
                  <p className="truncate text-[11px] text-[#76768C] dark:text-[#9898B0]">
                    @{profile.username}
                  </p>
                </div>
              </button>
              <GemsChip />
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            className="flex min-h-[38px] w-full items-center justify-between rounded-xl px-3 text-xs font-semibold text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#111118] dark:hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899]"
          >
            <span className="flex items-center gap-2">
              {resolvedTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              <span>{resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
            </span>
          </button>
        </div>
      </aside>

      {/* Modals & Sheets triggered from Desktop Sidebar */}
      <CreateSheet
        open={createOpen}
        onClose={handleCloseCreate}
        onOpenStoryCreator={handleOpenStoryCreator}
      />

      <MoreSheet
        open={moreOpen}
        onClose={handleCloseMore}
        onOpenCloseFriends={handleOpenCloseFriends}
        onOpenInviteFriends={handleOpenInviteFriends}
      />

      <StoryCreator
        open={storyCreatorOpen}
        onClose={() => setStoryCreatorOpen(false)}
        onPublished={() => {
          if (location.pathname !== '/home') {
            navigate('/home');
          } else {
            window.dispatchEvent(new CustomEvent('tc:stories-refresh'));
          }
        }}
      />

      <CloseFriendsManager
        open={closeFriendsOpen}
        onClose={() => setCloseFriendsOpen(false)}
      />

      {inviteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Invite friends"
          onClick={() => setInviteModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[360px] rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] p-5 space-y-4 text-center shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111118] dark:text-white">
                Invite friends
              </h3>
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                aria-label="Close invite modal"
                className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {inviteQrUrl ? (
              <div className="mx-auto inline-flex rounded-2xl bg-white p-3 shadow-md">
                <img src={inviteQrUrl} alt="Profile QR code" className="h-44 w-44" />
              </div>
            ) : (
              <div className="mx-auto h-44 w-44 animate-pulse rounded-2xl bg-black/8 dark:bg-white/10" />
            )}

            <p className="text-xs leading-relaxed text-[#76768C] dark:text-[#9898B0]">
              You get <span className="font-bold text-[#F59E0B]">+25 XP</span> and your friend gets{' '}
              <span className="font-bold text-[#EC4899]">+10 XP</span> after your friend completes
              their first approved challenge (up to 20 friends).
            </p>

            <GradientButton onClick={handleCopyInvite}>
              <span className="inline-flex items-center gap-1.5">
                {copiedInvite ? <Check size={16} /> : <Copy size={16} />}
                <span>{copiedInvite ? 'Copied!' : 'Copy invite link'}</span>
              </span>
            </GradientButton>
          </div>
        </div>
      )}
    </>
  );
}
