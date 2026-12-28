import {
  Check,
  Copy,
  Crown,
  Eye,
  Loader2,
  RotateCcw,
  Send,
  Swords,
  Users,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import { Avatar } from '../Avatar';
import { ArcadeHudBar } from './ArcadeHudBar';
import { LiveHypeBar } from './LiveHypeBar';
import { LobbyGameHopBar, type HopGameTarget } from './LobbyGameHopBar';
import { unlockDuelAudio } from '../../lib/duelAudio';
import {
  formatMsAsSeconds,
  type DuelH2H,
  type DuelMoveRow,
  type DuelPackOption,
  type DuelProfileLite,
  type DuelRoomRow,
} from '../../lib/duelEngine';

interface DuelEntryLobbyProps {
  title: string;
  tagline: string;
  roundsCount: number;
  packs: DuelPackOption[];
  selectedPack: string;
  onSelectPack: (packId: string) => void;
  onCreate: () => void;
  onJoin: (code: string) => void;
  onWatch?: (code: string) => void;
  loading: boolean;
  creatingDeck: boolean;
  error: string;
  schemaMissing: boolean;
  howToPlay: string[];
  extraHostControls?: React.ReactNode;
}

export function DuelEntryLobby({
  title,
  tagline,
  roundsCount,
  packs,
  selectedPack,
  onSelectPack,
  onCreate,
  onJoin,
  onWatch,
  loading,
  creatingDeck,
  error,
  schemaMissing,
  howToPlay,
  extraHostControls,
}: DuelEntryLobbyProps) {
  const [joinCode, setJoinCode] = useState('');

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#76768c] dark:text-[#b4b4c7]">
          Live 1v1 Duel · {roundsCount} Rounds · Points &amp; Speed
        </p>
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111118] dark:text-[#f5f5fa] text-balance">
          {title}
        </h2>
        <p className="max-w-2xl text-sm text-[#525266] dark:text-[#b4b4c7] leading-relaxed">
          {tagline}
        </p>
      </div>

      {schemaMissing && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-200 leading-relaxed">
          Live 1v1 Duel tables are not set up in Supabase yet. Run the migration file{' '}
          <span className="font-mono">supabase/migrations/20261227_duel_1v1_games.sql</span> in
          your Supabase SQL Editor to activate head-to-head invite rooms.
        </div>
      )}

      {error && !schemaMissing && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Create Duel */}
        <section className="lg:col-span-7 flex flex-col justify-between rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151f] p-5 sm:p-6 space-y-5">
          <div className="space-y-4">
            <div className="space-y-0.5">
              <h3 className="font-display text-base font-bold text-[#111118] dark:text-[#f5f5fa]">
                Host a 1v1 Duel
              </h3>
              <p className="text-xs text-[#76768c] dark:text-[#b4b4c7]">
                Pick a pack, get a private 6-character code, and invite one friend.
              </p>
            </div>

            {extraHostControls}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
              {packs.map((pack) => {
                const active = selectedPack === pack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => onSelectPack(pack.id)}
                    className={`min-h-[60px] rounded-2xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#ec4899] bg-[#ec4899]/8 text-[#111118] dark:text-[#f5f5fa]'
                        : 'border-black/8 dark:border-white/8 bg-[#f6f6fa] dark:bg-[#0b0b12] text-[#525266] dark:text-[#b4b4c7] hover:border-black/20 dark:hover:border-white/20'
                    }`}
                  >
                    <p className="text-xs font-bold truncate">{pack.label}</p>
                    <p className="text-[11px] text-[#76768c] dark:text-[#9898b0] leading-snug mt-0.5">
                      {pack.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            disabled={loading || creatingDeck}
            onClick={() => {
              unlockDuelAudio();
              onCreate();
            }}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-5 text-sm font-bold text-white shadow-brand-glow active:scale-[0.99] transition-transform cursor-pointer disabled:opacity-60"
          >
            {loading || creatingDeck ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Swords size={16} />
            )}
            <span>{creatingDeck ? 'Preparing Duel…' : 'Create Private Duel'}</span>
          </button>
        </section>

        {/* Join Duel + Rules */}
        <section className="lg:col-span-5 flex flex-col justify-between rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151f] p-5 sm:p-6 space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              unlockDuelAudio();
              onJoin(joinCode);
            }}
            className="space-y-3"
          >
            <div className="space-y-0.5">
              <h3 className="font-display text-base font-bold text-[#111118] dark:text-[#f5f5fa]">
                Join Friend&apos;s Code
              </h3>
              <p className="text-xs text-[#76768c] dark:text-[#b4b4c7]">
                Strictly 2 players max per duel room.
              </p>
            </div>
            <input
              type="text"
              value={joinCode}
              onChange={(e) =>
                setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
              }
              placeholder="E.G. K7M2PX"
              maxLength={6}
              className="min-h-[48px] w-full rounded-2xl border border-black/10 dark:border-white/12 bg-[#f6f6fa] dark:bg-[#0b0b12] px-4 text-center font-mono text-lg font-bold tracking-[0.28em] text-[#111118] dark:text-[#f5f5fa] placeholder:tracking-normal placeholder:font-sans placeholder:text-sm focus:border-[#ec4899] focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={loading || joinCode.length < 4}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl border border-black/12 dark:border-white/15 bg-transparent px-4 text-sm font-bold text-[#111118] dark:text-[#f5f5fa] hover:bg-black/4 dark:hover:bg-white/6 cursor-pointer disabled:opacity-45"
              >
                <Users size={16} />
                <span>Join Duel</span>
              </button>
              {onWatch && (
                <button
                  type="button"
                  disabled={joinCode.length < 4}
                  onClick={() => onWatch(joinCode)}
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border border-black/12 dark:border-white/15 bg-transparent px-3.5 text-sm font-bold text-[#525266] dark:text-[#b4b4c7] hover:text-[#111118] dark:hover:text-white cursor-pointer disabled:opacity-45"
                >
                  <Eye size={15} />
                  <span>Watch</span>
                </button>
              )}
            </div>
          </form>

          <div className="border-t border-black/8 dark:border-white/8 pt-4 space-y-2">
            <p className="text-xs font-bold text-[#111118] dark:text-[#f5f5fa]">How You Win</p>
            <ol className="space-y-1.5 text-xs text-[#525266] dark:text-[#b4b4c7] leading-snug list-decimal list-inside">
              {howToPlay.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        </section>
      </div>
    </div>
  );
}

interface DuelWaitingRoomProps {
  room: DuelRoomRow;
  myProfile: DuelProfileLite;
  opponentProfile: DuelProfileLite | null;
  myReady: boolean;
  oppReady: boolean;
  opponentOnline: boolean;
  h2h: DuelH2H;
  onToggleReady: (nextReady: boolean) => void;
  onOpenInvite: () => void;
  onCopyCode: () => void;
  copied: boolean;
  onLeave: () => void;
  countdownSec: number;
  error: string;
  spectatorCount?: number;
  onHopGame?: (target: HopGameTarget) => void;
  incomingHop?: { label: string; route: string; fromName?: string } | null;
  onDismissIncomingHop?: () => void;
}

export function DuelWaitingRoom({
  room,
  myProfile,
  opponentProfile,
  myReady,
  oppReady,
  opponentOnline,
  h2h,
  onToggleReady,
  onOpenInvite,
  onCopyCode,
  copied,
  onLeave,
  countdownSec,
  error,
  spectatorCount = 0,
  onHopGame,
  incomingHop,
  onDismissIncomingHop,
}: DuelWaitingRoomProps) {
  const isCountdown = room.status === 'countdown';

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      {error && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151f] p-5 sm:p-7 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#76768c] dark:text-[#b4b4c7]">
              Private 1v1 Room · {room.total_rounds} Rounds · Bragging Rights
            </p>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#111118] dark:text-[#f5f5fa]">
              {isCountdown ? `Starting in ${countdownSec}…` : 'Invite Your Opponent'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onCopyCode}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-black/10 dark:border-white/12 bg-[#f6f6fa] dark:bg-[#0b0b12] px-4 font-mono text-sm font-bold tracking-[0.2em] text-[#111118] dark:text-[#f5f5fa] cursor-pointer hover:border-[#ec4899]/50"
          >
            <span>{room.code}</span>
            {copied ? <Check size={15} className="text-emerald-500" /> : <Copy size={15} />}
          </button>
        </div>

        {/* Face-Off Stage */}
        <div className="grid grid-cols-2 gap-3 sm:gap-5 items-stretch">
          <div className="flex flex-col items-center justify-center rounded-2xl bg-[#f6f6fa] dark:bg-[#0b0b12] p-4 sm:p-5 text-center space-y-2">
            <Avatar src={myProfile.avatar_url} name={myProfile.display_name} size="lg" />
            <div className="min-w-0 w-full">
              <p className="text-sm font-bold text-[#111118] dark:text-[#f5f5fa] truncate">
                {myProfile.display_name} (You)
              </p>
              <p className="text-xs text-[#76768c] dark:text-[#b4b4c7] mt-0.5">
                {myReady ? 'Ready' : 'Not ready'}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-2xl bg-[#f6f6fa] dark:bg-[#0b0b12] p-4 sm:p-5 text-center space-y-2">
            {opponentProfile ? (
              <>
                <Avatar
                  src={opponentProfile.avatar_url}
                  name={opponentProfile.display_name}
                  size="lg"
                />
                <div className="min-w-0 w-full">
                  <p className="text-sm font-bold text-[#111118] dark:text-[#f5f5fa] truncate">
                    {opponentProfile.display_name}
                  </p>
                  <p className="inline-flex items-center justify-center gap-1 text-xs text-[#76768c] dark:text-[#b4b4c7] mt-0.5">
                    {opponentOnline ? (
                      <>
                        <Wifi size={12} className="text-emerald-500" />
                        <span>{oppReady ? 'Online · Ready' : 'Online'}</span>
                      </>
                    ) : (
                      <>
                        <WifiOff size={12} className="text-amber-500" />
                        <span>Reconnecting</span>
                      </>
                    )}
                  </p>
                </div>
              </>
            ) : (
              <div className="space-y-2 py-2">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-dashed border-black/20 dark:border-white/20 text-[#76768c]">
                  <Users size={22} />
                </div>
                <p className="text-xs font-semibold text-[#76768c] dark:text-[#b4b4c7]">
                  Waiting for friend
                </p>
              </div>
            )}
          </div>
        </div>

        {opponentProfile && h2h.played > 0 && (
          <p className="text-center text-xs font-semibold text-[#525266] dark:text-[#b4b4c7] tabular-nums">
            Head-to-Head History · You {h2h.my_wins} — {h2h.opp_wins} {opponentProfile.display_name}
          </p>
        )}

        {/* Primary Thumb Actions */}
        {!isCountdown ? (
          <div className="flex flex-col sm:flex-row gap-2.5">
            {!opponentProfile && (
              <button
                type="button"
                onClick={onOpenInvite}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-5 text-sm font-bold text-white shadow-brand-glow cursor-pointer active:scale-[0.99]"
              >
                <Send size={16} />
                <span>Invite Friend in DM</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                unlockDuelAudio();
                onToggleReady(!myReady);
              }}
              className={`flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl px-5 text-sm font-bold cursor-pointer transition-colors ${
                opponentProfile
                  ? myReady
                    ? 'border border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'bg-brand-gradient text-white shadow-brand-glow'
                  : 'border border-black/12 dark:border-white/15 text-[#111118] dark:text-[#f5f5fa] hover:bg-black/4 dark:hover:bg-white/6'
              }`}
            >
              <Check size={16} />
              <span>{myReady ? 'Ready (Tap to Cancel)' : "I'm Ready"}</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-2 space-y-1">
            <p className="font-display text-5xl font-extrabold text-brand-gradient tabular-nums">
              {Math.max(1, countdownSec)}
            </p>
            <p className="text-xs text-[#76768c] dark:text-[#b4b4c7]">
              Both players locked in — get ready!
            </p>
          </div>
        )}

        <ArcadeHudBar roundLabel={`Room ${room.code}`} compact />
        <LiveHypeBar
          roomKey={`duel-${room.code}`}
          userId={myProfile.id}
          senderName={myProfile.display_name}
          matchPhase="pre"
        />
        <LobbyGameHopBar
          currentGameId={room.game_kind}
          roomCode={room.code}
          onHop={onHopGame}
          incomingHop={incomingHop}
          onDismissIncomingHop={onDismissIncomingHop}
        />

        <div className="flex items-center justify-between border-t border-black/8 dark:border-white/8 pt-3 text-xs text-[#76768c] dark:text-[#b4b4c7]">
          <span>
            {opponentProfile ? 'Seat 2 of 2 filled' : 'Share code or DM link'}
            {spectatorCount > 0 ? ` · ${spectatorCount} watching` : ''}
          </span>
          <button
            type="button"
            onClick={onLeave}
            className="min-h-[40px] px-2 font-semibold hover:text-[#111118] dark:hover:text-white cursor-pointer"
          >
            Leave Room
          </button>
        </div>
      </div>
    </div>
  );
}

interface DuelWinnerSummaryProps {
  room: DuelRoomRow;
  myId: string;
  myProfile: DuelProfileLite;
  opponentProfile: DuelProfileLite | null;
  moves: DuelMoveRow[];
  h2h: DuelH2H;
  myTotalPts: number;
  oppTotalPts: number;
  myTotalMs: number;
  oppTotalMs: number;
  rematchOffer: { code: string; id: string } | null;
  onRematch: () => void;
  onAcceptRematch: (code: string) => void;
  onShareResult: () => void;
  onBackToLobby: () => void;
  rematchBusy: boolean;
  onHopGame?: (target: HopGameTarget) => void;
  incomingHop?: { label: string; route: string; fromName?: string } | null;
  onDismissIncomingHop?: () => void;
}

export function DuelWinnerSummary({
  room,
  myId,
  myProfile,
  opponentProfile,
  moves,
  h2h,
  myTotalPts,
  oppTotalPts,
  myTotalMs,
  oppTotalMs,
  rematchOffer,
  onRematch,
  onAcceptRematch,
  onShareResult,
  onBackToLobby,
  rematchBusy,
  onHopGame,
  incomingHop,
  onDismissIncomingHop,
}: DuelWinnerSummaryProps) {
  const iWon = room.winner_id === myId;
  const oppName = opponentProfile?.display_name ?? 'Opponent';
  const marginPts = Math.abs(myTotalPts - oppTotalPts);
  const wasSpeedTieBreak = myTotalPts === oppTotalPts;

  const roundNumbers = Array.from({ length: room.total_rounds }, (_, idx) => idx + 1);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151f] p-6 sm:p-7 space-y-6 text-center">
        <div className="space-y-2">
          <Crown
            size={36}
            className={`mx-auto ${iWon ? 'text-amber-500' : 'text-[#76768c] dark:text-[#9898b0]'}`}
          />
          <p className="text-xs font-medium text-[#76768c] dark:text-[#b4b4c7]">
            Final Result · {room.total_rounds} Rounds · Points &amp; Speed
          </p>
          <h2 className="font-display text-3xl font-extrabold tracking-tight text-[#111118] dark:text-[#f5f5fa]">
            {iWon ? 'You Won!' : `${oppName} Wins`}
          </h2>
          <p className="text-xs font-semibold text-[#525266] dark:text-[#b4b4c7] tabular-nums">
            {wasSpeedTieBreak
              ? `Tied at ${myTotalPts.toLocaleString()} pts — decided by fastest total speed`
              : `Winning margin: ${marginPts.toLocaleString()} pts`}
          </p>
        </div>

        {/* Side-by-side totals */}
        <div className="grid grid-cols-2 gap-3 text-left">
          <div
            className={`rounded-2xl border p-4 space-y-1.5 ${
              iWon
                ? 'border-amber-500/45 bg-amber-500/8'
                : 'border-black/8 dark:border-white/8 bg-[#f6f6fa] dark:bg-[#0b0b12]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Avatar src={myProfile.avatar_url} name={myProfile.display_name} size="sm" />
              <p className="text-xs font-bold text-[#111118] dark:text-[#f5f5fa] truncate">
                {myProfile.display_name}
              </p>
            </div>
            <p className="font-display text-2xl sm:text-3xl font-extrabold text-[#111118] dark:text-[#f5f5fa] tabular-nums">
              {myTotalPts.toLocaleString()}
              <span className="ml-1 text-xs font-semibold text-[#76768c]">pts</span>
            </p>
            <p className="inline-flex items-center gap-1 text-[11px] text-[#76768c] dark:text-[#b4b4c7] tabular-nums">
              <Zap size={11} className="text-amber-500" />
              <span>Total time: {formatMsAsSeconds(myTotalMs)}</span>
            </p>
          </div>

          <div
            className={`rounded-2xl border p-4 space-y-1.5 ${
              !iWon
                ? 'border-amber-500/45 bg-amber-500/8'
                : 'border-black/8 dark:border-white/8 bg-[#f6f6fa] dark:bg-[#0b0b12]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Avatar src={opponentProfile?.avatar_url} name={oppName} size="sm" />
              <p className="text-xs font-bold text-[#111118] dark:text-[#f5f5fa] truncate">
                {oppName}
              </p>
            </div>
            <p className="font-display text-2xl sm:text-3xl font-extrabold text-[#111118] dark:text-[#f5f5fa] tabular-nums">
              {oppTotalPts.toLocaleString()}
              <span className="ml-1 text-xs font-semibold text-[#76768c]">pts</span>
            </p>
            <p className="inline-flex items-center gap-1 text-[11px] text-[#76768c] dark:text-[#b4b4c7] tabular-nums">
              <Zap size={11} className="text-amber-500" />
              <span>Total time: {formatMsAsSeconds(oppTotalMs)}</span>
            </p>
          </div>
        </div>

        {/* Round-by-Round Matrix */}
        <div className="overflow-x-auto rounded-2xl border border-black/8 dark:border-white/8">
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr className="border-b border-black/8 dark:border-white/8 bg-[#f6f6fa] dark:bg-[#0b0b12] text-[#76768c] dark:text-[#9898b0]">
                <th className="px-3 py-2 text-left font-semibold">Round</th>
                <th className="px-3 py-2 text-right font-semibold">You</th>
                <th className="px-3 py-2 text-right font-semibold">{oppName.split(' ')[0]}</th>
              </tr>
            </thead>
            <tbody>
              {roundNumbers.map((rNum) => {
                const myMove = moves.find((m) => m.round_number === rNum && m.user_id === myId);
                const oppMove = moves.find((m) => m.round_number === rNum && m.user_id !== myId);
                return (
                  <tr
                    key={rNum}
                    className="border-b last:border-b-0 border-black/6 dark:border-white/6"
                  >
                    <td className="px-3 py-2 text-left font-semibold text-[#525266] dark:text-[#b4b4c7]">
                      R{rNum}
                    </td>
                    <td className="px-3 py-2 text-right text-[#111118] dark:text-[#f5f5fa]">
                      {myMove ? `${myMove.points_awarded} · ${formatMsAsSeconds(myMove.response_ms)}` : '—'}
                    </td>
                    <td className="px-3 py-2 text-right text-[#525266] dark:text-[#b4b4c7]">
                      {oppMove ? `${oppMove.points_awarded} · ${formatMsAsSeconds(oppMove.response_ms)}` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {h2h.played > 0 && (
          <p className="text-xs font-semibold text-[#525266] dark:text-[#b4b4c7] tabular-nums">
            Lifetime H2H · You {h2h.my_wins} — {h2h.opp_wins} {oppName}
          </p>
        )}

        {rematchOffer?.code && (
          <button
            type="button"
            onClick={() => onAcceptRematch(rematchOffer.code)}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-emerald-500/45 bg-emerald-500/12 text-sm font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer"
          >
            <RotateCcw size={16} />
            <span>Accept {oppName}&apos;s Rematch ({rematchOffer.code})</span>
          </button>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={rematchBusy}
            onClick={onRematch}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-4 text-sm font-bold text-white shadow-brand-glow cursor-pointer disabled:opacity-60"
          >
            {rematchBusy ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
            <span>Rematch</span>
          </button>
          <button
            type="button"
            onClick={onShareResult}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-black/12 dark:border-white/15 px-4 text-sm font-bold text-[#111118] dark:text-[#f5f5fa] hover:bg-black/4 dark:hover:bg-white/6 cursor-pointer"
          >
            <Send size={15} />
            <span>Share Result</span>
          </button>
          <button
            type="button"
            onClick={onBackToLobby}
            className="flex min-h-[48px] items-center justify-center rounded-2xl border border-black/12 dark:border-white/15 px-4 text-sm font-bold text-[#525266] dark:text-[#b4b4c7] hover:text-[#111118] dark:hover:text-white cursor-pointer"
          >
            New Duel
          </button>
        </div>

        <LiveHypeBar
          roomKey={`duel-${room.code}`}
          userId={myId}
          senderName={myProfile.display_name}
          matchPhase="post"
        />

        <LobbyGameHopBar
          currentGameId={room.game_kind}
          roomCode={room.code}
          onHop={onHopGame}
          incomingHop={incomingHop}
          onDismissIncomingHop={onDismissIncomingHop}
        />
      </div>
    </div>
  );
}
