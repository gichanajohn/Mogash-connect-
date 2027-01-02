import { Loader2, Tag, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { useToast } from '../../hooks/useToast';
import { KENYA_COUNTIES } from '../../lib/kenyaCounties';
import {
  encodePriceCheckTags,
  MTAA_PRICE_CATEGORIES,
  MTAA_PRICE_ITEM_PRESETS,
  MTAA_PRICE_LISTING_CATEGORY,
  scanMtaaSafety,
  type MtaaPriceBoardCategoryId,
  type MtaaPriceItemPreset,
} from '../../lib/mtaaHub';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

interface MtaaPriceSheetProps {
  open: boolean;
  defaultCounty: string;
  initialPreset?: {
    itemName: string;
    category: MtaaPriceBoardCategoryId;
    unit: string;
  } | null;
  onClose: () => void;
  onCreated: () => void;
}

export function MtaaPriceSheet({
  open,
  defaultCounty,
  initialPreset = null,
  onClose,
  onCreated,
}: MtaaPriceSheetProps) {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [boardCategory, setBoardCategory] = useState<MtaaPriceBoardCategoryId>('groceries');
  const [itemName, setItemName] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [unit, setUnit] = useState('each');
  const [county, setCounty] = useState('Nairobi');
  const [spotName, setSpotName] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEscapeKey(open, () => {
    if (!submitting) onClose();
  });

  useEffect(() => {
    if (!open) return;
    setCounty(
      defaultCounty && defaultCounty !== 'ALL' && KENYA_COUNTIES.includes(defaultCounty)
        ? defaultCounty
        : profile?.county && KENYA_COUNTIES.includes(profile.county)
          ? profile.county
          : 'Nairobi'
    );
    setPriceInput('');
    setSpotName('');
    setNote('');
    if (initialPreset) {
      setBoardCategory(initialPreset.category);
      setItemName(initialPreset.itemName);
      setUnit(initialPreset.unit);
    } else {
      setBoardCategory('groceries');
      setItemName('');
      setUnit('each');
    }
  }, [defaultCounty, initialPreset, open, profile?.county]);

  const applyPreset = (preset: MtaaPriceItemPreset) => {
    setBoardCategory(preset.category);
    setItemName(preset.name);
    setUnit(preset.unit);
  };

  const categoryPresets = MTAA_PRICE_ITEM_PRESETS.filter((p) => p.category === boardCategory);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !isSupabaseConfigured || submitting) return;

    const cleanName = itemName.trim();
    const numericPrice = Math.max(0, Math.min(50_000_000, Math.round(Number(priceInput) || 0)));
    if (cleanName.length < 2) {
      showToast('Enter the item or service name.', 'error');
      return;
    }
    if (numericPrice <= 0) {
      showToast('Enter the price in KES.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const cleanSpot = spotName.trim().slice(0, 80);
      const cleanUnit = unit.trim().slice(0, 28) || 'each';
      const cleanNote = note.trim().slice(0, 260);
      const safety = await scanMtaaSafety({
        kind: 'listing',
        title: cleanName,
        description: cleanNote,
        priceKes: numericPrice,
        category: MTAA_PRICE_LISTING_CATEGORY,
        county,
      });

      const normalizedCounty = KENYA_COUNTIES.includes(county) ? county : 'Nairobi';
      const { error } = await supabase.from('mtaa_listings').insert({
        user_id: user.id,
        title: cleanName.slice(0, 90),
        description: cleanNote || `${cleanName} (${cleanUnit}) spotted at ${cleanSpot || normalizedCounty}.`,
        price_kes: numericPrice,
        negotiable: false,
        category: MTAA_PRICE_LISTING_CATEGORY,
        condition: 'new',
        county: normalizedCounty,
        estate: cleanSpot,
        image_url: null,
        image_alt: null,
        tags: encodePriceCheckTags(boardCategory, cleanUnit, cleanSpot),
        vibe: 'clean',
        contact_note: cleanUnit,
        status: safety.flagged ? 'pending_review' : 'active',
        ai_flag_reason: safety.flagged ? safety.reason : null,
      });
      if (error) throw error;

      showToast(
        safety.flagged
          ? 'Price update sent for quick review.'
          : `${cleanName} price shared with ${normalizedCounty}!`,
        safety.flagged ? 'info' : 'success'
      );
      onCreated();
      onClose();
    } catch {
      showToast('Could not save price report right now.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => !submitting && onClose()}
          role="dialog"
          aria-modal="true"
          aria-label="Report local price"
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/65 backdrop-blur-sm md:p-4"
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-[520px] flex-col rounded-t-3xl md:rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] shadow-2xl overflow-hidden"
          >
            <div className="shrink-0 border-b border-black/8 dark:border-white/8 px-4 pt-3 pb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600/12 text-emerald-600 dark:text-emerald-400">
                  <Tag size={18} />
                </span>
                <div>
                  <h2 className="font-display text-base font-bold text-[#0D0D14] dark:text-white">
                    Share a Local Price
                  </h2>
                  <p className="text-[11px] text-[#6C6C84] dark:text-[#8484A0]">
                    Help others check real KES prices around town
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                aria-label="Close price form"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#4A4A5E] dark:text-[#C0C0D4] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6C6C84] dark:text-[#8484A0]">
                    Category
                  </span>
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {MTAA_PRICE_CATEGORIES.map((cat) => {
                      const active = boardCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setBoardCategory(cat.id)}
                          className={`min-h-[36px] shrink-0 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                            active
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] text-[#4A4A5E] dark:text-[#C0C0D4]'
                          }`}
                        >
                          {cat.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {categoryPresets.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6C6C84] dark:text-[#8484A0]">
                      Quick Pick Item
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {categoryPresets.map((preset) => (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => applyPreset(preset)}
                          className={`min-h-[32px] rounded-lg border px-2.5 text-[11px] font-semibold cursor-pointer ${
                            itemName.trim().toLowerCase() === preset.name.toLowerCase()
                              ? 'border-[#EC4899] bg-[#EC4899]/10 text-[#0D0D14] dark:text-white'
                              : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#181826] text-[#4A4A5E] dark:text-[#C0C0D4]'
                          }`}
                        >
                          {preset.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                    Item or Service Name
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={90}
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="e.g. Maize Flour (Unga), Gas Refill 6kg, Haircut"
                    className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3.5 text-sm text-[#0D0D14] dark:text-white placeholder:text-[#6C6C84] focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                      Price (KES)
                    </span>
                    <input
                      type="number"
                      required
                      min={1}
                      max={50000000}
                      inputMode="numeric"
                      value={priceInput}
                      onChange={(e) => setPriceInput(e.target.value)}
                      placeholder="e.g. 165"
                      className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3.5 text-sm font-bold tabular-nums text-[#0D0D14] dark:text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                      Size / Unit
                    </span>
                    <input
                      type="text"
                      maxLength={28}
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      placeholder="e.g. 2kg, 1 litre, trip"
                      className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3.5 text-sm text-[#0D0D14] dark:text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                      County
                    </span>
                    <select
                      value={county}
                      onChange={(e) => setCounty(e.target.value)}
                      className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3 text-sm text-[#0D0D14] dark:text-white focus:border-emerald-500 focus:outline-none"
                    >
                      {KENYA_COUNTIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                      Shop / Market / Stage
                    </span>
                    <input
                      type="text"
                      maxLength={80}
                      value={spotName}
                      onChange={(e) => setSpotName(e.target.value)}
                      placeholder="e.g. Muthurwa, Naivas, Roysambu"
                      className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3.5 text-sm text-[#0D0D14] dark:text-white placeholder:text-[#6C6C84] focus:border-emerald-500 focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                    Quick Note (optional)
                  </span>
                  <input
                    type="text"
                    maxLength={200}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Promo price this week, cash or M-Pesa"
                    className="w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3.5 text-xs text-[#0D0D14] dark:text-white placeholder:text-[#6C6C84] focus:border-emerald-500 focus:outline-none"
                  />
                </label>
              </div>

              <div className="shrink-0 border-t border-black/8 dark:border-white/8 bg-white dark:bg-[#11111A] p-4 pb-safe">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 text-sm font-bold text-white shadow-md disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Posting price…</span>
                    </>
                  ) : (
                    <span>Post Price Update</span>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
