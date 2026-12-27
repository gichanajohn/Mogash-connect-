
export interface QuestionScoreEntry {
  round: number;
  categoryTitle: string;
  categoryEmoji: string;
  qIndex: number; // 1..20
  promptAnswer: string;
  pickedChoice: string | null;
  correct: boolean;
  points: number;
  responseSec: number | null;
  streakAtQ: number;
}

export interface TournamentScorecardMeta {
  tournamentId: string;
  tournamentTitle: string;
  tournamentCode: string;
  playerName: string;
  playerRank?: number | null;
  totalParticipants?: number;
  statusLabel?: string;
}

const STORAGE_PREFIX = 'theophilux_scorecard_v1_';

function storageKey(tournamentId: string, userId: string): string {
  return `${STORAGE_PREFIX}${tournamentId}_${userId}`;
}

export function loadScorecardEntries(
  tournamentId: string,
  userId: string
): QuestionScoreEntry[] {
  try {
    const raw = sessionStorage.getItem(storageKey(tournamentId, userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x.round === 'number' && typeof x.qIndex === 'number')
      .sort((a, b) => (a.round !== b.round ? a.round - b.round : a.qIndex - b.qIndex));
  } catch {
    return [];
  }
}

export function saveScorecardEntries(
  tournamentId: string,
  userId: string,
  entries: QuestionScoreEntry[]
): void {
  try {
    const sorted = [...entries].sort((a, b) =>
      a.round !== b.round ? a.round - b.round : a.qIndex - b.qIndex
    );
    sessionStorage.setItem(storageKey(tournamentId, userId), JSON.stringify(sorted));
  } catch {
    // ignore storage quota errors gracefully
  }
}

export function purgeScorecardEntries(tournamentId: string, userId: string): void {
  try {
    sessionStorage.removeItem(storageKey(tournamentId, userId));
  } catch {
    // ignore
  }
}

function pdfSafeText(text: string): string {
  // jsPDF standard fonts support Latin-1; strip surrogate/emoji characters cleanly
  return text
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Generates a crisp multi-page branded PDF scorecard containing:
 * - Header & player placement badge
 * - KPI summary cards (Total Points, Accuracy, Questions Answered, Avg Speed)
 * - Round-by-Round category summary table
 * - Full Question-by-Question breakdown with running total
 * Downloads immediately to the user's device and returns the saved filename.
 */
export async function exportScorecardPdf(
  meta: TournamentScorecardMeta,
  entries: QuestionScoreEntry[]
): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 36;
  const contentW = pageW - marginX * 2;

  const sorted = [...entries].sort((a, b) =>
    a.round !== b.round ? a.round - b.round : a.qIndex - b.qIndex
  );

  const totalPoints = sorted.reduce((s, e) => s + e.points, 0);
  const totalCorrect = sorted.filter((e) => e.correct).length;
  const totalQuestions = sorted.length;
  const accuracy = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
  const timedAnswers = sorted.filter((e) => e.responseSec !== null);
  const avgSec =
    timedAnswers.length > 0
      ? (
          timedAnswers.reduce((s, e) => s + (e.responseSec ?? 0), 0) / timedAnswers.length
        ).toFixed(1)
      : '—';

  // Top Brand Header Banner
  doc.setFillColor(17, 17, 29);
  doc.rect(0, 0, pageW, 114, 'F');

  doc.setFillColor(236, 72, 153);
  doc.rect(0, 111, pageW, 3, 'F');

  doc.setTextColor(245, 158, 11);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('THEOPHILUX CONNECT  •  OFFICIAL TOURNAMENT SCORECARD', marginX, 34);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.text(pdfSafeText(meta.tournamentTitle) || 'Super Tournament', marginX, 60, {
    maxWidth: contentW - 120,
  });

  doc.setTextColor(200, 200, 222);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const rankLabel =
    meta.playerRank && meta.totalParticipants
      ? `Rank #${meta.playerRank} of ${meta.totalParticipants}`
      : meta.statusLabel || 'Match Report';
  doc.text(
    `Player: ${pdfSafeText(meta.playerName)}   |   Code: ${pdfSafeText(meta.tournamentCode)}   |   ${rankLabel}`,
    marginX,
    82
  );
  doc.setFontSize(8.5);
  doc.setTextColor(152, 152, 176);
  doc.text(`Generated ${new Date().toLocaleString()}`, marginX, 98);

  // KPI Summary Cards Row
  let y = 132;
  const kpis = [
    { label: 'TOTAL POINTS', value: `${totalPoints.toLocaleString()} pts`, color: [124, 58, 237] as const },
    { label: 'CORRECT SCORE', value: `${totalCorrect} / ${totalQuestions}`, color: [16, 185, 129] as const },
    { label: 'ACCURACY', value: `${accuracy}%`, color: [236, 72, 153] as const },
    { label: 'AVG SPEED', value: avgSec === '—' ? '—' : `${avgSec}s / Q`, color: [245, 158, 11] as const },
  ];
  const cardGap = 10;
  const cardW = (contentW - cardGap * 3) / 4;
  kpis.forEach((k, idx) => {
    const cx = marginX + idx * (cardW + cardGap);
    doc.setFillColor(246, 246, 250);
    doc.setDrawColor(225, 225, 235);
    doc.roundedRect(cx, y, cardW, 52, 8, 8, 'FD');

    doc.setFillColor(k.color[0], k.color[1], k.color[2]);
    doc.rect(cx + 10, y + 9, 24, 3, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 132);
    doc.text(k.label, cx + 10, y + 24);

    doc.setFontSize(13);
    doc.setTextColor(17, 17, 24);
    doc.text(k.value, cx + 10, y + 42);
  });

  y += 72;

  // Round Summary Section
  const roundNums = Array.from(new Set(sorted.map((e) => e.round))).sort((a, b) => a - b);
  if (roundNums.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(17, 17, 24);
    doc.text('Round-by-Round Summary', marginX, y);
    y += 10;

    // Header Row
    doc.setFillColor(124, 58, 237);
    doc.roundedRect(marginX, y, contentW, 22, 4, 4, 'F');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text('ROUND', marginX + 10, y + 14);
    doc.text('CATEGORY', marginX + 64, y + 14);
    doc.text('ACCURACY', marginX + 280, y + 14);
    doc.text('AVG TIME', marginX + 360, y + 14);
    doc.text('ROUND SCORE', marginX + contentW - 10, y + 14, { align: 'right' });
    y += 22;

    roundNums.forEach((rNo, idx) => {
      const rows = sorted.filter((e) => e.round === rNo);
      const rCorrect = rows.filter((e) => e.correct).length;
      const rPts = rows.reduce((s, e) => s + e.points, 0);
      const rTimed = rows.filter((e) => e.responseSec !== null);
      const rAvg =
        rTimed.length > 0
          ? `${(rTimed.reduce((s, e) => s + (e.responseSec ?? 0), 0) / rTimed.length).toFixed(1)}s`
          : '—';
      const cat = pdfSafeText(rows[0]?.categoryTitle ?? `Round ${rNo}`);

      doc.setFillColor(idx % 2 === 0 ? 255 : 247, idx % 2 === 0 ? 255 : 247, idx % 2 === 0 ? 255 : 252);
      doc.setDrawColor(232, 232, 240);
      doc.rect(marginX, y, contentW, 20, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(124, 58, 237);
      doc.text(`R${rNo}`, marginX + 10, y + 13);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(17, 17, 24);
      doc.text(cat, marginX + 64, y + 13);
      doc.text(`${rCorrect} / ${rows.length}`, marginX + 280, y + 13);
      doc.text(rAvg, marginX + 360, y + 13);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(217, 119, 6);
      doc.text(`${rPts.toLocaleString()} pts`, marginX + contentW - 10, y + 13, { align: 'right' });
      y += 20;
    });
    y += 18;
  }

  // Question-by-Question Table Helper
  const drawQuestionTableHeader = () => {
    doc.setFillColor(24, 24, 38);
    doc.roundedRect(marginX, y, contentW, 22, 4, 4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text('Q#', marginX + 8, y + 14);
    doc.text('QUESTION / ANSWER', marginX + 54, y + 14);
    doc.text('YOUR PICK', marginX + 235, y + 14);
    doc.text('SPEED', marginX + 375, y + 14);
    doc.text('POINTS', marginX + 435, y + 14);
    doc.text('TOTAL', marginX + contentW - 8, y + 14, { align: 'right' });
    y += 22;
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(17, 17, 24);
  doc.text('Question-by-Question Breakdown', marginX, y);
  y += 10;
  drawQuestionTableHeader();

  let runningTotal = 0;
  sorted.forEach((entry, idx) => {
    runningTotal += entry.points;
    if (y > pageH - 58) {
      doc.addPage();
      y = 40;
      drawQuestionTableHeader();
    }

    doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 252);
    doc.setDrawColor(235, 235, 242);
    doc.rect(marginX, y, contentW, 19, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 122);
    doc.text(`R${entry.round} Q${entry.qIndex}`, marginX + 8, y + 12.5);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(17, 17, 24);
    doc.text(pdfSafeText(entry.promptAnswer).slice(0, 32), marginX + 54, y + 12.5);

    doc.setFont('helvetica', 'normal');
    if (entry.pickedChoice) {
      if (entry.correct) doc.setTextColor(5, 150, 105);
      else doc.setTextColor(225, 29, 72);
      doc.text(pdfSafeText(entry.pickedChoice).slice(0, 24), marginX + 235, y + 12.5);
    } else {
      doc.setTextColor(140, 140, 160);
      doc.text('Timed out', marginX + 235, y + 12.5);
    }

    doc.setTextColor(90, 90, 112);
    doc.text(entry.responseSec !== null ? `${entry.responseSec.toFixed(1)}s` : '—', marginX + 375, y + 12.5);

    doc.setFont('helvetica', 'bold');
    if (entry.points > 0) doc.setTextColor(5, 150, 105);
    else doc.setTextColor(225, 29, 72);
    doc.text(entry.points > 0 ? `+${entry.points}` : '0', marginX + 435, y + 12.5);

    doc.setTextColor(17, 17, 24);
    doc.text(`${runningTotal.toLocaleString()}`, marginX + contentW - 8, y + 12.5, {
      align: 'right',
    });

    y += 19;
  });

  // Grand Total Footer Bar
  if (y > pageH - 56) {
    doc.addPage();
    y = 40;
  }
  doc.setFillColor(17, 17, 29);
  doc.roundedRect(marginX, y + 4, contentW, 24, 5, 5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(`GRAND TOTAL (${totalCorrect}/${totalQuestions} correct)`, marginX + 10, y + 19);
  doc.setTextColor(245, 158, 11);
  doc.text(`${totalPoints.toLocaleString()} pts`, marginX + contentW - 10, y + 19, {
    align: 'right',
  });

  // Add subtle page numbering to every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(145, 145, 165);
    doc.text(
      `Theophilux Connect Scorecard • Page ${i} of ${pageCount}`,
      pageW / 2,
      pageH - 18,
      { align: 'center' }
    );
  }

  const safeCode = (meta.tournamentCode || 'CUP').replace(/[^A-Za-z0-9_-]/g, '');
  const safePlayer = (pdfSafeText(meta.playerName) || 'player')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  const filename = `theophilux-scorecard-${safeCode}-${safePlayer || 'player'}.pdf`;

  doc.save(filename);
  return filename;
}

export interface TotalPlayerStandingRow {
  userId: string;
  displayName: string;
  username?: string;
  isWinner: boolean;
  roundScores: number[];
  totalPoints: number;
  totalCorrect: number;
  totalQuestions: number;
  totalTimeMs: number;
}

export interface TotalTournamentReportMeta {
  tournamentId: string;
  tournamentTitle: string;
  tournamentCode: string;
  categories: Array<{ round: number; title: string }>;
  standings: TotalPlayerStandingRow[];
  winnerName: string;
  winnerTotalPoints: number;
  statusLabel?: string;
  difficultyLabel?: string;
  runnerUpSummary?: string;
  personalEntries?: QuestionScoreEntry[];
  personalPlayerName?: string;
}

/**
 * Generates an Official Total Tournament Results PDF featuring:
 * - Winner Announcement & 6-Round Cumulative Points Rule Banner
 * - Complete Standings Matrix across ALL players & Rounds R1..R6 with Grand Total
 * - All 6 Tournament Games played legend
 * - Optional Personal Question-by-Question Scorecard breakdown on following pages
 */
export async function exportTournamentTotalResultsPdf(
  report: TotalTournamentReportMeta
): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 28;
  const contentW = pageW - marginX * 2; // ~539pt

  // Brand Header
  doc.setFillColor(17, 17, 29);
  doc.rect(0, 0, pageW, 118, 'F');
  doc.setFillColor(245, 158, 11);
  doc.rect(0, 115, pageW, 3, 'F');

  doc.setTextColor(245, 158, 11);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('THEOPHILUX CONNECT  •  OFFICIAL TOTAL TOURNAMENT RESULTS', marginX, 32);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.text(pdfSafeText(report.tournamentTitle) || 'Super Tournament', marginX, 58, {
    maxWidth: contentW - 140,
  });

  const totalRounds = Math.max(
    1,
    report.categories.length || report.standings[0]?.roundScores.length || 6
  );
  const useLandscapeColumns = totalRounds > 8;
  const roundFormulaLabel =
    totalRounds <= 6
      ? Array.from({ length: totalRounds }, (_, i) => `R${i + 1}`).join(' + ')
      : `R1 .. R${totalRounds}`;

  doc.setTextColor(215, 215, 235);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `Code: ${pdfSafeText(report.tournamentCode)}   |   Players: ${report.standings.length}${report.difficultyLabel ? `   |   Level: ${pdfSafeText(report.difficultyLabel)}` : ''}   |   ${report.statusLabel || `${totalRounds}-Round Total Championship`}`,
    marginX,
    80
  );
  doc.setFontSize(8.5);
  doc.setTextColor(156, 156, 182);
  doc.text(`Generated ${new Date().toLocaleString()}`, marginX, 98);

  // Champion Spotlight Box
  let y = 132;
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(245, 158, 11);
  doc.roundedRect(marginX, y, contentW, report.runnerUpSummary ? 60 : 48, 8, 8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(180, 83, 9);
  doc.text(
    `OVERALL TOURNAMENT WINNER (SUM OF ALL ${totalRounds} ROUND${totalRounds === 1 ? '' : 'S'})`,
    marginX + 12,
    y + 17
  );

  doc.setFontSize(14);
  doc.setTextColor(17, 17, 24);
  doc.text(pdfSafeText(report.winnerName) || 'Champion', marginX + 12, y + 36);

  doc.setFontSize(14);
  doc.setTextColor(217, 119, 6);
  doc.text(`${report.winnerTotalPoints.toLocaleString()} pts`, marginX + contentW - 12, y + 35, {
    align: 'right',
  });

  if (report.runnerUpSummary) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(120, 53, 15);
    doc.text(pdfSafeText(report.runnerUpSummary), marginX + 12, y + 51);
    y += 12;
  }

  y += 66;

  // Tournament Rounds Legend Grid (3 columns)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(17, 17, 24);
  doc.text(
    `All ${totalRounds} Tournament Round${totalRounds === 1 ? '' : 's'} & Games Played`,
    marginX,
    y
  );
  y += 10;

  const boxGap = 8;
  const boxW = (contentW - boxGap * 2) / 3;
  const legendCats = report.categories.slice(0, 15);
  legendCats.forEach((c, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const bx = marginX + col * (boxW + boxGap);
    const by = y + row * 34;

    doc.setFillColor(246, 246, 250);
    doc.setDrawColor(228, 228, 238);
    doc.roundedRect(bx, by, boxW, 28, 5, 5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(124, 58, 237);
    doc.text(`ROUND ${c.round}`, bx + 8, by + 11.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(17, 17, 24);
    doc.text(pdfSafeText(c.title).slice(0, 26), bx + 8, by + 22.5);
  });

  const legendRows = Math.max(1, Math.ceil(legendCats.length / 3));
  y += legendRows * 34 + 14;

  // Complete Final Standings Matrix
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(17, 17, 24);
  doc.text(`Cumulative Points Standings (${roundFormulaLabel})`, marginX, y);
  y += 10;

  const showRoundCols = !useLandscapeColumns;
  const roundStartOffset = 148;
  const roundSpanWidth = 240;
  const roundStep = totalRounds > 0 ? roundSpanWidth / Math.max(totalRounds, 1) : 40;

  const drawStandingsHeader = () => {
    doc.setFillColor(24, 24, 38);
    doc.roundedRect(marginX, y, contentW, 22, 4, 4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('#', marginX + 8, y + 14);
    doc.text('PLAYER', marginX + 32, y + 14);
    if (showRoundCols) {
      for (let r = 0; r < totalRounds; r += 1) {
        doc.text(`R${r + 1}`, marginX + roundStartOffset + (r + 1) * roundStep - 4, y + 14, {
          align: 'right',
        });
      }
    } else {
      doc.text(`ROUNDS (${totalRounds})`, marginX + 368, y + 14, { align: 'right' });
    }
    doc.text('ACC', marginX + 425, y + 14, { align: 'right' });
    doc.text('TIME', marginX + 470, y + 14, { align: 'right' });
    doc.text('TOTAL', marginX + contentW - 8, y + 14, { align: 'right' });
    y += 22;
  };

  drawStandingsHeader();

  report.standings.forEach((row, idx) => {
    if (y > pageH - 54) {
      doc.addPage();
      y = 36;
      drawStandingsHeader();
    }

    const isTop = idx === 0;
    doc.setFillColor(
      isTop ? 254 : idx % 2 === 0 ? 255 : 247,
      isTop ? 249 : idx % 2 === 0 ? 255 : 247,
      isTop ? 231 : idx % 2 === 0 ? 255 : 252
    );
    doc.setDrawColor(232, 232, 240);
    doc.rect(marginX, y, contentW, 20, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    if (isTop) doc.setTextColor(217, 119, 6);
    else doc.setTextColor(100, 100, 122);
    doc.text(`${idx + 1}`, marginX + 8, y + 13);

    doc.setTextColor(17, 17, 24);
    const pLabel = pdfSafeText(row.displayName).slice(0, 20) + (row.isWinner ? ' (WIN)' : '');
    doc.text(pLabel, marginX + 32, y + 13);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(65, 65, 88);
    if (showRoundCols) {
      for (let r = 0; r < totalRounds; r += 1) {
        const rs = row.roundScores[r] ?? 0;
        doc.text(
          rs > 0 ? rs.toLocaleString() : '0',
          marginX + roundStartOffset + (r + 1) * roundStep - 4,
          y + 13,
          { align: 'right' }
        );
      }
    } else {
      const compactRounds = row.roundScores
        .slice(0, totalRounds)
        .map((s) => (s > 0 ? `${s}` : '0'))
        .join(' · ');
      doc.setFontSize(6.5);
      doc.text(compactRounds.slice(0, 56), marginX + 368, y + 13, { align: 'right' });
      doc.setFontSize(8);
    }

    const accStr =
      row.totalQuestions > 0 ? `${row.totalCorrect}/${row.totalQuestions}` : `${row.totalCorrect}`;
    doc.text(accStr, marginX + 425, y + 13, { align: 'right' });

    const timeStr = row.totalTimeMs > 0 ? `${(row.totalTimeMs / 1000).toFixed(0)}s` : '—';
    doc.text(timeStr, marginX + 470, y + 13, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(isTop ? 180 : 124, isTop ? 83 : 58, isTop ? 9 : 237);
    doc.text(row.totalPoints.toLocaleString(), marginX + contentW - 8, y + 13, { align: 'right' });

    y += 20;
  });

  // Optional Personal Question-by-Question Addendum
  const personal = [...(report.personalEntries ?? [])].sort((a, b) =>
    a.round !== b.round ? a.round - b.round : a.qIndex - b.qIndex
  );
  if (personal.length > 0) {
    doc.addPage();
    y = 40;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(17, 17, 24);
    doc.text(
      `Personal Question Breakdown — ${pdfSafeText(report.personalPlayerName || 'Player')}`,
      marginX,
      y
    );
    y += 14;

    const drawQHead = () => {
      doc.setFillColor(24, 24, 38);
      doc.roundedRect(marginX, y, contentW, 20, 4, 4, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text('Q#', marginX + 8, y + 13);
      doc.text('GAME', marginX + 54, y + 13);
      doc.text('ANSWER / RESULT', marginX + 160, y + 13);
      doc.text('PICK', marginX + 340, y + 13);
      doc.text('PTS', marginX + contentW - 8, y + 13, { align: 'right' });
      y += 20;
    };
    drawQHead();

    personal.forEach((entry, idx) => {
      if (y > pageH - 48) {
        doc.addPage();
        y = 40;
        drawQHead();
      }
      doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 252);
      doc.setDrawColor(235, 235, 242);
      doc.rect(marginX, y, contentW, 18, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 100, 122);
      doc.text(`R${entry.round} Q${entry.qIndex}`, marginX + 8, y + 12);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(70, 70, 92);
      doc.text(pdfSafeText(entry.categoryTitle).slice(0, 18), marginX + 54, y + 12);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(17, 17, 24);
      doc.text(pdfSafeText(entry.promptAnswer).slice(0, 32), marginX + 160, y + 12);

      doc.setFont('helvetica', 'normal');
      if (entry.pickedChoice) {
        if (entry.correct) doc.setTextColor(5, 150, 105);
        else doc.setTextColor(225, 29, 72);
        doc.text(pdfSafeText(entry.pickedChoice).slice(0, 24), marginX + 340, y + 12);
      } else {
        doc.setTextColor(145, 145, 165);
        doc.text('Timed out', marginX + 340, y + 12);
      }

      doc.setFont('helvetica', 'bold');
      if (entry.points > 0) doc.setTextColor(5, 150, 105);
      else doc.setTextColor(225, 29, 72);
      doc.text(entry.points > 0 ? `+${entry.points}` : '0', marginX + contentW - 8, y + 12, {
        align: 'right',
      });

      y += 18;
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(145, 145, 165);
    doc.text(
      `Theophilux Connect Total Results • Page ${i} of ${pageCount}`,
      pageW / 2,
      pageH - 18,
      { align: 'center' }
    );
  }

  const safeCode = (report.tournamentCode || 'CUP').replace(/[^A-Za-z0-9_-]/g, '');
  const filename = `theophilux-total-results-${safeCode}.pdf`;
  doc.save(filename);
  return filename;
}

