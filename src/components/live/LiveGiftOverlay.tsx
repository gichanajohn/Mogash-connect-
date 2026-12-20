import { AnimatePresence, motion } from 'motion/react';
import { getLiveGiftById } from '../../lib/liveGifts';
import type { LiveGiftEvent } from '../../lib/liveBroadcast';
import { Avatar } from '../Avatar';

export interface ActiveGiftBanner {
  bannerKey: string;
  event: LiveGiftEvent;
  updatedAtMs: number;
}

export interface ActiveGiftTakeover {
  id: string;
  event: LiveGiftEvent;
}

interface LiveGiftOverlayProps {
  banners: ActiveGiftBanner[];
  takeover: ActiveGiftTakeover | null;
  goalCelebrationTitle?: string | null;
}

export function LiveGiftOverlay({
  banners,
  takeover,
  goalCelebrationTitle,
}: LiveGiftOverlayProps) {
  const takeoverGift = takeover ? getLiveGiftById(takeover.event.giftId) : null;

  return (
    <>
      {/* Left-Side Sliding TikTok Gift Combo Banners */}
      <div className="pointer-events-none absolute left-3 top-[138px] z-30 flex flex-col gap-2 max-w-[270px]">
        <AnimatePresence initial={false}>
          {banners.map(({ bannerKey, event }) => {
            const gift = getLiveGiftById(event.giftId);
            const isGold = gift.bannerStyle === 'gold';
            const isCulture = gift.bannerStyle === 'culture';
            const isCosmic = gift.bannerStyle === 'cosmic';

            return (
              <motion.div
                key={bannerKey}
                layout
                initial={{ opacity: 0, x: -90, scale: 0.85 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -60, scale: 0.85 }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                className={`flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 backdrop-blur-md shadow-xl ${
                  isCosmic
                    ? 'border-fuchsia-400/75 bg-gradient-to-r from-[#2D144D]/92 via-[#581C87]/88 to-[#BE185D]/82'
                    : isCulture
                    ? 'border-emerald-300/65 bg-gradient-to-r from-[#064E3B]/90 via-[#155E75]/85 to-[#B45309]/78'
                    : isGold
                    ? 'border-amber-300/70 bg-gradient-to-r from-[#451A03]/90 via-[#78350F]/85 to-[#B45309]/75'
                    : 'border-white/15 bg-gradient-to-r from-black/75 via-black/60 to-transparent'
                }`}
              >
                <div className="shrink-0">
                  <Avatar
                    src={event.senderAvatarUrl}
                    name={event.senderDisplayName}
                    size="sm"
                    ring={isGold || isCosmic || isCulture}
                  />
                </div>
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-[11px] font-extrabold text-white max-w-[115px]">
                    {event.senderUsername}
                  </p>
                  <p className="truncate text-[10px] font-semibold text-white/80 max-w-[115px]">
                    sent {gift.name}
                    {event.recipientRole === 'cohost' ? ` → ${event.recipientName}` : ''}
                  </p>
                </div>

                <motion.span
                  key={`${bannerKey}-emoji-${event.comboCount}`}
                  initial={{ scale: 1.5, rotate: -14 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                  className="text-2xl leading-none drop-shadow-md"
                >
                  {gift.emoji}
                </motion.span>

                <motion.span
                  key={`${bannerKey}-x-${event.comboCount}`}
                  initial={{ scale: 1.7 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 16 }}
                  className={`font-display text-base font-black italic tracking-tight drop-shadow ${
                    isCosmic
                      ? 'text-fuchsia-200'
                      : isCulture
                      ? 'text-emerald-200'
                      : isGold
                      ? 'text-amber-300'
                      : 'text-[#FDE047]'
                  }`}
                >
                  x{event.comboCount}
                </motion.span>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Full-Screen Culture / Luxury / Legend Gift Takeover Animation */}
      <AnimatePresence>
        {takeover && takeoverGift && (
          <motion.div
            key={takeover.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center overflow-hidden"
          >
            {/* Radial Spotlight Flash */}
            <motion.div
              initial={{ scale: 0.3, opacity: 0 }}
              animate={{ scale: 1.7, opacity: takeoverGift.tier === 'legend' ? 0.85 : 0.5 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
              style={{
                background: `radial-gradient(circle, ${takeoverGift.glowColor} 0%, transparent 65%)`,
              }}
              className="absolute h-[480px] w-[480px] rounded-full"
            />

            {/* Rotating Halo Ring for Legend Takeovers */}
            {takeoverGift.tier === 'legend' && (
              <motion.div
                initial={{ scale: 0.4, opacity: 0, rotate: 0 }}
                animate={{ scale: 1.15, opacity: 0.55, rotate: 180 }}
                exit={{ opacity: 0, scale: 1.5 }}
                transition={{ duration: 2.8, ease: 'linear' }}
                style={{
                  background:
                    'conic-gradient(from 0deg, transparent, rgba(250,204,21,0.55), transparent, rgba(236,72,153,0.55), transparent)',
                }}
                className="absolute h-[360px] w-[360px] rounded-full blur-2xl"
              />
            )}

            {/* Exploding Particle Shower */}
            <div className="absolute inset-0 overflow-hidden">
              {Array.from({
                length: takeoverGift.tier === 'legend' ? 28 : 16,
              }).map((_, i, arr) => {
                const angle = (i / arr.length) * Math.PI * 2;
                const dist = 120 + (i % 4) * 48;
                const tx = Math.cos(angle) * dist;
                const ty = Math.sin(angle) * dist;
                const em = takeoverGift.particleEmojis[i % takeoverGift.particleEmojis.length];
                return (
                  <motion.span
                    key={i}
                    initial={{ x: 0, y: 0, scale: 0.2, opacity: 1 }}
                    animate={{
                      x: tx,
                      y: ty,
                      scale: takeoverGift.tier === 'legend' ? 1.45 : 1.12,
                      opacity: 0,
                    }}
                    transition={{
                      duration: takeoverGift.tier === 'legend' ? 1.9 : 1.55,
                      delay: (i % 5) * 0.05,
                      ease: 'easeOut',
                    }}
                    className="absolute left-1/2 top-1/2 -ml-3 -mt-3 text-2xl drop-shadow-lg"
                  >
                    {em}
                  </motion.span>
                );
              })}
            </div>

            {/* Center Gift Emblem */}
            <motion.div
              initial={{ scale: 0.25, y: 40, rotate: -18 }}
              animate={{ scale: [0.25, 1.25, 1.0], y: [40, -10, 0], rotate: [-18, 6, 0] }}
              exit={{ scale: 0.6, opacity: 0, y: -30 }}
              transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
              className="relative flex flex-col items-center gap-3 text-center px-6"
            >
              <motion.span
                animate={
                  takeoverGift.tier === 'legend'
                    ? { scale: [1, 1.1, 1], rotate: [0, -5, 5, 0] }
                    : { y: [0, -8, 0] }
                }
                transition={{ repeat: Infinity, duration: 1.05, ease: 'easeInOut' }}
                className="text-[100px] leading-none drop-shadow-[0_12px_36px_rgba(0,0,0,0.68)]"
              >
                {takeoverGift.emoji}
              </motion.span>

              <div className="rounded-2xl border border-white/25 bg-black/78 px-5 py-2.5 backdrop-blur-md shadow-2xl">
                <p
                  className={`font-display text-lg font-black tracking-tight bg-gradient-to-r ${takeoverGift.accentGradient} bg-clip-text text-transparent`}
                >
                  {takeoverGift.name.toUpperCase()}
                  {takeover.event.comboCount > 1 ? ` ×${takeover.event.comboCount}` : ''}
                </p>
                <p className="mt-0.5 text-xs font-bold text-white/95">
                  @{takeover.event.senderUsername}{' '}
                  <span className="font-normal text-white/70">to</span>{' '}
                  {takeover.event.recipientName}
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Goal Reached Celebration Toast */}
      <AnimatePresence>
        {goalCelebrationTitle && (
          <motion.div
            initial={{ opacity: 0, y: -30, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.92 }}
            className="pointer-events-none absolute inset-x-4 top-[110px] z-40 flex justify-center"
          >
            <div className="rounded-2xl border border-amber-300/70 bg-gradient-to-r from-amber-500/95 via-pink-500/95 to-violet-600/95 px-5 py-2.5 text-center shadow-2xl">
              <p className="text-[11px] font-black uppercase tracking-wider text-amber-100">
                🎉 Live Goal Reached!
              </p>
              <p className="text-sm font-extrabold text-white">{goalCelebrationTitle}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
