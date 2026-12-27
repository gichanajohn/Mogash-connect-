import { LayoutGrid, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { LIVE_STAGE_LAYOUTS, type LiveStageLayout } from '../../lib/liveBroadcast';

interface LiveLayoutSheetProps {
  open: boolean;
  onClose: () => void;
  layout: LiveStageLayout;
  hasCoHost: boolean;
  onSelectLayout: (layout: LiveStageLayout) => void;
}

function LayoutDiagram({ id, active }: { id: LiveStageLayout; active: boolean }) {
  const hostCls = active ? 'bg-[#EC4899]/80' : 'bg-white/45';
  const guestCls = active ? 'bg-sky-400/80' : 'bg-white/25';

  if (id === 'solo') {
    return <div className={`h-12 w-8 rounded-md ${hostCls}`} />;
  }
  if (id === 'card-frame') {
    return (
      <div className="flex h-12 w-8 items-center justify-center rounded-md bg-white/10 p-1">
        <div className={`h-8 w-6 rounded ${hostCls}`} />
      </div>
    );
  }
  if (id === 'split-vertical') {
    return (
      <div className="flex h-12 w-8 flex-col gap-0.5 rounded-md overflow-hidden">
        <div className={`flex-1 ${hostCls}`} />
        <div className={`flex-1 ${guestCls}`} />
      </div>
    );
  }
  if (id === 'split-horizontal') {
    return (
      <div className="flex h-12 w-8 gap-0.5 rounded-md overflow-hidden">
        <div className={`flex-1 ${hostCls}`} />
        <div className={`flex-1 ${guestCls}`} />
      </div>
    );
  }
  if (id === 'dual-rounded') {
    return (
      <div className="flex h-12 w-8 items-center gap-0.5 rounded-md bg-white/10 p-0.5">
        <div className={`h-8 flex-1 rounded ${hostCls}`} />
        <div className={`h-8 flex-1 rounded ${guestCls}`} />
      </div>
    );
  }
  if (id === 'pip-corner') {
    return (
      <div className={`relative h-12 w-8 rounded-md ${hostCls}`}>
        <div className={`absolute right-0.5 top-0.5 h-4 w-3 rounded-[3px] ring-1 ring-black ${guestCls}`} />
      </div>
    );
  }
  if (id === 'pip-host-small') {
    return (
      <div className={`relative h-12 w-8 rounded-md ${guestCls}`}>
        <div className={`absolute right-0.5 top-0.5 h-4 w-3 rounded-[3px] ring-1 ring-black ${hostCls}`} />
      </div>
    );
  }
  if (id === 'guest-box-4') {
    return (
      <div className="grid h-12 w-8 grid-cols-2 grid-rows-2 gap-0.5 rounded-md overflow-hidden">
        <div className={hostCls} />
        <div className={guestCls} />
        <div className={guestCls} />
        <div className={guestCls} />
      </div>
    );
  }
  if (id === 'guest-box-8') {
    return (
      <div className="grid h-12 w-8 grid-cols-3 grid-rows-3 gap-0.5 rounded-md overflow-hidden">
        <div className={hostCls} />
        <div className={guestCls} />
        <div className={guestCls} />
        <div className={guestCls} />
        <div className={guestCls} />
        <div className={guestCls} />
        <div className={guestCls} />
        <div className={guestCls} />
        <div className={guestCls} />
      </div>
    );
  }
  // spotlight
  return (
    <div className="flex h-12 w-8 flex-col gap-0.5 rounded-md overflow-hidden">
      <div className={`h-[70%] ${hostCls}`} />
      <div className={`flex-1 ${guestCls}`} />
    </div>
  );
}

export function LiveLayoutSheet({
  open,
  onClose,
  layout,
  hasCoHost,
  onSelectLayout,
}: LiveLayoutSheetProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 md:p-6"
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] rounded-t-3xl md:rounded-3xl border-t md:border border-white/15 bg-[#12121B]/95 backdrop-blur-xl px-4 pt-3 pb-5 pb-safe md:pb-5 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center gap-2">
                <LayoutGrid size={16} className="text-[#EC4899]" />
                <div>
                  <h3 className="font-display text-sm font-extrabold leading-tight">
                    Stage Layouts &amp; Guest Boxes
                  </h3>
                  <p className="text-[10px] text-white/55">
                    {hasCoHost
                      ? 'Synced live across host & up to 8 guest boxes'
                      : 'Open Guest Box 8 or invite friends to fill stage boxes'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close layouts"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {LIVE_STAGE_LAYOUTS.map((opt) => {
                const active = layout === opt.id;
                const isCoHostOnly = Boolean(opt.needsCoHost && !hasCoHost);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onSelectLayout(opt.id);
                      if (!isCoHostOnly) onClose();
                    }}
                    className={`flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 text-center transition-all active:scale-95 cursor-pointer ${
                      active
                        ? 'border-[#EC4899] bg-[#EC4899]/18 shadow-[0_0_14px_rgba(236,72,153,0.28)]'
                        : isCoHostOnly
                        ? 'border-white/8 bg-white/[0.02] opacity-60 hover:opacity-90'
                        : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]'
                    }`}
                  >
                    <LayoutDiagram id={opt.id} active={active} />
                    <span className="text-[10px] font-bold text-white leading-tight">
                      {opt.label}
                    </span>
                    <span className="text-[8.5px] text-white/50 leading-tight line-clamp-1">
                      {isCoHostOnly ? 'Needs guest' : opt.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
