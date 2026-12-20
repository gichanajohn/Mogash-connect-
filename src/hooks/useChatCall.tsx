import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './useAuth';
import { notifyInboxRefresh } from './useConversations';
import { useToast } from './useToast';
import {
  playCallConnectedChime,
  playCallEndedChime,
  startIncomingRingtone,
  startOutgoingRingback,
  type ToneHandle,
} from '../lib/callTones';
import {
  getNaturalVideoConstraints,
  normalizeCameraHardwareZoom,
} from '../lib/cameraFraming';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { fetchTournamentRtcConfig, TOURNAMENT_RTC_CONFIG } from '../lib/tournamentLive';

export type ChatCallMode = 'audio' | 'video';

export type ChatCallPhase = 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'connected';

export interface CallPeerIdentity {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface RemoteCallPeer extends CallPeerIdentity {
  stream: MediaStream | null;
  audioEnabled: boolean;
  videoEnabled: boolean;
  connectionState: RTCPeerConnectionState;
}

export interface StartChatCallOptions {
  conversationId: string;
  mode: ChatCallMode;
  isGroup: boolean;
  title: string;
  participants: CallPeerIdentity[];
}

export interface IncomingCallInvite {
  callId: string;
  conversationId: string;
  mode: ChatCallMode;
  isGroup: boolean;
  title: string;
  caller: CallPeerIdentity;
  participants: CallPeerIdentity[];
  receivedAtMs: number;
}

export interface ActiveCallInfo {
  callId: string;
  conversationId: string;
  mode: ChatCallMode;
  isGroup: boolean;
  isCaller: boolean;
  title: string;
  participants: CallPeerIdentity[];
  startedAtMs: number;
  connectedAtMs: number | null;
}

interface ChatCallContextValue {
  phase: ChatCallPhase;
  activeCall: ActiveCallInfo | null;
  incomingCall: IncomingCallInvite | null;
  localStream: MediaStream | null;
  remotePeers: RemoteCallPeer[];
  micEnabled: boolean;
  camEnabled: boolean;
  speakerMuted: boolean;
  facingMode: 'user' | 'environment';
  minimized: boolean;
  statusBanner: string | null;
  setMinimized: (value: boolean) => void;
  startCall: (options: StartChatCallOptions) => Promise<boolean>;
  acceptIncomingCall: () => Promise<void>;
  declineIncomingCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMic: () => void;
  toggleCamera: () => Promise<void>;
  flipCamera: () => Promise<void>;
  toggleSpeaker: () => void;
}

const ChatCallContext = createContext<ChatCallContextValue | undefined>(undefined);

function formatCallDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildCallLogBody(
  mode: ChatCallMode,
  outcome: 'completed' | 'missed',
  durationSeconds = 0
): string {
  const icon = mode === 'video' ? '📹' : '📞';
  const label = mode === 'video' ? 'Video call' : 'Audio call';
  if (outcome === 'missed') {
    return `${icon} Missed ${label.toLowerCase()}`;
  }
  return `${icon} ${label} · ${formatCallDuration(durationSeconds)}`;
}

async function sendPersonalCallEvent(
  targetUserId: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  if (!isSupabaseConfigured || !targetUserId) return;
  const channel = supabase.channel(`chat-call-user:${targetUserId}`, {
    config: { broadcast: { self: false } },
  });

  try {
    await new Promise<void>((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve();
        }
      }, 2200);

      channel.subscribe((status) => {
        if (settled) return;
        if (status === 'SUBSCRIBED') {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        }
      });
    });

    await channel.send({
      type: 'broadcast',
      event,
      payload,
    });
  } catch {
    // Ignore transient broadcast send failures
  } finally {
    await supabase.removeChannel(channel);
  }
}

export function ChatCallProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [phase, setPhase] = useState<ChatCallPhase>('idle');
  const [activeCall, setActiveCall] = useState<ActiveCallInfo | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallInvite | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remotePeers, setRemotePeers] = useState<RemoteCallPeer[]>([]);
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [minimized, setMinimized] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Refs synced with latest state for event callbacks
  const phaseRef = useRef<ChatCallPhase>('idle');
  const activeCallRef = useRef<ActiveCallInfo | null>(null);
  const incomingCallRef = useRef<IncomingCallInvite | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const micEnabledRef = useRef(true);
  const camEnabledRef = useRef(false);
  const facingModeRef = useRef<'user' | 'environment'>('user');

  const roomChannelRef = useRef<RealtimeChannel | null>(null);
  const roomSubscribedRef = useRef(false);
  const rtcConfigRef = useRef<RTCConfiguration>(TOURNAMENT_RTC_CONFIG);

  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOfferRef = useRef<Map<string, boolean>>(new Map());
  const peerStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const greetedPeersRef = useRef<Set<string>>(new Set());

  const ringToneRef = useRef<ToneHandle | null>(null);
  const ringIntervalRef = useRef<number | null>(null);
  const ringTimeoutRef = useRef<number | null>(null);
  const incomingExpireTimerRef = useRef<number | null>(null);
  const declinedIdsRef = useRef<Set<string>>(new Set());
  const loggedCallsRef = useRef<Set<string>>(new Set());

  phaseRef.current = phase;
  activeCallRef.current = activeCall;
  incomingCallRef.current = incomingCall;
  micEnabledRef.current = micEnabled;
  camEnabledRef.current = camEnabled;
  facingModeRef.current = facingMode;

  const myIdentity = useMemo<CallPeerIdentity | null>(() => {
    if (!user) return null;
    const displayName =
      profile?.display_name?.trim() ||
      profile?.username?.trim() ||
      user.email?.split('@')[0] ||
      'Friend';
    return {
      userId: user.id,
      displayName,
      avatarUrl: profile?.avatar_url ?? null,
    };
  }, [profile?.avatar_url, profile?.display_name, profile?.username, user]);
  const myIdentityRef = useRef<CallPeerIdentity | null>(myIdentity);
  myIdentityRef.current = myIdentity;

  const stopRingTone = useCallback(() => {
    if (ringToneRef.current) {
      ringToneRef.current.stop();
      ringToneRef.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (ringIntervalRef.current !== null) {
      window.clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
    if (ringTimeoutRef.current !== null) {
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (incomingExpireTimerRef.current !== null) {
      window.clearTimeout(incomingExpireTimerRef.current);
      incomingExpireTimerRef.current = null;
    }
  }, []);

  const stopLocalMedia = useCallback(() => {
    const stream = localStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
    }
    localStreamRef.current = null;
    setLocalStream(null);
  }, []);

  const closeAllPeerConnections = useCallback(() => {
    pcsRef.current.forEach((pc) => {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.onnegotiationneeded = null;
        pc.close();
      } catch {
        // Ignore close errors
      }
    });
    pcsRef.current.clear();
    pendingIceRef.current.clear();
    makingOfferRef.current.clear();
    peerStreamsRef.current.clear();
    greetedPeersRef.current.clear();
    setRemotePeers([]);
  }, []);

  const teardownRoomChannel = useCallback(async () => {
    const ch = roomChannelRef.current;
    roomChannelRef.current = null;
    roomSubscribedRef.current = false;
    if (ch) {
      try {
        await supabase.removeChannel(ch);
      } catch {
        // Ignore channel removal error
      }
    }
  }, []);

  const writeCallLogToChat = useCallback(
    async (
      call: ActiveCallInfo,
      outcome: 'completed' | 'missed',
      durationSeconds: number
    ) => {
      if (!user || !isSupabaseConfigured || !call.conversationId) return;
      if (!call.isCaller) return; // Avoid duplicate log messages from both caller and callee
      if (loggedCallsRef.current.has(call.callId)) return;
      loggedCallsRef.current.add(call.callId);

      try {
        const body = buildCallLogBody(call.mode, outcome, durationSeconds);
        await supabase.from('messages').insert({
          conversation_id: call.conversationId,
          sender_id: user.id,
          body,
        });
        notifyInboxRefresh();
      } catch {
        // Non-fatal if chat log insertion fails
      }
    },
    [user]
  );

  const resetCallState = useCallback(
    async (playEndTone = false) => {
      stopRingTone();
      clearTimers();
      closeAllPeerConnections();
      stopLocalMedia();
      await teardownRoomChannel();
      declinedIdsRef.current.clear();
      setActiveCall(null);
      setIncomingCall(null);
      setPhase('idle');
      setMinimized(false);
      setSpeakerMuted(false);
      setStatusBanner(null);
      if (playEndTone) {
        playCallEndedChime();
      }
    },
    [clearTimers, closeAllPeerConnections, stopLocalMedia, stopRingTone, teardownRoomChannel]
  );

  const broadcastToRoom = useCallback((event: string, payload: Record<string, unknown>) => {
    const ch = roomChannelRef.current;
    if (!ch || !roomSubscribedRef.current) return;
    void ch.send({
      type: 'broadcast',
      event,
      payload,
    });
  }, []);

  const acquireLocalMedia = useCallback(
    async (wantVideo: boolean, facing: 'user' | 'environment'): Promise<MediaStream | null> => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        showToast('Camera and microphone are not supported in this browser.', 'error');
        return null;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: wantVideo
            ? getNaturalVideoConstraints(facing, { idealFps: 24, maxFps: 30 })
            : false,
        });
        if (wantVideo) {
          void normalizeCameraHardwareZoom(stream.getVideoTracks()[0]);
        }
        return stream;
      } catch {
        if (wantVideo) {
          // Graceful fallback to audio-only if camera permission blocked or camera busy
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
              video: false,
            });
            showToast('Camera unavailable — continuing with audio only.', 'info');
            return audioOnly;
          } catch {
            // Fall through below
          }
        }
        showToast('Please allow microphone access to join the call.', 'error');
        return null;
      }
    },
    [showToast]
  );

  const upsertRemotePeer = useCallback(
    (peer: CallPeerIdentity, patch?: Partial<RemoteCallPeer>) => {
      setRemotePeers((prev) => {
        const idx = prev.findIndex((p) => p.userId === peer.userId);
        if (idx === -1) {
          return [
            ...prev,
            {
              userId: peer.userId,
              displayName: peer.displayName,
              avatarUrl: peer.avatarUrl,
              stream: patch?.stream ?? null,
              audioEnabled: patch?.audioEnabled ?? true,
              videoEnabled: patch?.videoEnabled ?? false,
              connectionState: patch?.connectionState ?? 'connecting',
            },
          ];
        }
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          displayName: peer.displayName || next[idx].displayName,
          avatarUrl: peer.avatarUrl ?? next[idx].avatarUrl,
          ...patch,
        };
        return next;
      });
    },
    []
  );

  const removeRemotePeer = useCallback((peerId: string) => {
    const pc = pcsRef.current.get(peerId);
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.onnegotiationneeded = null;
        pc.close();
      } catch {
        // Ignore
      }
      pcsRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    makingOfferRef.current.delete(peerId);
    peerStreamsRef.current.delete(peerId);
    greetedPeersRef.current.delete(peerId);
    setRemotePeers((prev) => prev.filter((p) => p.userId !== peerId));
  }, []);

  const createOfferToPeer = useCallback(
    async (peerId: string, pc: RTCPeerConnection) => {
      const me = myIdentityRef.current;
      const call = activeCallRef.current;
      if (!me || !call) return;
      if (makingOfferRef.current.get(peerId)) return;

      try {
        makingOfferRef.current.set(peerId, true);
        const offer = await pc.createOffer();
        if (pc.signalingState !== 'stable') return;
        await pc.setLocalDescription(offer);
        broadcastToRoom('call:offer', {
          callId: call.callId,
          fromUserId: me.userId,
          fromDisplayName: me.displayName,
          fromAvatarUrl: me.avatarUrl,
          targetUserId: peerId,
          sdp: pc.localDescription,
          audioEnabled: micEnabledRef.current,
          videoEnabled: camEnabledRef.current,
        });
      } catch {
        // Ignore transient offer creation errors
      } finally {
        makingOfferRef.current.set(peerId, false);
      }
    },
    [broadcastToRoom]
  );

  const getOrCreatePeerConnection = useCallback(
    (peer: CallPeerIdentity, patch?: Partial<RemoteCallPeer>): RTCPeerConnection => {
      const existing = pcsRef.current.get(peer.userId);
      if (existing) {
        if (patch) upsertRemotePeer(peer, patch);
        return existing;
      }

      upsertRemotePeer(peer, {
        audioEnabled: patch?.audioEnabled ?? true,
        videoEnabled: patch?.videoEnabled ?? false,
        connectionState: 'connecting',
      });

      const pc = new RTCPeerConnection(rtcConfigRef.current);
      pcsRef.current.set(peer.userId, pc);

      const stream = localStreamRef.current;
      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      }

      pc.onicecandidate = (event) => {
        const me = myIdentityRef.current;
        const call = activeCallRef.current;
        if (!event.candidate || !me || !call) return;
        broadcastToRoom('call:ice', {
          callId: call.callId,
          fromUserId: me.userId,
          targetUserId: peer.userId,
          candidate: event.candidate.toJSON(),
        });
      };

      pc.ontrack = (event) => {
        let remoteStream = peerStreamsRef.current.get(peer.userId);
        if (!remoteStream) {
          remoteStream = event.streams[0] ?? new MediaStream();
          peerStreamsRef.current.set(peer.userId, remoteStream);
        }
        if (event.track && !remoteStream.getTracks().some((t) => t.id === event.track.id)) {
          remoteStream.addTrack(event.track);
        }
        upsertRemotePeer(peer, {
          stream: remoteStream,
          videoEnabled:
            patch?.videoEnabled ??
            remoteStream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'),
        });
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        upsertRemotePeer(peer, { connectionState: state });
        if (state === 'connected') {
          stopRingTone();
          clearTimers();
          setPhase((prev) => {
            if (prev !== 'connected') {
              playCallConnectedChime();
            }
            return 'connected';
          });
          setActiveCall((prev) => {
            if (!prev) return prev;
            if (prev.connectedAtMs !== null) return prev;
            return { ...prev, connectedAtMs: Date.now() };
          });
          setStatusBanner(null);
        } else if (state === 'failed') {
          // Attempt ICE restart cleanly if polite or offerer
          if (myIdentityRef.current && myIdentityRef.current.userId < peer.userId) {
            void pc.restartIce?.();
            void createOfferToPeer(peer.userId, pc);
          }
        }
      };

      pc.onnegotiationneeded = () => {
        const me = myIdentityRef.current;
        if (!me) return;
        // Initiate when connection is already established OR when deterministic tie-breaker holds
        if (pc.connectionState === 'connected' || me.userId < peer.userId) {
          void createOfferToPeer(peer.userId, pc);
        }
      };

      return pc;
    },
    [broadcastToRoom, clearTimers, createOfferToPeer, stopRingTone, upsertRemotePeer]
  );

  const joinCallRoomChannel = useCallback(
    async (call: ActiveCallInfo) => {
      const me = myIdentityRef.current;
      if (!me || !isSupabaseConfigured) return;

      await teardownRoomChannel();

      const channel = supabase.channel(`chat-call-room:${call.callId}`, {
        config: { broadcast: { self: false } },
      });

      channel.on('broadcast', { event: 'call:join' }, ({ payload }) => {
        const p = payload as {
          callId?: string;
          fromUserId?: string;
          displayName?: string;
          avatarUrl?: string | null;
          audioEnabled?: boolean;
          videoEnabled?: boolean;
          isReply?: boolean;
        };
        if (!p?.fromUserId || p.fromUserId === me.userId || p.callId !== call.callId) return;

        const peerIdentity: CallPeerIdentity = {
          userId: p.fromUserId,
          displayName: p.displayName || 'Friend',
          avatarUrl: p.avatarUrl ?? null,
        };

        stopRingTone();
        clearTimers();
        setPhase((prev) => (prev === 'outgoing' ? 'connecting' : prev));

        const pc = getOrCreatePeerConnection(peerIdentity, {
          audioEnabled: p.audioEnabled ?? true,
          videoEnabled: p.videoEnabled ?? false,
        });

        // Reply once so newcomers know we are in the room
        if (!p.isReply || !greetedPeersRef.current.has(peerIdentity.userId)) {
          greetedPeersRef.current.add(peerIdentity.userId);
          broadcastToRoom('call:join', {
            callId: call.callId,
            fromUserId: me.userId,
            displayName: me.displayName,
            avatarUrl: me.avatarUrl,
            audioEnabled: micEnabledRef.current,
            videoEnabled: camEnabledRef.current,
            isReply: true,
          });
        }

        // Deterministic offerer avoids glare when two peers join simultaneously
        if (me.userId < peerIdentity.userId && pc.signalingState === 'stable') {
          void createOfferToPeer(peerIdentity.userId, pc);
        }
      });

      channel.on('broadcast', { event: 'call:offer' }, async ({ payload }) => {
        const p = payload as {
          callId?: string;
          fromUserId?: string;
          fromDisplayName?: string;
          fromAvatarUrl?: string | null;
          targetUserId?: string;
          sdp?: RTCSessionDescriptionInit;
          audioEnabled?: boolean;
          videoEnabled?: boolean;
        };
        if (
          !p?.fromUserId ||
          !p.sdp ||
          p.targetUserId !== me.userId ||
          p.callId !== call.callId
        ) {
          return;
        }

        const peerIdentity: CallPeerIdentity = {
          userId: p.fromUserId,
          displayName: p.fromDisplayName || 'Friend',
          avatarUrl: p.fromAvatarUrl ?? null,
        };
        const pc = getOrCreatePeerConnection(peerIdentity, {
          audioEnabled: p.audioEnabled ?? true,
          videoEnabled: p.videoEnabled ?? false,
        });

        const polite = me.userId > peerIdentity.userId;
        const offerCollision =
          makingOfferRef.current.get(peerIdentity.userId) || pc.signalingState !== 'stable';
        if (offerCollision && !polite) {
          return;
        }

        try {
          await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
          const buffered = pendingIceRef.current.get(peerIdentity.userId) ?? [];
          pendingIceRef.current.delete(peerIdentity.userId);
          for (const candidate of buffered) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch {
              // Ignore invalid candidate
            }
          }

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          broadcastToRoom('call:answer', {
            callId: call.callId,
            fromUserId: me.userId,
            targetUserId: peerIdentity.userId,
            sdp: pc.localDescription,
            audioEnabled: micEnabledRef.current,
            videoEnabled: camEnabledRef.current,
          });
        } catch {
          // Ignore SDP negotiation errors on close
        }
      });

      channel.on('broadcast', { event: 'call:answer' }, async ({ payload }) => {
        const p = payload as {
          callId?: string;
          fromUserId?: string;
          targetUserId?: string;
          sdp?: RTCSessionDescriptionInit;
          audioEnabled?: boolean;
          videoEnabled?: boolean;
        };
        if (
          !p?.fromUserId ||
          !p.sdp ||
          p.targetUserId !== me.userId ||
          p.callId !== call.callId
        ) {
          return;
        }
        const pc = pcsRef.current.get(p.fromUserId);
        if (!pc) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
          const buffered = pendingIceRef.current.get(p.fromUserId) ?? [];
          pendingIceRef.current.delete(p.fromUserId);
          for (const candidate of buffered) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch {
              // Ignore
            }
          }
          upsertRemotePeer(
            { userId: p.fromUserId, displayName: 'Friend', avatarUrl: null },
            {
              audioEnabled: p.audioEnabled ?? true,
              videoEnabled: p.videoEnabled ?? false,
            }
          );
        } catch {
          // Ignore stale answer
        }
      });

      channel.on('broadcast', { event: 'call:ice' }, async ({ payload }) => {
        const p = payload as {
          callId?: string;
          fromUserId?: string;
          targetUserId?: string;
          candidate?: RTCIceCandidateInit;
        };
        if (
          !p?.fromUserId ||
          !p.candidate ||
          p.targetUserId !== me.userId ||
          p.callId !== call.callId
        ) {
          return;
        }
        const pc = pcsRef.current.get(p.fromUserId);
        if (!pc || !pc.remoteDescription) {
          const queue = pendingIceRef.current.get(p.fromUserId) ?? [];
          queue.push(p.candidate);
          pendingIceRef.current.set(p.fromUserId, queue);
          return;
        }
        try {
          await pc.addIceCandidate(new RTCIceCandidate(p.candidate));
        } catch {
          // Ignore bad candidate
        }
      });

      channel.on('broadcast', { event: 'call:media-state' }, ({ payload }) => {
        const p = payload as {
          callId?: string;
          fromUserId?: string;
          audioEnabled?: boolean;
          videoEnabled?: boolean;
        };
        if (!p?.fromUserId || p.fromUserId === me.userId || p.callId !== call.callId) return;
        setRemotePeers((prev) =>
          prev.map((peer) =>
            peer.userId === p.fromUserId
              ? {
                  ...peer,
                  audioEnabled: p.audioEnabled ?? peer.audioEnabled,
                  videoEnabled: p.videoEnabled ?? peer.videoEnabled,
                }
              : peer
          )
        );
      });

      channel.on('broadcast', { event: 'call:leave' }, ({ payload }) => {
        const p = payload as { callId?: string; fromUserId?: string };
        if (!p?.fromUserId || p.fromUserId === me.userId || p.callId !== call.callId) return;
        removeRemotePeer(p.fromUserId);

        // If 1-on-1 or last remote peer left after we connected, end call cleanly
        const currentCall = activeCallRef.current;
        if (!currentCall) return;
        if (!currentCall.isGroup || pcsRef.current.size === 0) {
          const durSec =
            currentCall.connectedAtMs !== null
              ? Math.round((Date.now() - currentCall.connectedAtMs) / 1000)
              : 0;
          if (currentCall.connectedAtMs !== null) {
            void writeCallLogToChat(currentCall, 'completed', durSec);
          }
          showToast('Call ended', 'info');
          void resetCallState(true);
        }
      });

      roomChannelRef.current = channel;

      await new Promise<void>((resolve) => {
        let done = false;
        const timer = window.setTimeout(() => {
          if (!done) {
            done = true;
            resolve();
          }
        }, 3000);

        channel.subscribe((status) => {
          if (done) return;
          if (status === 'SUBSCRIBED') {
            done = true;
            window.clearTimeout(timer);
            roomSubscribedRef.current = true;
            resolve();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            done = true;
            window.clearTimeout(timer);
            resolve();
          }
        });
      });

      if (roomSubscribedRef.current) {
        broadcastToRoom('call:join', {
          callId: call.callId,
          fromUserId: me.userId,
          displayName: me.displayName,
          avatarUrl: me.avatarUrl,
          audioEnabled: micEnabledRef.current,
          videoEnabled: camEnabledRef.current,
          isReply: false,
        });
      }
    },
    [
      broadcastToRoom,
      clearTimers,
      createOfferToPeer,
      getOrCreatePeerConnection,
      removeRemotePeer,
      resetCallState,
      showToast,
      stopRingTone,
      teardownRoomChannel,
      upsertRemotePeer,
      writeCallLogToChat,
    ]
  );

  // Global personal incoming call listener — works across every page in the app!
  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured) return;

    const personalChannel = supabase.channel(`chat-call-user:${user.id}`, {
      config: { broadcast: { self: false } },
    });

    personalChannel.on('broadcast', { event: 'call:invite' }, ({ payload }) => {
      const p = payload as {
        callId?: string;
        conversationId?: string;
        mode?: ChatCallMode;
        isGroup?: boolean;
        title?: string;
        caller?: CallPeerIdentity;
        participants?: CallPeerIdentity[];
      };

      if (!p?.callId || !p.conversationId || !p.caller?.userId || p.caller.userId === user.id) {
        return;
      }

      const currentPhase = phaseRef.current;
      const currentActive = activeCallRef.current;
      const currentIncoming = incomingCallRef.current;

      // Ignore duplicate re-pings for the call we're already handling
      if (currentActive?.callId === p.callId) return;
      if (currentIncoming?.callId === p.callId) {
        // Refresh incoming expiry window while caller is still ringing
        if (incomingExpireTimerRef.current !== null) {
          window.clearTimeout(incomingExpireTimerRef.current);
        }
        incomingExpireTimerRef.current = window.setTimeout(() => {
          if (incomingCallRef.current?.callId === p.callId) {
            stopRingTone();
            setIncomingCall(null);
            setPhase('idle');
          }
        }, 7000);
        return;
      }

      // If user is already busy on a different call, inform the new caller
      if (currentPhase !== 'idle') {
        void sendPersonalCallEvent(p.caller.userId, 'call:busy', {
          callId: p.callId,
          fromUserId: user.id,
        });
        return;
      }

      const invite: IncomingCallInvite = {
        callId: p.callId,
        conversationId: p.conversationId,
        mode: p.mode === 'video' ? 'video' : 'audio',
        isGroup: Boolean(p.isGroup),
        title: p.title || p.caller.displayName || 'Call',
        caller: p.caller,
        participants: Array.isArray(p.participants) ? p.participants : [],
        receivedAtMs: Date.now(),
      };

      setIncomingCall(invite);
      setPhase('incoming');
      stopRingTone();
      ringToneRef.current = startIncomingRingtone();

      if (incomingExpireTimerRef.current !== null) {
        window.clearTimeout(incomingExpireTimerRef.current);
      }
      incomingExpireTimerRef.current = window.setTimeout(() => {
        if (incomingCallRef.current?.callId === p.callId) {
          stopRingTone();
          setIncomingCall(null);
          setPhase('idle');
        }
      }, 9500);

      // Native notification if page tab is in background and granted
      if (
        typeof document !== 'undefined' &&
        document.hidden &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(
            `${invite.caller.displayName} is ${invite.mode === 'video' ? 'video calling' : 'calling'}`,
            {
              body: invite.isGroup ? `In ${invite.title}` : 'Tap to answer in Theophilux Connect',
              icon: invite.caller.avatarUrl || undefined,
              tag: `tc-call-${invite.callId}`,
            }
          );
        } catch {
          // Ignore notification constructor issues on restricted mobile webviews
        }
      }
    });

    personalChannel.on('broadcast', { event: 'call:cancel' }, ({ payload }) => {
      const p = payload as { callId?: string };
      if (!p?.callId) return;
      if (incomingCallRef.current?.callId === p.callId) {
        stopRingTone();
        clearTimers();
        setIncomingCall(null);
        setPhase('idle');
        showToast('Missed call', 'info');
      }
    });

    personalChannel.on('broadcast', { event: 'call:decline' }, ({ payload }) => {
      const p = payload as { callId?: string; fromUserId?: string };
      const call = activeCallRef.current;
      if (!p?.callId || !p.fromUserId || !call || call.callId !== p.callId) return;
      declinedIdsRef.current.add(p.fromUserId);

      const allOthers = call.participants.filter((member) => member.userId !== user.id);
      if (!call.isGroup || declinedIdsRef.current.size >= allOthers.length) {
        void writeCallLogToChat(call, 'missed', 0);
        showToast(`${call.title} declined the call`, 'info');
        void resetCallState(true);
      }
    });

    personalChannel.on('broadcast', { event: 'call:busy' }, ({ payload }) => {
      const p = payload as { callId?: string; fromUserId?: string };
      const call = activeCallRef.current;
      if (!p?.callId || !p.fromUserId || !call || call.callId !== p.callId) return;
      declinedIdsRef.current.add(p.fromUserId);

      const allOthers = call.participants.filter((member) => member.userId !== user.id);
      if (!call.isGroup || declinedIdsRef.current.size >= allOthers.length) {
        void writeCallLogToChat(call, 'missed', 0);
        showToast(`${call.title} is on another call`, 'info');
        void resetCallState(true);
      }
    });

    personalChannel.subscribe();

    return () => {
      void supabase.removeChannel(personalChannel);
    };
  }, [clearTimers, resetCallState, showToast, stopRingTone, user?.id, writeCallLogToChat]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      stopRingTone();
      clearTimers();
      closeAllPeerConnections();
      stopLocalMedia();
      void teardownRoomChannel();
    };
  }, [clearTimers, closeAllPeerConnections, stopLocalMedia, stopRingTone, teardownRoomChannel]);

  const startCall = useCallback(
    async (options: StartChatCallOptions): Promise<boolean> => {
      const me = myIdentityRef.current;
      if (!me || !isSupabaseConfigured) {
        showToast('Sign in to start a call.', 'error');
        return false;
      }

      if (phaseRef.current !== 'idle') {
        setMinimized(false);
        return true;
      }

      const targets = options.participants.filter((p) => p.userId && p.userId !== me.userId);
      if (targets.length === 0) {
        showToast('No other participants found in this chat yet.', 'error');
        return false;
      }

      const wantVideo = options.mode === 'video';
      const stream = await acquireLocalMedia(wantVideo, 'user');
      if (!stream) return false;

      const hasVideoTrack = stream.getVideoTracks().length > 0;
      localStreamRef.current = stream;
      setLocalStream(stream);
      setMicEnabled(true);
      setCamEnabled(hasVideoTrack);
      setFacingMode('user');
      setSpeakerMuted(false);
      setMinimized(false);

      const callId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `call-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const nextCall: ActiveCallInfo = {
        callId,
        conversationId: options.conversationId,
        mode: hasVideoTrack ? options.mode : 'audio',
        isGroup: options.isGroup,
        isCaller: true,
        title: options.title,
        participants: options.participants,
        startedAtMs: Date.now(),
        connectedAtMs: null,
      };

      setActiveCall(nextCall);
      setPhase('outgoing');
      declinedIdsRef.current.clear();

      rtcConfigRef.current = await fetchTournamentRtcConfig();
      await joinCallRoomChannel(nextCall);

      // Start dial ringback + periodic ring invites for 35 seconds
      stopRingTone();
      ringToneRef.current = startOutgoingRingback();

      const sendInvites = () => {
        if (phaseRef.current !== 'outgoing' || activeCallRef.current?.callId !== callId) return;
        for (const target of targets) {
          if (declinedIdsRef.current.has(target.userId)) continue;
          void sendPersonalCallEvent(target.userId, 'call:invite', {
            callId,
            conversationId: nextCall.conversationId,
            mode: nextCall.mode,
            isGroup: nextCall.isGroup,
            title: nextCall.isGroup ? nextCall.title : me.displayName,
            caller: me,
            participants: nextCall.participants,
          });
        }
      };

      sendInvites();
      ringIntervalRef.current = window.setInterval(sendInvites, 2400);
      ringTimeoutRef.current = window.setTimeout(() => {
        const current = activeCallRef.current;
        if (current && current.callId === callId && phaseRef.current === 'outgoing') {
          for (const target of targets) {
            void sendPersonalCallEvent(target.userId, 'call:cancel', { callId });
          }
          void writeCallLogToChat(current, 'missed', 0);
          showToast('No answer', 'info');
          void resetCallState(true);
        }
      }, 35_000);

      return true;
    },
    [
      acquireLocalMedia,
      joinCallRoomChannel,
      resetCallState,
      showToast,
      stopRingTone,
      writeCallLogToChat,
    ]
  );

  const acceptIncomingCall = useCallback(async () => {
    const invite = incomingCallRef.current;
    const me = myIdentityRef.current;
    if (!invite || !me) return;

    stopRingTone();
    clearTimers();

    const wantVideo = invite.mode === 'video';
    const stream = await acquireLocalMedia(wantVideo, 'user');
    if (!stream) {
      await sendPersonalCallEvent(invite.caller.userId, 'call:decline', {
        callId: invite.callId,
        fromUserId: me.userId,
      });
      setIncomingCall(null);
      setPhase('idle');
      return;
    }

    const hasVideoTrack = stream.getVideoTracks().length > 0;
    localStreamRef.current = stream;
    setLocalStream(stream);
    setMicEnabled(true);
    setCamEnabled(hasVideoTrack);
    setFacingMode('user');
    setSpeakerMuted(false);
    setMinimized(false);

    const nextCall: ActiveCallInfo = {
      callId: invite.callId,
      conversationId: invite.conversationId,
      mode: invite.mode,
      isGroup: invite.isGroup,
      isCaller: false,
      title: invite.isGroup ? invite.title : invite.caller.displayName,
      participants: invite.participants,
      startedAtMs: Date.now(),
      connectedAtMs: null,
    };

    setIncomingCall(null);
    setActiveCall(nextCall);
    setPhase('connecting');

    rtcConfigRef.current = await fetchTournamentRtcConfig();
    await joinCallRoomChannel(nextCall);
  }, [acquireLocalMedia, clearTimers, joinCallRoomChannel, stopRingTone]);

  const declineIncomingCall = useCallback(async () => {
    const invite = incomingCallRef.current;
    const me = myIdentityRef.current;
    stopRingTone();
    clearTimers();
    setIncomingCall(null);
    setPhase('idle');

    if (invite && me) {
      await sendPersonalCallEvent(invite.caller.userId, 'call:decline', {
        callId: invite.callId,
        fromUserId: me.userId,
      });
    }
  }, [clearTimers, stopRingTone]);

  const endCall = useCallback(async () => {
    const currentCall = activeCallRef.current;
    const me = myIdentityRef.current;

    if (!currentCall) {
      if (incomingCallRef.current) {
        await declineIncomingCall();
      }
      return;
    }

    if (currentCall.isCaller && phaseRef.current === 'outgoing' && me) {
      for (const p of currentCall.participants) {
        if (p.userId !== me.userId) {
          void sendPersonalCallEvent(p.userId, 'call:cancel', { callId: currentCall.callId });
        }
      }
      await writeCallLogToChat(currentCall, 'missed', 0);
    } else if (currentCall.connectedAtMs !== null) {
      const durSec = Math.round((Date.now() - currentCall.connectedAtMs) / 1000);
      await writeCallLogToChat(currentCall, 'completed', durSec);
    }

    if (me) {
      broadcastToRoom('call:leave', {
        callId: currentCall.callId,
        fromUserId: me.userId,
      });
    }

    await resetCallState(true);
  }, [broadcastToRoom, declineIncomingCall, resetCallState, writeCallLogToChat]);

  const toggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    const call = activeCallRef.current;
    const me = myIdentityRef.current;
    const nextEnabled = !micEnabledRef.current;

    if (stream) {
      stream.getAudioTracks().forEach((track) => {
        track.enabled = nextEnabled;
      });
    }
    setMicEnabled(nextEnabled);

    if (call && me) {
      broadcastToRoom('call:media-state', {
        callId: call.callId,
        fromUserId: me.userId,
        audioEnabled: nextEnabled,
        videoEnabled: camEnabledRef.current,
      });
    }
  }, [broadcastToRoom]);

  const toggleCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const call = activeCallRef.current;
    const me = myIdentityRef.current;
    if (!stream || !call || !me) return;

    const nextCam = !camEnabledRef.current;

    if (!nextCam) {
      stream.getVideoTracks().forEach((track) => {
        track.enabled = false;
      });
      setCamEnabled(false);
      broadcastToRoom('call:media-state', {
        callId: call.callId,
        fromUserId: me.userId,
        audioEnabled: micEnabledRef.current,
        videoEnabled: false,
      });
      return;
    }

    // Enabling camera
    const existingVideoTracks = stream.getVideoTracks().filter((t) => t.readyState === 'live');
    if (existingVideoTracks.length > 0) {
      existingVideoTracks.forEach((track) => {
        track.enabled = true;
      });
      setCamEnabled(true);
      broadcastToRoom('call:media-state', {
        callId: call.callId,
        fromUserId: me.userId,
        audioEnabled: micEnabledRef.current,
        videoEnabled: true,
      });
      return;
    }

    // Acquire fresh camera track (e.g., upgrading an audio call to a video call mid-call)
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: getNaturalVideoConstraints(facingModeRef.current, { idealFps: 24, maxFps: 30 }),
        audio: false,
      });
      const newTrack = camStream.getVideoTracks()[0];
      if (!newTrack) return;
      void normalizeCameraHardwareZoom(newTrack);

      stream.addTrack(newTrack);
      // Create a fresh MediaStream reference so React video elements update immediately
      const refreshed = new MediaStream(stream.getTracks());
      localStreamRef.current = refreshed;
      setLocalStream(refreshed);
      setCamEnabled(true);

      for (const [peerId, pc] of pcsRef.current.entries()) {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender) {
          await videoSender.replaceTrack(newTrack);
        } else {
          pc.addTrack(newTrack, refreshed);
          await createOfferToPeer(peerId, pc);
        }
      }

      broadcastToRoom('call:media-state', {
        callId: call.callId,
        fromUserId: me.userId,
        audioEnabled: micEnabledRef.current,
        videoEnabled: true,
      });
    } catch {
      showToast('Could not turn on your camera.', 'error');
    }
  }, [broadcastToRoom, createOfferToPeer, showToast]);

  const flipCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    if (!stream || !camEnabledRef.current) return;

    const nextFacing: 'user' | 'environment' =
      facingModeRef.current === 'user' ? 'environment' : 'user';

    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: getNaturalVideoConstraints(nextFacing, { idealFps: 24, maxFps: 30 }),
        audio: false,
      });
      const newTrack = camStream.getVideoTracks()[0];
      if (!newTrack) return;
      void normalizeCameraHardwareZoom(newTrack);

      stream.getVideoTracks().forEach((oldTrack) => {
        stream.removeTrack(oldTrack);
        try {
          oldTrack.stop();
        } catch {
          // Ignore
        }
      });
      stream.addTrack(newTrack);

      const refreshed = new MediaStream(stream.getTracks());
      localStreamRef.current = refreshed;
      setLocalStream(refreshed);
      setFacingMode(nextFacing);

      for (const pc of pcsRef.current.values()) {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender) {
          await videoSender.replaceTrack(newTrack);
        }
      }
    } catch {
      showToast('Could not switch camera on this device.', 'info');
    }
  }, [showToast]);

  const toggleSpeaker = useCallback(() => {
    setSpeakerMuted((prev) => !prev);
  }, []);

  const value = useMemo<ChatCallContextValue>(
    () => ({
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
      statusBanner,
      setMinimized,
      startCall,
      acceptIncomingCall,
      declineIncomingCall,
      endCall,
      toggleMic,
      toggleCamera,
      flipCamera,
      toggleSpeaker,
    }),
    [
      acceptIncomingCall,
      activeCall,
      camEnabled,
      declineIncomingCall,
      endCall,
      facingMode,
      flipCamera,
      incomingCall,
      localStream,
      micEnabled,
      minimized,
      phase,
      remotePeers,
      speakerMuted,
      startCall,
      statusBanner,
      toggleCamera,
      toggleMic,
      toggleSpeaker,
    ]
  );

  return <ChatCallContext.Provider value={value}>{children}</ChatCallContext.Provider>;
}

export function useChatCall() {
  const ctx = useContext(ChatCallContext);
  if (!ctx) {
    throw new Error('useChatCall must be used inside ChatCallProvider');
  }
  return ctx;
}
