import { ArrowLeft, Check, RefreshCw, Search, UserCheck, Users, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { BottomNav } from '../components/BottomNav';
import { GradientButton } from '../components/GradientButton';
import { MobileShell } from '../components/MobileShell';
import { useAuth } from '../hooks/useAuth';
import { fetchMyFollowRequests, respondFollowRequestRpc } from '../hooks/useFollow';
import { useToast } from '../hooks/useToast';
import { updateBadgeCounts } from '../lib/cache';
import { isSupabaseConfigured } from '../lib/supabase';
import { formatTimeAgo } from '../lib/timeUtils';
import type { FollowRequestItem } from '../lib/types';

export function FollowRequests() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [requests, setRequests] = useState<FollowRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyMap, setBusyMap] = useState<Record<string, boolean>>({});
  const [requestSearch, setRequestSearch] = useState('');
  const [confirmingAll, setConfirmingAll] = useState(false);

  const visibleRequests = useMemo(() => {
    const q = requestSearch.trim().toLowerCase();
    if (!q) return requests;
    return requests.filter(
      (r) =>
        r.display_name.toLowerCase().includes(q) ||
        r.username.toLowerCase().includes(q)
    );
  }, [requestSearch, requests]);

  const loadRequests = useCallback(async () => {
    if (!user || !isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await fetchMyFollowRequests();
      setRequests(list);
    } catch {
      setError('Could not load follow requests right now.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const handleRespond = async (requesterId: string, accept: boolean) => {
    if (!user || !isSupabaseConfigured || busyMap[requesterId]) return;
    setBusyMap((prev) => ({ ...prev, [requesterId]: true }));

    try {
      await respondFollowRequestRpc(requesterId, accept);
      setRequests((prev) => {
        const next = prev.filter((r) => r.user_id !== requesterId);
        updateBadgeCounts({ pendingFollowRequests: next.length });
        return next;
      });
      showToast(accept ? 'Follow request accepted! 🤝' : 'Follow request removed', 'info');
    } catch {
      showToast('Could not update follow request right now.', 'error');
    } finally {
      setBusyMap((prev) => ({ ...prev, [requesterId]: false }));
    }
  };

  const handleConfirmAll = async () => {
    if (!user || !isSupabaseConfigured || confirmingAll || requests.length === 0) return;
    setConfirmingAll(true);
    const snapshot = [...requests];
    try {
      const results = await Promise.allSettled(
        snapshot.map((r) => respondFollowRequestRpc(r.user_id, true))
      );
      const acceptedIds = new Set<string>();
      results.forEach((res, idx) => {
        if (res.status === 'fulfilled') acceptedIds.add(snapshot[idx].user_id);
      });
      if (acceptedIds.size > 0) {
        setRequests((prev) => {
          const next = prev.filter((r) => !acceptedIds.has(r.user_id));
          updateBadgeCounts({ pendingFollowRequests: next.length });
          return next;
        });
        showToast(
          acceptedIds.size === snapshot.length
            ? `Accepted ${acceptedIds.size} follow requests! 🤝`
            : `Accepted ${acceptedIds.size} of ${snapshot.length} requests.`,
          'success'
        );
      } else {
        showToast('Could not accept follow requests right now.', 'error');
      }
    } finally {
      setConfirmingAll(false);
    }
  };

  return (
    <MobileShell withBottomNavPadding>
      <div className="flex flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-black/6 dark:border-white/8 bg-[#F6F6FA]/95 dark:bg-[#0B0B12]/95 px-4 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/profile'))}
              aria-label="Go back"
              className="flex h-11 w-11 -ml-2 items-center justify-center rounded-full text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft size={20} />
            </button>
            <h1 className="font-display text-base font-bold">Follow requests</h1>
          </div>
          {requests.length > 0 && (
            <span className="rounded-full bg-[#EC4899]/15 px-2.5 py-0.5 text-xs font-bold text-[#EC4899] tabular-nums">
              {requests.length}
            </span>
          )}
        </header>

        <main className="flex-1 p-4 space-y-3">
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-2xl bg-black/8 dark:bg-white/10"
                />
              ))}
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center space-y-3">
              <p className="text-sm text-rose-500 dark:text-rose-200">{error}</p>
              <GradientButton variant="secondary" fullWidth={false} onClick={loadRequests}>
                <span className="inline-flex items-center gap-1.5">
                  <RefreshCw size={14} />
                  <span>Retry</span>
                </span>
              </GradientButton>
            </div>
          ) : requests.length === 0 ? (
            <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-10 text-center space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-gradient text-white shadow-brand-glow">
                <Users size={24} />
              </div>
              <p className="font-display text-base font-bold">No pending follow requests</p>
              <p className="text-xs text-[#76768C] dark:text-[#9898B0]">
                When someone asks to follow your private account, you&apos;ll approve or decline
                them here.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {(requests.length >= 2 || requests.length > 3) && (
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                  {requests.length > 3 ? (
                    <div className="flex min-w-[180px] flex-1 items-center rounded-full border border-black/10 dark:border-white/10 bg-white dark:bg-[#15151F] px-3 focus-within:border-[#EC4899]">
                      <Search size={14} className="shrink-0 text-[#76768C]" />
                      <input
                        type="search"
                        placeholder="Search requests..."
                        value={requestSearch}
                        onChange={(e) => setRequestSearch(e.target.value)}
                        className="min-h-[38px] flex-1 bg-transparent px-2 text-xs focus:outline-none"
                      />
                      {requestSearch && (
                        <button
                          type="button"
                          onClick={() => setRequestSearch('')}
                          aria-label="Clear search"
                          className="text-[#76768C] hover:text-[#111118] dark:hover:text-white cursor-pointer"
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs font-medium text-[#76768C] dark:text-[#9898B0]">
                      {requests.length} pending requests
                    </span>
                  )}
                  {requests.length >= 2 && (
                    <button
                      type="button"
                      disabled={confirmingAll}
                      onClick={() => void handleConfirmAll()}
                      className="min-h-[36px] shrink-0 rounded-full border border-[#EC4899]/40 bg-[#EC4899]/10 px-3.5 text-xs font-bold text-[#EC4899] hover:bg-[#EC4899]/15 disabled:opacity-50 cursor-pointer"
                    >
                      {confirmingAll ? 'Confirming...' : 'Confirm all'}
                    </button>
                  )}
                </div>
              )}

              {visibleRequests.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#76768C] dark:text-[#9898B0]">
                  No requests match &ldquo;{requestSearch.trim()}&rdquo;.
                </p>
              ) : visibleRequests.map((req) => {
                const busy = confirmingAll || Boolean(busyMap[req.user_id]);
                return (
                  <div
                    key={req.user_id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/profile/${req.user_id}`)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                    >
                      <Avatar
                        src={req.avatar_url}
                        name={req.display_name || req.username}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-bold text-[#111118] dark:text-white">
                          {req.display_name}
                        </p>
                        <p className="truncate text-xs text-[#76768C] dark:text-[#9898B0]">
                          @{req.username} · {formatTimeAgo(req.requested_at)}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRespond(req.user_id, true)}
                        className="flex min-h-[38px] items-center gap-1 rounded-xl bg-brand-gradient px-3.5 text-xs font-bold text-white shadow-sm disabled:opacity-50 cursor-pointer"
                      >
                        <Check size={14} />
                        <span>Confirm</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRespond(req.user_id, false)}
                        aria-label={`Delete request from ${req.username}`}
                        className="flex min-h-[38px] items-center gap-1 rounded-xl border border-black/12 dark:border-white/15 px-3 text-xs font-bold text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50 cursor-pointer"
                      >
                        <X size={14} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                );
              })}

              <div className="flex items-center gap-2 rounded-2xl border border-black/6 dark:border-white/8 bg-black/[0.02] dark:bg-white/[0.03] px-3.5 py-2.5 text-xs text-[#76768C] dark:text-[#9898B0]">
                <UserCheck size={15} className="shrink-0 text-[#EC4899]" />
                <span>
                  Turning Private Account off in Settings automatically approves all pending
                  requests.
                </span>
              </div>
            </div>
          )}
        </main>
      </div>
      <BottomNav />
    </MobileShell>
  );
}
