import { useCallback, useEffect, useRef, useState } from 'react';
import {
  acquireStreamWithFallback,
  getRealtimeVideoConstraints,
  normalizeCameraHardwareZoom,
} from '../lib/cameraFraming';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  applyCompressedSenderParams,
  fetchTournamentRtcConfig,
  getCompressionPreset,
  type CompressionPresetId,
  type LiveCamHelloPayload,
  type LiveRtcSignalPayload,
} from '../lib/tournamentLive';
import {
  acquireTournamentSignalBus,
  type TournamentSignalBusHandle,
} from '../lib/tournamentSignalBus';

export interface TournamentLiveCamState {
  camActive: boolean;
  micActive: boolean;
  busy: boolean;
  errorText: string | null;
  viewerConnected: boolean;
  stream: MediaStream | null;
  startCamera: () => Promise<void>;
  stopCamera: () => void;
  toggleMic: () => Promise<void>;
}

/**
 * Room-level live camera & optional mic broadcaster.
 * Uses the shared per-tournament signal bus so sending and receiving in the same tab
 * never collide, isolates ICE candidates by `forSide`, and announces presence periodically
 * so every joining opponent/host receives the live face & voice stream automatically.
 */
export function useTournamentLiveCam(params: {
  tournamentId: string | null;
  userId: string | null;
  displayName: string;
  avatarUrl?: string | null;
  presetId?: CompressionPresetId;
  enabled?: boolean;
}): TournamentLiveCamState {
  const { tournamentId, userId, displayName, avatarUrl, presetId = 'balanced', enabled = true } =
    params;

  const [camActive, setCamActive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [viewerConnected, setViewerConnected] = useState(false);
  const [streamState, setStreamState] = useState<MediaStream | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioTrackRef = useRef<MediaStreamTrack | null>(null);
  const busRef = useRef<TournamentSignalBusHandle | null>(null);
  const unsubFnsRef = useRef<Array<() => void>>([]);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const helloTimerRef = useRef<number | null>(null);
  const activeRef = useRef(false);

  const refreshViewerConnectedState = useCallback(() => {
    let anyConnected = false;
    pcsRef.current.forEach((pc) => {
      if (pc.connectionState === 'connected' || pc.iceConnectionState === 'connected') {
        anyConnected = true;
      }
    });
    setViewerConnected(anyConnected);
  }, []);

  const stopCamera = useCallback(() => {
    activeRef.current = false;
    setCamActive(false);
    setMicActive(false);
    setViewerConnected(false);
    setStreamState(null);

    if (helloTimerRef.current !== null) {
      window.clearInterval(helloTimerRef.current);
      helloTimerRef.current = null;
    }

    unsubFnsRef.current.forEach((fn) => fn());
    unsubFnsRef.current = [];

    pcsRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {
        // ignore
      }
    });
    pcsRef.current.clear();
    pendingIceRef.current.clear();

    if (audioTrackRef.current) {
      audioTrackRef.current.stop();
      audioTrackRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (busRef.current) {
      const bus = busRef.current;
      busRef.current = null;
      if (userId) {
        void bus.send('cam:leave', { userId });
      }
      bus.release();
    }
  }, [userId]);

  useEffect(() => {
    if (!enabled) {
      stopCamera();
    }
  }, [enabled, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera, tournamentId]);

  const sendOfferToPeer = useCallback(
    async (viewerUserId: string, forceRefreshIce = false) => {
      const stream = streamRef.current;
      const bus = busRef.current;
      if (!stream || !bus || !activeRef.current || !userId || viewerUserId === userId) return;

      const existing = pcsRef.current.get(viewerUserId);
      if (existing) {
        try {
          existing.close();
        } catch {
          // ignore
        }
        pcsRef.current.delete(viewerUserId);
      }
      pendingIceRef.current.delete(viewerUserId);

      const rtcConfig = await fetchTournamentRtcConfig(forceRefreshIce);
      if (!activeRef.current || !streamRef.current || !busRef.current) return;

      const preset = getCompressionPreset(presetId);
      const pc = new RTCPeerConnection(rtcConfig);
      pcsRef.current.set(viewerUserId, pc);

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.onicecandidate = (e) => {
        if (!e.candidate || !busRef.current) return;
        const payload: LiveRtcSignalPayload = {
          fromUserId: userId,
          toUserId: viewerUserId,
          forSide: 'answerer',
          candidate: e.candidate.toJSON(),
        };
        void busRef.current.send('rtc:ice', payload);
      };

      pc.onconnectionstatechange = () => {
        refreshViewerConnectedState();
        if (pc.connectionState === 'failed' && activeRef.current) {
          window.setTimeout(() => {
            if (activeRef.current && pcsRef.current.get(viewerUserId) === pc) {
              void sendOfferToPeer(viewerUserId, true);
            }
          }, 1200);
        }
      };

      const offer = await pc.createOffer({ offerToReceiveAudio: false, offerToReceiveVideo: false });
      await pc.setLocalDescription(offer);
      await applyCompressedSenderParams(pc, preset);

      const payload: LiveRtcSignalPayload = {
        fromUserId: userId,
        toUserId: viewerUserId,
        forSide: 'answerer',
        sdp: pc.localDescription?.toJSON() ?? offer,
      };
      await bus.send('rtc:offer', payload);
    },
    [presetId, refreshViewerConnectedState, userId]
  );

  const startCamera = useCallback(async () => {
    if (!enabled) {
      setErrorText('Live stream is currently turned off by Admin.');
      return;
    }
    if (!tournamentId || !userId || !isSupabaseConfigured || !navigator.mediaDevices?.getUserMedia) {
      setErrorText('Camera is not supported on this browser.');
      return;
    }
    if (activeRef.current) return;
    setBusy(true);
    setErrorText(null);

    try {
      const preset = getCompressionPreset(presetId);
      const { stream } = await acquireStreamWithFallback({
        wantVideo: true,
        wantAudio: false,
        facingMode: 'user',
        videoConstraints: getRealtimeVideoConstraints('user', {
          idealWidth: preset.camWidth,
          idealHeight: preset.camHeight,
          idealFps: preset.fps,
        }),
      });

      streamRef.current = stream;
      void normalizeCameraHardwareZoom(stream.getVideoTracks()[0]);
      activeRef.current = true;
      setStreamState(stream);
      setCamActive(true);
      setMicActive(false);

      void fetchTournamentRtcConfig();

      const bus = acquireTournamentSignalBus(tournamentId);
      if (!bus) {
        stopCamera();
        return;
      }
      busRef.current = bus;

      const emitHello = () => {
        if (!activeRef.current || !busRef.current) return;
        const hello: LiveCamHelloPayload = {
          userId,
          displayName,
          avatarUrl,
          presetId,
        };
        void busRef.current.send('cam:hello', hello);
      };

      unsubFnsRef.current = [
        bus.on('admin:request-cam', (raw) => {
          const data = raw as
            | { adminUserId?: string; targetUserId?: string; force?: boolean }
            | undefined;
          const viewerId = String(data?.adminUserId ?? '');
          const targetId = String(data?.targetUserId ?? '');
          const force = Boolean(data?.force);
          if (!viewerId || viewerId === userId) return;
          if (targetId && targetId !== userId) return;
          const existing = pcsRef.current.get(viewerId);
          // Respect connecting/connected state during background polling so slow
          // mobile networks never get trapped in a 5-second PC reset loop
          if (
            !force &&
            existing &&
            (existing.connectionState === 'connected' ||
              existing.connectionState === 'connecting' ||
              existing.connectionState === 'new')
          ) {
            return;
          }
          void sendOfferToPeer(viewerId, force);
        }),
        bus.on('rtc:answer', async (raw) => {
          const data = raw as LiveRtcSignalPayload;
          if (!data || data.toUserId !== userId || !data.sdp) return;
          if (data.forSide && data.forSide !== 'offerer') return;
          const pc = pcsRef.current.get(data.fromUserId);
          if (!pc) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            await applyCompressedSenderParams(pc, getCompressionPreset(presetId));
            const queued = pendingIceRef.current.get(data.fromUserId) ?? [];
            pendingIceRef.current.delete(data.fromUserId);
            for (const c of queued) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(c));
              } catch {
                // ignore
              }
            }
          } catch {
            // ignore stale SDP
          }
        }),
        bus.on('rtc:ice', async (raw) => {
          const data = raw as LiveRtcSignalPayload;
          if (!data || data.toUserId !== userId || !data.candidate) return;
          // Strictly isolate outgoing offerer ICE from any simultaneous receiver PC
          if (data.forSide && data.forSide !== 'offerer') return;
          const pc = pcsRef.current.get(data.fromUserId);
          if (!pc || !pc.remoteDescription) {
            const list = pendingIceRef.current.get(data.fromUserId) ?? [];
            list.push(data.candidate);
            pendingIceRef.current.set(data.fromUserId, list);
            return;
          }
          try {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
          } catch {
            // ignore late ICE
          }
        }),
        bus.onSubscribed(() => {
          window.setTimeout(() => {
            emitHello();
          }, 220);
        }),
      ];

      // Always keep announcing presence periodically while live so late-joining Creator/Opponent sees us
      if (helloTimerRef.current !== null) window.clearInterval(helloTimerRef.current);
      helloTimerRef.current = window.setInterval(() => {
        if (activeRef.current) {
          emitHello();
        }
      }, 5000);
    } catch {
      setErrorText('Camera permission denied or unavailable.');
      stopCamera();
    } finally {
      setBusy(false);
    }
  }, [avatarUrl, displayName, presetId, sendOfferToPeer, stopCamera, tournamentId, userId]);

  const toggleMic = useCallback(async () => {
    const stream = streamRef.current;
    if (!stream || !activeRef.current) return;

    if (micActive && audioTrackRef.current) {
      audioTrackRef.current.enabled = false;
      audioTrackRef.current.stop();
      stream.removeTrack(audioTrackRef.current);
      audioTrackRef.current = null;
      setMicActive(false);
      setStreamState(new MediaStream(stream.getTracks()));
      pcsRef.current.forEach((_pc, viewerId) => {
        void sendOfferToPeer(viewerId);
      });
      return;
    }

    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      const track = audioStream.getAudioTracks()[0];
      if (!track) return;
      audioTrackRef.current = track;
      stream.addTrack(track);
      setMicActive(true);
      setErrorText(null);
      setStreamState(new MediaStream(stream.getTracks()));
      pcsRef.current.forEach((_pc, viewerId) => {
        void sendOfferToPeer(viewerId);
      });
    } catch {
      setErrorText('Microphone permission denied or unavailable.');
    }
  }, [micActive, sendOfferToPeer]);

  return {
    camActive,
    micActive,
    busy,
    errorText,
    viewerConnected,
    stream: streamState,
    startCamera,
    stopCamera,
    toggleMic,
  };
}
