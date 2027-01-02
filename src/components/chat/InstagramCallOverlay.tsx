import {
  ChevronDown,
  Maximize2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useChatCall, type RemoteCallPeer } from '../../hooks/useChatCall';
import { computeSmartMediaFit } from '../../lib/cameraFraming';
import { Avatar } from '../Avatar';

function formatElapsed(connectedAtMs: number | null, nowMs: number): string {
  if (connectedAtMs === null) return '00:00';
  const totalSec = Math.max(0, Math.floor((nowMs - connectedAtMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function StreamVideo({
  stream,
  muted = false,
  mirrored = false,
  className = '',
}: {
  stream: MediaStream | null;
  muted?: boolean;
  mirrored?: boolean;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ambientRef = useRef<HTMLVideoElement | null>(null);
  const [videoSize, setVideoSize] = useState({ w: 0, h: 0 });
  const [boxSize, setBoxSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = videoRef.current;
    if (el) {
      if (el.srcObject !== stream) el.srcObject = stream;
      if (stream) void el.play().catch(() => {});
    }
    const amb = ambientRef.current;
    if (amb) {
      if (amb.srcObject !== stream) amb.srcObject = stream;
      if (stream) void amb.play().catch(() => {});
    }
    if (!stream) setVideoSize({ w: 0, h: 0 });
  }, [stream]);

  useEffect(() => {
    const node = wrapRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const r = node.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setBoxSize({ w: r.width, h: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const smartFit = computeSmartMediaFit(videoSize.w, videoSize.h, boxSize.w, boxSize.h, 1);

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden bg-[#0E0E16]">
      {smartFit.useAmbientBackdrop && (
        <video
          ref={ambientRef}
          autoPlay
          playsInline
          muted
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 h-full w-full scale-115 object-cover blur-2xl opacity-55 ${
            mirrored ? '-scale-x-100' : ''
          }`}
        />
      )}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (v.videoWidth > 0 && v.videoHeight > 0) {
            setVideoSize({ w: v.videoWidth, h: v.videoHeight });
          }
        }}
        onResize={(e) => {
          const v = e.currentTarget;
          if (v.videoWidth > 0 && v.videoHeight > 0) {
            setVideoSize({ w: v.videoWidth, h: v.videoHeight });
          }
        }}
        style={{
          objectFit: smartFit.objectFit,
          objectPosition: smartFit.objectPosition,
          transform: [
            mirrored ? 'scaleX(-1)' : '',
            Math.abs(smartFit.scale - 1) > 0.005 ? `scale(${smartFit.scale})` : '',
          ]
            .filter(Boolean)
            .join(' ') || undefined,
        }}
        className={`relative ${className}`}
      />
    </div>
  );
}

function RemoteAudioSink({ stream, muted }: { stream: MediaStream | null; muted: boolean }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    if (!stream) return;

    const tryPlay = () => {
      void el.play().catch(() => {});
    };

    el.play().catch(() => {
      const unlock = () => {
        tryPlay();
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      };
      window.addEventListener('pointerdown', unlock, { once: true });
      window.addEventListener('keydown', unlock, { once: true });
    });
  }, [stream]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = muted;
      if (!muted && audioRef.current.srcObject) {
        void audioRef.current.play().catch(() => {});
      }
    }
  }, [muted]);

  return <audio ref={audioRef} autoPlay playsInline muted={muted} className="hidden" />;
}

function RemotePeerStageTile({
  peer,
  singlePeer,
}: {
  peer: RemoteCallPeer;
  singlePeer: boolean;
}) {
  const hasLiveVideo =
    peer.videoEnabled &&
    Boolean(peer.stream?.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'));

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-[#12121D] ${
        singlePeer ? 'h-full w-full' : 'h-full w-full rounded-2xl border border-white/10'
      }`}
    >
      {hasLiveVideo && peer.stream ? (
        <StreamVideo
          stream={peer.stream}
          muted
          className="h-full w-full"
        />
      ) : (
        <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden px-4 text-center">
          {peer.avatarUrl && (
            <img
              src={peer.avatarUrl}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-20 blur-3xl"
            />
          )}
          <div className="relative z-10 flex flex-col items-center gap-3">
            <Avatar src={peer.avatarUrl} name={peer.displayName} size={singlePeer ? 'xl' : 'lg'} ring />
            <div className="space-y-1">
              <p className="font-display text-base font-bold text-white drop-shadow">
                {peer.displayName}
              </p>
              {!peer.audioEnabled && (
                <p className="inline-flex items-center gap-1 text-xs font-medium text-white/75">
                  <MicOff size={12} className="text-rose-400" />
                  <span>Muted</span>
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Subtle corner badge for group tiles or muted state during video */}
      {hasLiveVideo && (!singlePeer || !peer.audioEnabled) && (
        <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-1.5 rounded-xl bg-black/55 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-md">
          {!singlePeer && <span className="truncate max-w-[120px]">{peer.displayName}</span>}
          {!peer.audioEnabled && <MicOff size={13} className="text-rose-400 shrink-0" />}
        </div>
      )}
    </div>
  );
}

export function InstagramCallOverlay() {
  const { user } = useAuth();
  const {
    phase,
    activeCall,
    incomingCall,
    localStream,
    remotePeers,
    micEnabled,
    camEnabled,
    speakerMuted,
    facingMode,
    minimized,
    setMinimized,
    acceptIncomingCall,
    declineIncomingCall,
    endCall,
    toggleMic,
    toggleCamera,
    flipCamera,
    toggleSpeaker,
  } = useChatCall();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyAction, setBusyAction] = useState(false);

  useEffect(() => {
    if (phase !== 'connected' || !activeCall?.connectedAtMs) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeCall?.connectedAtMs, phase]);

  useEffect(() => {
    if (!activeCall || minimized || phase === 'idle' || phase === 'incoming') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMinimized(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeCall, minimized, phase, setMinimized]);

  const anyPeerReconnecting = remotePeers.some(
    (p) => p.connectionState === 'disconnected' || p.connectionState === 'failed'
  );

  const primaryOther =
    activeCall?.participants.find((p) => p.userId !== user?.id) ??
    activeCall?.participants[0] ??
    null;

  const statusLabel = (() => {
    if (!activeCall) return '';
    if (phase === 'outgoing') return 'Ringing…';
    if (phase === 'connecting') return 'Connecting…';
    if (phase === 'connected') return formatElapsed(activeCall.connectedAtMs, nowMs);
    return 'Calling…';
  })();

  const hasLocalVideo =
    camEnabled &&
    Boolean(localStream?.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'));

  return (
    <>
      {/* Always-mounted remote audio playback sinks so minimizing or hiding video never mutes audio */}
      {remotePeers.map((peer) => (
        <RemoteAudioSink key={`audio-${peer.userId}`} stream={peer.stream} muted={speakerMuted} />
      ))}

      {/* Incoming Call Fullscreen Modal */}
      <AnimatePresence>
        {phase === 'incoming' && incomingCall && (
          <motion.div
            key="incoming-call-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            aria-label={`Incoming ${incomingCall.mode} call from ${incomingCall.caller.displayName}`}
            className="fixed inset-0 z-[80] flex flex-col items-center justify-between overflow-hidden bg-[#0A0A12] px-6 py-12 text-white"
          >
            {/* Atmospheric blurred backdrop */}
            {incomingCall.caller.avatarUrl && (
              <img
                src={incomingCall.caller.avatarUrl}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-30 blur-3xl"
              />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/65 via-[#120D1F]/55 to-black/85" />

            <div className="relative z-10 mt-6 flex flex-col items-center text-center space-y-5">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-white/80">
                {incomingCall.mode === 'video' ? (
                  <Video size={14} className="text-[#EC4899]" />
                ) : (
                  <Phone size={14} className="text-emerald-400" />
                )}
                <span>
                  {incomingCall.mode === 'video' ? 'Incoming video call' : 'Incoming audio call'}
                </span>
              </div>

              <div className="relative flex items-center justify-center py-4">
                <span className="absolute h-36 w-36 rounded-full border border-[#EC4899]/35 animate-ping motion-reduce:animate-none" />
                <span className="absolute h-44 w-44 rounded-full border border-[#7C3AED]/25" />
                <Avatar
                  src={incomingCall.caller.avatarUrl}
                  name={incomingCall.caller.displayName}
                  size="xl"
                  ring
                />
              </div>

              <div className="space-y-1.5">
                <h2 className="font-display text-2xl font-extrabold tracking-tight text-white">
                  {incomingCall.caller.displayName}
                </h2>
                {incomingCall.isGroup && (
                  <p className="text-sm font-medium text-white/75">in {incomingCall.title}</p>
                )}
              </div>
            </div>

            <div className="relative z-10 mb-4 flex w-full max-w-[300px] items-center justify-around">
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={async () => {
                    setBusyAction(true);
                    await declineIncomingCall();
                    setBusyAction(false);
                  }}
                  aria-label="Decline call"
                  className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-500 text-white shadow-xl transition-transform active:scale-95 hover:bg-rose-600 cursor-pointer"
                >
                  <PhoneOff size={26} />
                </button>
                <span className="text-xs font-semibold text-white/85">Decline</span>
              </div>

              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={async () => {
                    setBusyAction(true);
                    await acceptIncomingCall();
                    setBusyAction(false);
                  }}
                  aria-label="Accept call"
                  className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white shadow-xl transition-transform active:scale-95 hover:bg-emerald-600 cursor-pointer"
                >
                  {incomingCall.mode === 'video' ? <Video size={26} /> : <Phone size={26} />}
                </button>
                <span className="text-xs font-semibold text-white/85">Accept</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active Call: Fullscreen Theater OR Floating Mini-PiP */}
      {activeCall && phase !== 'idle' && phase !== 'incoming' && (
        <>
          {minimized ? (
            /* Minimized Instagram-style Floating PiP Card */
            <div
              role="region"
              aria-label="Minimized call window"
              className="fixed right-3 top-16 z-[75] w-36 overflow-hidden rounded-2xl border border-white/20 bg-[#12121E]/95 text-white shadow-2xl backdrop-blur-xl"
            >
              <button
                type="button"
                onClick={() => setMinimized(false)}
                aria-label="Expand call"
                className="relative block h-44 w-full text-left cursor-pointer"
              >
                {remotePeers[0]?.videoEnabled && remotePeers[0]?.stream ? (
                  <StreamVideo
                    stream={remotePeers[0].stream}
                    muted
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#1E1430] to-[#0E0E17] px-2 text-center">
                    <Avatar
                      src={remotePeers[0]?.avatarUrl ?? primaryOther?.avatarUrl}
                      name={remotePeers[0]?.displayName ?? activeCall.title}
                      size="md"
                      ring
                    />
                    <p className="w-full truncate text-xs font-bold text-white">
                      {activeCall.title}
                    </p>
                  </div>
                )}

                <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/75 to-transparent px-2.5 py-2">
                  <span className="text-[11px] font-bold text-white tabular-nums">
                    {statusLabel}
                  </span>
                  <Maximize2 size={13} className="text-white/85" />
                </div>
              </button>

              <div className="flex items-center justify-around border-t border-white/10 bg-black/70 px-1.5 py-1.5">
                <button
                  type="button"
                  onClick={toggleMic}
                  aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                  className={`flex h-9 w-9 items-center justify-center rounded-full cursor-pointer ${
                    micEnabled ? 'bg-white/15 text-white' : 'bg-white text-[#111118]'
                  }`}
                >
                  {micEnabled ? <Mic size={16} /> : <MicOff size={16} />}
                </button>
                <button
                  type="button"
                  onClick={() => void endCall()}
                  aria-label="End call"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-500 text-white cursor-pointer"
                >
                  <PhoneOff size={16} />
                </button>
              </div>
            </div>
          ) : (
            /* Fullscreen Active Call View */
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Active ${activeCall.mode} call with ${activeCall.title}`}
              className="fixed inset-0 z-[78] flex flex-col justify-between overflow-hidden bg-[#090910] text-white select-none"
            >
              {/* Main Remote Video / Avatar Stage */}
              <div className="absolute inset-0">
                {remotePeers.length === 0 ? (
                  <div className="relative flex h-full w-full flex-col items-center justify-center px-6 text-center">
                    {(primaryOther?.avatarUrl || activeCall.isGroup) && primaryOther?.avatarUrl && (
                      <img
                        src={primaryOther.avatarUrl}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-20 blur-3xl"
                      />
                    )}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-[#170F26]/45 to-black/80" />
                    <div className="relative z-10 flex flex-col items-center gap-4">
                      <div className="relative flex items-center justify-center py-3">
                        {phase === 'outgoing' && (
                          <>
                            <span className="absolute h-36 w-36 rounded-full border border-[#EC4899]/35 animate-ping motion-reduce:animate-none" />
                            <span className="absolute h-44 w-44 rounded-full border border-[#7C3AED]/25" />
                          </>
                        )}
                        <Avatar
                          src={primaryOther?.avatarUrl}
                          name={activeCall.title}
                          size="xl"
                          ring
                        />
                      </div>
                      <div className="space-y-1">
                        <h2 className="font-display text-2xl font-extrabold text-white">
                          {activeCall.title}
                        </h2>
                        <p className="text-sm font-medium text-white/75 tabular-nums">
                          {statusLabel}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : remotePeers.length === 1 ? (
                  <RemotePeerStageTile peer={remotePeers[0]} singlePeer />
                ) : (
                  <div
                    className={`grid h-full w-full gap-1.5 p-2 pt-20 pb-36 ${
                      remotePeers.length <= 2
                        ? 'grid-cols-1 sm:grid-cols-2'
                        : 'grid-cols-2'
                    }`}
                  >
                    {remotePeers.map((peer) => (
                      <RemotePeerStageTile key={peer.userId} peer={peer} singlePeer={false} />
                    ))}
                  </div>
                )}
              </div>

              {/* Top Overlay Bar with Readability Scrim */}
              <header className="relative z-20 flex items-center justify-between bg-gradient-to-b from-black/75 via-black/35 to-transparent px-4 pt-safe pb-8">
                <button
                  type="button"
                  onClick={() => setMinimized(true)}
                  aria-label="Minimize call"
                  className="mt-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md hover:bg-white/25 cursor-pointer"
                >
                  <ChevronDown size={22} />
                </button>

                <div className="mt-3 flex min-w-0 flex-col items-center text-center px-2">
                  <p className="truncate max-w-[200px] font-display text-sm font-bold text-white drop-shadow">
                    {activeCall.title}
                  </p>
                  <p className="text-xs font-semibold text-white/80 tabular-nums drop-shadow">
                    {anyPeerReconnecting ? 'Reconnecting…' : statusLabel}
                  </p>
                </div>

                {hasLocalVideo ? (
                  <button
                    type="button"
                    onClick={() => void flipCamera()}
                    aria-label="Switch camera"
                    className="mt-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md hover:bg-white/25 cursor-pointer"
                  >
                    <RefreshCw size={18} />
                  </button>
                ) : (
                  <div className="mt-3 h-11 w-11" />
                )}
              </header>

              {/* Floating Mirrored Corner Self-Preview */}
              {hasLocalVideo && localStream && (
                <button
                  type="button"
                  onClick={() => void flipCamera()}
                  aria-label="Your camera preview, tap to flip camera"
                  className="absolute bottom-32 right-4 z-20 h-40 w-28 overflow-hidden rounded-2xl border-2 border-white/25 bg-black shadow-2xl transition-transform active:scale-95 sm:h-48 sm:w-32 cursor-pointer"
                >
                  <StreamVideo
                    stream={localStream}
                    muted
                    mirrored={facingMode === 'user'}
                    className="h-full w-full"
                  />
                  {!micEnabled && (
                    <span className="absolute bottom-2 left-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-rose-400">
                      <MicOff size={12} />
                    </span>
                  )}
                </button>
              )}

              {/* Bottom Instagram-Style Frosted Control Dock */}
              <footer className="relative z-20 flex flex-col items-center bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pb-8 pt-10 pb-safe">
                <div className="flex w-full max-w-[360px] items-center justify-around rounded-3xl border border-white/15 bg-black/55 px-3 py-3 backdrop-blur-xl shadow-2xl">
                  <button
                    type="button"
                    onClick={() => void toggleCamera()}
                    aria-label={camEnabled ? 'Turn off camera' : 'Turn on camera'}
                    className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors cursor-pointer ${
                      camEnabled
                        ? 'bg-white/20 text-white hover:bg-white/30'
                        : 'bg-white text-[#111118]'
                    }`}
                  >
                    {camEnabled ? <Video size={21} /> : <VideoOff size={21} />}
                  </button>

                  <button
                    type="button"
                    onClick={toggleMic}
                    aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                    className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors cursor-pointer ${
                      micEnabled
                        ? 'bg-white/20 text-white hover:bg-white/30'
                        : 'bg-white text-[#111118]'
                    }`}
                  >
                    {micEnabled ? <Mic size={21} /> : <MicOff size={21} />}
                  </button>

                  <button
                    type="button"
                    onClick={toggleSpeaker}
                    aria-label={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                    className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors cursor-pointer ${
                      !speakerMuted
                        ? 'bg-white/20 text-white hover:bg-white/30'
                        : 'bg-white text-[#111118]'
                    }`}
                  >
                    {speakerMuted ? <VolumeX size={21} /> : <Volume2 size={21} />}
                  </button>

                  <button
                    type="button"
                    onClick={() => void endCall()}
                    aria-label="End call"
                    className="flex h-12 w-14 items-center justify-center rounded-full bg-rose-500 text-white shadow-lg transition-transform active:scale-95 hover:bg-rose-600 cursor-pointer"
                  >
                    <PhoneOff size={22} />
                  </button>
                </div>
              </footer>
            </div>
          )}
        </>
      )}
    </>
  );
}
