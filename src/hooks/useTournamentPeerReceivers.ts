import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  fetchTournamentRtcConfig,
  type LiveCamHelloPayload,
  type LiveRtcSignalPayload,
  type RemoteCamPeer,
} from '../lib/tournamentLive';
import {
  acquireTournamentSignalBus,
  type TournamentSignalBusHandle,
} from '../lib/tournamentSignalBus';

/**
 * Room-level WebRTC receiver hook.
 * Allows EVERY participant (Creator, Opponent, Co-Host, or Admin viewer) to receive
 * live face + voice MediaStreams from everyone else on the tournament stream using the
 * shared single-channel signaling bus and `forSide` isolation so two-way video never collides.
 */
export function useTournamentPeerReceivers(params: {
  tournamentId: string | null;
  userId: string | null;
  enabled?: boolean;
}): {
  remotePeers: Record<string, RemoteCamPeer>;
  refreshPeers: () => void;
} {
  const { tournamentId, userId, enabled = true } = params;
  const [remotePeers, setRemotePeers] = useState<Record<string, RemoteCamPeer>>({});

  const busRef = useRef<TournamentSignalBusHandle | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const peerStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const peersSnapshotRef = useRef<Record<string, RemoteCamPeer>>({});

  useEffect(() => {
    peersSnapshotRef.current = remotePeers;
  }, [remotePeers]);

  const refreshPeers = useCallback(() => {
    if (!busRef.current || !userId) return;
    void busRef.current.send('admin:request-cam', { adminUserId: userId, force: true });
  }, [userId]);

  useEffect(() => {
    if (!enabled || !tournamentId || !userId || !isSupabaseConfigured) {
      setRemotePeers({});
      return;
    }

    let disposed = false;
    void fetchTournamentRtcConfig();

    const bus = acquireTournamentSignalBus(tournamentId);
    if (!bus) return;
    busRef.current = bus;

    const requestCamFrom = (targetId?: string) => {
      if (targetId && targetId === userId) return;
      void bus.send('admin:request-cam', {
        adminUserId: userId,
        ...(targetId ? { targetUserId: targetId } : {}),
      });
    };

    const unsubs = [
      bus.on('cam:hello', (raw) => {
        const hello = raw as LiveCamHelloPayload;
        if (!hello?.userId || hello.userId === userId) return;
        setRemotePeers((prev) => ({
          ...prev,
          [hello.userId]: {
            userId: hello.userId,
            displayName: hello.displayName || 'Player',
            avatarUrl: hello.avatarUrl,
            stream: prev[hello.userId]?.stream ?? null,
            connected: prev[hello.userId]?.connected ?? false,
          },
        }));
        const existingPc = pcsRef.current.get(hello.userId);
        const existingStream = peerStreamsRef.current.get(hello.userId);
        if (
          !existingStream ||
          !existingPc ||
          (existingPc.connectionState !== 'connected' && existingPc.connectionState !== 'connecting')
        ) {
          requestCamFrom(hello.userId);
        }
      }),
      bus.on('cam:leave', (raw) => {
        const leftId = String((raw as { userId?: string })?.userId ?? '');
        if (!leftId || leftId === userId) return;
        const pc = pcsRef.current.get(leftId);
        if (pc) {
          try {
            pc.close();
          } catch {
            // ignore
          }
          pcsRef.current.delete(leftId);
        }
        pendingIceRef.current.delete(leftId);
        peerStreamsRef.current.delete(leftId);
        setRemotePeers((prev) => {
          if (!prev[leftId]) return prev;
          const next = { ...prev };
          delete next[leftId];
          return next;
        });
      }),
      bus.on('rtc:offer', async (raw) => {
        const data = raw as LiveRtcSignalPayload;
        if (!data || data.toUserId !== userId || data.fromUserId === userId || !data.sdp) return;
        if (data.forSide && data.forSide !== 'answerer') return;

        const existing = pcsRef.current.get(data.fromUserId);
        if (existing) {
          try {
            existing.onicecandidate = null;
            existing.ontrack = null;
            existing.onconnectionstatechange = null;
            existing.close();
          } catch {
            // ignore
          }
          pcsRef.current.delete(data.fromUserId);
        }
        peerStreamsRef.current.delete(data.fromUserId);
        // Preserve any early ICE candidates that arrived just before rtc:offer;
        // they will be flushed immediately after setRemoteDescription below.

        const rtcConfig = await fetchTournamentRtcConfig();
        if (disposed) return;

        const pc = new RTCPeerConnection(rtcConfig);
        pcsRef.current.set(data.fromUserId, pc);

        pc.ontrack = (ev) => {
          const merged = peerStreamsRef.current.get(data.fromUserId) ?? new MediaStream();
          merged
            .getTracks()
            .filter((t) => t.kind === ev.track.kind && t.id !== ev.track.id)
            .forEach((old) => merged.removeTrack(old));
          if (!merged.getTracks().some((t) => t.id === ev.track.id)) {
            merged.addTrack(ev.track);
          }
          peerStreamsRef.current.set(data.fromUserId, merged);

          const emitPeerStream = () => {
            const cur = peerStreamsRef.current.get(data.fromUserId);
            if (!cur) return;
            const liveTracks = cur.getTracks().filter((t) => t.readyState !== 'ended');
            const freshStream = new MediaStream(liveTracks);
            setRemotePeers((prev) => ({
              ...prev,
              [data.fromUserId]: {
                userId: data.fromUserId,
                displayName: prev[data.fromUserId]?.displayName ?? 'Player',
                avatarUrl: prev[data.fromUserId]?.avatarUrl,
                stream: freshStream,
                connected: true,
              },
            }));
          };

          if (ev.track) {
            ev.track.onunmute = emitPeerStream;
            ev.track.onended = emitPeerStream;
          }
          emitPeerStream();
        };

        pc.onicecandidate = (e) => {
          if (!e.candidate || disposed) return;
          const payload: LiveRtcSignalPayload = {
            fromUserId: userId,
            toUserId: data.fromUserId,
            forSide: 'offerer',
            candidate: e.candidate.toJSON(),
          };
          void bus.send('rtc:ice', payload);
        };

        pc.onconnectionstatechange = () => {
          const connected =
            pc.connectionState === 'connected' || pc.iceConnectionState === 'connected';
          setRemotePeers((prev) => {
            const cur = prev[data.fromUserId];
            if (!cur) return prev;
            return { ...prev, [data.fromUserId]: { ...cur, connected } };
          });
        };

        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          const queued = pendingIceRef.current.get(data.fromUserId) ?? [];
          pendingIceRef.current.delete(data.fromUserId);
          for (const c of queued) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(c));
            } catch {
              // ignore
            }
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          const payload: LiveRtcSignalPayload = {
            fromUserId: userId,
            toUserId: data.fromUserId,
            forSide: 'offerer',
            sdp: pc.localDescription?.toJSON() ?? answer,
          };
          await bus.send('rtc:answer', payload);
        } catch {
          // ignore malformed offer
        }
      }),
      bus.on('rtc:ice', async (raw) => {
        const data = raw as LiveRtcSignalPayload;
        if (!data || data.toUserId !== userId || data.fromUserId === userId || !data.candidate) {
          return;
        }
        // Strictly isolate incoming answerer ICE from any simultaneous outgoing offerer PC
        if (data.forSide && data.forSide !== 'answerer') return;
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
          // ignore late candidate
        }
      }),
      bus.onSubscribed(() => {
        window.setTimeout(() => {
          if (!disposed) requestCamFrom();
        }, 280);
      }),
    ];

    // Periodically request streams from known peers that haven't connected yet
    const pollId = window.setInterval(() => {
      if (disposed) return;
      const entries = Object.values(peersSnapshotRef.current);
      if (entries.length === 0) {
        requestCamFrom();
        return;
      }
      entries.forEach((p) => {
        const existingPc = pcsRef.current.get(p.userId);
        const stillNegotiating =
          existingPc &&
          (existingPc.connectionState === 'connecting' || existingPc.connectionState === 'new');
        if (!p.stream && !stillNegotiating) {
          requestCamFrom(p.userId);
        }
      });
    }, 5000);

    return () => {
      disposed = true;
      window.clearInterval(pollId);
      unsubs.forEach((fn) => fn());
      pcsRef.current.forEach((pc) => {
        try {
          pc.close();
        } catch {
          // ignore
        }
      });
      pcsRef.current.clear();
      peerStreamsRef.current.clear();
      pendingIceRef.current.clear();
      busRef.current = null;
      bus.release();
      setRemotePeers({});
    };
  }, [enabled, tournamentId, userId]);

  return { remotePeers, refreshPeers };
}
