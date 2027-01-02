import {
  Check,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import {
  fetchMtaaHubFlag,
  formatKes,
  getCachedMtaaHubFlag,
  MTAA_STARTER_SHOWCASE,
  setMtaaHubFlag,
  type MtaaEvent,
  type MtaaItemType,
  type MtaaListing,
  type MtaaReport,
} from '../../lib/mtaaHub';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

export function AdminMtaaHub() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [hubEnabled, setHubEnabled] = useState<boolean>(() => getCachedMtaaHubFlag());
  const [savingSwitch, setSavingSwitch] = useState(false);

  const [listings, setListings] = useState<MtaaListing[]>([]);
  const [events, setEvents] = useState<MtaaEvent[]>([]);
  const [reports, setReports] = useState<MtaaReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [missingTable, setMissingTable] = useState(false);
  const [search, setSearch] = useState('');

  const loadModeration = useCallback(async () => {
    setLoading(true);
    setMissingTable(false);
    try {
      const flag = await fetchMtaaHubFlag();
      setHubEnabled(flag);

      if (!isSupabaseConfigured) {
        setLoading(false);
        return;
      }

      const [lRes, eRes, rRes] = await Promise.all([
        supabase
          .from('mtaa_listings')
          .select('*')
          .in('status', ['pending_review', 'active'])
          .order('status', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(80),
        supabase
          .from('mtaa_events')
          .select('*')
          .in('status', ['pending_review', 'active'])
          .order('status', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(80),
        supabase
          .from('mtaa_reports')
          .select('*')
          .eq('status', 'open')
          .order('created_at', { ascending: false })
          .limit(50),
      ]);

      if (lRes.error?.code === '42P01' || eRes.error?.code === '42P01') {
        setMissingTable(true);
        return;
      }

      setListings((lRes.data ?? []) as MtaaListing[]);
      setEvents((eRes.data ?? []) as MtaaEvent[]);
      setReports((rRes.data ?? []) as MtaaReport[]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadModeration();
  }, [loadModeration]);

  const handleToggleHub = async () => {
    if (savingSwitch) return;
    setSavingSwitch(true);
    const next = !hubEnabled;
    const res = await setMtaaHubFlag(next);
    setSavingSwitch(false);
    if (!res.ok) {
      showToast(res.error || 'Could not update Mtaa Hub switch.', 'error');
      return;
    }
    setHubEnabled(next);
    showToast(
      next ? 'Mtaa Hub is now LIVE for all members.' : 'Mtaa Hub paused for members.',
      next ? 'success' : 'info'
    );
  };

  const handleModerate = async (
    itemType: MtaaItemType,
    itemId: string,
    action: 'approve' | 'hold' | 'remove' | 'feature' | 'unfeature'
  ) => {
    if (!isSupabaseConfigured || busyId) return;
    setBusyId(`${itemType}:${itemId}:${action}`);
    try {
      const { error } = await supabase.rpc('admin_moderate_mtaa_item', {
        p_item_type: itemType,
        p_item_id: itemId,
        p_action: action,
        p_note: null,
      });
      if (error) throw error;
      showToast(`Action saved: ${action}`, 'success');
      await loadModeration();
    } catch {
      showToast('Could not complete moderation action.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedShowcase = async () => {
    if (!user || !isSupabaseConfigured || seeding) return;
    const hasShowcase =
      listings.some((l) => l.is_showcase) || events.some((e) => e.is_showcase);
    if (hasShowcase) {
      showToast('Showcase items are already live in Mtaa Hub.', 'info');
      return;
    }

    setSeeding(true);
    try {
      const listingRows = MTAA_STARTER_SHOWCASE.listings.map((item) => ({
        user_id: user.id,
        title: item.title,
        description: item.description,
        price_kes: item.price_kes,
        negotiable: item.negotiable,
        category: item.category,
        condition: item.condition,
        county: item.county,
        estate: item.estate,
        image_url: item.image_url,
        image_alt: item.image_alt,
        tags: [...item.tags],
        vibe: item.vibe,
        contact_note: item.contact_note,
        status: 'active',
        is_featured: true,
        featured_until: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        is_showcase: true,
      }));

      const eventRows = MTAA_STARTER_SHOWCASE.events.map((ev) => ({
        user_id: user.id,
        title: ev.title,
        description: ev.description,
        category: ev.category,
        county: ev.county,
        venue: ev.venue,
        starts_at: new Date(Date.now() + ev.offsetHours * 3_600_000).toISOString(),
        entry_fee_kes: ev.entry_fee_kes,
        is_free: ev.is_free,
        image_url: ev.image_url,
        image_alt: ev.image_alt,
        tags: [...ev.tags],
        vibe: ev.vibe,
        status: 'active',
        is_featured: true,
        featured_until: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        is_showcase: true,
      }));

      const [lIns, eIns] = await Promise.all([
        supabase.from('mtaa_listings').insert(listingRows),
        supabase.from('mtaa_events').insert(eventRows),
      ]);
      if (lIns.error) throw lIns.error;
      if (eIns.error) throw eIns.error;
      showToast('Added 3 showcase listings & 2 events across Kenya!', 'success');
      await loadModeration();
    } catch {
      showToast('Could not add showcase items right now.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const q = search.trim().toLowerCase();
  const flaggedListings = useMemo(
    () =>
      listings
        .filter((l) => l.status === 'pending_review')
        .filter((l) => !q || l.title.toLowerCase().includes(q) || l.county.toLowerCase().includes(q)),
    [listings, q]
  );
  const flaggedEvents = useMemo(
    () =>
      events
        .filter((e) => e.status === 'pending_review')
        .filter((e) => !q || e.title.toLowerCase().includes(q) || e.county.toLowerCase().includes(q)),
    [events, q]
  );
  const activeListings = useMemo(
    () =>
      listings
        .filter((l) => l.status === 'active')
        .filter((l) => !q || l.title.toLowerCase().includes(q) || l.county.toLowerCase().includes(q)),
    [listings, q]
  );
  const activeEvents = useMemo(
    () =>
      events
        .filter((e) => e.status === 'active')
        .filter((e) => !q || e.title.toLowerCase().includes(q) || e.county.toLowerCase().includes(q)),
    [events, q]
  );

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Global ON/OFF Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] p-4">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              hubEnabled
                ? 'bg-emerald-600/12 text-emerald-600 dark:text-emerald-400'
                : 'bg-rose-600/12 text-rose-600 dark:text-rose-400'
            }`}
          >
            <Store size={18} />
          </span>
          <div>
            <p className="text-sm font-bold text-[#0D0D14] dark:text-white">
              Mtaa Hub (Soko & Events) · {hubEnabled ? 'Active' : 'Paused'}
            </p>
            <p className="text-xs text-[#6C6C84] dark:text-[#8484A0]">
              Pause or reopen the local Kenyan marketplace and events hub anytime.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={seeding || missingTable}
            onClick={() => void handleSeedShowcase()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#7C3AED]/35 bg-[#7C3AED]/10 px-3.5 text-xs font-bold text-[#7C3AED] dark:text-violet-300 cursor-pointer disabled:opacity-50"
          >
            {seeding ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            <span>Add Showcase</span>
          </button>
          <button
            type="button"
            disabled={savingSwitch}
            onClick={() => void handleToggleHub()}
            className={`min-h-[42px] rounded-xl border px-4 text-xs font-bold cursor-pointer ${
              hubEnabled
                ? 'border-emerald-600/35 bg-emerald-600/12 text-emerald-700 dark:text-emerald-300'
                : 'border-rose-600/35 bg-rose-600/12 text-rose-700 dark:text-rose-300'
            }`}
          >
            {savingSwitch ? <Loader2 size={14} className="animate-spin" /> : hubEnabled ? 'Pause Hub' : 'Reopen Hub'}
          </button>
        </div>
      </div>

      {/* Overview Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatTile label="Active Listings" value={listings.filter((l) => l.status === 'active').length} />
        <StatTile label="Active Events" value={events.filter((e) => e.status === 'active').length} />
        <StatTile label="AI Flagged" value={listings.filter((l) => l.status === 'pending_review').length + events.filter((e) => e.status === 'pending_review').length} accent="amber" />
        <StatTile label="Open Reports" value={reports.length} accent="rose" />
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-1 min-w-[200px] max-w-sm items-center rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-3 focus-within:border-[#EC4899]">
          <Search size={15} className="shrink-0 text-[#6C6C84]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by title or county…"
            aria-label="Filter Mtaa Hub items"
            className="w-full min-h-[40px] bg-transparent px-2 text-xs focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear filter"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#6C6C84] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => void loadModeration()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/12 px-3 text-xs font-semibold cursor-pointer"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {missingTable ? (
        <div className="rounded-2xl border border-[#7C3AED]/30 bg-[#7C3AED]/8 p-4 text-xs text-[#4A4A5E] dark:text-[#C0C0D4]">
          Run the <strong>20261229_mtaa_hub.sql</strong> migration in Supabase to activate Mtaa Hub moderation.
        </div>
      ) : (
        <>
          <section className="space-y-2.5">
            <h2 className="font-display text-sm font-bold text-[#0D0D14] dark:text-white">
              AI Flag & Review Queue ({flaggedListings.length + flaggedEvents.length})
            </h2>
            {flaggedListings.length === 0 && flaggedEvents.length === 0 ? (
              <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-5 text-center text-xs text-[#6C6C84] dark:text-[#8484A0]">
                All clear — no AI-flagged listings or events waiting for review.
              </div>
            ) : (
              <div className="space-y-2.5">
                {flaggedListings.map((item) => (
                  <QueueRow
                    key={`fl-${item.id}`}
                    kind="listing"
                    title={item.title}
                    meta={`${item.county} · ${formatKes(item.price_kes)}`}
                    flagReason={item.ai_flag_reason}
                    busy={Boolean(busyId)}
                    onApprove={() => void handleModerate('listing', item.id, 'approve')}
                    onRemove={() => void handleModerate('listing', item.id, 'remove')}
                  />
                ))}
                {flaggedEvents.map((ev) => (
                  <QueueRow
                    key={`fe-${ev.id}`}
                    kind="event"
                    title={ev.title}
                    meta={`${ev.county} · ${ev.venue || 'Venue TBA'}`}
                    flagReason={ev.ai_flag_reason}
                    busy={Boolean(busyId)}
                    onApprove={() => void handleModerate('event', ev.id, 'approve')}
                    onRemove={() => void handleModerate('event', ev.id, 'remove')}
                  />
                ))}
              </div>
            )}
          </section>

          {reports.length > 0 && (
            <section className="space-y-2.5 pt-2">
              <h3 className="font-display text-sm font-bold text-[#0D0D14] dark:text-white">
                Member Reports ({reports.length})
              </h3>
              {reports.map((rep) => (
                <div
                  key={rep.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-500/25 bg-white dark:bg-[#15151F] p-3.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                      {rep.item_type.toUpperCase()} · {rep.reason}
                    </p>
                    {rep.details && (
                      <p className="text-xs text-[#6C6C84] dark:text-[#8484A0]">{rep.details}</p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyId)}
                      onClick={() => void handleModerate(rep.item_type, rep.item_id, 'approve')}
                      className="min-h-[38px] rounded-lg border border-black/10 dark:border-white/12 px-3 text-xs font-semibold cursor-pointer"
                    >
                      Keep
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyId)}
                      onClick={() => void handleModerate(rep.item_type, rep.item_id, 'remove')}
                      className="min-h-[38px] rounded-lg bg-rose-600 px-3 text-xs font-bold text-white cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Active Soko Listings */}
          <section className="space-y-2.5 pt-2">
            <h3 className="font-display text-sm font-bold text-[#0D0D14] dark:text-white">
              Active Listings ({activeListings.length})
            </h3>
            {activeListings.slice(0, 12).map((item) => (
              <ActiveItemRow
                key={`al-${item.id}`}
                title={item.title}
                meta={`Soko · ${item.county} · ${formatKes(item.price_kes)}${item.is_showcase ? ' · Showcase' : ''}${item.is_featured ? ' · Featured' : ''}`}
                featured={item.is_featured}
                busy={Boolean(busyId)}
                onToggleFeature={() =>
                  void handleModerate('listing', item.id, item.is_featured ? 'unfeature' : 'feature')
                }
                onHold={() => void handleModerate('listing', item.id, 'hold')}
                onRemove={() => void handleModerate('listing', item.id, 'remove')}
              />
            ))}
          </section>

          {/* Active Events */}
          <section className="space-y-2.5 pt-2">
            <h3 className="font-display text-sm font-bold text-[#0D0D14] dark:text-white">
              Active Events ({activeEvents.length})
            </h3>
            {activeEvents.slice(0, 12).map((ev) => (
              <ActiveItemRow
                key={`ae-${ev.id}`}
                title={ev.title}
                meta={`Event · ${ev.county} · ${ev.rsvp_count} going${ev.is_showcase ? ' · Showcase' : ''}${ev.is_featured ? ' · Featured' : ''}`}
                featured={ev.is_featured}
                busy={Boolean(busyId)}
                onToggleFeature={() =>
                  void handleModerate('event', ev.id, ev.is_featured ? 'unfeature' : 'feature')
                }
                onHold={() => void handleModerate('event', ev.id, 'hold')}
                onRemove={() => void handleModerate('event', ev.id, 'remove')}
              />
            ))}
          </section>
        </>
      )}
    </div>
  );
}

function ActiveItemRow({
  title,
  meta,
  featured,
  busy,
  onToggleFeature,
  onHold,
  onRemove,
}: {
  title: string;
  meta: string;
  featured: boolean;
  busy: boolean;
  onToggleFeature: () => void;
  onHold: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3">
      <div className="min-w-0">
        <p className="truncate text-xs font-bold text-[#0D0D14] dark:text-white">{title}</p>
        <p className="text-[11px] text-[#6C6C84]">{meta}</p>
      </div>
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={onToggleFeature}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#7C3AED]/30 bg-[#7C3AED]/8 px-2.5 text-[11px] font-bold text-[#7C3AED] dark:text-violet-300 cursor-pointer"
        >
          <Sparkles size={12} />
          <span>{featured ? 'Unpin' : 'Feature'}</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onHold}
          className="inline-flex min-h-[36px] items-center rounded-lg border border-amber-500/30 px-2.5 text-[11px] font-bold text-amber-600 dark:text-amber-400 cursor-pointer"
        >
          Hold
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onRemove}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 text-[11px] font-bold text-rose-600 cursor-pointer"
        >
          <Trash2 size={12} />
          <span>Remove</span>
        </button>
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  accent,
}: {
  label: string;
  value: number;
  accent?: 'amber' | 'rose';
}) {
  return (
    <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3.5">
      <p className="text-[11px] font-semibold text-[#6C6C84] dark:text-[#8484A0]">{label}</p>
      <p
        className={`mt-0.5 font-display text-2xl font-extrabold tabular-nums ${
          accent === 'amber'
            ? 'text-amber-600 dark:text-amber-400'
            : accent === 'rose'
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-[#0D0D14] dark:text-white'
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function QueueRow({
  kind,
  title,
  meta,
  flagReason,
  busy,
  onApprove,
  onRemove,
}: {
  kind: MtaaItemType;
  title: string;
  meta: string;
  flagReason: string | null;
  busy: boolean;
  onApprove: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-white dark:bg-[#15151F] p-3.5">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
          {kind} · {meta}
        </p>
        <p className="text-sm font-bold text-[#0D0D14] dark:text-white">{title}</p>
        {flagReason && (
          <p className="flex items-center gap-1.5 text-xs text-[#6C6C84] dark:text-[#8484A0]">
            <ShieldAlert size={13} className="shrink-0 text-amber-500" />
            <span>{flagReason}</span>
          </p>
        )}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onApprove}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white cursor-pointer"
        >
          <Check size={14} />
          <span>Approve</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onRemove}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-rose-500/35 px-3 text-xs font-bold text-rose-600 dark:text-rose-400 cursor-pointer"
        >
          <Trash2 size={14} />
          <span>Remove</span>
        </button>
      </div>
    </div>
  );
}
