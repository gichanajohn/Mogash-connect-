import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  applyCompressedSenderParams,
  getCompressionPreset,
  getTournamentLiveChannelName,
  TOURNAMENT_RTC_CONFIG,
  type CompressionPresetId,
  type LiveCamHelloPayload,
  type LiveRtcSignalPayload,
} from '../lib/tournamentLive';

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
 * Room-level live camera & optional mic controller.
 * Keeps the player's WebRTC stream alive seamlessly across Lobby → Countdown → Round → Spectator
 * instead of unmounting when entering/exiting a quiz screen.
 */
export function useTournamentLiveCam(params: {
  tournamentId: string | null;
  userId: string | null;
  displayName: string;
  avatarUrl?: string | null;
  presetId?: CompressionPresetId;
}): TournamentLiveCamState {
  const { tournamentId, userId, displayName, avatarUrl, presetId = 'balanced' } = params;

  const [camActive, setCamActive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [viewerConnected, setViewerConnected] = useState(false);
  const [streamState, setStreamState] = useState<MediaStream | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioTrackRef = useRef<MediaStreamTrack | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const activeRef = useRef(false);

  const stopCamera = useCallback(() => {
    activeRef.current = false;
    setCamActive(false);
    setMicActive(false);
    setViewerConnected(false);
    setStreamState(null);

    pcsRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {
        // ignore
      }
    });
    pcsRef.current.clear();

    if (audioTrackRef.current) {
      audioTrackRef.current.stop();
      audioTrackRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (channelRef.current) {
      if (userId) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'cam:leave',
          payload: { userId },
        });
      }
      void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
  }, [userId]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera, tournamentId]);

  const sendOfferToAdmin = useCallback(
    async (adminUserId: string) => {
      const stream = streamRef.current;
      const channel = channelRef.current;
      if (!stream || !channel || !activeRef.current || !userId) return;

      const existing = pcsRef.current.get(adminUserId);
      if (existing) {
        try {
          existing.close();
        } catch {
          // ignore
        }
        pcsRef.current.delete(adminUserId);
      }

      const preset = getCompressionPreset(presetId);
      const pc = new RTCPeerConnection(TOURNAMENT_RTC_CONFIG);
      pcsRef.current.set(adminUserId, pc);

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.onicecandidate = (e) => {
        if (!e.candidate || !channelRef.current) return;
        const payload: LiveRtcSignalPayload = {
          fromUserId: userId,
          toUserId: adminUserId,
          candidate: e.candidate.toJSON(),
        };
        void channelRef.current.send({ type: 'broadcast', event: 'rtc:ice', payload });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setViewerConnected(true);
        } else if (
          pc.connectionState === 'disconnected' ||
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed'
        ) {
          setViewerConnected(false);
        }
      };

      const offer = await pc.createOffer({ offerToReceiveAudio: false, offerToReceiveVideo: false });
      await pc.setLocalDescription(offer);
      await applyCompressedSenderParams(pc, preset);

      const payload: LiveRtcSignalPayload = {
        fromUserId: userId,
        toUserId: adminUserId,
        sdp: pc.localDescription?.toJSON() ?? offer,
      };
      await channel.send({ type: 'broadcast', event: 'rtc:offer', payload });
    },
    [presetId, userId]
  );

  const startCamera = useCallback(async () => {
    if (!tournamentId || !userId || !isSupabaseConfigured || !navigator.mediaDevices?.getUserMedia) {
      setErrorText('Camera is not supported on this browser.');
      return;
    }
    setBusy(true);
    setErrorText(null);

    try {
      const preset = getCompressionPreset(presetId);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: preset.camWidth, max: 480 },
          height: { ideal: preset.camHeight, max: 360 },
          frameRate: { ideal: preset.fps, max: 15 },
        },
        audio: false,
      });

      streamRef.current = stream;
      activeRef.current = true;
      setStreamState(stream);
      setCamActive(true);
      setMicActive(false);

      const channel = supabase.channel(getTournamentLiveChannelName(tournamentId), {
        config: { broadcast: { self: false } },
      });
      channelRef.current = channel;

      channel
        .on('broadcast', { event: 'admin:request-cam' }, (msg) => {
          const adminId = String((msg.payload as { adminUserId?: string })?.adminUserId ?? '');
          if (adminId) {
            void sendOfferToAdmin(adminId);
          }
        })
        .on('broadcast', { event: 'rtc:answer' }, async (msg) => {
          const data = msg.payload as LiveRtcSignalPayload;
          if (!data || data.toUserId !== userId || !data.sdp) return;
          const pc = pcsRef.current.get(data.fromUserId);
          if (!pc) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            await applyCompressedSenderParams(pc, getCompressionPreset(presetId));
          } catch {
            // ignore stale SDP
          }
        })
        .on('broadcast', { event: 'rtc:ice' }, async (msg) => {
          const data = msg.payload as LiveRtcSignalPayload;
          if (!data || data.toUserId !== userId || !data.candidate) return;
          const pc = pcsRef.current.get(data.fromUserId);
          if (!pc) return;
          try {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
          } catch {
            // ignore late ICE
          }
        });

      await channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          const hello: LiveCamHelloPayload = {
            userId,
            displayName,
            avatarUrl,
            presetId,
          };
          void channel.send({ type: 'broadcast', event: 'cam:hello', payload: hello });
        }
      });
    } catch {
      setErrorText('Camera permission denied or unavailable.');
      stopCamera();
    } finally {
      setBusy(false);
    }
  }, [avatarUrl, displayName, presetId, sendOfferToAdmin, stopCamera, tournamentId, userId]);

  const toggleMic = useCallback(async () => {
    const stream = streamRef.current;
    if (!stream || !activeRef.current) return;

    if (micActive && audioTrackRef.current) {
      audioTrackRef.current.enabled = false;
      audioTrackRef.current.stop();
      stream.removeTrack(audioTrackRef.current);
      audioTrackRef.current = null;
      setMicActive(false);
      // Renegotiate with connected hosts
      pcsRef.current.forEach((_pc, adminId) => {
        void sendOfferToAdmin(adminId);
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
      pcsRef.current.forEach((_pc, adminId) => {
        void sendOfferToAdmin(adminId);
      });
    } catch {
      setErrorText('Microphone permission denied or unavailable.');
    }
  }, [micActive, sendOfferToAdmin]);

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
