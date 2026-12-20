import { Camera, CameraOff, Mic, MicOff, Radio, RefreshCw, Video, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { TournamentLiveCamState } from '../../hooks/useTournamentLiveCam';
import type { RemoteCamPeer } from '../../lib/tournamentLive';

interface DualFaceStreamStripProps {
  myUserId: string | null;
  myDisplayName: string;
  creatorId: string | null;
  cam: TournamentLiveCamState;
  remotePeers: Record<string, RemoteCamPeer>;
  onRefreshPeers?: () => void;
  onOpenStudio?: () => void;
  compact?: boolean;
}

/**
 * Symmetrical Two-Face Live Stream Card rendered inside both Creator and Opponent views.
 * Always displays Slot 1 (Creator) & Slot 2 (Opponent) side-by-side with live voices
 * (self-stream locally muted to prevent feedback; remote stream unmuted when Voice On).
 */
export function DualFaceStreamStrip({
  myUserId,
  myDisplayName,
  creatorId,
  cam,
  remotePeers,
  onRefreshPeers,
  onOpenStudio,
  compact = false,
}: DualFaceStreamStripProps) {
  const [voiceOn, setVoiceOn] = useState(true);
  const slot1VideoRef = useRef<HTMLVideoElement | null>(null);
  const slot2VideoRef = useRef<HTMLVideoElement | null>(null);

  const { slot1, slot2 } = useMemo(() => {
    const all: Array<RemoteCamPeer & { isSelf: boolean }> = Object.values(remotePeers)
      .filter((p) => p.userId !== myUserId)
      .map((p) => ({ ...p, isSelf: false }));

    if (myUserId) {
      all.push({
        userId: myUserId,
        displayName: `${myDisplayName} (You)`,
        stream: cam.camActive ? cam.stream : null,
        connected: cam.camActive && cam.viewerConnected,
        isSelf: true,
      });
    }

    // Slot 1 always prefers Creator; Slot 2 shows Opponent
    const creatorEntry = creatorId ? all.find((p) => p.userId === creatorId) ?? null : null;
    const first = creatorEntry ?? all.find((p) => p.isSelf) ?? all[0] ?? null;
    const second =
      all.find((p) => first && p.userId !== first.userId) ??
      (first && !first.isSelf ? null : all.find((p) => !p.isSelf) ?? null);

    return { slot1: first, slot2: second };
  }, [cam.camActive, cam.stream, cam.viewerConnected, creatorId, myDisplayName, myUserId, remotePeers]);

  useEffect(() => {
    const el = slot1VideoRef.current;
    if (!el) return;
    const stream = slot1?.stream ?? null;
    if (el.srcObject !== stream) el.srcObject = stream;
    el.muted = !slot1 || slot1.isSelf || !voiceOn;
    if (stream) {
      el.play().catch(() => {
        if (!el.muted) {
          el.muted = true;
          void el.play().catch(() => {});
        }
      });
    }
  }, [slot1, voiceOn]);

  useEffect(() => {
    const el = slot2VideoRef.current;
    if (!el) return;
    const stream = slot2?.stream ?? null;
    if (el.srcObject !== stream) el.srcObject = stream;
    el.muted = !slot2 || slot2.isSelf || !voiceOn;
    if (stream) {
      el.play().catch(() => {
        if (!el.muted) {
          el.muted = true;
          void el.play().catch(() => {});
        }
      });
    }
  }, [slot2, voiceOn]);

  const boxHeightClass = compact ? 'h-24 sm:h-28' : 'aspect-[4/3]';

  return (
    <div className="rounded-2xl border border-[#EC4899]/30 bg-[#12121D] p-2.5 text-white space-y-2 shadow-md">
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-pink-200">
          <Radio
            size={11}
            className={cam.camActive || slot1?.stream || slot2?.stream ? 'text-emerald-400 animate-pulse' : 'text-white/40'}
          />
          <span>Live 2-Face Stream</span>
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setVoiceOn((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
              voiceOn ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-white/65'
            }`}
            aria-label={voiceOn ? 'Mute opponent voice' : 'Unmute opponent voice'}
          >
            {voiceOn ? <Volume2 size={11} /> : <VolumeX size={11} />}
            <span>{voiceOn ? 'Voice On' : 'Muted'}</span>
          </button>

          {onRefreshPeers && (
            <button
              type="button"
              onClick={onRefreshPeers}
              title="Sync opponent stream"
              aria-label="Sync opponent stream"
              className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <RefreshCw size={10} />
            </button>
          )}
        </div>
      </div>

      {/* Side-by-Side Creator + Opponent Faces */}
      <div className="grid grid-cols-2 gap-2">
        <div className={`relative overflow-hidden rounded-xl border border-white/12 bg-[#090910] ${boxHeightClass}`}>
          <video
            ref={slot1VideoRef}
            autoPlay
            playsInline
            muted={!slot1 || slot1.isSelf || !voiceOn}
            className={`h-full w-full object-cover object-[50%_28%] ${slot1?.isSelf ? '-scale-x-100' : ''}`}
          />
          {!slot1?.stream && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-1.5 text-center">
              <CameraOff size={16} className="text-white/35 mb-0.5" />
              <p className="text-[10px] font-bold text-white/75">Creator Face</p>
              <p className="text-[9px] text-white/45">
                {slot1?.isSelf ? 'Tap Cam On below' : 'Waiting for cam'}
              </p>
            </div>
          )}
          <span className="absolute left-1.5 bottom-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-black/75 px-2 py-0.5 text-[9.5px] font-bold">
            <span
              className={`mr-1 inline-block h-1.5 w-1.5 rounded-full ${
                slot1?.stream ? 'bg-emerald-400' : 'bg-[#EC4899]'
              }`}
            />
            {slot1?.displayName ?? 'Creator'}
          </span>
        </div>

        <div className={`relative overflow-hidden rounded-xl border border-white/12 bg-[#090910] ${boxHeightClass}`}>
          <video
            ref={slot2VideoRef}
            autoPlay
            playsInline
            muted={!slot2 || slot2.isSelf || !voiceOn}
            className={`h-full w-full object-cover object-[50%_28%] ${slot2?.isSelf ? '-scale-x-100' : ''}`}
          />
          {!slot2?.stream && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-1.5 text-center">
              <CameraOff size={16} className="text-white/35 mb-0.5" />
              <p className="text-[10px] font-bold text-white/75">Opponent Face</p>
              <p className="text-[9px] text-white/45">
                {slot2?.isSelf ? 'Tap Cam On below' : 'Waiting for cam'}
              </p>
            </div>
          )}
          <span className="absolute left-1.5 bottom-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-black/75 px-2 py-0.5 text-[9.5px] font-bold">
            <span
              className={`mr-1 inline-block h-1.5 w-1.5 rounded-full ${
                slot2?.stream ? 'bg-emerald-400' : 'bg-[#7C3AED]'
              }`}
            />
            {slot2?.displayName ?? 'Opponent'}
          </span>
        </div>
      </div>

      {/* Symmetrical Controls: Camera + Mic + Record Studio */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          disabled={cam.busy}
          onClick={() => (cam.camActive ? cam.stopCamera() : void cam.startCamera())}
          className={`flex min-h-[34px] items-center justify-center gap-1 rounded-xl border px-2 text-[10.5px] font-extrabold cursor-pointer disabled:opacity-50 ${
            cam.camActive
              ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
              : 'border-white/15 bg-brand-gradient text-white'
          }`}
        >
          {cam.camActive ? <Camera size={12} /> : <CameraOff size={12} />}
          <span>{cam.busy ? '…' : cam.camActive ? 'Cam On' : 'Start Cam'}</span>
        </button>

        <button
          type="button"
          disabled={!cam.camActive}
          onClick={() => void cam.toggleMic()}
          className={`flex min-h-[34px] items-center justify-center gap-1 rounded-xl border px-2 text-[10.5px] font-extrabold cursor-pointer disabled:opacity-40 ${
            cam.micActive
              ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
              : 'border-white/12 bg-white/10 text-white/80'
          }`}
        >
          {cam.micActive ? <Mic size={12} /> : <MicOff size={12} />}
          <span>{cam.micActive ? 'Mic On' : 'Mic Off'}</span>
        </button>

        {onOpenStudio ? (
          <button
            type="button"
            onClick={onOpenStudio}
            className="flex min-h-[34px] items-center justify-center gap-1 rounded-xl border border-[#EC4899]/45 bg-[#EC4899]/20 px-2 text-[10.5px] font-extrabold text-pink-200 cursor-pointer hover:bg-[#EC4899]/30"
          >
            <Video size={12} />
            <span>Record / Studio</span>
          </button>
        ) : (
          <div className="flex items-center justify-center rounded-xl bg-white/5 text-[10px] font-bold text-white/50">
            Live Ready
          </div>
        )}
      </div>

      {cam.errorText && <p className="text-[10.5px] font-semibold text-rose-400">{cam.errorText}</p>}
    </div>
  );
}
