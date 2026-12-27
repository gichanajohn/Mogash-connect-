import {
  Check,
  Copy,
  Loader2,
  MessageCircle,
  Radio,
  Search,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { notifyInboxRefresh } from '../../hooks/useConversations';
import { useToast } from '../../hooks/useToast';
import { buildAppShareUrl } from '../../lib/cache';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import type { ConversationInboxItem, PersonSummary } from '../../lib/types';
import { Avatar } from '../Avatar';
import { VerifiedBadge } from '../VerifiedBadge';

interface LiveShareSheetProps {
  open: boolean;
  roomId: string;
  hostUsername: string;
  title: string;
  onClose: () => void;
}

interface ShareTarget {
  key: string;
  title: string;
  subtitle: string;
  avatarUrl: string | null;
  isVerified?: boolean;
  conversationId?: string;
  userId?: string;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function LiveShareSheet({
  open,
  roomId,
  hostUsername,
  title,
  onClose,
}: LiveShareSheetProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [targets, setTargets] = useState<ShareTarget[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [optionalNote, setOptionalNote] = useState('');
  const [sendingMap, setSendingMap] = useState<Record<string, boolean>>({});
  const [sentMap, setSentMap] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const liveUrl = buildAppShareUrl(`/live/${encodeURIComponent(roomId)}`);

  useEffect(() => {
    if (!open) return;
    if (!user || !isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const [inboxRes, followsRes] = await Promise.all([
          supabase.rpc('my_inbox'),
          supabase.from('follows').select('following_id').eq('follower_id', user.id),
        ]);

        const inboxRows = (!inboxRes.error && Array.isArray(inboxRes.data)
          ? inboxRes.data
          : []) as ConversationInboxItem[];

        const list: ShareTarget[] = [];
        const seenUserIds = new Set<string>();

        for (const conv of inboxRows) {
          if (conv.other_user_id) {
            seenUserIds.add(conv.other_user_id);
          }
          list.push({
            key: `conv-${conv.conversation_id}`,
            title: conv.is_group
              ? conv.title || 'Group chat'
              : conv.other_display_name || conv.other_username || 'Chat',
            subtitle: conv.is_group
              ? 'Group chat'
              : conv.other_username
                ? `@${conv.other_username}`
                : 'Direct chat',
            avatarUrl: conv.other_avatar_url,
            isVerified: conv.other_is_verified,
            conversationId: conv.conversation_id,
            userId: conv.other_user_id ?? undefined,
          });
        }

        const friendIds = (followsRes.data ?? [])
          .map((f) => String(f.following_id))
          .filter((id) => !seenUserIds.has(id));

        if (friendIds.length > 0) {
          const { data: profilesData } = await supabase
            .from('profiles')
            .select('id, username, display_name, avatar_url, county, is_verified')
            .in('id', friendIds)
            .limit(40);

          for (const p of (profilesData ?? []) as PersonSummary[]) {
            list.push({
              key: `user-${p.id}`,
              title: p.display_name || p.username,
              subtitle: `@${p.username}`,
              avatarUrl: p.avatar_url,
              isVerified: p.is_verified,
              userId: p.id,
            });
          }
        }

        if (!cancelled) setTargets(list);
      } catch {
        if (!cancelled) setTargets([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, user]);

  const filteredTargets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return targets;
    return targets.filter(
      (t) => t.title.toLowerCase().includes(q) || t.subtitle.toLowerCase().includes(q)
    );
  }, [searchQuery, targets]);

  if (!open) return null;

  const handleSendToTarget = async (target: ShareTarget) => {
    if (!user || !isSupabaseConfigured || sendingMap[target.key] || sentMap[target.key]) return;
    setSendingMap((prev) => ({ ...prev, [target.key]: true }));

    try {
      let targetConversationId = target.conversationId;
      if (!targetConversationId && target.userId) {
        const { data, error: dmErr } = await supabase.rpc('get_or_create_dm', {
          other: target.userId,
        });
        if (dmErr) throw dmErr;
        targetConversationId = String(data);
      }
      if (!targetConversationId) throw new Error('No conversation found');

      const note = optionalNote.trim();
      const body = note
        ? `🔴 ${note}\n${liveUrl}`
        : `🔴 Join @${hostUsername}'s live: ${title}\n${liveUrl}`;

      const { error: msgErr } = await supabase.from('messages').insert({
        conversation_id: targetConversationId,
        sender_id: user.id,
        body,
      });

      if (msgErr) throw msgErr;

      notifyInboxRefresh();
      setSentMap((prev) => ({ ...prev, [target.key]: true }));
      showToast(`Invited ${target.title} to the live!`, 'success');
    } catch {
      showToast('Could not share live to that chat right now.', 'error');
    } finally {
      setSendingMap((prev) => ({ ...prev, [target.key]: false }));
    }
  };

  const handleCopyLink = async () => {
    const ok = await copyTextSafe(liveUrl);
    if (ok) {
      setCopied(true);
      showToast('Live link copied!', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      showToast('Could not copy link right now.', 'error');
    }
  };

  const handleWhatsAppShare = () => {
    const text = encodeURIComponent(
      `Join @${hostUsername}'s LIVE right now: ${title}\n${liveUrl}`
    );
    const link = document.createElement('a');
    link.href = `https://api.whatsapp.com/send?text=${text}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `@${hostUsername} is LIVE`,
          text: `${title} — tap to join!`,
          url: liveUrl,
        });
        return;
      } catch {
        // user cancelled or blocked
      }
    }
    void handleCopyLink();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share live stream"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[84dvh] w-full max-w-[440px] flex-col rounded-t-[32px] sm:rounded-3xl border border-white/15 bg-[#15151F] text-white shadow-2xl overflow-hidden pb-safe"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2 min-w-0">
            <Radio size={17} className="shrink-0 text-rose-400 animate-pulse" />
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold truncate">Share Live</h3>
              <p className="truncate text-[11px] text-white/60">
                Invite chats, groups & friends to join @{hostUsername}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close live share sheet"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-4 pt-3 pb-2 space-y-2 border-b border-white/10">
          <div className="relative flex items-center rounded-2xl border border-white/12 bg-[#0B0B12] px-3">
            <Search size={15} className="text-white/50 shrink-0" />
            <input
              type="search"
              placeholder="Search chats & friends..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-h-[40px] bg-transparent px-2 text-xs text-white placeholder:text-white/45 focus:outline-none"
            />
          </div>
          <input
            type="text"
            maxLength={120}
            placeholder="Add an invite note (optional)..."
            value={optionalNote}
            onChange={(e) => setOptionalNote(e.target.value)}
            className="w-full min-h-[38px] rounded-xl border border-white/10 bg-[#0B0B12] px-3 text-xs text-white placeholder:text-white/45 focus:border-[#EC4899] focus:outline-none"
          />
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-2 space-y-1.5">
          {loading ? (
            <div className="space-y-2.5 py-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-12 animate-pulse rounded-2xl bg-white/8" />
              ))}
            </div>
          ) : filteredTargets.length === 0 ? (
            <p className="py-8 text-center text-xs text-white/55">
              {searchQuery ? 'No matching chats or friends found.' : 'No chats or friends yet.'}
            </p>
          ) : (
            filteredTargets.map((target) => {
              const isSent = Boolean(sentMap[target.key]);
              const isSending = Boolean(sendingMap[target.key]);
              return (
                <div
                  key={target.key}
                  className="flex items-center justify-between gap-3 rounded-2xl px-2 py-2 hover:bg-white/[0.04]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar src={target.avatarUrl} name={target.title} size="md" />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 truncate text-sm font-bold">
                        <span className="truncate">{target.title}</span>
                        {target.isVerified && <VerifiedBadge size={13} />}
                      </p>
                      <p className="truncate text-xs text-white/55">{target.subtitle}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isSent || isSending}
                    onClick={() => void handleSendToTarget(target)}
                    className={`flex min-h-[36px] min-w-[74px] items-center justify-center gap-1 rounded-full px-3.5 text-xs font-bold transition-all cursor-pointer ${
                      isSent
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-brand-gradient text-white shadow-sm active:scale-95'
                    }`}
                  >
                    {isSending ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : isSent ? (
                      <>
                        <Check size={13} />
                        <span>Sent</span>
                      </>
                    ) : (
                      <>
                        <Send size={12} />
                        <span>Invite</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="grid grid-cols-3 gap-2.5 border-t border-white/10 p-4">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-white/12 bg-white/[0.05] px-3 text-xs font-bold text-white cursor-pointer active:scale-95"
          >
            {copied ? <Check size={15} className="text-emerald-400" /> : <Copy size={15} />}
            <span>{copied ? 'Copied' : 'Copy link'}</span>
          </button>

          <button
            type="button"
            onClick={handleWhatsAppShare}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl bg-emerald-600/20 px-3 text-xs font-bold text-emerald-300 cursor-pointer active:scale-95"
          >
            <MessageCircle size={15} />
            <span>WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl bg-brand-gradient px-3 text-xs font-bold text-white shadow-sm cursor-pointer active:scale-95"
          >
            <Share2 size={15} />
            <span>Share</span>
          </button>
        </div>
      </div>
    </div>
  );
}
