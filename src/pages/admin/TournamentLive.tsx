import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  Eye,
  Maximize2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Radio,
  RefreshCw,
  Smartphone,
  Square,
  Trash2,
  Trophy,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GamesLiveStreamSwitch } from '../../components/admin/GamesLiveStreamSwitch';
import { LogoMaskOverlay } from '../../components/games/LogoMaskOverlay';
import { useAuth } from '../../hooks/useAuth';
import { useGamesLiveStreamFlag } from '../../hooks/useGamesLiveStreamFlag';
import { useTournamentPeerReceivers } from '../../hooks/useTournamentPeerReceivers';
import { useToast } from '../../hooks/useToast';
import {
  acquireStreamWithFallback,
  getRealtimeVideoConstraints,
  normalizeCameraHardwareZoom,
} from '../../lib/cameraFraming';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import {
  COMPRESSION_PRESETS,
  drawCompositeFrame,
  formatBytesCompact,
  formatDuration,
  getCompressionPreset,
  getTournamentLiveScreenChannelName,
  pickSupportedRecorderMime,
  type CompressionPresetId,
  type LiveChallengeSnapshot,
  type LiveTabSwitchAlertPayload,
  type RemoteCamPeer,
  type StudioLayoutMode,
} from '../../lib/tournamentLive';

interface TournamentOption {
  id: string;
  title: string;
  code: string;
  status: string;
  current_round: number;
}

interface RosterPlayer {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  status: string;
  current_round_score: number;
  current_round_submitted_at: string | null;
  total_points: number;
}

type FocusTarget = 'slot1' | 'slot2' | 'screen';

interface AdminTournamentLiveProps {
  /** When set, locks studio directly to this tournament (used by players, creators & co-hosts) */
  lockedTournamentId?: string;
  lockedTournamentTitle?: string;
  lockedTournamentCode?: string;
  creatorId?: string | null;
  canControlRound?: boolean;
  localPlayerStream?: MediaStream | null;
  localPlayerId?: string | null;
  localPlayerName?: string;
  localPlayerCamActive?: boolean;
  localPlayerMicActive?: boolean;
  onStartPlayerCam?: () => Promise<void>;
  onStopPlayerCam?: () => void;
  onTogglePlayerMic?: () => Promise<void>;
  externalPeers?: Record<string, RemoteCamPeer>;
  onRequestRefreshPeers?: () => void;
  localChallengeSnapshot?: LiveChallengeSnapshot | null;
  onClose?: () => void;
}

export function AdminTournamentLive({
  lockedTournamentId,
  lockedTournamentTitle,
  lockedTournamentCode,
  creatorId = null,
  canControlRound = true,
  localPlayerStream = null,
  localPlayerId = null,
  localPlayerName = 'You',
  localPlayerCamActive = false,
  localPlayerMicActive = false,
  onStartPlayerCam,
  onStopPlayerCam,
  onTogglePlayerMic,
  externalPeers,
  onRequestRefreshPeers,
  localChallengeSnapshot = null,
  onClose,
}: AdminTournamentLiveProps = {}) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { enabled: gamesLiveStreamEnabled } = useGamesLiveStreamFlag();

  const [tournaments, setTournaments] = useState<TournamentOption[]>([]);
  const [selectedId, setSelectedId] = useState<string>(lockedTournamentId ?? '');
  const [loadingList, setLoadingList] = useState(!lockedTournamentId);

  const [compressionId, setCompressionId] = useState<CompressionPresetId>('balanced');
  const [layoutMode, setLayoutMode] = useState<StudioLayoutMode>('landscape');
  const [wholeScreenMode, setWholeScreenMode] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [focusModal, setFocusModal] = useState<FocusTarget | null>(null);

  const [slot1UserId, setSlot1UserId] = useState<string>('');
  const [slot2UserId, setSlot2UserId] = useState<string>('');

  // Live roster + per-player mirrored snapshots so host monitors EVERYONE as they play
  const [roster, setRoster] = useState<RosterPlayer[]>([]);
  const [playerSnapshots, setPlayerSnapshots] = useState<Record<string, LiveChallengeSnapshot>>({});
  const [tabAlerts, setTabAlerts] = useState<Record<string, LiveTabSwitchAlertPayload>>({});
  const [watchedPlayerId, setWatchedPlayerId] = useState<string>('');
  const [screenActive, setScreenActive] = useState(false);
  const [adminLocalCamOn, setAdminLocalCamOn] = useState(false);
  const [adminLocalStreamState, setAdminLocalStreamState] = useState<MediaStream | null>(null);
  const [hostMicOn, setHostMicOn] = useState(false);
  const [liveAudioEnabled, setLiveAudioEnabled] = useState(true);
  const [recordAudio, setRecordAudio] = useState(true);
  const [timerBusy, setTimerBusy] = useState(false);

  // Composite recording state (temporary memory only -> Save & Auto-Delete)
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [recSizeBytes, setRecSizeBytes] = useState(0);
  const [savedClipUrl, setSavedClipUrl] = useState<string | null>(null);
  const [savedClipBytes, setSavedClipBytes] = useState(0);
  const [savedClipDuration, setSavedClipDuration] = useState(0);

  const slot1VideoRef = useRef<HTMLVideoElement | null>(null);
  const slot2VideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const focusVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const adminCamStreamRef = useRef<MediaStream | null>(null);
  const hostMicStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const keepAliveOscRef = useRef<OscillatorNode | null>(null);
  const connectedAudioTrackIdsRef = useRef<Set<string>>(new Set());
  const recCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recBlobRef = useRef<Blob | null>(null);
  const recRafRef = useRef<number | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const recStartedAtRef = useRef<number>(0);

  const challengeImgRef = useRef<HTMLImageElement | null>(null);
  const challengeImgSrcRef = useRef<string>('');

  // Fresh refs read inside the MediaRecorder animation loop
  const challengeRef = useRef<LiveChallengeSnapshot | null>(null);
  const screenActiveRef = useRef<boolean>(false);
  const wholeScreenRef = useRef<boolean>(false);
  const layoutRef = useRef<StudioLayoutMode>('landscape');
  const zoomRef = useRef<number>(1);
  const slot1LabelRef = useRef<string>('Creator');
  const slot2LabelRef = useRef<string>('Opponent');

  const internalPeerRx = useTournamentPeerReceivers({
    tournamentId: !externalPeers && selectedId ? selectedId : null,
    userId: user?.id ?? null,
    enabled: !externalPeers && gamesLiveStreamEnabled,
  });

  const peers = useMemo<Record<string, RemoteCamPeer>>(() => {
    const base: Record<string, RemoteCamPeer> = {
      ...(externalPeers ?? internalPeerRx.remotePeers),
    };
    if (localPlayerId && localPlayerStream) {
      base[localPlayerId] = {
        userId: localPlayerId,
        displayName: `${localPlayerName} (You)`,
        stream: localPlayerStream,
        connected: true,
      };
    }
    if (adminLocalCamOn && adminLocalStreamState) {
      base['__admin_local__'] = {
        userId: '__admin_local__',
        displayName: 'Host Cam (Local)',
        stream: adminLocalStreamState,
        connected: true,
      };
    }
    return base;
  }, [
    adminLocalCamOn,
    adminLocalStreamState,
    externalPeers,
    internalPeerRx.remotePeers,
    localPlayerId,
    localPlayerName,
    localPlayerStream,
  ]);

  useEffect(() => {
    if (lockedTournamentId) {
      setSelectedId(lockedTournamentId);
    }
  }, [lockedTournamentId]);

  const activeTournament = useMemo(() => {
    if (lockedTournamentId) {
      return {
        id: lockedTournamentId,
        title: lockedTournamentTitle || 'Tournament Live',
        code: lockedTournamentCode || 'LIVE',
        status: 'active',
        current_round: 1,
      };
    }
    return tournaments.find((t) => t.id === selectedId) ?? null;
  }, [lockedTournamentCode, lockedTournamentId, lockedTournamentTitle, selectedId, tournaments]);

  const preset = useMemo(() => getCompressionPreset(compressionId), [compressionId]);

  const activeChallenge = useMemo(() => {
    if (watchedPlayerId && playerSnapshots[watchedPlayerId]) {
      return playerSnapshots[watchedPlayerId];
    }
    if (watchedPlayerId && localChallengeSnapshot && watchedPlayerId === localChallengeSnapshot.playerId) {
      return localChallengeSnapshot;
    }
    if (localChallengeSnapshot) {
      return localChallengeSnapshot;
    }
    const list = Object.values(playerSnapshots).sort((a, b) => b.updatedAt - a.updatedAt);
    return list[0] ?? null;
  }, [localChallengeSnapshot, playerSnapshots, watchedPlayerId]);

  const loadTournaments = useCallback(async () => {
    if (lockedTournamentId || !isSupabaseConfigured) {
      setLoadingList(false);
      return;
    }
    setLoadingList(true);
    try {
      const { data } = await supabase
        .from('super_tournaments')
        .select('id, title, code, status, current_round')
        .in('status', ['lobby', 'countdown', 'active', 'intermission', 'finished'])
        .order('created_at', { ascending: false })
        .limit(20);

      const list = ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id),
        title: String(r.title ?? 'Tournament'),
        code: String(r.code ?? ''),
        status: String(r.status ?? 'lobby'),
        current_round: Number(r.current_round ?? 0),
      }));
      setTournaments(list);
      setSelectedId((prev) =>
        prev && list.some((t) => t.id === prev) ? prev : list[0]?.id ?? ''
      );
    } finally {
      setLoadingList(false);
    }
  }, [lockedTournamentId]);

  useEffect(() => {
    void loadTournaments();
  }, [loadTournaments]);

  // Poll live tournament player roster every 4s so host monitors everyone's official status & scores
  const loadRoster = useCallback(async () => {
    if (!selectedId || !isSupabaseConfigured) return;
    try {
      const { data: rows } = await supabase
        .from('super_tournament_players')
        .select('user_id, status, current_round_score, current_round_submitted_at, total_points')
        .eq('tournament_id', selectedId)
        .neq('status', 'left')
        .order('current_round_score', { ascending: false });

      const raw = (rows ?? []) as Array<Record<string, unknown>>;
      const ids = raw.map((r) => String(r.user_id));
      let profileMap: Record<string, { display_name: string; avatar_url: string | null }> = {};
      if (ids.length > 0) {
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, display_name, username, avatar_url')
          .in('id', ids);
        for (const p of (profs ?? []) as Array<Record<string, unknown>>) {
          profileMap[String(p.id)] = {
            display_name: String(p.display_name ?? p.username ?? 'Player'),
            avatar_url: p.avatar_url ? String(p.avatar_url) : null,
          };
        }
      }
      setRoster(
        raw.map((r) => {
          const uid = String(r.user_id);
          return {
            user_id: uid,
            display_name: profileMap[uid]?.display_name ?? 'Player',
            avatar_url: profileMap[uid]?.avatar_url ?? null,
            status: String(r.status ?? 'joined'),
            current_round_score: Number(r.current_round_score ?? 0),
            current_round_submitted_at: r.current_round_submitted_at
              ? String(r.current_round_submitted_at)
              : null,
            total_points: Number(r.total_points ?? 0),
          };
        })
      );
    } catch {
      // ignore transient poll error
    }
  }, [selectedId]);

  useEffect(() => {
    void loadRoster();
    if (!selectedId) return;
    const iv = window.setInterval(() => void loadRoster(), 4000);
    return () => window.clearInterval(iv);
  }, [loadRoster, selectedId]);

  // Preload active challenge image safely with CORS so canvas recording never gets tainted
  useEffect(() => {
    const src = activeChallenge?.imageUrl?.trim() ?? '';
    if (!src || src === challengeImgSrcRef.current) return;
    challengeImgSrcRef.current = src;
    challengeImgRef.current = null;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (challengeImgSrcRef.current === src) {
        challengeImgRef.current = img;
      }
    };
    img.onerror = () => {
      challengeImgRef.current = null;
    };
    img.src = src;
  }, [activeChallenge?.imageUrl]);

  const purgeRecordingMemory = useCallback(() => {
    if (savedClipUrl) {
      URL.revokeObjectURL(savedClipUrl);
    }
    setSavedClipUrl(null);
    setSavedClipBytes(0);
    setSavedClipDuration(0);
    setRecSizeBytes(0);
    setRecSeconds(0);
    chunksRef.current = [];
    recBlobRef.current = null;
  }, [savedClipUrl]);

  const stopScreenShare = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
    }
    setScreenActive(false);
  }, []);

  const stopAdminLocalCam = useCallback(() => {
    if (adminCamStreamRef.current) {
      adminCamStreamRef.current.getTracks().forEach((t) => t.stop());
      adminCamStreamRef.current = null;
    }
    setAdminLocalStreamState(null);
    setAdminLocalCamOn(false);
  }, []);

  const stopRecordingInternal = useCallback(() => {
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (recRafRef.current !== null) {
      cancelAnimationFrame(recRafRef.current);
      recRafRef.current = null;
    }
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== 'inactive') {
      try {
        mr.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
  }, []);

  // Connect Studio to Challenge Screen & Anti-Cheat Monitoring Channel (WebRTC cams run via room-level receiver/bus)
  useEffect(() => {
    if (!selectedId || !user || !isSupabaseConfigured) return;

    setPlayerSnapshots({});
    setWatchedPlayerId('');

    const screenChannel = supabase
      .channel(getTournamentLiveScreenChannelName(selectedId), {
        config: { broadcast: { self: false } },
      })
      .on('broadcast', { event: 'challenge:state' }, (msg) => {
        const snap = msg.payload as LiveChallengeSnapshot;
        if (snap && snap.playerId) {
          setPlayerSnapshots((prev) => ({ ...prev, [snap.playerId]: snap }));
        }
      })
      .on('broadcast', { event: 'cheat:tab-switch' }, (msg) => {
        const alert = msg.payload as LiveTabSwitchAlertPayload;
        if (!alert?.userId) return;
        setTabAlerts((prev) => ({ ...prev, [alert.userId]: alert }));
        showToast(
          `Alert: ${alert.displayName} left the tab (×${alert.count}) during R${alert.round}!`,
          'error'
        );
      });
    void screenChannel.subscribe();

    return () => {
      void supabase.removeChannel(screenChannel);
    };
  }, [selectedId, showToast, user]);

  // Prioritize Creator in Slot 1 and Opponent in Slot 2 automatically
  const peerList = useMemo(() => {
    const list = Object.values(peers);
    return list.sort((a, b) => {
      const aCreator = creatorId && a.userId === creatorId ? 0 : 1;
      const bCreator = creatorId && b.userId === creatorId ? 0 : 1;
      if (aCreator !== bCreator) return aCreator - bCreator;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [creatorId, peers]);

  useEffect(() => {
    if (peerList.length === 0) return;
    const creatorPeer = creatorId ? peers[creatorId] : undefined;
    const preferredSlot1 =
      slot1UserId && peers[slot1UserId]
        ? slot1UserId
        : creatorPeer
          ? creatorPeer.userId
          : peerList[0].userId;

    if (preferredSlot1 !== slot1UserId) {
      setSlot1UserId(preferredSlot1);
    }

    if (!slot2UserId || !peers[slot2UserId] || slot2UserId === preferredSlot1) {
      const second = peerList.find((p) => p.userId !== preferredSlot1);
      if (second) {
        setSlot2UserId(second.userId);
      } else if (slot2UserId) {
        setSlot2UserId('');
      }
    }
  }, [creatorId, peerList, peers, slot1UserId, slot2UserId]);

  const slot1Peer = slot1UserId ? peers[slot1UserId] ?? null : null;
  const slot2Peer = slot2UserId ? peers[slot2UserId] ?? null : null;
  const isSelfPeer = useCallback(
    (peerId: string) =>
      peerId === '__admin_local__' || (Boolean(localPlayerId) && peerId === localPlayerId),
    [localPlayerId]
  );

  const attachAudioStreamToMix = useCallback((sourceStream: MediaStream | null | undefined) => {
    const ctxAudio = audioCtxRef.current;
    const dest = audioDestRef.current;
    if (!ctxAudio || !dest || !sourceStream) return;
    const tracks = sourceStream.getAudioTracks().filter((t) => t.readyState === 'live');
    for (const track of tracks) {
      if (connectedAudioTrackIdsRef.current.has(track.id)) continue;
      try {
        const single = new MediaStream([track]);
        const src = ctxAudio.createMediaStreamSource(single);
        src.connect(dest);
        connectedAudioTrackIdsRef.current.add(track.id);
      } catch {
        // Ignore invalid/ended track
      }
    }
  }, []);

  // Automatically route any newly activated player/host/screen audio tracks into an active recording
  useEffect(() => {
    if (!isRecording) return;
    peerList.forEach((p) => attachAudioStreamToMix(p.stream));
    attachAudioStreamToMix(localPlayerStream);
    attachAudioStreamToMix(hostMicStreamRef.current);
    attachAudioStreamToMix(screenStreamRef.current);
  }, [
    attachAudioStreamToMix,
    hostMicOn,
    isRecording,
    localPlayerStream,
    peerList,
    screenActive,
  ]);

  const attachVideoElement = useCallback(
    (el: HTMLVideoElement | null, stream: MediaStream | null, shouldMute: boolean) => {
      if (!el) return;
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      el.muted = shouldMute;
      if (!stream) return;
      el.play().catch(() => {
        // If browser autoplay policy blocks unmuted remote audio before interaction, play muted cleanly
        if (!el.muted) {
          el.muted = true;
          void el.play().catch(() => {});
        }
      });
    },
    []
  );

  useEffect(() => {
    const shouldMute = !slot1Peer || isSelfPeer(slot1Peer.userId) || !liveAudioEnabled;
    attachVideoElement(slot1VideoRef.current, slot1Peer?.stream ?? null, shouldMute);
  }, [attachVideoElement, isSelfPeer, liveAudioEnabled, slot1Peer, wholeScreenMode, layoutMode]);

  useEffect(() => {
    const shouldMute = !slot2Peer || isSelfPeer(slot2Peer.userId) || !liveAudioEnabled;
    attachVideoElement(slot2VideoRef.current, slot2Peer?.stream ?? null, shouldMute);
  }, [attachVideoElement, isSelfPeer, liveAudioEnabled, slot2Peer, wholeScreenMode, layoutMode]);

  useEffect(() => {
    const el = screenVideoRef.current;
    if (!el) return;
    el.srcObject = screenActive ? screenStreamRef.current : null;
    if (screenActive && screenStreamRef.current) void el.play().catch(() => {});
  }, [screenActive, wholeScreenMode, layoutMode]);

  useEffect(() => {
    if (!focusModal || !focusVideoRef.current) return;
    const el = focusVideoRef.current;
    if (focusModal === 'slot1') {
      const shouldMute = !slot1Peer || isSelfPeer(slot1Peer.userId) || !liveAudioEnabled;
      attachVideoElement(el, slot1Peer?.stream ?? null, shouldMute);
    } else if (focusModal === 'slot2') {
      const shouldMute = !slot2Peer || isSelfPeer(slot2Peer.userId) || !liveAudioEnabled;
      attachVideoElement(el, slot2Peer?.stream ?? null, shouldMute);
    } else {
      attachVideoElement(el, screenActive ? screenStreamRef.current : null, true);
    }
  }, [attachVideoElement, focusModal, isSelfPeer, liveAudioEnabled, screenActive, slot1Peer, slot2Peer]);

  useEffect(() => {
    if (!focusModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFocusModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusModal]);

  // Keep refs fresh for composite MediaRecorder loop
  useEffect(() => {
    challengeRef.current = activeChallenge;
  }, [activeChallenge]);
  useEffect(() => {
    screenActiveRef.current = screenActive;
  }, [screenActive]);
  useEffect(() => {
    wholeScreenRef.current = wholeScreenMode;
  }, [wholeScreenMode]);
  useEffect(() => {
    layoutRef.current = layoutMode;
  }, [layoutMode]);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);
  useEffect(() => {
    slot1LabelRef.current = slot1Peer?.displayName ?? 'Creator Face';
    slot2LabelRef.current = slot2Peer?.displayName ?? 'Opponent Face';
  }, [slot1Peer?.displayName, slot2Peer?.displayName]);

  useEffect(() => {
    return () => {
      stopRecordingInternal();
      stopScreenShare();
      stopAdminLocalCam();
      if (hostMicStreamRef.current) {
        hostMicStreamRef.current.getTracks().forEach((t) => t.stop());
        hostMicStreamRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      if (savedClipUrl) URL.revokeObjectURL(savedClipUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleHostMic = async () => {
    if (hostMicOn) {
      if (hostMicStreamRef.current) {
        hostMicStreamRef.current.getTracks().forEach((t) => t.stop());
        hostMicStreamRef.current = null;
      }
      setHostMicOn(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Microphone is not supported on this device.', 'error');
      return;
    }
    try {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      hostMicStreamRef.current = micStream;
      setHostMicOn(true);
      setRecordAudio(true);
      showToast('Host commentary mic enabled for recordings.', 'success');
    } catch {
      showToast('Could not access microphone.', 'error');
    }
  };

  const handleExtendRound = async (extraSec = 30) => {
    if (!selectedId || timerBusy) return;
    setTimerBusy(true);
    try {
      const { error } = await supabase.rpc('extend_super_round_timer', {
        p_tournament_id: selectedId,
        p_extra_sec: extraSec,
      });
      if (error) throw error;
      showToast(`Added +${extraSec}s to the active round timer!`, 'success');
    } catch {
      showToast('Run the latest v4 Super Tournament SQL patch first.', 'error');
    } finally {
      setTimerBusy(false);
    }
  };

  const handleForceEndRound = async () => {
    if (!selectedId || timerBusy) return;
    setTimerBusy(true);
    try {
      const { error } = await supabase.rpc('force_close_super_round', {
        p_tournament_id: selectedId,
      });
      if (error) throw error;
      showToast('Closed active round and advanced the bracket.', 'info');
      void loadRoster();
    } catch {
      showToast('Could not close round (run latest v4 SQL patch first).', 'error');
    } finally {
      setTimerBusy(false);
    }
  };

  const toggleStudioCam = async () => {
    if (onStartPlayerCam && onStopPlayerCam) {
      if (localPlayerCamActive) {
        onStopPlayerCam();
      } else {
        await onStartPlayerCam();
      }
      return;
    }
    if (adminLocalCamOn) {
      stopAdminLocalCam();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Camera is not supported on this device.', 'error');
      return;
    }
    try {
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
      adminCamStreamRef.current = stream;
      void normalizeCameraHardwareZoom(stream.getVideoTracks()[0]);
      setAdminLocalStreamState(stream);
      setAdminLocalCamOn(true);
    } catch {
      showToast('Could not access device camera.', 'error');
    }
  };

  const toggleScreenShare = async (autoExpandWhole = false) => {
    if (screenActive) {
      stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      showToast('Screen capture is not supported in this browser.', 'info');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 960, max: 1280 },
          height: { ideal: 540, max: 720 },
          frameRate: { ideal: preset.fps, max: 15 },
        },
        audio: true,
      });
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        stopScreenShare();
      });
      screenStreamRef.current = stream;
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = stream;
      }
      setScreenActive(true);
      if (autoExpandWhole) setWholeScreenMode(true);
      showToast(
        autoExpandWhole
          ? 'Whole screen streaming live with both player face cams!'
          : 'Screen capture live inside the Challenge box.',
        'success'
      );
    } catch {
      showToast('Screen share cancelled.', 'info');
    }
  };

  const startRecording = () => {
    if (!activeTournament) {
      showToast('Select a tournament first.', 'info');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      showToast('Screen recording is not supported in this browser.', 'error');
      return;
    }

    purgeRecordingMemory();

    const canvas = recCanvasRef.current;
    if (!canvas) return;
    canvas.width = layoutMode === 'portrait' ? preset.portraitWidth : preset.canvasWidth;
    canvas.height = layoutMode === 'portrait' ? preset.portraitHeight : preset.canvasHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frameIntervalMs = Math.round(1000 / preset.fps);
    let lastDraw = 0;

    const renderLoop = (ts: number) => {
      if (ts - lastDraw >= frameIntervalMs) {
        lastDraw = ts;
        const elapsed = Math.floor((Date.now() - recStartedAtRef.current) / 1000);
        drawCompositeFrame({
          ctx,
          width: canvas.width,
          height: canvas.height,
          layout: layoutRef.current,
          wholeScreenMode: wholeScreenRef.current,
          zoom: zoomRef.current,
          tournamentTitle: activeTournament.title,
          slot1Label: slot1LabelRef.current,
          slot2Label: slot2LabelRef.current,
          slot1Video: slot1VideoRef.current,
          slot2Video: slot2VideoRef.current,
          screenVideo: screenActiveRef.current ? screenVideoRef.current : null,
          challenge: challengeRef.current,
          challengeImg: challengeImgRef.current,
          isRecording: true,
          recSeconds: elapsed,
          bitrateLabel: preset.shortLabel,
        });
      }
      recRafRef.current = requestAnimationFrame(renderLoop);
    };

    try {
      const stream = canvas.captureStream(preset.fps);

      // Build unified audio mix so player voices, Host Mic, and screen audio record reliably (including late mic toggles)
      if (recordAudio && typeof AudioContext !== 'undefined') {
        try {
          const ctxAudio = new AudioContext();
          if (ctxAudio.state === 'suspended') {
            void ctxAudio.resume().catch(() => {});
          }
          audioCtxRef.current = ctxAudio;
          const dest = ctxAudio.createMediaStreamDestination();
          audioDestRef.current = dest;
          connectedAudioTrackIdsRef.current.clear();

          // Near-silent keepalive keeps AudioContext clock advancing even before someone speaks
          const osc = ctxAudio.createOscillator();
          const silentGain = ctxAudio.createGain();
          silentGain.gain.value = 0.00001;
          osc.connect(silentGain);
          silentGain.connect(dest);
          osc.start();
          keepAliveOscRef.current = osc;

          peerList.forEach((p) => attachAudioStreamToMix(p.stream));
          attachAudioStreamToMix(localPlayerStream);
          attachAudioStreamToMix(hostMicStreamRef.current);
          attachAudioStreamToMix(screenStreamRef.current);

          const mixedTrack = dest.stream.getAudioTracks()[0];
          if (mixedTrack) stream.addTrack(mixedTrack);
        } catch {
          // Fall back cleanly to video-only recording
        }
      }

      const mimeType = pickSupportedRecorderMime();
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: preset.recordBitrate,
      });

      chunksRef.current = [];
      let totalBytes = 0;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
          totalBytes += ev.data.size;
          setRecSizeBytes(totalBytes);
        }
      };

      recorder.onstop = () => {
        if (keepAliveOscRef.current) {
          try {
            keepAliveOscRef.current.stop();
          } catch {
            // ignore
          }
          keepAliveOscRef.current = null;
        }
        audioDestRef.current = null;
        connectedAudioTrackIdsRef.current.clear();
        if (audioCtxRef.current) {
          void audioCtxRef.current.close().catch(() => {});
          audioCtxRef.current = null;
        }
        const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
        chunksRef.current = [];
        recBlobRef.current = blob;
        const finalDuration = Math.max(1, Math.floor((Date.now() - recStartedAtRef.current) / 1000));
        const url = URL.createObjectURL(blob);
        setSavedClipUrl(url);
        setSavedClipBytes(blob.size);
        setSavedClipDuration(finalDuration);
        showToast(
          `Recording ready (${formatBytesCompact(blob.size)} compressed). Tap Save & Auto-Delete.`,
          'success'
        );
      };

      recStartedAtRef.current = Date.now();
      setRecSeconds(0);
      setRecSizeBytes(0);
      setIsRecording(true);
      mediaRecorderRef.current = recorder;

      recRafRef.current = requestAnimationFrame(renderLoop);
      recTimerRef.current = window.setInterval(() => {
        setRecSeconds(Math.floor((Date.now() - recStartedAtRef.current) / 1000));
      }, 500);

      recorder.start(1000);
    } catch {
      stopRecordingInternal();
      showToast('Could not start compressed recording on this browser.', 'error');
    }
  };

  const handleSaveAndAutoDelete = () => {
    const blob = recBlobRef.current;
    if (!blob || !savedClipUrl) return;

    const code = (activeTournament?.code || 'LIVE').replace(/[^A-Za-z0-9_-]/g, '');
    const modeTag = layoutMode === 'portrait' ? '9x16' : '16x9';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `theophilux-live-${code}-${modeTag}-${stamp}.webm`;

    const a = document.createElement('a');
    a.href = savedClipUrl;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    window.setTimeout(() => {
      purgeRecordingMemory();
      showToast('Saved to your device & automatically deleted from app memory.', 'success');
    }, 600);
  };

  const handleRefreshPeers = () => {
    if (onRequestRefreshPeers) {
      onRequestRefreshPeers();
    } else {
      internalPeerRx.refreshPeers();
    }
    void loadRoster();
    showToast('Pinged Creator & Opponent streams.', 'info');
  };

  const adjustZoom = (delta: number) => {
    setZoom((z) => Math.max(1, Math.min(3, Math.round((z + delta) * 10) / 10)));
  };

  const activeMaskMode =
    activeChallenge && !activeChallenge.feedback ? activeChallenge.maskMode ?? 'none' : 'none';

  const renderChallengeInner = (large = false) => (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <video
        ref={screenVideoRef}
        autoPlay
        playsInline
        muted
        style={{ transform: `scale(${wholeScreenMode ? zoom : 1})` }}
        className={`h-full w-full object-contain transition-transform duration-150 ${
          screenActive ? 'block' : 'hidden'
        }`}
      />

      {!screenActive && activeChallenge ? (
        <div
          style={{ transform: `scale(${wholeScreenMode ? zoom : 1})` }}
          className={`flex h-full w-full transition-transform duration-150 origin-center ${
            large && layoutMode === 'portrait' ? 'flex-col' : 'flex-row'
          }`}
        >
          <div
            className={`relative bg-white overflow-hidden shrink-0 ${
              large && layoutMode === 'portrait' ? 'h-[58%] w-full' : 'h-full w-[44%]'
            }`}
          >
            {activeChallenge.imageUrl ? (
              <img
                src={activeChallenge.imageUrl}
                alt="Live challenge"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover object-top"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-4xl">
                {activeChallenge.categoryEmoji}
              </div>
            )}
            {activeMaskMode !== 'none' && (
              <LogoMaskOverlay mode={activeMaskMode} revealed={Boolean(activeChallenge.feedback)} />
            )}
          </div>
          <div className="flex flex-1 flex-col justify-between p-2.5 text-[10.5px] bg-[#12121D]">
            <div>
              <p className="font-extrabold text-[#F59E0B] tabular-nums">
                R{activeChallenge.round} · Q{activeChallenge.qIdx + 1}/{activeChallenge.totalQ} ·{' '}
                {Math.ceil(activeChallenge.timeLeft)}s
              </p>
              <p className="font-bold text-white truncate">
                {activeChallenge.categoryEmoji} {activeChallenge.categoryTitle}
              </p>
              <p className="text-white/65 truncate">
                {activeChallenge.playerName} · {activeChallenge.score} pts
              </p>
            </div>
            <div className="grid grid-cols-2 gap-1 pt-1">
              {activeChallenge.choices.slice(0, 4).map((c) => (
                <span
                  key={c}
                  className={`truncate rounded-lg px-1.5 py-1 text-[9.5px] font-bold ${
                    activeChallenge.feedback && c === activeChallenge.feedback.answer
                      ? 'bg-emerald-500/35 text-emerald-200'
                      : activeChallenge.feedback &&
                          activeChallenge.feedback.choice === c &&
                          !activeChallenge.feedback.correct
                        ? 'bg-rose-500/35 text-rose-200'
                        : 'bg-white/10 text-white/85'
                  }`}
                >
                  {c}
                </span>
              ))}
            </div>
          </div>
        </div>
      ) : !screenActive ? (
        <div className="flex h-full flex-col items-center justify-center p-3 text-center">
          <Monitor size={20} className="text-white/30 mb-1" />
          <p className="text-[11px] font-bold text-white/70">Waiting for active round</p>
          <p className="text-[9.5px] text-white/40">
            Mirrors live play automatically or tap Stream Whole Screen
          </p>
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="space-y-3.5">
      {/* Hidden composite recording canvas */}
      <canvas ref={recCanvasRef} className="hidden" aria-hidden="true" />

      {!lockedTournamentId && <GamesLiveStreamSwitch compact />}

      {/* Top Studio Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-base font-extrabold flex items-center gap-1.5">
            <Video size={17} className="text-[#EC4899]" />
            <span className="truncate">
              {lockedTournamentTitle ? `${lockedTournamentTitle} · Live` : 'Tournament Live Studio'}
            </span>
          </h2>
          <p className="text-[11px] text-[#76768C] dark:text-[#9898B0]">
            Portrait/Landscape · Zoom · Whole-Screen · Compressed · Auto-delete on save
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {!lockedTournamentId && (
            <button
              type="button"
              onClick={() => void loadTournaments()}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] cursor-pointer"
              aria-label="Refresh tournaments"
            >
              <RefreshCw size={14} className={loadingList ? 'animate-spin' : ''} />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] cursor-pointer"
              aria-label="Close studio"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Tournament Picker (Admin Panel only) + Layout & Compression Toolbar */}
      <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3.5 space-y-3">
        {!lockedTournamentId && (
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#76768C] flex items-center gap-1">
              <Trophy size={12} className="text-amber-500" />
              <span>Select Tournament</span>
            </label>
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="min-h-[40px] w-full rounded-2xl border border-black/10 dark:border-white/12 bg-[#F6F6FA] dark:bg-[#0B0B12] px-3 text-xs font-bold outline-none focus:border-[#EC4899]"
            >
              {tournaments.length === 0 ? (
                <option value="">No tournaments found yet</option>
              ) : (
                tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.code}) · {t.status.toUpperCase()}
                  </option>
                ))
              )}
            </select>
          </div>
        )}

        {/* Layout Mode + Whole-Screen Stage */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={isRecording}
            onClick={() => setLayoutMode('landscape')}
            className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl border text-[10.5px] font-extrabold cursor-pointer disabled:opacity-50 ${
              layoutMode === 'landscape'
                ? 'border-[#7C3AED] bg-[#7C3AED]/15 text-[#7C3AED] dark:text-violet-300'
                : 'border-black/10 dark:border-white/10 text-[#525266] dark:text-[#9898B0]'
            }`}
          >
            <Monitor size={12} />
            <span>16:9</span>
          </button>
          <button
            type="button"
            disabled={isRecording}
            onClick={() => setLayoutMode('portrait')}
            className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl border text-[10.5px] font-extrabold cursor-pointer disabled:opacity-50 ${
              layoutMode === 'portrait'
                ? 'border-[#EC4899] bg-[#EC4899]/15 text-[#EC4899]'
                : 'border-black/10 dark:border-white/10 text-[#525266] dark:text-[#9898B0]'
            }`}
          >
            <Smartphone size={12} />
            <span>Portrait 9:16</span>
          </button>
          <button
            type="button"
            onClick={() => setWholeScreenMode((v) => !v)}
            className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl border text-[10.5px] font-extrabold cursor-pointer ${
              wholeScreenMode
                ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                : 'border-black/10 dark:border-white/10 text-[#525266] dark:text-[#9898B0]'
            }`}
          >
            <Maximize2 size={12} />
            <span>{wholeScreenMode ? 'Split View' : 'Full Screen'}</span>
          </button>
        </div>

        {/* Zoom Bar */}
        <div className="flex items-center gap-2 rounded-2xl bg-black/4 dark:bg-white/5 px-3 py-2">
          <button
            type="button"
            onClick={() => adjustZoom(-0.2)}
            aria-label="Zoom out"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white dark:bg-[#1E1E2D] cursor-pointer"
          >
            <ZoomOut size={13} />
          </button>
          <input
            type="range"
            min={1}
            max={3}
            step={0.1}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            aria-label="Zoom level"
            className="flex-1 accent-[#EC4899]"
          />
          <button
            type="button"
            onClick={() => adjustZoom(0.2)}
            aria-label="Zoom in"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white dark:bg-[#1E1E2D] cursor-pointer"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="min-w-[44px] rounded-full bg-[#EC4899]/15 px-2 py-1 text-[10.5px] font-extrabold text-[#EC4899] tabular-nums cursor-pointer"
          >
            {zoom.toFixed(1)}×
          </button>
        </div>

        {/* Compression Presets */}
        <div className="grid grid-cols-3 gap-1.5">
          {COMPRESSION_PRESETS.map((p) => {
            const active = p.id === compressionId;
            return (
              <button
                key={p.id}
                type="button"
                disabled={isRecording}
                onClick={() => setCompressionId(p.id)}
                className={`min-h-[34px] rounded-xl border px-2 text-[10.5px] font-extrabold cursor-pointer transition-all disabled:opacity-50 ${
                  active
                    ? 'border-[#EC4899] bg-[#EC4899]/15 text-[#EC4899]'
                    : 'border-black/10 dark:border-white/10 text-[#525266] dark:text-[#9898B0]'
                }`}
              >
                {p.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* LIVE STUDIO MONITOR BOX */}
      <div className="relative overflow-hidden rounded-3xl border border-[#EC4899]/40 bg-[#090910] p-2.5 text-white shadow-xl space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="inline-flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider">
            <Radio
              size={12}
              className={isRecording ? 'text-rose-500 animate-pulse' : 'text-emerald-400'}
            />
            <span>{isRecording ? `REC ${formatDuration(recSeconds)}` : 'Live Monitor'}</span>
            <span className="rounded-full bg-white/12 px-2 py-0.5 text-[9.5px] font-bold">
              {layoutMode === 'portrait' ? '9:16' : '16:9'} · {preset.shortLabel}
            </span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLiveAudioEnabled((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                liveAudioEnabled
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-white/10 text-white/60'
              }`}
              aria-label={liveAudioEnabled ? 'Mute remote voices' : 'Hear remote voices'}
            >
              {liveAudioEnabled ? <Volume2 size={11} /> : <VolumeX size={11} />}
              <span>{liveAudioEnabled ? 'Voice On' : 'Muted'}</span>
            </button>
            <button
              type="button"
              onClick={handleRefreshPeers}
              className="text-[10px] font-bold text-white/75 hover:text-white cursor-pointer"
            >
              Ping Players
            </button>
          </div>
        </div>

        {/* Whole-Screen Stage Mode OR Portrait/Landscape Split Mode */}
        {wholeScreenMode ? (
          <div className="space-y-2">
            <div
              className={`relative w-full overflow-hidden rounded-2xl border border-[#EC4899]/50 ${
                layoutMode === 'portrait' ? 'aspect-[9/14]' : 'aspect-[16/9]'
              }`}
            >
              {renderChallengeInner(true)}

              <button
                type="button"
                onClick={() => setFocusModal('screen')}
                aria-label="Zoom screen fullscreen"
                className="absolute right-2 top-2 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white cursor-pointer"
              >
                <Maximize2 size={13} />
              </button>

              {/* Floating Player 1 & 2 Face Cam Overlays */}
              <div className="absolute bottom-2 left-2 right-2 z-10 grid grid-cols-2 gap-2 pointer-events-none">
                <div className="relative aspect-[4/3] max-h-24 overflow-hidden rounded-xl border border-white/30 bg-[#151522]/90 shadow-lg pointer-events-auto">
                  <video
                    ref={slot1VideoRef}
                    autoPlay
                    playsInline
                    muted={!slot1Peer || isSelfPeer(slot1Peer.userId) || !liveAudioEnabled}
                    className="h-full w-full object-cover"
                  />
                  {!slot1Peer?.stream && (
                    <div className="absolute inset-0 flex items-center justify-center text-[9.5px] font-bold text-white/55">
                      P1 Off
                    </div>
                  )}
                  <span className="absolute bottom-1 left-1 max-w-[calc(100%-8px)] truncate rounded-full bg-black/75 px-1.5 py-0.5 text-[8.5px] font-bold">
                    {slot1Peer?.displayName ?? 'Slot 1'}
                  </span>
                </div>
                <div className="relative aspect-[4/3] max-h-24 overflow-hidden rounded-xl border border-white/30 bg-[#151522]/90 shadow-lg pointer-events-auto">
                  <video
                    ref={slot2VideoRef}
                    autoPlay
                    playsInline
                    muted={!slot2Peer || isSelfPeer(slot2Peer.userId) || !liveAudioEnabled}
                    className="h-full w-full object-cover"
                  />
                  {!slot2Peer?.stream && (
                    <div className="absolute inset-0 flex items-center justify-center text-[9.5px] font-bold text-white/55">
                      P2 Off
                    </div>
                  )}
                  <span className="absolute bottom-1 left-1 max-w-[calc(100%-8px)] truncate rounded-full bg-black/75 px-1.5 py-0.5 text-[8.5px] font-bold">
                    {slot2Peer?.displayName ?? 'Slot 2'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {/* Two Side-by-Side Facial Camera Boxes */}
            <div className="grid grid-cols-2 gap-2">
              <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-[#151522] border border-white/10">
                <video
                  ref={slot1VideoRef}
                  autoPlay
                  playsInline
                  muted={!slot1Peer || isSelfPeer(slot1Peer.userId) || !liveAudioEnabled}
                  style={{ transform: `scale(${zoom})` }}
                  className="h-full w-full object-cover object-[50%_28%] transition-transform duration-150"
                />
                {!slot1Peer?.stream && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center">
                    <CameraOff size={20} className="text-white/35 mb-1" />
                    <p className="text-[10.5px] font-bold text-white/70">Creator Face</p>
                    <p className="text-[9.5px] text-white/40">Tap Share My Face below</p>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setFocusModal('slot1')}
                  aria-label="Zoom Creator camera"
                  className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white cursor-pointer"
                >
                  <Maximize2 size={12} />
                </button>
                <span className="absolute left-1.5 bottom-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-black/70 px-2 py-0.5 text-[9.5px] font-bold backdrop-blur-sm">
                  <span
                    className={`mr-1 inline-block h-1.5 w-1.5 rounded-full ${
                      slot1Peer?.connected ? 'bg-emerald-400' : 'bg-[#EC4899]'
                    }`}
                  />
                  {slot1Peer?.displayName ?? 'Creator'}
                </span>
              </div>

              <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-[#151522] border border-white/10">
                <video
                  ref={slot2VideoRef}
                  autoPlay
                  playsInline
                  muted={!slot2Peer || isSelfPeer(slot2Peer.userId) || !liveAudioEnabled}
                  style={{ transform: `scale(${zoom})` }}
                  className="h-full w-full object-cover object-[50%_28%] transition-transform duration-150"
                />
                {!slot2Peer?.stream && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center">
                    <CameraOff size={20} className="text-white/35 mb-1" />
                    <p className="text-[10.5px] font-bold text-white/70">Opponent Face</p>
                    <p className="text-[9.5px] text-white/40">Waiting for opponent cam</p>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setFocusModal('slot2')}
                  aria-label="Zoom Opponent camera"
                  className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white cursor-pointer"
                >
                  <Maximize2 size={12} />
                </button>
                <span className="absolute left-1.5 bottom-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-black/70 px-2 py-0.5 text-[9.5px] font-bold backdrop-blur-sm">
                  <span
                    className={`mr-1 inline-block h-1.5 w-1.5 rounded-full ${
                      slot2Peer?.connected ? 'bg-emerald-400' : 'bg-[#7C3AED]'
                    }`}
                  />
                  {slot2Peer?.displayName ?? 'Opponent'}
                </span>
              </div>
            </div>

            {/* Small Challenge Screen Monitor Box (taller in Portrait mode) */}
            <div className="rounded-2xl border border-[#EC4899]/40 bg-[#12121D] p-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-pink-300 flex items-center gap-1">
                  <Monitor size={11} />
                  <span>
                    {screenActive ? 'Whole Screen Live' : 'Challenge Screen'}
                    {activeChallenge && !screenActive ? ` · ${activeChallenge.playerName}` : ''}
                  </span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFocusModal('screen')}
                    aria-label="Zoom Challenge Screen"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
                  >
                    <Maximize2 size={10} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleScreenShare(false)}
                    className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] font-bold hover:bg-white/20 cursor-pointer"
                  >
                    {screenActive ? <MonitorOff size={10} /> : <Monitor size={10} />}
                    <span>{screenActive ? 'Stop Share' : 'Stream Screen'}</span>
                  </button>
                </div>
              </div>

              <div
                className={`relative w-full overflow-hidden rounded-xl bg-black border border-white/10 ${
                  layoutMode === 'portrait' ? 'aspect-[4/5]' : 'aspect-[16/9]'
                }`}
              >
                {renderChallengeInner(layoutMode === 'portrait')}
              </div>
            </div>
          </div>
        )}

        {/* Camera Slot Pickers when peers connect */}
        {peerList.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <select
              value={slot1UserId}
              onChange={(e) => setSlot1UserId(e.target.value)}
              className="h-8 rounded-xl border border-white/12 bg-black/40 px-2 text-[10.5px] font-semibold text-white outline-none"
            >
              <option value="">Slot 1: Auto</option>
              {peerList.map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.displayName}
                </option>
              ))}
            </select>
            <select
              value={slot2UserId}
              onChange={(e) => setSlot2UserId(e.target.value)}
              className="h-8 rounded-xl border border-white/12 bg-black/40 px-2 text-[10.5px] font-semibold text-white outline-none"
            >
              <option value="">Slot 2: Auto</option>
              {peerList.map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.displayName}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Primary Action Controls */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void toggleScreenShare(false)}
          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl border px-3 text-xs font-bold cursor-pointer ${
            screenActive
              ? 'border-[#EC4899]/50 bg-[#EC4899]/15 text-[#EC4899]'
              : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F]'
          }`}
        >
          {screenActive ? <MonitorOff size={14} /> : <Monitor size={14} />}
          <span>{screenActive ? 'Stop Challenge Screen' : 'Capture Challenge Screen'}</span>
        </button>

        <button
          type="button"
          onClick={() => void toggleStudioCam()}
          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl border px-3 text-xs font-bold cursor-pointer ${
            (onStartPlayerCam ? localPlayerCamActive : adminLocalCamOn)
              ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
              : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F]'
          }`}
        >
          {(onStartPlayerCam ? localPlayerCamActive : adminLocalCamOn) ? (
            <Camera size={14} />
          ) : (
            <CameraOff size={14} />
          )}
          <span>
            {(onStartPlayerCam ? localPlayerCamActive : adminLocalCamOn)
              ? 'Stop My Face Cam'
              : 'Share My Face Live'}
          </span>
        </button>
      </div>

      {/* Live Mic & Round Timer Controls */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => {
            if (onTogglePlayerMic && localPlayerCamActive) {
              void onTogglePlayerMic();
            } else {
              void toggleHostMic();
            }
          }}
          className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-2 text-[10.5px] font-bold cursor-pointer ${
            (onTogglePlayerMic && localPlayerCamActive ? localPlayerMicActive : hostMicOn)
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
              : 'border-black/10 dark:border-white/10 bg-white dark:bg-[#15151F]'
          }`}
        >
          {(onTogglePlayerMic && localPlayerCamActive ? localPlayerMicActive : hostMicOn) ? (
            <Mic size={12} />
          ) : (
            <MicOff size={12} />
          )}
          <span>
            {onTogglePlayerMic && localPlayerCamActive
              ? localPlayerMicActive
                ? 'My Mic ON'
                : 'My Mic Off'
              : hostMicOn
                ? 'Host Mic ON'
                : 'Voice Mic'}
          </span>
        </button>

        {canControlRound && (
          <>
            <button
              type="button"
              disabled={timerBusy}
              onClick={() => void handleExtendRound(30)}
              className="flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-amber-500/35 bg-amber-500/12 px-2 text-[10.5px] font-bold text-amber-600 dark:text-amber-300 cursor-pointer disabled:opacity-50"
            >
              <Clock size={12} />
              <span>+30s Round</span>
            </button>

            <button
              type="button"
              disabled={timerBusy}
              onClick={() => void handleForceEndRound()}
              className="flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 px-2 text-[10.5px] font-bold text-rose-500 cursor-pointer disabled:opacity-50"
            >
              <Square size={11} />
              <span>End Round</span>
            </button>
          </>
        )}
      </div>

      {isRecording ? (
        <button
          type="button"
          onClick={stopRecordingInternal}
          className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-4 text-xs font-extrabold text-white shadow cursor-pointer"
        >
          <Square size={14} />
          <span>
            Stop Recording ({formatDuration(recSeconds)} · {formatBytesCompact(recSizeBytes)})
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={startRecording}
          className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-4 text-xs font-extrabold text-white shadow cursor-pointer"
        >
          <Circle size={13} className="fill-white" />
          <span>
            Record 2 Faces + Challenge ({layoutMode === 'portrait' ? '9:16' : '16:9'} ·{' '}
            {preset.shortLabel})
          </span>
        </button>
      )}

      {/* Ready Recording Card: Preview, Save & Auto-Delete */}
      {savedClipUrl && (
        <div className="rounded-3xl border border-emerald-500/35 bg-emerald-500/8 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-600 dark:text-emerald-300">
              <CheckCircle2 size={15} />
              <span>Compressed Recording Ready</span>
            </span>
            <span className="text-[11px] font-bold text-[#76768C] tabular-nums">
              {formatDuration(savedClipDuration)} · {formatBytesCompact(savedClipBytes)}
            </span>
          </div>

          <video
            src={savedClipUrl}
            controls
            playsInline
            className={`w-full mx-auto rounded-2xl bg-black border border-black/10 ${
              layoutMode === 'portrait' ? 'max-h-72 aspect-[9/16]' : 'aspect-video'
            }`}
          />

          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button
              type="button"
              onClick={handleSaveAndAutoDelete}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 px-4 text-xs font-extrabold text-white cursor-pointer hover:bg-emerald-500"
            >
              <Download size={14} />
              <span>Save &amp; Auto-Delete</span>
            </button>
            <button
              type="button"
              onClick={() => {
                purgeRecordingMemory();
                showToast('Temporary recording deleted.', 'info');
              }}
              aria-label="Discard recording"
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3.5 text-xs font-bold text-rose-500 cursor-pointer"
            >
              <Trash2 size={14} />
            </button>
          </div>
          <p className="text-[10.5px] text-[#76768C]">
            Temporary memory only — automatically deleted from the app immediately after saving.
          </p>
        </div>
      )}

      {/* LIVE PLAYER MONITOR (Watch every player in real time as they play) */}
      <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-extrabold flex items-center gap-1.5">
            <Users size={14} className="text-[#7C3AED]" />
            <span>Monitor Players Live ({roster.length})</span>
          </p>
          <span className="text-[10px] font-bold text-[#76768C]">Tap Watch to mirror screen</span>
        </div>

        {roster.length === 0 ? (
          <p className="text-[11px] text-[#76768C] py-2 text-center">
            Players will appear here as they join and play.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
            {roster.map((p) => {
              const snap = playerSnapshots[p.user_id];
              const peer = peers[p.user_id];
              const tabAlert = tabAlerts[p.user_id];
              const isWatching = watchedPlayerId === p.user_id;
              const liveScore = snap ? snap.score : p.current_round_score;
              return (
                <div
                  key={p.user_id}
                  className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-xs ${
                    isWatching
                      ? 'border-[#EC4899] bg-[#EC4899]/8'
                      : tabAlert
                        ? 'border-amber-500/45 bg-amber-500/10'
                        : 'border-black/6 dark:border-white/8 bg-[#F6F6FA] dark:bg-[#0B0B12]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-bold truncate flex items-center gap-1.5 flex-wrap">
                      <span>{p.display_name}</span>
                      {peer?.connected && (
                        <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-500">
                          CAM
                        </span>
                      )}
                      {tabAlert && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/25 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-600 dark:text-amber-300">
                          <AlertTriangle size={9} />
                          Tab ×{tabAlert.count}
                        </span>
                      )}
                      {snap?.feedback && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-extrabold ${
                            snap.feedback.correct
                              ? 'bg-emerald-500/20 text-emerald-500'
                              : 'bg-rose-500/20 text-rose-500'
                          }`}
                        >
                          {snap.feedback.correct ? '✓' : '✗'}
                        </span>
                      )}
                    </p>
                    <p className="text-[10.5px] text-[#76768C] tabular-nums truncate">
                      {snap
                        ? `Live Q${snap.qIdx + 1}/${snap.totalQ} · ${Math.ceil(snap.timeLeft)}s · ${liveScore} pts`
                        : `${p.status.toUpperCase()} · ${liveScore} pts`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setWatchedPlayerId(p.user_id);
                      if (peer?.stream && slot1UserId !== p.user_id && slot2UserId !== p.user_id) {
                        setSlot1UserId(p.user_id);
                      }
                      showToast(`Monitoring ${p.display_name}'s live view.`, 'info');
                    }}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold cursor-pointer ${
                      isWatching
                        ? 'bg-[#EC4899] text-white'
                        : 'bg-black/6 dark:bg-white/10 text-[#111118] dark:text-white'
                    }`}
                  >
                    <Eye size={11} />
                    <span>{isWatching ? 'Watching' : 'Watch'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* FULLSCREEN ZOOM INSPECTOR MODAL */}
      {focusModal && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/96 text-white p-3">
          <div className="flex items-center justify-between gap-2 pb-2">
            <span className="font-display text-sm font-extrabold">
              {focusModal === 'slot1'
                ? slot1Peer?.displayName ?? 'Player 1 Camera'
                : focusModal === 'slot2'
                  ? slot2Peer?.displayName ?? 'Player 2 Camera'
                  : 'Challenge / Whole Screen'}
            </span>
            <button
              type="button"
              onClick={() => setFocusModal(null)}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 cursor-pointer"
              aria-label="Close zoom view"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-hidden rounded-2xl border border-white/15 bg-[#0A0A12] flex items-center justify-center">
            {focusModal === 'screen' && !screenActive ? (
              <div
                style={{ transform: `scale(${zoom})` }}
                className="w-full max-w-md aspect-[4/5] transition-transform duration-150"
              >
                {renderChallengeInner(true)}
              </div>
            ) : (
              <video
                ref={focusVideoRef}
                autoPlay
                playsInline
                muted={
                  focusModal === 'screen' ||
                  !liveAudioEnabled ||
                  (focusModal === 'slot1' ? !slot1Peer || isSelfPeer(slot1Peer.userId) : !slot2Peer || isSelfPeer(slot2Peer.userId))
                }
                style={{ transform: `scale(${zoom})` }}
                className="max-h-full max-w-full object-contain transition-transform duration-150"
              />
            )}
          </div>

          <div className="flex items-center justify-center gap-2 pt-3">
            {[1, 1.5, 2, 2.5, 3].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setZoom(lvl)}
                className={`min-h-[38px] rounded-full px-3.5 text-xs font-extrabold cursor-pointer ${
                  Math.abs(zoom - lvl) < 0.05
                    ? 'bg-[#EC4899] text-white'
                    : 'bg-white/12 text-white/80'
                }`}
              >
                {lvl}×
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
