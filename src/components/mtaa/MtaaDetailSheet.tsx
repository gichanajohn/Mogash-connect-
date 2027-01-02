import {
  Bookmark,
  Calendar,
  Check,
  Flag,
  Loader2,
  MapPin,
  MessageCircle,
  Pencil,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { notifyInboxRefresh } from '../../hooks/useConversations';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { useToast } from '../../hooks/useToast';
import { notifyWalletRefresh } from '../../hooks/useWallet';
import { copyTextSafe } from '../../lib/clipboard';
import {
  buildMtaaInquiryDraft,
  buildMtaaOfferDraft,
  buildMtaaShareUrl,
  formatEatDate,
  formatEventCountdown,
  formatKes,
  formatKesCompact,
  getConditionLabel,
  getEventCategoryMeta,
  getListingCategoryMeta,
  getMtaaDisplayImage,
  isItemFeaturedActive,
  MTAA_BOOST_COST_GEMS,
  type CategoryPriceStats,
  type MtaaEvent,
  type MtaaItemType,
  type MtaaListing,
} from '../../lib/mtaaHub';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { AvatarRing } from '../AvatarRing';
import { VerifiedBadge } from '../VerifiedBadge';

type DetailTarget =
  | { type: 'listing'; item: MtaaListing }
  | { type: 'event'; item: MtaaEvent }
  | null;

interface MtaaDetailSheetProps {
  target: DetailTarget;
  saved: boolean;
  categoryPriceStats?: CategoryPriceStats | null;
  onClose: () => void;
  onEdit: (target: NonNullable<DetailTarget>) => void;
  onToggleSave: (type: MtaaItemType, id: string) => void;
  onRsvpChanged?: (eventId: string, nextStatus: 'going' | 'interested' | null, nextCount: number) => void;
  onMutated: () => void;
}

const REPORT_REASONS = [
  'Suspicious deposit or scam',
  'Fake or misleading details',
  'Prohibited item or service',
  'Harassment or spam',
];

export function MtaaDetailSheet({
  target,
  saved,
  categoryPriceStats = null,
  onClose,
  onEdit,
  onToggleSave,
  onRsvpChanged,
  onMutated,
}: MtaaDetailSheetProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerInput, setOfferInput] = useState('');

  useEscapeKey(Boolean(target), () => {
    if (busyAction) return;
    if (offerOpen) {
      setOfferOpen(false);
      return;
    }
    if (reportOpen) {
      setReportOpen(false);
      return;
    }
    onClose();
  });

  if (!target) return null;

  const isListing = target.type === 'listing';
  const item = target.item;
  const isOwner = Boolean(user?.id && user.id === item.user_id);
  const featured = isItemFeaturedActive(item);
  const imageSrc = getMtaaDisplayImage(target.type, item.category, item.image_url);
  const catMeta = isListing
    ? getListingCategoryMeta(item.category)
    : getEventCategoryMeta(item.category);

  const handleShare = async () => {
    const url = buildMtaaShareUrl(target.type, item.id);
    const shareText = isListing
      ? `${item.title} · ${formatKes((item as MtaaListing).price_kes)} (${item.county}) on Mtaa Hub`
      : `${item.title} · ${formatEatDate((item as MtaaEvent).starts_at)} (${item.county}) on Mtaa Hub`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: item.title, text: shareText, url });
        return;
      } catch {
        // user cancelled or unsupported — fall through to copy
      }
    }
    const ok = await copyTextSafe(url);
    if (ok) {
      showToast('Link copied! Share it with your mbogi.', 'success');
    } else {
      showToast('Could not copy link.', 'error');
    }
  };

  const handleMessageOwner = async (customMessage?: string) => {
    if (!user || isOwner || busyAction || !isSupabaseConfigured) return;
    setBusyAction('chat');
    try {
      const { data, error } = await supabase.rpc('get_or_create_dm', {
        other: item.user_id,
      });
      if (error) throw error;
      if (!data) throw new Error('no_conversation');
      const inquiry =
        customMessage ||
        buildMtaaInquiryDraft(
          target.type,
          item.title,
          item.county,
          isListing ? formatKes((item as MtaaListing).price_kes) : undefined
        );
      notifyInboxRefresh();
      setOfferOpen(false);
      setOfferInput('');
      onClose();
      navigate(`/chats/${String(data)}?draft=${encodeURIComponent(inquiry)}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('not_allowed')) {
        showToast('Follow each other first to open a direct message.', 'info');
      } else {
        showToast('Could not start chat right now.', 'error');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRsvp = async (status: 'going' | 'interested') => {
    if (isListing || !user || busyAction || !isSupabaseConfigured) return;
    setBusyAction(`rsvp-${status}`);
    try {
      const { data, error } = await supabase.rpc('toggle_mtaa_rsvp', {
        p_event_id: item.id,
        p_status: status,
      });
      if (error) throw error;
      const res = (data ?? {}) as {
        rsvp_status?: 'going' | 'interested' | null;
        rsvp_count?: number;
        xp_awarded?: number;
      };
      const nextStatus = res.rsvp_status ?? null;
      const nextCount = Number(res.rsvp_count ?? (item as MtaaEvent).rsvp_count);
      onRsvpChanged?.(item.id, nextStatus, nextCount);
      if (Number(res.xp_awarded ?? 0) > 0) {
        window.dispatchEvent(new CustomEvent('tc:xp-refresh'));
        showToast(`RSVP saved! +${res.xp_awarded} XP 🔥`, 'success');
      } else {
        showToast(nextStatus ? `Marked as ${nextStatus}!` : 'RSVP removed.', 'info');
      }
      onMutated();
    } catch {
      showToast('Could not update RSVP right now.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleBoost = async () => {
    if (!isOwner || busyAction || !isSupabaseConfigured) return;
    setBusyAction('boost');
    try {
      const { error } = await supabase.rpc('boost_mtaa_item', {
        p_item_type: target.type,
        p_item_id: item.id,
      });
      if (error) throw error;
      notifyWalletRefresh();
      showToast(`Boosted to top of ${item.county} for 24 hours!`, 'success');
      onMutated();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('insufficient_gems')) {
        showToast(`You need ${MTAA_BOOST_COST_GEMS} Gems to boost this post.`, 'info');
      } else {
        showToast('Could not boost right now. Try again shortly.', 'error');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleMarkSold = async () => {
    if (!isListing || !isOwner || busyAction || !isSupabaseConfigured) return;
    setBusyAction('sold');
    try {
      const { error } = await supabase
        .from('mtaa_listings')
        .update({ status: 'sold', is_featured: false })
        .eq('id', item.id)
        .eq('user_id', user!.id);
      if (error) throw error;
      showToast('Marked as sold!', 'success');
      onMutated();
      onClose();
    } catch {
      showToast('Could not update listing.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDelete = async () => {
    if (!isOwner || busyAction || !isSupabaseConfigured) return;
    setBusyAction('delete');
    try {
      const table = isListing ? 'mtaa_listings' : 'mtaa_events';
      const { error } = await supabase.from(table).delete().eq('id', item.id).eq('user_id', user!.id);
      if (error) throw error;
      showToast(isListing ? 'Listing removed.' : 'Event deleted.', 'info');
      onMutated();
      onClose();
    } catch {
      showToast('Could not delete right now.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitReport = async () => {
    if (!user || busyAction || !isSupabaseConfigured) return;
    setBusyAction('report');
    try {
      const { error } = await supabase.from('mtaa_reports').insert({
        reporter_id: user.id,
        item_type: target.type,
        item_id: item.id,
        reason: reportReason,
        details: reportDetails.trim().slice(0, 500),
      });
      if (error) throw error;
      showToast('Thanks — report sent to Founder Admin.', 'success');
      setReportOpen(false);
      setReportDetails('');
    } catch {
      showToast('Could not send report right now.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={item.title}
        className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm md:p-6"
      >
        <motion.div
          initial={{ y: '100%', opacity: 0.85 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '100%', opacity: 0.85 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[92dvh] w-full max-w-[840px] flex-col md:flex-row rounded-t-3xl md:rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] shadow-2xl overflow-hidden"
        >
          {/* Media Column */}
          <div className="relative aspect-[4/3] w-full md:aspect-auto md:w-[48%] shrink-0 bg-[#ECECF4] dark:bg-[#181826]">
            <img
              src={imageSrc}
              alt={item.image_alt || item.title}
              className="h-full w-full object-cover"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close details"
              className="absolute top-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md hover:bg-black/75 cursor-pointer md:hidden"
            >
              <X size={20} />
            </button>
          </div>

          {/* Info & Action Column */}
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#6C6C84] dark:text-[#8484A0]">
                    {catMeta.label} · {item.county}
                    {featured ? ' · Featured' : ''}
                    {item.is_showcase ? ' · Showcase' : ''}
                    {item.status === 'pending_review' ? ' · Pending Review' : ''}
                  </p>
                  <h2 className="font-display text-xl font-bold leading-tight text-[#0D0D14] dark:text-[#F6F6FB]">
                    {item.title}
                  </h2>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleShare()}
                    aria-label="Share link"
                    className="flex h-10 w-10 items-center justify-center rounded-full text-[#4A4A5E] dark:text-[#C0C0D4] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <Share2 size={17} />
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close details"
                    className="hidden md:flex h-10 w-10 items-center justify-center rounded-full text-[#4A4A5E] dark:text-[#C0C0D4] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Price / Schedule Baseline */}
              <div className="space-y-2.5 border-y border-black/8 dark:border-white/8 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  {isListing ? (
                    <>
                      <span className="font-display text-2xl font-extrabold tabular-nums text-[#0D0D14] dark:text-white">
                        {formatKes((item as MtaaListing).price_kes, (item as MtaaListing).negotiable)}
                      </span>
                      <span className="text-xs font-semibold text-[#6C6C84] dark:text-[#8484A0]">
                        {getConditionLabel((item as MtaaListing).condition)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="font-display text-lg font-bold text-[#0D0D14] dark:text-white">
                        {(item as MtaaEvent).is_free
                          ? 'Free Entry'
                          : formatKes((item as MtaaEvent).entry_fee_kes)}
                      </span>
                      <span className="text-xs font-semibold text-[#EC4899]">
                        {formatEventCountdown((item as MtaaEvent).starts_at)}
                      </span>
                    </>
                  )}
                </div>

                {isListing &&
                  categoryPriceStats &&
                  categoryPriceStats.count >= 2 &&
                  (item as MtaaListing).price_kes > 0 && (() => {
                    const price = (item as MtaaListing).price_kes;
                    const span = Math.max(1, categoryPriceStats.maxKes - categoryPriceStats.minKes);
                    const pct = Math.max(
                      0,
                      Math.min(100, ((price - categoryPriceStats.minKes) / span) * 100)
                    );
                    return (
                      <div className="rounded-xl bg-[#F4F4F9] dark:bg-[#181826] p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold">
                          <span className="text-[#4A4A5E] dark:text-[#C0C0D4]">
                            {catMeta.shortLabel} range ({categoryPriceStats.count} active)
                          </span>
                          <span className="tabular-nums text-[#0D0D14] dark:text-white">
                            Avg {formatKesCompact(categoryPriceStats.avgKes)}
                          </span>
                        </div>
                        <div className="relative h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10">
                          <span
                            style={{ left: `${pct}%` }}
                            className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white dark:border-[#181826] bg-[#EC4899] shadow"
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10.5px] tabular-nums text-[#6C6C84] dark:text-[#8484A0]">
                          <span>Low {formatKesCompact(categoryPriceStats.minKes)}</span>
                          <span>High {formatKesCompact(categoryPriceStats.maxKes)}</span>
                        </div>
                      </div>
                    );
                  })()}
              </div>

              {/* Location & Date */}
              <div className="space-y-2 text-xs text-[#4A4A5E] dark:text-[#C0C0D4]">
                {!isListing && (
                  <div className="flex items-center gap-2">
                    <Calendar size={15} className="shrink-0 text-[#EC4899]" />
                    <span>{formatEatDate((item as MtaaEvent).starts_at)} (EAT)</span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <MapPin size={15} className="shrink-0 text-[#7C3AED]" />
                  <span>
                    {isListing
                      ? [(item as MtaaListing).estate, item.county].filter(Boolean).join(', ')
                      : [(item as MtaaEvent).venue, item.county].filter(Boolean).join(', ')}
                  </span>
                </div>
              </div>

              {item.description && (
                <p className="text-sm leading-relaxed text-[#4A4A5E] dark:text-[#C0C0D4] whitespace-pre-line">
                  {item.description}
                </p>
              )}

              {isListing && (item as MtaaListing).contact_note && (
                <div className="rounded-xl bg-[#F4F4F9] dark:bg-[#181826] p-3 text-xs text-[#4A4A5E] dark:text-[#C0C0D4]">
                  <span className="font-bold text-[#0D0D14] dark:text-white">Handoff: </span>
                  {(item as MtaaListing).contact_note}
                </div>
              )}

              {item.status === 'pending_review' && item.ai_flag_reason && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                  Review note: {item.ai_flag_reason}
                </div>
              )}

              {item.tags?.length > 0 && (
                <div className="flex flex-wrap gap-2 text-xs text-[#6C6C84] dark:text-[#8484A0]">
                  {item.tags.map((tag) => (
                    <span key={tag}>#{tag}</span>
                  ))}
                </div>
              )}

              {/* Owner Card */}
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-black/8 dark:border-white/8">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/profile/${item.user_id}`);
                  }}
                  className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
                >
                  <AvatarRing
                    src={item.owner?.avatar_url}
                    name={item.owner?.display_name || 'Member'}
                    size="sm"
                    fallbackBrandRing
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-xs font-bold text-[#0D0D14] dark:text-white">
                        {item.owner?.display_name || 'Theophilux Member'}
                      </span>
                      {item.owner?.is_verified && <VerifiedBadge size={13} />}
                    </div>
                    <p className="truncate text-[11px] text-[#6C6C84] dark:text-[#8484A0]">
                      @{item.owner?.username || 'member'}
                    </p>
                  </div>
                </button>

                {!isOwner && (
                  <button
                    type="button"
                    onClick={() => setReportOpen((p) => !p)}
                    aria-label="Report post"
                    className="flex h-10 w-10 items-center justify-center rounded-full text-[#6C6C84] hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                  >
                    <Flag size={16} />
                  </button>
                )}
              </div>

              <div className="flex items-start gap-2 rounded-xl bg-emerald-600/8 p-3 text-[11px] text-emerald-800 dark:text-emerald-300">
                <ShieldCheck size={15} className="mt-0.5 shrink-0" />
                <span>Meet in a public spot and confirm the item before paying via M-Pesa.</span>
              </div>

              {reportOpen && (
                <div className="space-y-2.5 rounded-xl border border-rose-500/30 bg-rose-500/5 p-3">
                  <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                    Report to Founder Admin
                  </p>
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg border border-black/10 dark:border-white/12 bg-white dark:bg-[#181826] px-2.5 text-xs"
                  >
                    {REPORT_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="Optional note…"
                    className="w-full rounded-lg border border-black/10 dark:border-white/12 bg-white dark:bg-[#181826] p-2 text-xs resize-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setReportOpen(false)}
                      className="min-h-[38px] flex-1 rounded-lg border border-black/10 dark:border-white/12 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === 'report'}
                      onClick={() => void handleSubmitReport()}
                      className="min-h-[38px] flex-1 rounded-lg bg-rose-600 text-xs font-bold text-white cursor-pointer"
                    >
                      {busyAction === 'report' ? 'Sending…' : 'Submit Report'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Action Footer */}
            <div className="shrink-0 border-t border-black/8 dark:border-white/8 bg-white dark:bg-[#11111A] p-4 pb-safe space-y-2">
              {isOwner ? (
                <div className="flex flex-wrap gap-2">
                  {item.status === 'active' && !featured && (
                    <button
                      type="button"
                      disabled={busyAction === 'boost'}
                      onClick={() => void handleBoost()}
                      className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-gradient px-3 text-xs font-bold text-white shadow-brand-glow cursor-pointer disabled:opacity-60"
                    >
                      {busyAction === 'boost' ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <Sparkles size={15} />
                      )}
                      <span>Boost · {MTAA_BOOST_COST_GEMS} Gems</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEdit(target);
                    }}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-black/12 dark:border-white/15 px-3.5 text-xs font-bold text-[#0D0D14] dark:text-white cursor-pointer"
                  >
                    <Pencil size={14} />
                    <span>Edit</span>
                  </button>
                  {isListing && item.status === 'active' && (
                    <button
                      type="button"
                      disabled={busyAction === 'sold'}
                      onClick={() => void handleMarkSold()}
                      className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-emerald-600/35 bg-emerald-600/10 px-3.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                    >
                      <Check size={15} />
                      <span>Sold</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyAction === 'delete'}
                    onClick={() => void handleDelete()}
                    aria-label="Delete"
                    className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl border border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {isListing && offerOpen && (item as MtaaListing).price_kes > 0 && (
                    <div className="rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                        <span>Send an offer in KES</span>
                        <button
                          type="button"
                          onClick={() => setOfferOpen(false)}
                          className="text-[#6C6C84] hover:text-[#0D0D14] dark:hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          inputMode="numeric"
                          value={offerInput}
                          onChange={(e) => setOfferInput(e.target.value)}
                          placeholder={`e.g. ${Math.max(100, Math.round((item as MtaaListing).price_kes * 0.85))}`}
                          className="min-h-[40px] flex-1 rounded-lg border border-black/10 dark:border-white/15 bg-white dark:bg-[#11111A] px-3 text-xs font-bold tabular-nums text-[#0D0D14] dark:text-white focus:border-[#EC4899] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={busyAction === 'chat' || (Number(offerInput) || 0) <= 0}
                          onClick={() => {
                            const amount = Math.round(Number(offerInput) || 0);
                            if (amount <= 0) return;
                            void handleMessageOwner(
                              buildMtaaOfferDraft(
                                item.title,
                                item.county,
                                amount,
                                formatKes((item as MtaaListing).price_kes)
                              )
                            );
                          }}
                          className="min-h-[40px] rounded-lg bg-brand-gradient px-3.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                        >
                          Send
                        </button>
                      </div>
                      <div className="flex gap-1.5">
                        {[0.8, 0.9].map((ratio) => {
                          const suggested = Math.max(
                            50,
                            Math.round(((item as MtaaListing).price_kes * ratio) / 50) * 50
                          );
                          return (
                            <button
                              key={ratio}
                              type="button"
                              onClick={() => setOfferInput(String(suggested))}
                              className="rounded-lg border border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] px-2 py-1 text-[10.5px] font-semibold tabular-nums text-[#4A4A5E] dark:text-[#C0C0D4] cursor-pointer"
                            >
                              {Math.round(ratio * 100)}% ({formatKesCompact(suggested)})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleSave(target.type, item.id)}
                      aria-label={saved ? 'Remove bookmark' : 'Save item'}
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border cursor-pointer ${
                        saved
                          ? 'border-[#EC4899] bg-[#EC4899]/10 text-[#EC4899]'
                          : 'border-black/10 dark:border-white/12 text-[#4A4A5E] dark:text-[#C0C0D4]'
                      }`}
                    >
                      <Bookmark size={18} fill={saved ? 'currentColor' : 'none'} />
                    </button>

                    {isListing && (item as MtaaListing).price_kes > 0 && !offerOpen && (
                      <button
                        type="button"
                        onClick={() => {
                          const asking = (item as MtaaListing).price_kes;
                          setOfferInput(String(Math.max(50, Math.round((asking * 0.9) / 50) * 50)));
                          setOfferOpen(true);
                        }}
                        className="flex min-h-[48px] items-center justify-center rounded-xl border border-black/12 dark:border-white/15 px-3.5 text-xs font-bold text-[#0D0D14] dark:text-white cursor-pointer"
                      >
                        Offer
                      </button>
                    )}

                    {!isListing && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handleRsvp('going')}
                        className={`flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold cursor-pointer ${
                          (item as MtaaEvent).my_rsvp === 'going'
                            ? 'border border-emerald-600/40 bg-emerald-600/12 text-emerald-700 dark:text-emerald-300'
                            : 'bg-brand-gradient text-white shadow-brand-glow'
                        }`}
                      >
                        {busyAction === 'rsvp-going' ? (
                          <Loader2 size={16} className="animate-spin" />
                        ) : (item as MtaaEvent).my_rsvp === 'going' ? (
                          <Check size={16} />
                        ) : null}
                        <span>Going ({(item as MtaaEvent).rsvp_count})</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyAction === 'chat'}
                      onClick={() => void handleMessageOwner()}
                      className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold cursor-pointer ${
                        isListing
                          ? 'flex-1 bg-brand-gradient text-white shadow-brand-glow'
                          : 'border border-black/10 dark:border-white/12 text-[#0D0D14] dark:text-white'
                      }`}
                    >
                      {busyAction === 'chat' ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <MessageCircle size={17} />
                      )}
                      <span>{isListing ? 'Message Seller' : 'Message Host'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
