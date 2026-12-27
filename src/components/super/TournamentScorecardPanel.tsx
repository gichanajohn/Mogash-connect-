import { CheckCircle2, Download, FileText, Sparkles, Trash2, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  exportScorecardPdf,
  exportTournamentTotalResultsPdf,
  type QuestionScoreEntry,
  type TotalTournamentReportMeta,
  type TournamentScorecardMeta,
} from '../../lib/tournamentScorecard';

interface TournamentScorecardPanelProps {
  meta: TournamentScorecardMeta;
  entries: QuestionScoreEntry[];
  onAutoDelete: () => void;
  totalReport?: TotalTournamentReportMeta | null;
}

/**
 * Automatic personal Question-by-Question Scorecard + Full 6-Round Total Tournament Results PDF export.
 */
export function TournamentScorecardPanel({
  meta,
  entries,
  onAutoDelete,
  totalReport,
}: TournamentScorecardPanelProps) {
  const [selectedRound, setSelectedRound] = useState<'all' | number>('all');
  const [justDeletedMsg, setJustDeletedMsg] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadingTotal, setDownloadingTotal] = useState(false);

  const sorted = useMemo(
    () =>
      [...entries].sort((a, b) =>
        a.round !== b.round ? a.round - b.round : a.qIndex - b.qIndex
      ),
    [entries]
  );

  const roundsAvailable = useMemo(
    () => Array.from(new Set(sorted.map((e) => e.round))).sort((a, b) => a - b),
    [sorted]
  );

  // Precompute running cumulative total across the entire tournament
  const rowsWithRunningTotal = useMemo(() => {
    let running = 0;
    return sorted.map((e) => {
      running += e.points;
      return { ...e, runningTotal: running };
    });
  }, [sorted]);

  const visibleRows = useMemo(
    () =>
      selectedRound === 'all'
        ? rowsWithRunningTotal
        : rowsWithRunningTotal.filter((r) => r.round === selectedRound),
    [rowsWithRunningTotal, selectedRound]
  );

  const totalPoints = useMemo(
    () => visibleRows.reduce((s, r) => s + r.points, 0),
    [visibleRows]
  );
  const totalCorrect = useMemo(
    () => visibleRows.filter((r) => r.correct).length,
    [visibleRows]
  );
  const grandTotalPoints = useMemo(
    () => sorted.reduce((s, r) => s + r.points, 0),
    [sorted]
  );
  const grandCorrect = useMemo(
    () => sorted.filter((r) => r.correct).length,
    [sorted]
  );
  const accuracy =
    visibleRows.length > 0 ? Math.round((totalCorrect / visibleRows.length) * 100) : 0;

  const avgSpeed = useMemo(() => {
    const timed = visibleRows.filter((r) => r.responseSec !== null);
    if (timed.length === 0) return '—';
    const avg = timed.reduce((s, r) => s + (r.responseSec ?? 0), 0) / timed.length;
    return `${avg.toFixed(1)}s`;
  }, [visibleRows]);

  const handleDownloadAndDelete = async () => {
    if (sorted.length === 0 || downloading) return;
    setDownloading(true);
    try {
      const savedName = await exportScorecardPdf(meta, sorted);
      window.setTimeout(() => {
        onAutoDelete();
        setJustDeletedMsg(
          `Saved "${savedName}" & automatically deleted scorecard from app memory.`
        );
        setDownloading(false);
      }, 650);
    } catch {
      setDownloading(false);
    }
  };

  const handleDownloadTotalPdf = async () => {
    if (!totalReport || downloadingTotal) return;
    setDownloadingTotal(true);
    try {
      const savedName = await exportTournamentTotalResultsPdf({
        ...totalReport,
        personalEntries: sorted.length > 0 ? sorted : totalReport.personalEntries,
        personalPlayerName: meta.playerName,
      });
      setJustDeletedMsg(`Downloaded Official Total Results PDF: "${savedName}".`);
    } catch {
      // keep UI responsive on export failure
    } finally {
      window.setTimeout(() => setDownloadingTotal(false), 450);
    }
  };

  if (sorted.length === 0) {
    if (!justDeletedMsg && !totalReport) return null;
    return (
      <div className="space-y-2.5">
        {totalReport && totalReport.standings.length > 0 && (
          <button
            type="button"
            disabled={downloadingTotal}
            onClick={handleDownloadTotalPdf}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-pink-500 px-4 text-xs font-extrabold text-white shadow-lg cursor-pointer hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
          >
            <Download size={16} />
            <span>
              {downloadingTotal
                ? 'Preparing Official Total Results PDF…'
                : 'Download Total Results PDF (All 6 Rounds & Winner)'}
            </span>
          </button>
        )}
        {justDeletedMsg && (
          <div className="rounded-3xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-200">
            <CheckCircle2 size={16} className="shrink-0 text-emerald-500" />
            <p className="font-semibold leading-snug">{justDeletedMsg}</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] shadow-xl overflow-hidden">
      {/* Branded Header */}
      <div className="bg-gradient-to-r from-[#171226] via-[#26163C] to-[#1A1A2E] px-4 py-3.5 text-white space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              <FileText size={11} />
              <span>Your Question Scorecard</span>
            </p>
            <h3 className="font-display text-base font-extrabold truncate">
              {meta.playerName} · {meta.tournamentTitle}
            </h3>
          </div>
          {meta.playerRank ? (
            <span className="shrink-0 rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-1 text-[10.5px] font-extrabold text-amber-200 tabular-nums">
              #{meta.playerRank}
              {meta.totalParticipants ? ` / ${meta.totalParticipants}` : ''}
            </span>
          ) : (
            <span className="shrink-0 rounded-full bg-white/12 px-2.5 py-1 text-[10px] font-bold">
              {sorted.length} Qs
            </span>
          )}
        </div>

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
          <div className="rounded-2xl bg-white/10 px-2 py-2">
            <p className="text-[9px] font-bold uppercase text-white/70">Points</p>
            <p className="font-display text-sm font-extrabold text-amber-300">
              {totalPoints.toLocaleString()}
            </p>
          </div>
          <div className="rounded-2xl bg-white/10 px-2 py-2">
            <p className="text-[9px] font-bold uppercase text-white/70">Correct</p>
            <p className="font-display text-sm font-extrabold text-emerald-300">
              {totalCorrect}/{visibleRows.length}
            </p>
          </div>
          <div className="rounded-2xl bg-white/10 px-2 py-2">
            <p className="text-[9px] font-bold uppercase text-white/70">Accuracy</p>
            <p className="font-display text-sm font-extrabold text-pink-300">{accuracy}%</p>
          </div>
          <div className="rounded-2xl bg-white/10 px-2 py-2">
            <p className="text-[9px] font-bold uppercase text-white/70">Avg Speed</p>
            <p className="font-display text-sm font-extrabold text-cyan-300">{avgSpeed}</p>
          </div>
        </div>
      </div>

      {/* Round Filter Pills */}
      {roundsAvailable.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto px-4 pt-3 pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedRound('all')}
            className={`min-h-[30px] shrink-0 rounded-full px-3 text-[11px] font-extrabold cursor-pointer transition-all ${
              selectedRound === 'all'
                ? 'bg-[#7C3AED] text-white'
                : 'bg-black/5 dark:bg-white/8 text-[#525266] dark:text-[#9898B0]'
            }`}
          >
            All ({sorted.length} Q)
          </button>
          {roundsAvailable.map((rNo) => {
            const count = sorted.filter((e) => e.round === rNo).length;
            const rPts = sorted
              .filter((e) => e.round === rNo)
              .reduce((s, e) => s + e.points, 0);
            return (
              <button
                key={rNo}
                type="button"
                onClick={() => setSelectedRound(rNo)}
                className={`min-h-[30px] shrink-0 rounded-full px-3 text-[11px] font-bold cursor-pointer tabular-nums transition-all ${
                  selectedRound === rNo
                    ? 'bg-[#EC4899] text-white'
                    : 'bg-black/5 dark:bg-white/8 text-[#525266] dark:text-[#9898B0]'
                }`}
              >
                R{rNo} · {rPts}pts ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Beautiful Question-by-Question Table */}
      <div className="px-4 py-3">
        <div className="max-h-80 overflow-auto rounded-2xl border border-black/8 dark:border-white/10">
          <table className="w-full text-left text-[11px] tabular-nums">
            <thead className="sticky top-0 z-10 bg-[#181826] text-white">
              <tr>
                <th className="py-2 pl-2.5 pr-1.5 font-extrabold">Q#</th>
                <th className="py-2 px-1.5 font-extrabold">Question &amp; Your Answer</th>
                <th className="py-2 px-1.5 font-extrabold text-right">Speed</th>
                <th className="py-2 px-1.5 font-extrabold text-right">Score</th>
                <th className="py-2 pl-1.5 pr-2.5 font-extrabold text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/6 dark:divide-white/8">
              {visibleRows.map((row) => (
                <tr
                  key={`${row.round}-${row.qIndex}`}
                  className={
                    row.correct
                      ? 'bg-emerald-500/[0.04] dark:bg-emerald-500/[0.06]'
                      : 'bg-rose-500/[0.04] dark:bg-rose-500/[0.06]'
                  }
                >
                  <td className="py-2 pl-2.5 pr-1.5 align-top font-extrabold text-[#7C3AED] dark:text-violet-300 whitespace-nowrap">
                    R{row.round}·Q{row.qIndex}
                  </td>
                  <td className="py-2 px-1.5 align-top min-w-[140px]">
                    <p className="font-bold text-[#111118] dark:text-white leading-tight">
                      {row.promptAnswer}
                    </p>
                    <p className="text-[10px] text-[#76768C] dark:text-[#9898B0] mt-0.5 leading-tight">
                      <span>
                        {row.categoryEmoji} {row.categoryTitle}
                      </span>
                      {!row.correct && (
                        <span className="text-rose-500 font-semibold">
                          {' '}
                          · {row.pickedChoice ? `Picked: ${row.pickedChoice}` : 'Timed out'}
                        </span>
                      )}
                    </p>
                  </td>
                  <td className="py-2 px-1.5 align-top text-right text-[#76768C] whitespace-nowrap">
                    {row.responseSec !== null ? `${row.responseSec.toFixed(1)}s` : '—'}
                  </td>
                  <td className="py-2 px-1.5 align-top text-right whitespace-nowrap">
                    <span
                      className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                        row.correct
                          ? 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-500/15 text-rose-500'
                      }`}
                    >
                      {row.correct ? `✓ +${row.points}` : '✗ 0'}
                    </span>
                  </td>
                  <td className="py-2 pl-1.5 pr-2.5 align-top text-right font-extrabold text-[#111118] dark:text-white whitespace-nowrap">
                    {row.runningTotal.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-[#F6F6FA] dark:bg-[#0B0B12] border-t-2 border-[#7C3AED]/40">
              <tr>
                <td colSpan={3} className="py-2.5 pl-2.5 pr-2 font-extrabold text-xs">
                  <span className="inline-flex items-center gap-1.5">
                    <Trophy size={13} className="text-amber-500" />
                    <span>
                      Grand Total ({grandCorrect}/{sorted.length} correct)
                    </span>
                  </span>
                </td>
                <td
                  colSpan={2}
                  className="py-2.5 pl-2 pr-2.5 text-right font-display text-sm font-extrabold text-amber-600 dark:text-amber-400"
                >
                  {grandTotalPoints.toLocaleString()} pts
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Download Official Total Results + Personal Scorecard PDF Footer */}
      <div className="px-4 pb-4 space-y-2">
        {totalReport && totalReport.standings.length > 0 && (
          <button
            type="button"
            disabled={downloadingTotal}
            onClick={handleDownloadTotalPdf}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-pink-500 px-4 text-xs font-extrabold text-white shadow-lg cursor-pointer hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
          >
            <Download size={15} />
            <span>
              {downloadingTotal
                ? 'Creating Total Results PDF…'
                : 'Download Total Results PDF (All 6 Rounds & Winner)'}
            </span>
          </button>
        )}
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadAndDelete}
            className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-4 text-xs font-extrabold text-white shadow-lg cursor-pointer hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
          >
            <Download size={15} />
            <span>
              {downloading ? 'Creating PDF…' : 'Download Personal Scorecard & Auto-Delete'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onAutoDelete();
              setJustDeletedMsg('Scorecard deleted from app memory.');
            }}
            aria-label="Delete scorecard"
            title="Delete scorecard now"
            className="flex min-h-[46px] w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-500 cursor-pointer hover:bg-rose-500/20"
          >
            <Trash2 size={16} />
          </button>
        </div>
        <p className="flex items-center gap-1.5 text-[10.5px] text-[#76768C] dark:text-[#9898B0]">
          <Sparkles size={11} className="shrink-0 text-[#EC4899]" />
          <span>
            Export the full 6-round standings matrix PDF or download &amp; auto-delete your question log.
          </span>
        </p>
      </div>
    </div>
  );
}
