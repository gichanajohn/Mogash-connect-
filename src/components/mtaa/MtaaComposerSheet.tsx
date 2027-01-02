import {
  Camera,
  Loader2,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { useToast } from '../../hooks/useToast';
import { compressImageToAiBase64 } from '../../lib/aiEngine';
import { isImageFile } from '../../lib/imageUtils';
import { KENYA_COUNTIES } from '../../lib/kenyaCounties';
import { uploadMedia } from '../../lib/mediaUpload';
import {
  formatKes,
  MTAA_CONDITIONS,
  MTAA_EVENT_CATEGORIES,
  MTAA_LISTING_CATEGORIES,
  MTAA_POST_XP_REWARD,
  MTAA_QUICK_TEMPLATES,
  polishMtaaPost,
  scanMtaaSafety,
  type MtaaCondition,
  type MtaaEvent,
  type MtaaItemType,
  type MtaaListing,
  type MtaaQuickTemplate,
  type MtaaVibe,
} from '../../lib/mtaaHub';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

export type MtaaEditTarget =
  | { type: 'listing'; item: MtaaListing }
  | { type: 'event'; item: MtaaEvent }
  | null;

interface MtaaComposerSheetProps {
  open: boolean;
  initialKind: MtaaItemType;
  defaultCounty: string;
  editTarget?: MtaaEditTarget;
  weeklyPostsRewarded?: number;
  onClose: () => void;
  onCreated: (kind: MtaaItemType) => void;
}

function toDateTimeLocal(iso?: string): string {
  const dt = iso ? new Date(iso) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  if (Number.isNaN(dt.getTime())) {
    const fallback = new Date(Date.now() + 24 * 60 * 60 * 1000);
    fallback.setMinutes(0, 0, 0);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${fallback.getFullYear()}-${p(fallback.getMonth() + 1)}-${p(fallback.getDate())}T${p(fallback.getHours())}:00`;
  }
  if (!iso) dt.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function MtaaComposerSheet({
  open,
  initialKind,
  defaultCounty,
  editTarget = null,
  weeklyPostsRewarded = 0,
  onClose,
  onCreated,
}: MtaaComposerSheetProps) {
  const { user, profile } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isEditing = Boolean(editTarget);

  const [kind, setKind] = useState<MtaaItemType>(initialKind);
  const [vibe, setVibe] = useState<MtaaVibe>('sheng');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(
    initialKind === 'event' ? MTAA_EVENT_CATEGORIES[0].id : MTAA_LISTING_CATEGORIES[0].id
  );
  const [condition, setCondition] = useState<MtaaCondition>('new');
  const [priceInput, setPriceInput] = useState('');
  const [negotiable, setNegotiable] = useState(true);
  const [isFree, setIsFree] = useState(true);
  const [county, setCounty] = useState(defaultCounty || profile?.county || 'Nairobi');
  const [areaText, setAreaText] = useState('');
  const [startsAt, setStartsAt] = useState(() => toDateTimeLocal());
  const [contactNote, setContactNote] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [imageAlt, setImageAlt] = useState('');
  const [priceHint, setPriceHint] = useState<{ min: number | null; max: number | null } | null>(null);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);
  const [polishing, setPolishing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [aiWarning, setAiWarning] = useState('');

  useEscapeKey(open, () => {
    if (!submitting && !polishing) onClose();
  });

  useEffect(() => {
    if (!open) return;
    setAiWarning('');
    setPriceHint(null);
    setPhotoFile(null);

    if (editTarget) {
      setKind(editTarget.type);
      setVibe(editTarget.item.vibe);
      setTitle(editTarget.item.title);
      setDescription(editTarget.item.description);
      setCategory(editTarget.item.category);
      setCounty(
        KENYA_COUNTIES.includes(editTarget.item.county) ? editTarget.item.county : 'Nairobi'
      );
      setTags(editTarget.item.tags ?? []);
      setImageAlt(editTarget.item.image_alt ?? '');
      setExistingImageUrl(editTarget.item.image_url);
      setPhotoPreview(editTarget.item.image_url);

      if (editTarget.type === 'listing') {
        setCondition(editTarget.item.condition);
        setPriceInput(editTarget.item.price_kes > 0 ? String(editTarget.item.price_kes) : '');
        setNegotiable(editTarget.item.negotiable);
        setAreaText(editTarget.item.estate);
        setContactNote(editTarget.item.contact_note);
      } else {
        setStartsAt(toDateTimeLocal(editTarget.item.starts_at));
        setIsFree(editTarget.item.is_free);
        setPriceInput(editTarget.item.entry_fee_kes > 0 ? String(editTarget.item.entry_fee_kes) : '');
        setAreaText(editTarget.item.venue);
      }
      return;
    }

    setKind(initialKind);
    setCategory(
      initialKind === 'event' ? MTAA_EVENT_CATEGORIES[0].id : MTAA_LISTING_CATEGORIES[0].id
    );
    setCounty(
      defaultCounty && defaultCounty !== 'ALL'
        ? defaultCounty
        : profile?.county && KENYA_COUNTIES.includes(profile.county)
          ? profile.county
          : 'Nairobi'
    );
    setTitle('');
    setDescription('');
    setPriceInput('');
    setAreaText('');
    setContactNote('');
    setTags([]);
    setImageAlt('');
    setExistingImageUrl(null);
    setPhotoPreview(null);
    setStartsAt(toDateTimeLocal());
  }, [defaultCounty, editTarget, initialKind, open, profile?.county]);

  useEffect(() => {
    return () => {
      if (photoPreview && photoPreview.startsWith('blob:')) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  const categories = kind === 'event' ? MTAA_EVENT_CATEGORIES : MTAA_LISTING_CATEGORIES;
  const templates = MTAA_QUICK_TEMPLATES.filter((t) => t.kind === kind);

  const switchKind = (next: MtaaItemType) => {
    if (isEditing) return;
    setKind(next);
    setCategory(next === 'event' ? MTAA_EVENT_CATEGORIES[0].id : MTAA_LISTING_CATEGORIES[0].id);
    setPriceHint(null);
  };

  const applyTemplate = (tpl: MtaaQuickTemplate) => {
    setCategory(tpl.category);
    setTitle(tpl.title);
    setDescription(tpl.description);
    if (tpl.kind === 'listing') {
      if (tpl.priceKes) setPriceInput(String(tpl.priceKes));
      if (tpl.condition) setCondition(tpl.condition);
    } else if (typeof tpl.isFree === 'boolean') {
      setIsFree(tpl.isFree);
    }
    showToast(`Template "${tpl.label}" loaded — customize & post!`, 'info');
  };

  const handlePhotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isImageFile(file)) {
      showToast('Please select a photo (JPG, PNG, or WebP).', 'error');
      return;
    }
    if (photoPreview && photoPreview.startsWith('blob:')) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
    e.target.value = '';
  };

  const handleAiPolish = async () => {
    if (polishing) return;
    if (!title.trim() && !description.trim() && !photoPreview) {
      showToast('Add a quick title, note, or photo first.', 'info');
      return;
    }

    setPolishing(true);
    setAiWarning('');
    try {
      let imageBase64: string | undefined;
      let mimeType: string | undefined;
      if (photoPreview) {
        try {
          const compressed = await compressImageToAiBase64(photoPreview, 512, 0.72);
          imageBase64 = compressed.imageBase64;
          mimeType = compressed.mimeType;
        } catch {
          // continue with text-only polish
        }
      }

      const result = await polishMtaaPost({
        kind,
        title: title.trim(),
        description: description.trim(),
        category,
        county,
        vibe,
        imageBase64,
        mimeType,
      });

      if (result.title) setTitle(result.title);
      if (result.description) setDescription(result.description);
      if (result.tags.length > 0) setTags(result.tags);
      if (result.altText) setImageAlt(result.altText);
      if (result.suggestedPriceMin || result.suggestedPriceMax) {
        setPriceHint({ min: result.suggestedPriceMin, max: result.suggestedPriceMax });
      }
      if (result.safetyFlag.flagged) {
        setAiWarning(result.safetyFlag.reason);
      }
      showToast(
        vibe === 'sheng' ? 'Polished with Sheng flair ✨' : 'Listing polished cleanly ✨',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not polish right now.', 'error');
    } finally {
      setPolishing(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !isSupabaseConfigured || submitting) return;

    const cleanTitle = title.trim();
    const cleanDesc = description.trim();
    if (cleanTitle.length < 3) {
      showToast('Add a clear title (at least 3 characters).', 'error');
      return;
    }

    const numericPrice = Math.max(0, Math.min(50_000_000, Math.round(Number(priceInput) || 0)));
    if (kind === 'event' && (!startsAt || Number.isNaN(new Date(startsAt).getTime()))) {
      showToast('Choose a valid date and time for your event.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const safety = await scanMtaaSafety({
        kind,
        title: cleanTitle,
        description: cleanDesc,
        priceKes: kind === 'event' && isFree ? 0 : numericPrice,
        category,
        county,
      });

      let finalImageUrl: string | null = existingImageUrl;
      if (photoFile) {
        try {
          finalImageUrl = await uploadMedia(photoFile, 'post_media');
        } catch {
          showToast('Photo upload failed — saving without new photo.', 'info');
        }
      }

      const safeStatus = safety.flagged ? 'pending_review' : 'active';
      const normalizedCounty = KENYA_COUNTIES.includes(county) ? county : 'Nairobi';

      if (editTarget) {
        if (editTarget.type === 'listing') {
          const { error } = await supabase
            .from('mtaa_listings')
            .update({
              title: cleanTitle.slice(0, 90),
              description: cleanDesc.slice(0, 1000),
              price_kes: numericPrice,
              negotiable,
              category,
              condition,
              county: normalizedCounty,
              estate: areaText.trim().slice(0, 80),
              image_url: finalImageUrl,
              image_alt: imageAlt.trim().slice(0, 180) || null,
              tags: tags.slice(0, 5),
              vibe,
              contact_note: contactNote.trim().slice(0, 140),
              ...(safety.flagged
                ? { status: 'pending_review', ai_flag_reason: safety.reason }
                : {}),
            })
            .eq('id', editTarget.item.id)
            .eq('user_id', user.id);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('mtaa_events')
            .update({
              title: cleanTitle.slice(0, 90),
              description: cleanDesc.slice(0, 1000),
              category,
              county: normalizedCounty,
              venue: areaText.trim().slice(0, 120),
              starts_at: new Date(startsAt).toISOString(),
              entry_fee_kes: isFree ? 0 : Math.min(500_000, numericPrice),
              is_free: isFree || numericPrice === 0,
              image_url: finalImageUrl,
              image_alt: imageAlt.trim().slice(0, 180) || null,
              tags: tags.slice(0, 5),
              vibe,
              ...(safety.flagged
                ? { status: 'pending_review', ai_flag_reason: safety.reason }
                : {}),
            })
            .eq('id', editTarget.item.id)
            .eq('user_id', user.id);
          if (error) throw error;
        }

        showToast(
          safety.flagged
            ? 'Changes saved and sent for quick safety review.'
            : 'Changes saved!',
          safety.flagged ? 'info' : 'success'
        );
        onCreated(editTarget.type);
        onClose();
        return;
      }

      if (kind === 'listing') {
        const { error } = await supabase.from('mtaa_listings').insert({
          user_id: user.id,
          title: cleanTitle.slice(0, 90),
          description: cleanDesc.slice(0, 1000),
          price_kes: numericPrice,
          negotiable,
          category,
          condition,
          county: normalizedCounty,
          estate: areaText.trim().slice(0, 80),
          image_url: finalImageUrl,
          image_alt: imageAlt.trim().slice(0, 180) || null,
          tags: tags.slice(0, 5),
          vibe,
          contact_note: contactNote.trim().slice(0, 140),
          status: safeStatus,
          ai_flag_reason: safety.flagged ? safety.reason : null,
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.from('mtaa_events').insert({
          user_id: user.id,
          title: cleanTitle.slice(0, 90),
          description: cleanDesc.slice(0, 1000),
          category,
          county: normalizedCounty,
          venue: areaText.trim().slice(0, 120),
          starts_at: new Date(startsAt).toISOString(),
          entry_fee_kes: isFree ? 0 : Math.min(500_000, numericPrice),
          is_free: isFree || numericPrice === 0,
          image_url: finalImageUrl,
          image_alt: imageAlt.trim().slice(0, 180) || null,
          tags: tags.slice(0, 5),
          vibe,
          status: safeStatus,
          ai_flag_reason: safety.flagged ? safety.reason : null,
        });
        if (error) throw error;
      }

      let xpGained = 0;
      if (!safety.flagged) {
        try {
          const { data: xpRes } = await supabase.rpc('claim_mtaa_post_xp');
          xpGained = Number((xpRes as { xp_awarded?: unknown } | null)?.xp_awarded ?? 0) || 0;
          window.dispatchEvent(new CustomEvent('tc:xp-refresh'));
        } catch {
          // non-blocking
        }
      }

      if (safety.flagged) {
        showToast('Sent for quick Admin safety review before going live.', 'info');
      } else if (xpGained > 0) {
        showToast(
          `${kind === 'event' ? 'Event live!' : 'Listing live in Soko!'} +${xpGained} XP 🔥`,
          'success'
        );
      } else {
        showToast(
          kind === 'event' ? 'Event published in Mtaa Hub!' : 'Listing published in Soko!',
          'success'
        );
      }

      onCreated(kind);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('relation') || msg.toLowerCase().includes('does not exist')) {
        showToast('Run the Mtaa Hub SQL migration in Supabase to save live posts.', 'error');
      } else {
        showToast('Could not save right now. Please try again.', 'error');
      }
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
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={isEditing ? 'Edit post' : kind === 'event' ? 'Create event' : 'Post item in Soko'}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/65 backdrop-blur-sm md:p-4"
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-[92dvh] max-h-[840px] w-full max-w-[560px] flex-col rounded-t-3xl md:rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#11111A] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="shrink-0 border-b border-black/8 dark:border-white/8 px-4 pt-2.5 md:pt-4 pb-3">
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-black/15 dark:bg-white/20 md:hidden" />
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0D0D14] dark:text-[#F6F6FB]">
                    {isEditing
                      ? kind === 'event'
                        ? 'Edit Event'
                        : 'Edit Listing'
                      : kind === 'event'
                        ? 'Host Local Event'
                        : 'Post to Soko'}
                  </h2>
                  <p className="text-xs text-[#6C6C84] dark:text-[#8484A0]">
                    {isEditing
                      ? 'Changes are checked automatically for community safety.'
                      : `+${MTAA_POST_XP_REWARD} XP per post · ${Math.min(3, weeklyPostsRewarded)}/3 rewarded this week`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close composer"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-[#4A4A5E] dark:text-[#C0C0D4] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              {!isEditing && (
                <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-[#F4F4F9] dark:bg-[#181826] p-1">
                  {(['listing', 'event'] as const).map((t) => {
                    const active = kind === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => switchKind(t)}
                        className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-[#11111A] text-[#0D0D14] dark:text-white shadow-sm'
                            : 'text-[#6C6C84] dark:text-[#8484A0]'
                        }`}
                      >
                        {t === 'listing' ? 'Sell / Service' : 'Event / Meetup'}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Form Body */}
            <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
                {/* Quick Start Templates (create mode only) */}
                {!isEditing && templates.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6C6C84] dark:text-[#8484A0]">
                      Quick Start
                    </span>
                    <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                      {templates.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => applyTemplate(tpl)}
                          className="min-h-[36px] shrink-0 rounded-lg border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3 text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4] hover:border-[#EC4899]/50 cursor-pointer"
                        >
                          {tpl.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Photo Upload + Vibe Switch */}
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="relative flex h-24 w-28 shrink-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl border border-dashed border-black/15 dark:border-white/20 bg-[#F4F4F9] dark:bg-[#181826] text-[#6C6C84] dark:text-[#8484A0] hover:border-[#EC4899]/50 cursor-pointer"
                  >
                    {photoPreview ? (
                      <img src={photoPreview} alt="Upload preview" className="h-full w-full object-cover" />
                    ) : (
                      <>
                        <Camera size={20} />
                        <span className="text-[11px] font-semibold">Add photo</span>
                      </>
                    )}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />

                  <div className="flex-1 space-y-2">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-[#6C6C84] dark:text-[#8484A0]">
                      Copy Vibe
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        { id: 'clean', label: 'Clean English' },
                        { id: 'sheng', label: 'Sheng Blend' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setVibe(opt.id)}
                          className={`min-h-[40px] rounded-xl border px-2 text-xs font-semibold transition-colors cursor-pointer ${
                            vibe === opt.id
                              ? 'border-[#EC4899] bg-[#EC4899]/10 text-[#0D0D14] dark:text-white'
                              : 'border-black/10 dark:border-white/10 text-[#6C6C84] dark:text-[#8484A0]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={polishing}
                      onClick={() => void handleAiPolish()}
                      className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#7C3AED]/30 bg-[#7C3AED]/8 px-3 text-xs font-bold text-[#7C3AED] dark:text-violet-300 hover:bg-[#7C3AED]/14 disabled:opacity-60 cursor-pointer"
                    >
                      {polishing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                      <span>{polishing ? 'Polishing…' : 'Polish with AI'}</span>
                    </button>
                  </div>
                </div>

                {aiWarning && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                    <ShieldAlert size={16} className="mt-0.5 shrink-0" />
                    <span>{aiWarning} — submitting will hold this post for Admin review.</span>
                  </div>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                    Title
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={90}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={
                      kind === 'event'
                        ? 'e.g. Westlands Acoustic Sunset Hangout'
                        : 'e.g. Fresh Air Force 1 Size 42'
                    }
                    className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3.5 text-sm text-[#0D0D14] dark:text-white placeholder:text-[#6C6C84] focus:border-[#EC4899] focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                    Details
                  </span>
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={
                      kind === 'event'
                        ? 'Share the vibe, line-up, dress code, or what to expect…'
                        : 'Condition, sizing, delivery or pickup spots…'
                    }
                    className="w-full rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] p-3 text-sm text-[#0D0D14] dark:text-white placeholder:text-[#6C6C84] focus:border-[#EC4899] focus:outline-none resize-none"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                      Category
                    </span>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3 text-sm text-[#0D0D14] dark:text-white focus:border-[#EC4899] focus:outline-none"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                      County
                    </span>
                    <select
                      value={county}
                      onChange={(e) => setCounty(e.target.value)}
                      className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3 text-sm text-[#0D0D14] dark:text-white focus:border-[#EC4899] focus:outline-none"
                    >
                      {KENYA_COUNTIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {kind === 'listing' ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                          Price (KES)
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={50000000}
                          inputMode="numeric"
                          value={priceInput}
                          onChange={(e) => setPriceInput(e.target.value)}
                          placeholder="e.g. 2500"
                          className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3.5 text-sm tabular-nums text-[#0D0D14] dark:text-white focus:border-[#EC4899] focus:outline-none"
                        />
                        {priceHint?.min && priceHint?.max && (
                          <button
                            type="button"
                            onClick={() =>
                              setPriceInput(
                                String(Math.round((priceHint.min! + priceHint.max!) / 2))
                              )
                            }
                            className="block text-left text-[11px] font-semibold text-[#7C3AED] dark:text-violet-300 tabular-nums hover:underline cursor-pointer"
                          >
                            Suggested: {formatKes(priceHint.min)} – {formatKes(priceHint.max)} (tap to apply)
                          </button>
                        )}
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {[500, 1000, 2500, 5000, 10000].map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setPriceInput(String(amt))}
                              className={`rounded-lg border px-2 py-0.5 text-[10.5px] font-semibold tabular-nums cursor-pointer ${
                                Number(priceInput) === amt
                                  ? 'border-[#EC4899] bg-[#EC4899]/10 text-[#EC4899]'
                                  : 'border-black/10 dark:border-white/12 text-[#6C6C84] dark:text-[#9898B0] hover:border-[#EC4899]/40'
                              }`}
                            >
                              {amt >= 1000 ? `${amt / 1000}K` : amt}
                            </button>
                          ))}
                        </div>
                      </label>

                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                          Condition
                        </span>
                        <select
                          value={condition}
                          onChange={(e) => setCondition(e.target.value as MtaaCondition)}
                          className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3 text-sm text-[#0D0D14] dark:text-white focus:border-[#EC4899] focus:outline-none"
                        >
                          {MTAA_CONDITIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="flex items-center justify-between rounded-xl bg-[#F4F4F9] dark:bg-[#181826] px-3.5 py-2.5">
                      <span className="text-xs font-semibold text-[#0D0D14] dark:text-white">
                        Price negotiable
                      </span>
                      <input
                        type="checkbox"
                        checked={negotiable}
                        onChange={(e) => setNegotiable(e.target.checked)}
                        className="h-5 w-5 accent-[#EC4899] cursor-pointer"
                      />
                    </div>
                  </>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                        Date & Time (EAT)
                      </span>
                      <input
                        type="datetime-local"
                        required
                        value={startsAt}
                        onChange={(e) => setStartsAt(e.target.value)}
                        className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3 text-sm text-[#0D0D14] dark:text-white focus:border-[#EC4899] focus:outline-none"
                      />
                    </label>

                    <div className="space-y-1">
                      <span className="block text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                        Entry
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIsFree((prev) => !prev)}
                          className={`min-h-[46px] rounded-xl border px-3 text-xs font-bold whitespace-nowrap cursor-pointer ${
                            isFree
                              ? 'border-emerald-600/40 bg-emerald-600/12 text-emerald-700 dark:text-emerald-300'
                              : 'border-black/10 dark:border-white/12 text-[#6C6C84]'
                          }`}
                        >
                          {isFree ? 'Free' : 'Paid'}
                        </button>
                        {!isFree && (
                          <input
                            type="number"
                            min={50}
                            max={500000}
                            inputMode="numeric"
                            value={priceInput}
                            onChange={(e) => setPriceInput(e.target.value)}
                            placeholder="KES"
                            className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3 text-sm tabular-nums text-[#0D0D14] dark:text-white focus:border-[#EC4899] focus:outline-none"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                    {kind === 'event' ? 'Venue / Spot' : 'Estate / Pickup Area'}
                  </span>
                  <input
                    type="text"
                    maxLength={kind === 'event' ? 120 : 80}
                    value={areaText}
                    onChange={(e) => setAreaText(e.target.value)}
                    placeholder={
                      kind === 'event' ? 'e.g. Kilimani Rooftop Terrace' : 'e.g. Roysambu, CBD, or Nyali'
                    }
                    className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3.5 text-sm text-[#0D0D14] dark:text-white placeholder:text-[#6C6C84] focus:border-[#EC4899] focus:outline-none"
                  />
                </label>

                {kind === 'listing' && (
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#4A4A5E] dark:text-[#C0C0D4]">
                      Private handoff note (optional, visible inside item view)
                    </span>
                    <input
                      type="text"
                      maxLength={140}
                      value={contactNote}
                      onChange={(e) => setContactNote(e.target.value)}
                      placeholder="e.g. M-Pesa on meetup · Same-day bodaboda available"
                      className="w-full min-h-[46px] rounded-xl border border-black/10 dark:border-white/12 bg-[#F4F4F9] dark:bg-[#181826] px-3.5 text-sm text-[#0D0D14] dark:text-white placeholder:text-[#6C6C84] focus:border-[#EC4899] focus:outline-none"
                    />
                  </label>
                )}

                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-2 text-xs text-[#6C6C84] dark:text-[#8484A0]">
                    {tags.map((t) => (
                      <span key={t}>#{t}</span>
                    ))}
                  </div>
                )}
              </div>

              <div className="shrink-0 border-t border-black/8 dark:border-white/8 bg-white dark:bg-[#11111A] p-4 pb-safe">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-brand-gradient px-5 text-sm font-bold text-white shadow-brand-glow disabled:opacity-60 hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Checking & saving…</span>
                    </>
                  ) : (
                    <span>
                      {isEditing
                        ? 'Save Changes'
                        : kind === 'event'
                          ? 'Publish Event'
                          : 'Publish Listing'}
                    </span>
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
