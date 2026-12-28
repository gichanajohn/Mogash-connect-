import { Camera, CameraOff, Mic, MicOff, Radio } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useGamesLiveStreamFlag } from '../../hooks/useGamesLiveStreamFlag';
import type { TournamentLiveCamState } from '../../hooks/useTournamentLiveCam';

interface PlayerLiveCamControlProps {
  cam: TournamentLiveCamState;
  compact?: boolean;
}

/**
 * Controlled opt-in camera + optional mic UI backed by useTournamentLiveCam.
 * Because the stream lives at the SuperTournament room level, players can stay
 * live continuously across Lobby -> Countdown -> Round -> Spectator mode.
 */
export function PlayerLiveCamControl({ cam, compact = false }: PlayerLiveCamControlProps) {
  const { enabled: gamesLiveStreamEnabled } = useGamesLiveStreamFlag();
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = cam.camActive && gamesLiveStreamEnabled ? cam.stream : null;
    }
  }, [cam.camActive, cam.stream, gamesLiveStreamEnabled]);

  if (!gamesLiveStreamEnabled) return null;

  if (compact) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          {cam.camActive ? (
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="h-9 w-12 shrink-0 rounded-lg object-cover object-[50%_28%] bg-black -scale-x-100 border border-emerald-500/60"
            />
          ) : (
            <div className="flex h-9 w-12 shrink-0 items-center justify-center rounded-lg bg-black/5 dark:bg-white/8 text-[#76768C]">
              <CameraOff size={15} />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-[11px] font-bold truncate flex items-center gap-1">
              {cam.camActive && <Radio size={11} className="text-emerald-500 animate-pulse" />}
              <span>
                {cam.camActive
                  ? cam.viewerConnected
                    ? 'Live Cam Streaming'
                    : 'Live Cam Ready'
                  : 'Host Live Cam'}
              </span>
            </p>
            <p className="text-[10px] text-[#76768C] truncate">
              {cam.camActive
                ? `Compressed · 200 kbps${cam.micActive ? ' · Mic ON' : ' · Mic off'}`
                : 'Tap to share face with Host Studio'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {cam.camActive && (
            <button
              type="button"
              onClick={() => void cam.toggleMic()}
              aria-label={cam.micActive ? 'Mute microphone' : 'Unmute microphone'}
              className={`flex h-8 w-8 items-center justify-center rounded-full cursor-pointer ${
                cam.micActive
                  ? 'bg-emerald-500/20 text-emerald-500'
                  : 'bg-black/6 dark:bg-white/10 text-[#76768C]'
              }`}
            >
              {cam.micActive ? <Mic size={14} /> : <MicOff size={14} />}
            </button>
          )}
          <button
            type="button"
            disabled={cam.busy}
            onClick={() => (cam.camActive ? cam.stopCamera() : void cam.startCamera())}
            className={`rounded-full px-3 py-1.5 text-[11px] font-bold cursor-pointer ${
              cam.camActive ? 'bg-rose-500/15 text-rose-500' : 'bg-brand-gradient text-white'
            }`}
          >
            {cam.busy ? '…' : cam.camActive ? 'Stop' : 'Go Live'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {cam.camActive ? (
            <Camera size={16} className="text-emerald-500 shrink-0" />
          ) : (
            <CameraOff size={16} className="text-[#76768C] shrink-0" />
          )}
          <div className="min-w-0">
            <p className="text-xs font-bold truncate">
              {cam.camActive
                ? cam.viewerConnected
                  ? 'Your Face Cam is Live on Host Studio'
                  : 'Camera Ready — Stays Live During Rounds'
                : 'Tournament Live Face Cam (Optional)'}
            </p>
            <p className="text-[10.5px] text-[#76768C]">
              Compressed stream (200 kbps · 12 fps) · Stays on between Lobby &amp; Quiz
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={cam.busy}
          onClick={() => (cam.camActive ? cam.stopCamera() : void cam.startCamera())}
          className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-bold cursor-pointer transition-all ${
            cam.camActive
              ? 'border border-rose-500/30 bg-rose-500/10 text-rose-500'
              : 'bg-brand-gradient text-white shadow-sm'
          }`}
        >
          {cam.busy ? 'Starting…' : cam.camActive ? 'Stop Cam' : 'Go Live'}
        </button>
      </div>

      {cam.camActive && (
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-3 min-w-0">
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="h-16 w-24 shrink-0 rounded-xl object-cover object-[50%_28%] bg-black -scale-x-100 border border-emerald-500/50"
            />
            <div className="text-[11px] text-[#76768C] space-y-0.5 min-w-0">
              <p className="font-bold text-emerald-500 flex items-center gap-1">
                <Radio size={11} className="animate-pulse shrink-0" />
                <span className="truncate">
                  {cam.viewerConnected ? 'Connected to Host Monitor' : 'Broadcasting presence…'}
                </span>
              </p>
              <p className="truncate">
                {cam.micActive ? 'Mic ON · Live voice active' : 'Mic OFF · Video only'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void cam.toggleMic()}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-bold cursor-pointer ${
              cam.micActive
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500'
                : 'border-black/10 dark:border-white/12 text-[#76768C]'
            }`}
          >
            {cam.micActive ? <Mic size={13} /> : <MicOff size={13} />}
            <span>{cam.micActive ? 'Mic On' : 'Mic Off'}</span>
          </button>
        </div>
      )}

      {cam.errorText && <p className="text-[11px] font-semibold text-rose-500">{cam.errorText}</p>}
    </div>
  );
}
