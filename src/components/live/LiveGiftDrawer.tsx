import { Gem, Send, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import {
  LIVE_GIFTS,
  type LiveGiftDefinition,
  type LiveGiftTier,
} from '../../lib/liveGifts';

interface LiveGiftRecipient {
  userId: string;
  name: string;
  role: 'host' | 'cohost';
}

interface LiveGiftDrawerProps {
  open: boolean;
  onClose: () => void;
  gemBalance: number | null;
  gemsLoading?: boolean;
  recipients: LiveGiftRecipient[];
  selectedRecipientId: string;
  onSelectRecipient: (userId: string) => void;
  onSendGift: (gift: LiveGiftDefinition, recipient: LiveGiftRecipient, quantity?: number) => void;
  onEarnGems: () => void;
  sendingGiftId?: string | null;
  giftVaultOffline?: boolean;
}

const TIER_TABS: Array<{ id: LiveGiftTier; label: string; emoji: string }> = [
  { id: 'classic', label: 'Classic', emoji: '🌹' },
  { id: 'culture', label: 'Culture', emoji: '🇰🇪' },
  { id: 'luxury', label: 'Luxury', emoji: '👑' },
  { id: 'legend', label: 'Legend', emoji: '🐉' },
];

const BURST_QUANTITIES = [1, 5, 10] as const;

export function LiveGiftDrawer({
  open,
  onClose,
  gemBalance,
  gemsLoading = false,
  recipients,
  selectedRecipientId,
  onSelectRecipient,
  onSendGift,
  onEarnGems,
  sendingGiftId = null,
  giftVaultOffline = false,
}: LiveGiftDrawerProps) {
  const [tier, setTier] = useState<LiveGiftTier>('classic');
  const [selectedGiftId, setSelectedGiftId] = useState<string>(LIVE_GIFTS[0].id);
  const [quantity, setQuantity] = useState<number>(1);

  const visibleGifts = useMemo(
    () => LIVE_GIFTS.filter((g) => g.tier === tier),
    [tier]
  );

  const selectedGift = useMemo(
    () => LIVE_GIFTS.find((g) => g.id === selectedGiftId) ?? visibleGifts[0] ?? LIVE_GIFTS[0],
    [selectedGiftId, visibleGifts]
  );

  const activeRecipient =
    recipients.find((r) => r.userId === selectedRecipientId) ?? recipients[0];

  const handleSelectTier = (nextTier: LiveGiftTier) => {
    setTier(nextTier);
    const first = LIVE_GIFTS.find((g) => g.tier === nextTier);
    if (first) setSelectedGiftId(first.id);
    if (nextTier === 'legend') setQuantity(1);
  };

  const totalCost = selectedGift.cost * quantity;
  const isInsufficient =
    totalCost > 0 &&
    !giftVaultOffline &&
    gemBalance !== null &&
    gemBalance < totalCost;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/55 backdrop-blur-[2px] md:p-6"
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] rounded-t-3xl md:rounded-3xl border-t md:border border-white/15 bg-[#12121B]/98 px-4 pt-3 pb-5 pb-safe md:pb-5 text-white shadow-2xl"
          >
            {/* Header: Title + Real Gems Balance */}
            <div className="flex items-center justify-between gap-2 pb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-tr from-[#EC4899] to-[#F59E0B] text-white shadow">
                  <Sparkles size={15} />
                </span>
                <div>
                  <h3 className="font-display text-sm font-extrabold leading-tight">
                    Send a Gift
                  </h3>
                  <p className="text-[10px] text-white/55">
                    {LIVE_GIFTS.length} gifts · instant combo effects
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onEarnGems}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 cursor-pointer"
                >
                  <Gem size={13} className="text-amber-300" />
                  <span className="tabular-nums">
                    {gemsLoading ? '...' : gemBalance !== null ? gemBalance : 0}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close gifts"
                  className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Split-Screen Recipient Selector (Host vs Co-Host) */}
            {recipients.length > 1 && (
              <div className="mb-3 flex items-center gap-1.5 rounded-2xl bg-white/6 p-1">
                {recipients.map((rec) => {
                  const active = activeRecipient?.userId === rec.userId;
                  return (
                    <button
                      key={rec.userId}
                      type="button"
                      onClick={() => onSelectRecipient(rec.userId)}
                      className={`min-h-[34px] flex-1 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? rec.role === 'host'
                            ? 'bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow'
                            : 'bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      {rec.role === 'host' ? 'Host · ' : 'Guest · '}
                      {rec.name}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Tier Tabs */}
            <div className="mb-3 grid grid-cols-4 gap-1 border-b border-white/10 pb-2">
              {TIER_TABS.map((t) => {
                const active = tier === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectTier(t.id)}
                    className={`relative min-h-[34px] rounded-xl text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap px-1 ${
                      active ? 'bg-white/14 text-white' : 'text-white/55 hover:text-white/85'
                    }`}
                  >
                    <span className="mr-0.5">{t.emoji}</span>
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Gift Grid */}
            <div className="grid grid-cols-4 gap-2 max-h-[220px] overflow-y-auto no-scrollbar pb-1">
              {visibleGifts.map((gift) => {
                const active = selectedGift.id === gift.id;
                const isLegend = gift.tier === 'legend';
                const isCulture = gift.tier === 'culture';
                return (
                  <button
                    key={gift.id}
                    type="button"
                    onClick={() => setSelectedGiftId(gift.id)}
                    className={`relative flex flex-col items-center justify-center rounded-2xl border px-1.5 py-2.5 text-center transition-all active:scale-95 cursor-pointer ${
                      active
                        ? 'border-[#EC4899] bg-gradient-to-b from-[#EC4899]/24 to-white/6 shadow-[0_0_16px_rgba(236,72,153,0.3)]'
                        : isLegend
                        ? 'border-fuchsia-400/25 bg-gradient-to-b from-fuchsia-500/12 to-white/[0.03] hover:bg-fuchsia-500/20'
                        : isCulture
                        ? 'border-emerald-400/20 bg-gradient-to-b from-emerald-500/10 to-white/[0.03] hover:bg-emerald-500/16'
                        : 'border-white/8 bg-white/[0.04] hover:bg-white/[0.08]'
                    }`}
                  >
                    {gift.cost === 0 && (
                      <span className="absolute right-1.5 top-1.5 rounded bg-emerald-500/25 px-1 text-[8px] font-black uppercase text-emerald-300">
                        FREE
                      </span>
                    )}
                    <span
                      className={`text-3xl leading-none transition-transform ${
                        active ? 'scale-110' : ''
                      }`}
                    >
                      {gift.emoji}
                    </span>
                    <p className="mt-1.5 w-full truncate text-[10px] font-bold text-white/95">
                      {gift.name}
                    </p>
                    <p className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-300 tabular-nums">
                      {gift.cost === 0 ? (
                        <span className="text-emerald-300">Cheer</span>
                      ) : (
                        <>
                          <Gem size={9} />
                          <span>{gift.cost}</span>
                        </>
                      )}
                    </p>
                  </button>
                );
              })}
            </div>

            {giftVaultOffline && selectedGift.cost > 0 && (
              <p className="mt-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-[10px] font-medium text-amber-200">
                Gem transfers are in visual preview until the live gifts migration is run.
              </p>
            )}

            {/* Combo Burst Multiplier + Footer Action Bar */}
            <div className="mt-3.5 space-y-2.5 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold text-white">
                    {selectedGift.emoji} {selectedGift.name}
                  </p>
                  <p className="text-[10px] font-semibold text-white/55 truncate">
                    {selectedGift.effectLabel}
                    {activeRecipient ? ` · to ${activeRecipient.name}` : ''}
                  </p>
                </div>

                {/* Quick Burst Quantity Selector */}
                <div className="flex shrink-0 items-center gap-1 rounded-full bg-white/6 p-0.5">
                  {BURST_QUANTITIES.map((qty) => (
                    <button
                      key={qty}
                      type="button"
                      onClick={() => setQuantity(qty)}
                      className={`min-h-[28px] min-w-[34px] rounded-full px-2 text-[10.5px] font-extrabold tabular-nums transition-colors cursor-pointer ${
                        quantity === qty
                          ? 'bg-amber-400 text-[#111118]'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      ×{qty}
                    </button>
                  ))}
                </div>
              </div>

              {isInsufficient ? (
                <button
                  type="button"
                  onClick={onEarnGems}
                  className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-amber-500 px-5 text-xs font-extrabold text-[#111118] cursor-pointer"
                >
                  <Gem size={14} />
                  <span>Need {totalCost} Gems · Earn More</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!activeRecipient || sendingGiftId === selectedGift.id}
                  onClick={() =>
                    activeRecipient && onSendGift(selectedGift, activeRecipient, quantity)
                  }
                  className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-brand-gradient px-5 text-xs font-extrabold text-white shadow-brand-glow disabled:opacity-50 active:scale-[0.98] transition-transform cursor-pointer"
                >
                  <Send size={14} />
                  <span>
                    {sendingGiftId === selectedGift.id
                      ? 'Sending...'
                      : totalCost === 0
                      ? quantity > 1
                        ? `Send Free ×${quantity}`
                        : 'Send Free Cheer'
                      : quantity > 1
                      ? `Send ×${quantity} · ${totalCost} Gems`
                      : `Send · ${totalCost} Gems`}
                  </span>
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
