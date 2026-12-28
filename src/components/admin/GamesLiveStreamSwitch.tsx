import { Loader2, Video, VideoOff } from 'lucide-react';
import { useGamesLiveStreamFlag } from '../../hooks/useGamesLiveStreamFlag';
import { useToast } from '../../hooks/useToast';

interface GamesLiveStreamSwitchProps {
  compact?: boolean;
}

/**
 * Founder Admin global toggle switch to remove live streaming from all games
 * or bring it back at any time with instant real-time propagation.
 */
export function GamesLiveStreamSwitch({ compact = false }: GamesLiveStreamSwitchProps) {
  const { enabled, loading, saving, toggle } = useGamesLiveStreamFlag();
  const { showToast } = useToast();

  const handleToggle = async () => {
    const next = !enabled;
    const res = await toggle(next);
    if (!res.ok) {
      showToast(res.error || 'Could not update Games Live Stream switch.', 'error');
      return;
    }
    showToast(
      next
        ? 'Games live stream is now back ON for all players.'
        : 'Games live stream removed from all games.',
      next ? 'success' : 'info'
    );
  };

  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] ${
        compact ? 'px-3.5 py-2.5' : 'p-4'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            enabled
              ? 'bg-emerald-600/12 text-emerald-600 dark:text-emerald-400'
              : 'bg-rose-600/12 text-rose-600 dark:text-rose-400'
          }`}
        >
          {enabled ? <Video size={18} /> : <VideoOff size={18} />}
        </span>

        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold text-[#111118] dark:text-[#F5F5FA]">
            <span className="truncate">Games Live Stream</span>
            <span aria-hidden="true" className="text-[#76768C] dark:text-[#9898B0]">
              ·
            </span>
            <span
              className={`whitespace-nowrap shrink-0 font-bold ${
                enabled
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {loading ? 'Checking…' : enabled ? 'On' : 'Removed'}
            </span>
          </div>
          <p className="text-[11px] text-[#6C6C84] dark:text-[#9898B0] truncate">
            {enabled
              ? '2-face cam & studio active across games'
              : 'Hidden from all games · switch back on anytime'}
          </p>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="Toggle live stream in games"
        disabled={saving}
        onClick={() => void handleToggle()}
        className={`relative inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60 ${
          enabled
            ? 'border-emerald-600/35 bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/18'
            : 'border-rose-600/35 bg-rose-600/12 text-rose-700 dark:text-rose-300 hover:bg-rose-600/18'
        }`}
      >
        {saving ? (
          <Loader2 size={14} className="animate-spin" />
        ) : (
          <span
            aria-hidden="true"
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              enabled ? 'bg-emerald-600' : 'bg-slate-400 dark:bg-slate-600'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                enabled ? 'translate-x-4.5' : 'translate-x-1'
              }`}
            />
          </span>
        )}
        <span>{enabled ? 'Turn Off' : 'Return Live'}</span>
      </button>
    </div>
  );
}
