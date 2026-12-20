import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  BarChart3,
  Check,
  ChevronLeft,
  Circle,
  Copy,
  Eye,
  Gem,
  Gift,
  Heart,
  LayoutGrid,
  Mic,
  MicOff,
  Pin,
  Radio,
  RotateCcw,
  Send,
  Share2,
  Sparkles,
  Square,
  Star,
  Swords,
  Target,
  Trophy,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { LiveBattleBar } from '../components/live/LiveBattleBar';
import { LiveBeautySheet } from '../components/live/LiveBeautySheet';
import { LiveGiftDrawer } from '../components/live/LiveGiftDrawer';
import {
  LiveGiftOverlay,
  type ActiveGiftBanner,
  type ActiveGiftTakeover,
} from '../components/live/LiveGiftOverlay';
import { LiveLayoutSheet } from '../components/live/LiveLayoutSheet';
import {
  LiveBattleLaunchSheet,
  LiveGoalSheet,
  LivePollSheet,
  LiveSupportersSheet,
} from '../components/live/LiveSheets';
import { LiveVideoTile } from '../components/live/LiveVideoStage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { notifyWalletRefresh, useWallet } from '../hooks/useWallet';
import {
  getNaturalVideoConstraints,
  normalizeCameraHardwareZoom,
} from '../lib/cameraFraming';
import {
  DEFAULT_LIVE_BEAUTY,
  isLiveBeautyActive,
  type LiveBeautyState,
} from '../lib/liveBeauty';
import {
  formatLiveDuration,
  getLiveRoomChannelName,
  LIVE_LOBBY_CHANNEL,
  LIVE_REACTION_EMOJIS,
  LIVE_STAGE_LAYOUTS,
  type LiveAudience,
  type LiveBroadcastMeta,
  type LiveChatMessage,
  type LiveCoHostRequest,
  type LiveGiftEvent,
  type LiveGiftSupporter,
  type LiveGoal,
  type LivePKBattle,
  type LivePoll,
  type LiveReactionBurst,
  type LiveRole,
  type LiveStageLayout,
  type LiveViewerInfo,
} from '../lib/liveBroadcast';
import {
  formatCompactNumber,
  getGiftScoreValue,
  getLiveGiftById,
  type LiveGiftDefinition,
} from '../lib/liveGifts';
import {
  playBattleStartSound,
  playBattleVictorySound,
  playGoalReachedSound,
  playLiveGiftSound,
} from '../lib/liveSound';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { fetchTournamentRtcConfig, TOURNAMENT_RTC_CONFIG } from '../lib/tournamentLive';

interface EndSummaryStats {
  durationSec: number;
  peakViewers: number;
  totalLikes: number;
  totalComments: number;
  totalGiftScore: number;
  totalGems: number;
}

interface ComboState {
  giftId: string;
  recipientId: string;
  recipientName: string;
  recipientRole: 'host' | 'cohost';
  count: number;
  expiresAtMs: number;
}

export function LiveStream() {
  const { roomId: paramRoomId } = useParams<{ roomId?: string }>();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { showToast } = useToast();
  const { wallet, loading: walletLoading, refreshWallet } = useWallet();

  const isSetupRoute = !paramRoomId || paramRoomId === 'go';
  const myId = user?.id ?? '';
  const myUsername = profile?.username || user?.email?.split('@')[0] || 'member';
  const myDisplayName = profile?.display_name || myUsername;
  const myAvatarUrl = profile?.avatar_url ?? null;
  const myVerified = Boolean(profile?.is_verified);

  // Room & Role State
  const [activeRoomId, setActiveRoomId] = useState<string>(() =>
    isSetupRoute ? `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` : paramRoomId!
  );
  const [stage, setStage] = useState<'setup' | 'live' | 'ended'>(() =>
    isSetupRoute ? 'setup' : 'live'
  );
  const [role, setRole] = useState<LiveRole>(() => (isSetupRoute ? 'host' : 'viewer'));
  const [meta, setMeta] = useState<LiveBroadcastMeta | null>(null);
  const [endReason, setEndReason] = useState<string | null>(null);
  const [summary, setSummary] = useState<EndSummaryStats | null>(null);

  // Pre-Live Setup Options
  const [titleInput, setTitleInput] = useState('');
  const [audience, setAudience] = useState<LiveAudience>('everyone');
  const [filterId, setFilterId] = useState('normal');
  const [beauty, setBeauty] = useState<LiveBeautyState>(() => ({ ...DEFAULT_LIVE_BEAUTY }));
  const [stageLayout, setStageLayout] = useState<LiveStageLayout>('solo');
  const [showFilters, setShowFilters] = useState(false);
  const [layoutSheetOpen, setLayoutSheetOpen] = useState(false);

  // Media State
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [hostRemoteStream, setHostRemoteStream] = useState<MediaStream | null>(null);
  const [coHostRemoteStream, setCoHostRemoteStream] = useState<MediaStream | null>(null);
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [mutedPlayback, setMutedPlayback] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  // Recording State (Host local download)
  const [isRecording, setIsRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Live Interactive State
  const [elapsedSec, setElapsedSec] = useState(0);
  const [viewers, setViewers] = useState<LiveViewerInfo[]>([]);
  const [peakViewers, setPeakViewers] = useState(0);
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [pinnedMessage, setPinnedMessage] = useState<LiveChatMessage | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [likesCount, setLikesCount] = useState(0);
  const [bursts, setBursts] = useState<LiveReactionBurst[]>([]);
  const [coHostRequests, setCoHostRequests] = useState<LiveCoHostRequest[]>([]);
  const [requestedCoHost, setRequestedCoHost] = useState(false);
  const [activeCoHost, setActiveCoHost] = useState<{
    userId: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
  } | null>(null);

  // TikTok-Level Gifts, Goal, Supporters, PK Battle & Poll State
  const [totalGiftScore, setTotalGiftScore] = useState(0);
  const [totalGems, setTotalGems] = useState(0);
  const [supporters, setSupporters] = useState<LiveGiftSupporter[]>([]);
  const [giftBanners, setGiftBanners] = useState<ActiveGiftBanner[]>([]);
  const [giftTakeover, setGiftTakeover] = useState<ActiveGiftTakeover | null>(null);
  const [goal, setGoal] = useState<LiveGoal | null>(null);
  const [goalCelebrationTitle, setGoalCelebrationTitle] = useState<string | null>(null);
  const [pkBattle, setPkBattle] = useState<LivePKBattle | null>(null);
  const [activePoll, setActivePoll] = useState<LivePoll | null>(null);
  const [myPollVoteId, setMyPollVoteId] = useState<string | null>(null);
  const [comboState, setComboState] = useState<ComboState | null>(null);
  const [sendingGiftId, setSendingGiftId] = useState<string | null>(null);
  const [giftVaultOffline, setGiftVaultOffline] = useState(false);
  const [giftRecipientId, setGiftRecipientId] = useState('');

  // Sheets & Modals
  const [viewersSheetOpen, setViewersSheetOpen] = useState(false);
  const [requestsSheetOpen, setRequestsSheetOpen] = useState(false);
  const [giftDrawerOpen, setGiftDrawerOpen] = useState(false);
  const [supportersSheetOpen, setSupportersSheetOpen] = useState(false);
  const [goalSheetOpen, setGoalSheetOpen] = useState(false);
  const [pollSheetOpen, setPollSheetOpen] = useState(false);
  const [battleSheetOpen, setBattleSheetOpen] = useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Refs for stable event callbacks
  const stageRef = useRef(stage);
  const roleRef = useRef(role);
  const localStreamRef = useRef<MediaStream | null>(null);
  const metaRef = useRef<LiveBroadcastMeta | null>(null);
  const activeCoHostRef = useRef(activeCoHost);
  const viewersRef = useRef<LiveViewerInfo[]>([]);
  const filterIdRef = useRef(filterId);
  const beautyRef = useRef(beauty);
  const stageLayoutRef = useRef(stageLayout);
  const startedAtRef = useRef<number>(Date.now());
  const peakViewersRef = useRef(0);
  const likesCountRef = useRef(0);
  const messagesCountRef = useRef(0);
  const totalGiftScoreRef = useRef(0);
  const totalGemsRef = useRef(0);
  const goalRef = useRef<LiveGoal | null>(null);
  const pkBattleRef = useRef<LivePKBattle | null>(null);
  const activePollRef = useRef<LivePoll | null>(null);
  const mutedPlaybackRef = useRef(mutedPlayback);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const seenGiftIdsRef = useRef<Set<string>>(new Set());
  const takeoverTimerRef = useRef<number | null>(null);
  const comboTimerRef = useRef<number | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const lastTapRef = useRef(0);

  const rtcConfigRef = useRef<RTCConfiguration>(TOURNAMENT_RTC_CONFIG);
  const roomChannelRef = useRef<RealtimeChannel | null>(null);
  const lobbyChannelRef = useRef<RealtimeChannel | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());

  stageRef.current = stage;
  roleRef.current = role;
  localStreamRef.current = localStream;
  metaRef.current = meta;
  activeCoHostRef.current = activeCoHost;
  viewersRef.current = viewers;
  filterIdRef.current = filterId;
  beautyRef.current = beauty;
  stageLayoutRef.current = stageLayout;
  peakViewersRef.current = peakViewers;
  likesCountRef.current = likesCount;
  messagesCountRef.current = messages.length;
  totalGiftScoreRef.current = totalGiftScore;
  totalGemsRef.current = totalGems;
  goalRef.current = goal;
  pkBattleRef.current = pkBattle;
  activePollRef.current = activePoll;
  mutedPlaybackRef.current = mutedPlayback;

  // Helpers
  const pushMessage = useCallback((msg: LiveChatMessage) => {
    if (seenMsgIdsRef.current.has(msg.id)) return;
    seenMsgIdsRef.current.add(msg.id);
    setMessages((prev) => [...prev.slice(-120), msg]);
  }, []);

  const spawnBurst = useCallback((emoji: string) => {
    const id = `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const xPct = 12 + Math.random() * 76;
    setBursts((prev) => [...prev.slice(-18), { id, emoji, xPct, createdAtMs: Date.now() }]);
    window.setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.id !== id));
    }, 2300);
  }, []);

  const applyGiftEvent = useCallback(
    (evt: LiveGiftEvent) => {
      if (seenGiftIdsRef.current.has(evt.id)) return;
      seenGiftIdsRef.current.add(evt.id);

      const gift = getLiveGiftById(evt.giftId);
      const energy = Math.max(1, Number(evt.energyValue) || getGiftScoreValue(gift));
      const gemCost = Math.max(0, Number(evt.amount) || 0);

      setTotalGiftScore((s) => s + energy);
      if (gemCost > 0) setTotalGems((g) => g + gemCost);

      // Update Top Supporters leaderboard
      setSupporters((prev) => {
        const idx = prev.findIndex((s) => s.userId === evt.senderId);
        let next: LiveGiftSupporter[];
        if (idx >= 0) {
          next = prev.map((s, i) =>
            i === idx
              ? {
                  ...s,
                  totalValue: s.totalValue + energy,
                  giftCount: s.giftCount + 1,
                }
              : s
          );
        } else {
          next = [
            ...prev,
            {
              userId: evt.senderId,
              username: evt.senderUsername,
              displayName: evt.senderDisplayName,
              avatarUrl: evt.senderAvatarUrl,
              totalValue: energy,
              giftCount: 1,
            },
          ];
        }
        return next.sort((a, b) => b.totalValue - a.totalValue).slice(0, 25);
      });

      // Update active Live Goal progress
      setGoal((prev) => {
        if (!prev) return null;
        const nextCurrent = prev.current + energy;
        const justReached = !prev.reachedAnnounced && nextCurrent >= prev.target;
        if (justReached) {
          setGoalCelebrationTitle(prev.title);
          playGoalReachedSound(mutedPlaybackRef.current);
          window.setTimeout(() => setGoalCelebrationTitle(null), 4200);
          return { ...prev, current: nextCurrent, reachedAnnounced: true };
        }
        return { ...prev, current: nextCurrent };
      });

      // Update active PK Battle score
      setPkBattle((prev) => {
        if (!prev || !prev.active) return prev;
        if (evt.recipientId === prev.hostId) {
          return { ...prev, hostScore: prev.hostScore + energy };
        }
        if (evt.recipientId === prev.coHostId) {
          return { ...prev, coHostScore: prev.coHostScore + energy };
        }
        return prev;
      });

      // Sliding TikTok Gift Banner Queue (grouped by sender + gift)
      const bannerKey = `${evt.senderId}:${evt.giftId}`;
      setGiftBanners((prev) => {
        const filtered = prev.filter((b) => b.bannerKey !== bannerKey);
        return [
          ...filtered.slice(-2),
          { bannerKey, event: evt, updatedAtMs: Date.now() },
        ];
      });
      window.setTimeout(() => {
        setGiftBanners((prev) =>
          prev.filter((b) => !(b.bannerKey === bannerKey && Date.now() - b.updatedAtMs >= 3600))
        );
      }, 3900);

      // Sound effect (rising pitch with combo!)
      playLiveGiftSound(gift.tier, evt.comboCount, mutedPlaybackRef.current);

      // Full-screen takeover for Culture (80+), Luxury, Legend gifts (or huge Classic combos x10+)
      if (
        gift.tier === 'legend' ||
        gift.tier === 'luxury' ||
        (gift.tier === 'culture' && gift.cost >= 80) ||
        evt.comboCount >= 10
      ) {
        if (takeoverTimerRef.current) {
          window.clearTimeout(takeoverTimerRef.current);
        }
        setGiftTakeover({ id: evt.id, event: evt });
        const holdMs = gift.tier === 'legend' ? 3400 : 2200;
        takeoverTimerRef.current = window.setTimeout(() => {
          setGiftTakeover((curr) => (curr?.id === evt.id ? null : curr));
        }, holdMs);
      } else {
        // Quick burst particles for classic gifts
        spawnBurst(gift.emoji);
        if (evt.comboCount >= 3) {
          spawnBurst(gift.particleEmojis[1] || '✨');
        }
      }

      // Push compact gift highlight into live chat
      pushMessage({
        id: `gm-${evt.id}`,
        userId: evt.senderId,
        username: evt.senderUsername,
        displayName: evt.senderDisplayName,
        avatarUrl: evt.senderAvatarUrl,
        isVerified: false,
        text: `sent ${gift.name}${evt.comboCount > 1 ? ` x${evt.comboCount}` : ''}${
          evt.recipientRole === 'cohost' ? ` to ${evt.recipientName}` : ''
        }`,
        kind: 'gift',
        giftEmoji: gift.emoji,
        giftCombo: evt.comboCount,
        createdAtMs: evt.createdAtMs,
      });

      // Refresh recipient's wallet in real time if they received real Gems
      if (gemCost > 0 && evt.recipientId === myId) {
        notifyWalletRefresh();
      }
    },
    [myId, pushMessage, spawnBurst]
  );

  // Host resolves PK Battle when timer finishes
  useEffect(() => {
    if (!pkBattle?.active || role !== 'host') return;
    const msLeft = pkBattle.endsAtMs - Date.now();
    const finalize = () => {
      const curr = pkBattleRef.current;
      if (!curr || !curr.active) return;
      const winnerId =
        curr.hostScore > curr.coHostScore
          ? curr.hostId
          : curr.coHostScore > curr.hostScore
          ? curr.coHostId
          : 'draw';
      const resolved: LivePKBattle = { ...curr, active: false, winnerId };
      setPkBattle(resolved);
      playBattleVictorySound(mutedPlaybackRef.current);
      void roomChannelRef.current?.send({
        type: 'broadcast',
        event: 'battle-update',
        payload: { battle: resolved },
      });
    };
    if (msLeft <= 0) {
      finalize();
      return;
    }
    const timer = window.setTimeout(finalize, msLeft + 150);
    return () => window.clearTimeout(timer);
  }, [pkBattle?.active, pkBattle?.endsAtMs, role]);

  // Clear stale combo timer button on unmount
  useEffect(() => {
    return () => {
      if (takeoverTimerRef.current) window.clearTimeout(takeoverTimerRef.current);
      if (comboTimerRef.current) window.clearTimeout(comboTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages.length]);

  // Fetch fresh TURN credentials in background
  useEffect(() => {
    void fetchTournamentRtcConfig().then((cfg) => {
      rtcConfigRef.current = cfg;
    });
  }, []);

  // Duration timer
  useEffect(() => {
    if (stage !== 'live') return;
    const baseMs = meta?.startedAtMs || startedAtRef.current;
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - baseMs) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [meta?.startedAtMs, stage]);

  const stopLocalMedia = useCallback(() => {
    const s = localStreamRef.current;
    if (s) {
      s.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      localStreamRef.current = null;
      setLocalStream(null);
    }
  }, []);

  const closePeerConnection = useCallback((peerId: string) => {
    const pc = pcsRef.current.get(peerId);
    if (pc) {
      try {
        pc.close();
      } catch {
        // ignore
      }
      pcsRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
  }, []);

  const closeAllPeerConnections = useCallback(() => {
    for (const [peerId, pc] of pcsRef.current.entries()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
      pcsRef.current.delete(peerId);
    }
    pendingIceRef.current.clear();
  }, []);

  const acquireCameraMic = useCallback(
    async (mode: 'user' | 'environment'): Promise<MediaStream | null> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaError('Camera and microphone are not supported in this browser.');
        return null;
      }
      setMediaError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: getNaturalVideoConstraints(mode, { idealFps: 24, maxFps: 30 }),
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        void normalizeCameraHardwareZoom(stream.getVideoTracks()[0]);
        setLocalStream(stream);
        localStreamRef.current = stream;
        setMicEnabled(true);
        setCamEnabled(true);
        return stream;
      } catch {
        setMediaError('Allow camera and microphone access to go live.');
        return null;
      }
    },
    []
  );

  // Acquire preview camera immediately on setup screen
  useEffect(() => {
    if (!isSetupRoute) return;
    void acquireCameraMic('user');
    return () => {
      stopLocalMedia();
    };
  }, [acquireCameraMic, isSetupRoute, stopLocalMedia]);

  // Toggle Mic / Cam / Flip
  const handleToggleMic = () => {
    const next = !micEnabled;
    setMicEnabled(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const handleToggleCam = () => {
    const next = !camEnabled;
    setCamEnabled(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const handleFlipCamera = async () => {
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: getNaturalVideoConstraints(nextMode, { idealFps: 24, maxFps: 30 }),
        audio: false,
      });
      const newVideoTrack = nextStream.getVideoTracks()[0];
      if (!newVideoTrack) return;
      void normalizeCameraHardwareZoom(newVideoTrack);
      newVideoTrack.enabled = camEnabled;

      const current = localStreamRef.current;
      if (current) {
        current.getVideoTracks().forEach((old) => {
          current.removeTrack(old);
          old.stop();
        });
        current.addTrack(newVideoTrack);
      }

      // Replace outgoing track on all active WebRTC peer connections
      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          void sender.replaceTrack(newVideoTrack).catch(() => {});
        }
      }
      setLocalStream(current ? new MediaStream(current.getTracks()) : nextStream);
    } catch {
      showToast('Could not switch camera right now.', 'error');
    }
  };

  // Optional local recording for Host
  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) return;
    try {
      if (rec.state !== 'inactive') rec.stop();
    } catch {
      // ignore
    }
    recorderRef.current = null;
    setIsRecording(false);
  }, []);

  const handleToggleRecording = () => {
    if (isRecording) {
      stopRecording();
      return;
    }
    const stream = localStreamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') {
      showToast('Recording is not supported in this browser.', 'error');
      return;
    }
    try {
      recordedChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : '';
      const rec = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const chunks = recordedChunksRef.current;
        if (chunks.length > 0) {
          const blob = new Blob(chunks, { type: rec.mimeType || 'video/webm' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `theophilux-live-${Date.now()}.webm`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 4000);
          showToast('Saved your live replay download!', 'success');
        }
        recordedChunksRef.current = [];
      };
      rec.start(1000);
      recorderRef.current = rec;
      setIsRecording(true);
      showToast('Recording your live stream...', 'info');
    } catch {
      showToast('Could not start recording right now.', 'error');
    }
  };

  // WebRTC Signaling helpers
  const ensurePeerConnection = useCallback(
    (peerId: string, sendRole: 'sender' | 'receiver', channel: RealtimeChannel) => {
      const existing = pcsRef.current.get(peerId);
      if (existing) {
        try {
          existing.close();
        } catch {
          // ignore
        }
        pcsRef.current.delete(peerId);
      }

      const pc = new RTCPeerConnection(rtcConfigRef.current);
      pcsRef.current.set(peerId, pc);

      if (sendRole === 'sender' && localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          void channel.send({
            type: 'broadcast',
            event: 'rtc-ice',
            payload: {
              from: myId,
              to: peerId,
              candidate: ev.candidate.toJSON(),
            },
          });
        }
      };

      pc.ontrack = (ev) => {
        const remoteStream = ev.streams[0] || new MediaStream([ev.track]);
        const currentMeta = metaRef.current;
        if (currentMeta && peerId === currentMeta.hostId) {
          setHostRemoteStream(remoteStream);
        } else if (
          activeCoHostRef.current?.userId === peerId ||
          roleRef.current === 'host'
        ) {
          setCoHostRemoteStream(remoteStream);
        } else if (roleRef.current === 'viewer') {
          if (!currentMeta || peerId === currentMeta.hostId) {
            setHostRemoteStream(remoteStream);
          } else {
            setCoHostRemoteStream(remoteStream);
          }
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (activeCoHostRef.current?.userId === peerId && pc.connectionState === 'failed') {
            setCoHostRemoteStream(null);
          }
        }
      };

      return pc;
    },
    [myId]
  );

  const sendOfferToPeer = useCallback(
    async (peerId: string, channel: RealtimeChannel) => {
      if (!localStreamRef.current || !peerId || peerId === myId) return;
      const pc = ensurePeerConnection(peerId, 'sender', channel);
      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: roleRef.current === 'host' || peerId === metaRef.current?.hostId,
          offerToReceiveVideo: roleRef.current === 'host' || peerId === metaRef.current?.hostId,
        });
        await pc.setLocalDescription(offer);
        await channel.send({
          type: 'broadcast',
          event: 'rtc-offer',
          payload: {
            from: myId,
            to: peerId,
            fromRole: roleRef.current,
            sdp: offer,
          },
        });
      } catch {
        // ignore transient negotiation errors
      }
    },
    [ensurePeerConnection, myId]
  );

  // Publish / update host presence inside global Lobby so StoriesRow updates instantly
  const updateLobbyPresence = useCallback(
    async (lobbyCh: RealtimeChannel, override?: Partial<LiveBroadcastMeta>) => {
      const m = metaRef.current;
      if (!m || roleRef.current !== 'host') return;
      const next: LiveBroadcastMeta = {
        ...m,
        viewerCount: viewersRef.current.length,
        filterId: filterIdRef.current,
        stageLayout: stageLayoutRef.current,
        beauty: beautyRef.current,
        coHostId: activeCoHostRef.current?.userId ?? null,
        coHostDisplayName: activeCoHostRef.current?.displayName ?? null,
        coHostUsername: activeCoHostRef.current?.username ?? null,
        coHostAvatarUrl: activeCoHostRef.current?.avatarUrl ?? null,
        totalGiftScore: totalGiftScoreRef.current,
        totalGems: totalGemsRef.current,
        goal: goalRef.current,
        pkBattle: pkBattleRef.current,
        activePoll: activePollRef.current,
        ...override,
      };
      metaRef.current = next;
      setMeta(next);
      await lobbyCh.track({
        kind: 'live_host',
        ...next,
      });
    },
    []
  );

  // Sync filter, beauty look & stage layout changes to viewers + lobby while Host is live
  useEffect(() => {
    if (stage !== 'live' || role !== 'host') return;
    if (roomChannelRef.current) {
      void roomChannelRef.current.send({
        type: 'broadcast',
        event: 'meta-update',
        payload: {
          filterId,
          stageLayout,
          beauty,
          coHost: activeCoHost,
        },
      });
    }
    if (lobbyChannelRef.current) {
      void updateLobbyPresence(lobbyChannelRef.current, { filterId, stageLayout, beauty });
    }
  }, [activeCoHost, beauty, filterId, role, stage, stageLayout, updateLobbyPresence]);

  // Connect to the Live Room (Host starts broadcast OR Viewer joins)
  const connectToRoom = useCallback(
    async (targetRoomId: string, joiningAsHost: boolean, hostMetaOverride?: LiveBroadcastMeta) => {
      if (!isSupabaseConfigured || !myId) {
        setEndReason('Real-time streaming requires signing in with an active connection.');
        setStage('ended');
        return;
      }

      const channel = supabase.channel(getLiveRoomChannelName(targetRoomId), {
        config: {
          broadcast: { self: false },
          presence: { key: myId },
        },
      });
      roomChannelRef.current = channel;

      const syncRoomPresence = () => {
        const state = channel.presenceState() as Record<string, Array<Record<string, unknown>>>;
        const nextViewers: LiveViewerInfo[] = [];
        let foundHost: LiveBroadcastMeta | null = null;

        for (const entries of Object.values(state)) {
          for (const raw of entries) {
            if (!raw?.userId) continue;
            const entryRole = (raw.role as LiveRole) || 'viewer';
            if (entryRole === 'host' && raw.roomMeta && typeof raw.roomMeta === 'object') {
              foundHost = raw.roomMeta as LiveBroadcastMeta;
            }
            if (entryRole !== 'host') {
              nextViewers.push({
                userId: String(raw.userId),
                username: String(raw.username ?? 'viewer'),
                displayName: String(raw.displayName ?? 'Viewer'),
                avatarUrl: raw.avatarUrl ? String(raw.avatarUrl) : null,
                isVerified: Boolean(raw.isVerified),
                joinedAtMs: Number(raw.joinedAtMs ?? Date.now()),
                role: entryRole,
              });
            }
          }
        }

        setViewers(nextViewers);
        viewersRef.current = nextViewers;
        setPeakViewers((prev) => Math.max(prev, nextViewers.length));

        if (!joiningAsHost && foundHost) {
          metaRef.current = foundHost;
          setMeta(foundHost);
          setFilterId(foundHost.filterId || 'normal');
          if (foundHost.stageLayout) {
            setStageLayout(foundHost.stageLayout);
          }
          if (foundHost.beauty) {
            setBeauty(foundHost.beauty);
          }
          if (foundHost.coHostId) {
            setActiveCoHost({
              userId: foundHost.coHostId,
              username: foundHost.coHostUsername || 'guest',
              displayName: foundHost.coHostDisplayName || 'Guest',
              avatarUrl: foundHost.coHostAvatarUrl || null,
            });
          } else {
            setActiveCoHost(null);
            setCoHostRemoteStream(null);
          }
          if (typeof foundHost.totalGiftScore === 'number' && foundHost.totalGiftScore > totalGiftScoreRef.current) {
            setTotalGiftScore(foundHost.totalGiftScore);
          }
          if (typeof foundHost.totalGems === 'number' && foundHost.totalGems > totalGemsRef.current) {
            setTotalGems(foundHost.totalGems);
          }
          if (foundHost.goal && !goalRef.current) {
            setGoal(foundHost.goal);
          }
          if (foundHost.pkBattle && !pkBattleRef.current) {
            setPkBattle(foundHost.pkBattle);
          }
          if (foundHost.activePoll && !activePollRef.current) {
            setActivePoll(foundHost.activePoll);
          }
        }

        if (joiningAsHost && lobbyChannelRef.current) {
          void updateLobbyPresence(lobbyChannelRef.current, {
            viewerCount: nextViewers.length,
          });
        }
      };

      channel
        .on('presence', { event: 'sync' }, syncRoomPresence)
        .on('presence', { event: 'join' }, ({ newPresences }) => {
          syncRoomPresence();
          if (joiningAsHost) {
            for (const raw of newPresences as Array<Record<string, unknown>>) {
              const uid = raw?.userId ? String(raw.userId) : '';
              if (uid && uid !== myId) {
                pushMessage({
                  id: `join-${uid}-${Date.now()}`,
                  userId: uid,
                  username: String(raw.username ?? 'viewer'),
                  displayName: String(raw.displayName ?? 'Viewer'),
                  avatarUrl: raw.avatarUrl ? String(raw.avatarUrl) : null,
                  isVerified: Boolean(raw.isVerified),
                  text: 'joined the live',
                  kind: 'join',
                  createdAtMs: Date.now(),
                });
              }
            }
          }
        })
        .on('presence', { event: 'leave' }, ({ leftPresences }) => {
          syncRoomPresence();
          for (const raw of leftPresences as Array<Record<string, unknown>>) {
            const uid = raw?.userId ? String(raw.userId) : '';
            if (uid) {
              closePeerConnection(uid);
              if (activeCoHostRef.current?.userId === uid) {
                setActiveCoHost(null);
                setCoHostRemoteStream(null);
              }
              if (!joiningAsHost && metaRef.current?.hostId === uid) {
                setEndReason('The host left the broadcast.');
                setStage('ended');
              }
            }
          }
        })
        .on('broadcast', { event: 'viewer-ready' }, ({ payload }) => {
          const viewerId = String(payload?.userId || '');
          if (!viewerId || viewerId === myId) return;
          if (roleRef.current === 'host' || roleRef.current === 'cohost') {
            void sendOfferToPeer(viewerId, channel);
          }
        })
        .on('broadcast', { event: 'rtc-offer' }, async ({ payload }) => {
          if (String(payload?.to || '') !== myId) return;
          const fromId = String(payload?.from || '');
          const sdp = payload?.sdp as RTCSessionDescriptionInit | undefined;
          if (!fromId || !sdp) return;

          const sendMode = roleRef.current === 'host' || roleRef.current === 'cohost' ? 'sender' : 'receiver';
          const pc = ensurePeerConnection(fromId, sendMode, channel);
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            const queued = pendingIceRef.current.get(fromId) ?? [];
            for (const cand of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            pendingIceRef.current.delete(fromId);

            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await channel.send({
              type: 'broadcast',
              event: 'rtc-answer',
              payload: { from: myId, to: fromId, sdp: answer },
            });
          } catch {
            // ignore
          }
        })
        .on('broadcast', { event: 'rtc-answer' }, async ({ payload }) => {
          if (String(payload?.to || '') !== myId) return;
          const fromId = String(payload?.from || '');
          const sdp = payload?.sdp as RTCSessionDescriptionInit | undefined;
          const pc = pcsRef.current.get(fromId);
          if (!pc || !sdp) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            const queued = pendingIceRef.current.get(fromId) ?? [];
            for (const cand of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            pendingIceRef.current.delete(fromId);
          } catch {
            // ignore
          }
        })
        .on('broadcast', { event: 'rtc-ice' }, async ({ payload }) => {
          if (String(payload?.to || '') !== myId) return;
          const fromId = String(payload?.from || '');
          const candidate = payload?.candidate as RTCIceCandidateInit | undefined;
          if (!fromId || !candidate) return;
          const pc = pcsRef.current.get(fromId);
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } else {
            const list = pendingIceRef.current.get(fromId) ?? [];
            list.push(candidate);
            pendingIceRef.current.set(fromId, list);
          }
        })
        .on('broadcast', { event: 'chat' }, ({ payload }) => {
          if (payload?.id && payload?.text) {
            pushMessage(payload as LiveChatMessage);
          }
        })
        .on('broadcast', { event: 'pin' }, ({ payload }) => {
          setPinnedMessage((payload?.message as LiveChatMessage | null) ?? null);
        })
        .on('broadcast', { event: 'reaction' }, ({ payload }) => {
          const emoji = String(payload?.emoji || '❤️');
          spawnBurst(emoji);
          setLikesCount((c) => c + 1);
        })
        .on('broadcast', { event: 'meta-update' }, ({ payload }) => {
          if (typeof payload?.filterId === 'string') {
            setFilterId(payload.filterId);
          }
          if (typeof payload?.stageLayout === 'string') {
            setStageLayout(payload.stageLayout as LiveStageLayout);
          }
          if (payload?.beauty && typeof payload.beauty === 'object') {
            setBeauty(payload.beauty as LiveBeautyState);
          }
          if (payload && 'coHost' in payload) {
            const ch = payload.coHost as typeof activeCoHost;
            setActiveCoHost(ch ?? null);
            if (!ch) setCoHostRemoteStream(null);
          }
        })
        .on('broadcast', { event: 'cohost-request' }, ({ payload }) => {
          if (roleRef.current !== 'host') return;
          const req = payload as LiveCoHostRequest;
          if (!req?.userId) return;
          setCoHostRequests((prev) =>
            prev.some((r) => r.userId === req.userId) ? prev : [...prev, req]
          );
          showToast(`${req.displayName} wants to join your live!`, 'info');
        })
        .on('broadcast', { event: 'cohost-accepted' }, async ({ payload }) => {
          if (String(payload?.userId || '') !== myId) return;
          setRequestedCoHost(false);
          const stream = await acquireCameraMic('user');
          if (!stream) {
            showToast('Could not access camera to join as co-host.', 'error');
            return;
          }
          setRole('cohost');
          roleRef.current = 'cohost';
          setActiveCoHost({
            userId: myId,
            username: myUsername,
            displayName: myDisplayName,
            avatarUrl: myAvatarUrl,
          });
          showToast("You're now live on split-screen!", 'success');

          // Connect WebRTC to Host AND every viewer in the room
          const hostId = metaRef.current?.hostId;
          if (hostId) {
            void sendOfferToPeer(hostId, channel);
          }
          for (const v of viewersRef.current) {
            if (v.userId !== myId) {
              void sendOfferToPeer(v.userId, channel);
            }
          }
        })
        .on('broadcast', { event: 'cohost-removed' }, ({ payload }) => {
          const targetId = String(payload?.userId || '');
          if (targetId === myId && roleRef.current === 'cohost') {
            stopLocalMedia();
            closeAllPeerConnections();
            setRole('viewer');
            roleRef.current = 'viewer';
            setActiveCoHost(null);
            showToast('You returned to watching live.', 'info');
            void channel.send({
              type: 'broadcast',
              event: 'viewer-ready',
              payload: { userId: myId },
            });
          } else {
            if (activeCoHostRef.current?.userId === targetId) {
              setActiveCoHost(null);
              setCoHostRemoteStream(null);
            }
          }
        })
        .on('broadcast', { event: 'gift' }, ({ payload }) => {
          if (payload?.id && payload?.giftId) {
            applyGiftEvent(payload as LiveGiftEvent);
          }
        })
        .on('broadcast', { event: 'goal-update' }, ({ payload }) => {
          setGoal((payload?.goal as LiveGoal | null) ?? null);
        })
        .on('broadcast', { event: 'battle-update' }, ({ payload }) => {
          const nextBattle = (payload?.battle as LivePKBattle | null) ?? null;
          const prevBattle = pkBattleRef.current;
          setPkBattle(nextBattle);
          if (nextBattle?.active && !prevBattle?.active) {
            playBattleStartSound(mutedPlaybackRef.current);
          } else if (nextBattle && !nextBattle.active && nextBattle.winnerId && prevBattle?.active) {
            playBattleVictorySound(mutedPlaybackRef.current);
          }
        })
        .on('broadcast', { event: 'battle-boost' }, ({ payload }) => {
          const side = payload?.side === 'cohost' ? 'cohost' : 'host';
          setPkBattle((prev) => {
            if (!prev || !prev.active) return prev;
            return side === 'host'
              ? { ...prev, hostScore: prev.hostScore + 1 }
              : { ...prev, coHostScore: prev.coHostScore + 1 };
          });
        })
        .on('broadcast', { event: 'poll-update' }, ({ payload }) => {
          const nextPoll = (payload?.poll as LivePoll | null) ?? null;
          if (nextPoll?.id !== activePollRef.current?.id) {
            setMyPollVoteId(null);
          }
          setActivePoll(nextPoll);
        })
        .on('broadcast', { event: 'poll-vote' }, ({ payload }) => {
          const pollId = String(payload?.pollId || '');
          const optionId = String(payload?.optionId || '');
          if (!pollId || !optionId) return;
          setActivePoll((prev) => {
            if (!prev || prev.id !== pollId || prev.closed) return prev;
            return {
              ...prev,
              options: prev.options.map((o) =>
                o.id === optionId ? { ...o, votes: o.votes + 1 } : o
              ),
            };
          });
        })
        .on('broadcast', { event: 'end-live' }, () => {
          if (roleRef.current !== 'host') {
            closeAllPeerConnections();
            stopLocalMedia();
            setEndReason('This live broadcast has ended.');
            setStage('ended');
          }
        });

      channel.subscribe(async (status) => {
        if (status !== 'SUBSCRIBED') return;

        if (joiningAsHost && hostMetaOverride) {
          await channel.track({
            userId: myId,
            username: myUsername,
            displayName: myDisplayName,
            avatarUrl: myAvatarUrl,
            isVerified: myVerified,
            role: 'host',
            joinedAtMs: hostMetaOverride.startedAtMs,
            roomMeta: hostMetaOverride,
          });

          // Announce in global Live Lobby so StoriesRow updates instantly
          const lobbyCh = supabase.channel(LIVE_LOBBY_CHANNEL, {
            config: { presence: { key: `host-${myId}` } },
          });
          lobbyChannelRef.current = lobbyCh;
          lobbyCh.subscribe(async (st) => {
            if (st === 'SUBSCRIBED') {
              await lobbyCh.track({
                kind: 'live_host',
                ...hostMetaOverride,
              });
            }
          });
        } else {
          await channel.track({
            userId: myId,
            username: myUsername,
            displayName: myDisplayName,
            avatarUrl: myAvatarUrl,
            isVerified: myVerified,
            role: 'viewer',
            joinedAtMs: Date.now(),
          });
          await channel.send({
            type: 'broadcast',
            event: 'viewer-ready',
            payload: { userId: myId },
          });
        }
      });
    },
    [
      acquireCameraMic,
      applyGiftEvent,
      closeAllPeerConnections,
      closePeerConnection,
      ensurePeerConnection,
      myAvatarUrl,
      myDisplayName,
      myId,
      myUsername,
      myVerified,
      pushMessage,
      sendOfferToPeer,
      showToast,
      spawnBurst,
      stopLocalMedia,
      updateLobbyPresence,
    ]
  );

  // Auto-join when arriving via /live/:roomId (viewer route)
  useEffect(() => {
    if (isSetupRoute || !paramRoomId || !myId) return;
    setActiveRoomId(paramRoomId);
    setRole('viewer');
    roleRef.current = 'viewer';
    setStage('live');
    void connectToRoom(paramRoomId, false);

    return () => {
      closeAllPeerConnections();
      stopLocalMedia();
      if (roomChannelRef.current) {
        void supabase.removeChannel(roomChannelRef.current);
        roomChannelRef.current = null;
      }
      if (lobbyChannelRef.current) {
        void supabase.removeChannel(lobbyChannelRef.current);
        lobbyChannelRef.current = null;
      }
    };
  }, [closeAllPeerConnections, connectToRoom, isSetupRoute, myId, paramRoomId, stopLocalMedia]);

  // Host triggers Go Live from setup screen
  const handleStartLive = async () => {
    if (isStarting || !myId) return;
    setIsStarting(true);
    try {
      let stream = localStreamRef.current;
      if (!stream) {
        stream = await acquireCameraMic(facingMode);
      }
      if (!stream) return;

      const roomId = activeRoomId;
      const startedAtMs = Date.now();
      startedAtRef.current = startedAtMs;

      const hostMeta: LiveBroadcastMeta = {
        roomId,
        hostId: myId,
        hostUsername: myUsername,
        hostDisplayName: myDisplayName,
        hostAvatarUrl: myAvatarUrl,
        hostVerified: myVerified,
        title: titleInput.trim() || `${myDisplayName} is live`,
        audience,
        startedAtMs,
        viewerCount: 0,
        filterId,
        stageLayout,
        beauty,
      };
      metaRef.current = hostMeta;
      setMeta(hostMeta);
      setRole('host');
      roleRef.current = 'host';
      setStage('live');

      await connectToRoom(roomId, true, hostMeta);
    } finally {
      setIsStarting(false);
    }
  };

  // Host ends live cleanly
  const handleEndLive = async () => {
    setConfirmEndOpen(false);
    stopRecording();
    if (roomChannelRef.current && roleRef.current === 'host') {
      await roomChannelRef.current.send({
        type: 'broadcast',
        event: 'end-live',
        payload: { roomId: activeRoomId },
      });
    }
    setSummary({
      durationSec: Math.max(1, Math.floor((Date.now() - startedAtRef.current) / 1000)),
      peakViewers: peakViewersRef.current,
      totalLikes: likesCountRef.current,
      totalComments: messagesCountRef.current,
      totalGiftScore: totalGiftScoreRef.current,
      totalGems: totalGemsRef.current,
    });
    closeAllPeerConnections();
    stopLocalMedia();
    if (lobbyChannelRef.current) {
      await lobbyChannelRef.current.untrack().catch(() => {});
      await supabase.removeChannel(lobbyChannelRef.current);
      lobbyChannelRef.current = null;
    }
    if (roomChannelRef.current) {
      await supabase.removeChannel(roomChannelRef.current);
      roomChannelRef.current = null;
    }
    setStage('ended');
  };

  // Send real comment
  const handleSendComment = (e: FormEvent) => {
    e.preventDefault();
    const text = commentInput.trim();
    if (!text || !roomChannelRef.current || !myId) return;
    const msg: LiveChatMessage = {
      id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: myId,
      username: myUsername,
      displayName: myDisplayName,
      avatarUrl: myAvatarUrl,
      isVerified: myVerified,
      text: text.slice(0, 200),
      kind: 'comment',
      createdAtMs: Date.now(),
    };
    setCommentInput('');
    pushMessage(msg);
    void roomChannelRef.current.send({
      type: 'broadcast',
      event: 'chat',
      payload: msg,
    });
  };

  // Pin comment (Host only)
  const handleTogglePinComment = (msg: LiveChatMessage) => {
    if (role !== 'host' || msg.kind !== 'comment') return;
    const nextPin = pinnedMessage?.id === msg.id ? null : msg;
    setPinnedMessage(nextPin);
    void roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'pin',
      payload: { message: nextPin },
    });
  };

  // Send reaction burst
  const handleSendReaction = (emoji: string) => {
    spawnBurst(emoji);
    setLikesCount((c) => c + 1);
    void roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'reaction',
      payload: { emoji, userId: myId },
    });
  };

  // Viewer requests to co-host
  const handleRequestCoHost = () => {
    if (requestedCoHost || !roomChannelRef.current || !myId) return;
    setRequestedCoHost(true);
    const req: LiveCoHostRequest = {
      userId: myId,
      username: myUsername,
      displayName: myDisplayName,
      avatarUrl: myAvatarUrl,
      isVerified: myVerified,
      requestedAtMs: Date.now(),
    };
    void roomChannelRef.current.send({
      type: 'broadcast',
      event: 'cohost-request',
      payload: req,
    });
    showToast('Request sent to host!', 'success');
  };

  const handleAcceptCoHost = async (req: LiveCoHostRequest) => {
    setCoHostRequests((prev) => prev.filter((r) => r.userId !== req.userId));
    setRequestsSheetOpen(false);
    const nextGuest = {
      userId: req.userId,
      username: req.username,
      displayName: req.displayName,
      avatarUrl: req.avatarUrl,
    };
    setActiveCoHost(nextGuest);
    await roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'cohost-accepted',
      payload: { userId: req.userId },
    });
    pushMessage({
      id: `ch-${Date.now()}`,
      userId: req.userId,
      username: req.username,
      displayName: req.displayName,
      avatarUrl: req.avatarUrl,
      isVerified: req.isVerified,
      text: 'joined the live stream',
      kind: 'cohost_event',
      createdAtMs: Date.now(),
    });
  };

  const handleRemoveCoHost = async (targetUserId: string) => {
    setActiveCoHost(null);
    setCoHostRemoteStream(null);
    closePeerConnection(targetUserId);
    await roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'cohost-removed',
      payload: { userId: targetUserId },
    });
  };

  // Send a TikTok-style Live Gift (Real Gems via atomic RPC or Free Cheer, supports ×1/×5/×10 burst)
  const handleSendGift = useCallback(
    async (
      gift: LiveGiftDefinition,
      recipient: { userId: string; name: string; role: 'host' | 'cohost' },
      isComboRepeat = false,
      quantity = 1
    ) => {
      if (!myId || !roomChannelRef.current) return;
      const safeQty = Math.max(1, Math.min(20, Math.floor(quantity || 1)));
      const totalGemCost = gift.cost * safeQty;

      // Determine combo count
      const now = Date.now();
      const isSameCombo =
        comboState &&
        comboState.giftId === gift.id &&
        comboState.recipientId === recipient.userId &&
        comboState.expiresAtMs > now;
      const nextComboCount = isSameCombo ? comboState.count + safeQty : safeQty;

      if (totalGemCost > 0 && !giftVaultOffline && recipient.userId !== myId) {
        if (wallet && wallet.gems < totalGemCost) {
          showToast('Not enough Gems yet — complete challenges to earn more!', 'error');
          return;
        }
        setSendingGiftId(gift.id);
        try {
          const { error: rpcErr } = await supabase.rpc('send_live_gift', {
            p_recipient_id: recipient.userId,
            p_amount: totalGemCost,
            p_gift_id: gift.id,
            p_room_id: activeRoomId,
          });
          if (rpcErr) {
            const msg = String(rpcErr.message || '').toLowerCase();
            if (msg.includes('insufficient_gems')) {
              showToast('Not enough Gems yet — complete challenges to earn more!', 'error');
              return;
            }
            if (
              msg.includes('send_live_gift') ||
              msg.includes('does not exist') ||
              rpcErr.code === '42883' ||
              rpcErr.code === 'PGRST202'
            ) {
              setGiftVaultOffline(true);
            } else {
              showToast('Could not send gift right now.', 'error');
              return;
            }
          } else {
            void refreshWallet();
            notifyWalletRefresh();
          }
        } catch {
          setGiftVaultOffline(true);
        } finally {
          setSendingGiftId(null);
        }
      }

      const evt: LiveGiftEvent = {
        id: `g-${now}-${Math.random().toString(36).slice(2, 7)}`,
        giftId: gift.id,
        senderId: myId,
        senderUsername: myUsername,
        senderDisplayName: myDisplayName,
        senderAvatarUrl: myAvatarUrl,
        recipientId: recipient.userId,
        recipientName: recipient.name,
        recipientRole: recipient.role,
        comboCount: nextComboCount,
        amount: giftVaultOffline ? 0 : totalGemCost,
        energyValue: getGiftScoreValue(gift) * safeQty,
        createdAtMs: now,
      };

      applyGiftEvent(evt);
      void roomChannelRef.current.send({
        type: 'broadcast',
        event: 'gift',
        payload: evt,
      });

      // Keep combo ring alive for 4.5s so viewers can spam combos like TikTok Live!
      const nextCombo: ComboState = {
        giftId: gift.id,
        recipientId: recipient.userId,
        recipientName: recipient.name,
        recipientRole: recipient.role,
        count: nextComboCount,
        expiresAtMs: now + 4500,
      };
      setComboState(nextCombo);
      if (comboTimerRef.current) window.clearTimeout(comboTimerRef.current);
      comboTimerRef.current = window.setTimeout(() => {
        setComboState((curr) => (curr && curr.expiresAtMs <= Date.now() ? null : curr));
      }, 4600);

      if (!isComboRepeat && gift.tier !== 'classic') {
        setGiftDrawerOpen(false);
      }
    },
    [
      activeRoomId,
      applyGiftEvent,
      comboState,
      giftVaultOffline,
      myAvatarUrl,
      myDisplayName,
      myId,
      myUsername,
      refreshWallet,
      showToast,
      wallet,
    ]
  );

  // Live Goal actions (Host)
  const handleSaveGoal = (title: string, target: number) => {
    const nextGoal: LiveGoal = {
      title,
      target,
      current: 0,
      reachedAnnounced: false,
    };
    setGoal(nextGoal);
    goalRef.current = nextGoal;
    void roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'goal-update',
      payload: { goal: nextGoal },
    });
    if (lobbyChannelRef.current) {
      void updateLobbyPresence(lobbyChannelRef.current, { goal: nextGoal });
    }
    showToast('Live goal is now visible to viewers!', 'success');
  };

  const handleClearGoal = () => {
    setGoal(null);
    goalRef.current = null;
    void roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'goal-update',
      payload: { goal: null },
    });
    if (lobbyChannelRef.current) {
      void updateLobbyPresence(lobbyChannelRef.current, { goal: null });
    }
  };

  // PK Battle actions
  const handleStartBattle = (durationSec: number) => {
    if (!activeCoHost || !metaRef.current) return;
    const now = Date.now();
    const battle: LivePKBattle = {
      id: `pk-${now}`,
      active: true,
      hostId: metaRef.current.hostId,
      hostName: metaRef.current.hostUsername || myUsername,
      hostScore: 0,
      coHostId: activeCoHost.userId,
      coHostName: activeCoHost.username || activeCoHost.displayName,
      coHostScore: 0,
      startedAtMs: now,
      endsAtMs: now + durationSec * 1000,
      durationSec,
      winnerId: null,
    };
    setPkBattle(battle);
    pkBattleRef.current = battle;
    playBattleStartSound(mutedPlaybackRef.current);
    void roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'battle-update',
      payload: { battle },
    });
    if (lobbyChannelRef.current) {
      void updateLobbyPresence(lobbyChannelRef.current, { pkBattle: battle });
    }
  };

  const handleBattleBoost = (side: 'host' | 'cohost') => {
    setPkBattle((prev) => {
      if (!prev || !prev.active) return prev;
      return side === 'host'
        ? { ...prev, hostScore: prev.hostScore + 1 }
        : { ...prev, coHostScore: prev.coHostScore + 1 };
    });
    spawnBurst(side === 'host' ? '🔥' : '⚡');
    void roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'battle-boost',
      payload: { side },
    });
  };

  // Live Poll actions
  const handleLaunchPoll = (question: string, optionLabels: string[]) => {
    const poll: LivePoll = {
      id: `poll-${Date.now()}`,
      question,
      options: optionLabels.map((label, idx) => ({
        id: `opt-${idx}`,
        label,
        votes: 0,
      })),
      closed: false,
      createdAtMs: Date.now(),
    };
    setActivePoll(poll);
    activePollRef.current = poll;
    setMyPollVoteId(null);
    void roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'poll-update',
      payload: { poll },
    });
    if (lobbyChannelRef.current) {
      void updateLobbyPresence(lobbyChannelRef.current, { activePoll: poll });
    }
  };

  const handleVotePoll = (optionId: string) => {
    if (!activePoll || activePoll.closed || myPollVoteId) return;
    setMyPollVoteId(optionId);
    setActivePoll((prev) =>
      prev
        ? {
            ...prev,
            options: prev.options.map((o) =>
              o.id === optionId ? { ...o, votes: o.votes + 1 } : o
            ),
          }
        : null
    );
    void roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'poll-vote',
      payload: { pollId: activePoll.id, optionId },
    });
  };

  const handleClosePoll = () => {
    setActivePoll(null);
    activePollRef.current = null;
    setMyPollVoteId(null);
    void roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'poll-update',
      payload: { poll: null },
    });
    if (lobbyChannelRef.current) {
      void updateLobbyPresence(lobbyChannelRef.current, { activePoll: null });
    }
  };

  const handleCopyShareLink = async () => {
    const shareUrl = `${window.location.origin}/live/${encodeURIComponent(activeRoomId)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      showToast('Live link copied!', 'success');
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      showToast('Could not copy link right now.', 'error');
    }
  };

  // Cleanup if host navigates away
  useEffect(() => {
    return () => {
      stopRecording();
      closeAllPeerConnections();
      if (lobbyChannelRef.current) {
        void supabase.removeChannel(lobbyChannelRef.current);
      }
      if (roomChannelRef.current) {
        void supabase.removeChannel(roomChannelRef.current);
      }
    };
  }, [closeAllPeerConnections, stopRecording]);

  const isSplitScreen = Boolean(activeCoHost);

  const stageHostDisplay = useMemo(() => {
    if (role === 'host') {
      return {
        stream: localStream,
        name: myDisplayName,
        avatar: myAvatarUrl,
        isLocal: true,
        mirrored: facingMode === 'user',
        camOff: !camEnabled,
        micOff: !micEnabled,
        connecting: false,
      };
    }
    return {
      stream: hostRemoteStream,
      name: meta?.hostDisplayName || 'Host',
      avatar: meta?.hostAvatarUrl ?? null,
      isLocal: false,
      mirrored: false,
      camOff: false,
      micOff: false,
      connecting: !hostRemoteStream,
    };
  }, [
    camEnabled,
    facingMode,
    hostRemoteStream,
    localStream,
    meta?.hostAvatarUrl,
    meta?.hostDisplayName,
    micEnabled,
    myAvatarUrl,
    myDisplayName,
    role,
  ]);

  const stageCoHostDisplay = useMemo(() => {
    if (!activeCoHost) return null;
    if (role === 'cohost') {
      return {
        stream: localStream,
        name: myDisplayName,
        avatar: myAvatarUrl,
        isLocal: true,
        mirrored: facingMode === 'user',
        camOff: !camEnabled,
        micOff: !micEnabled,
        connecting: false,
      };
    }
    return {
      stream: coHostRemoteStream,
      name: activeCoHost.displayName,
      avatar: activeCoHost.avatarUrl,
      isLocal: false,
      mirrored: false,
      camOff: false,
      micOff: false,
      connecting: !coHostRemoteStream,
    };
  }, [
    activeCoHost,
    camEnabled,
    coHostRemoteStream,
    facingMode,
    localStream,
    micEnabled,
    myAvatarUrl,
    myDisplayName,
    role,
  ]);

  // Double-tap screen for heart reaction
  const handleStageTap = () => {
    if (stage !== 'live') return;
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      lastTapRef.current = 0;
      handleSendReaction('❤️');
    } else {
      lastTapRef.current = now;
    }
  };

  // Ended Screen
  if (stage === 'ended') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0B12] text-white p-6">
        <div className="w-full max-w-[380px] rounded-3xl border border-white/10 bg-[#15151F] p-6 text-center space-y-5 shadow-2xl">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-brand-glow">
            <Radio size={28} />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-xl font-extrabold">
              {summary ? 'Live Broadcast Ended' : 'Broadcast Unavailable'}
            </h1>
            <p className="text-xs text-white/65">
              {summary
                ? 'Thanks for going live with your followers!'
                : endReason || 'This live stream has ended.'}
            </p>
          </div>

          {summary && (
            <div className="grid grid-cols-2 gap-3 text-left">
              <div className="rounded-2xl border border-white/8 bg-[#0B0B12] p-3">
                <p className="text-[11px] text-white/55">Duration</p>
                <p className="text-lg font-extrabold tabular-nums">
                  {formatLiveDuration(summary.durationSec)}
                </p>
              </div>
              <div className="rounded-2xl border border-white/8 bg-[#0B0B12] p-3">
                <p className="text-[11px] text-white/55">Peak viewers</p>
                <p className="text-lg font-extrabold tabular-nums">{summary.peakViewers}</p>
              </div>
              <div className="rounded-2xl border border-white/8 bg-[#0B0B12] p-3">
                <p className="text-[11px] text-white/55">Reactions</p>
                <p className="text-lg font-extrabold tabular-nums">{summary.totalLikes}</p>
              </div>
              <div className="rounded-2xl border border-white/8 bg-[#0B0B12] p-3">
                <p className="text-[11px] text-white/55">Comments</p>
                <p className="text-lg font-extrabold tabular-nums">{summary.totalComments}</p>
              </div>
              <div className="col-span-2 flex items-center justify-between rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3">
                <div>
                  <p className="text-[11px] font-bold text-amber-200/80">Gifts Received</p>
                  <p className="text-lg font-black text-amber-300 tabular-nums">
                    {formatCompactNumber(summary.totalGiftScore)} pts
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-bold text-white/60">Gems Earned</p>
                  <p className="inline-flex items-center gap-1 text-lg font-black text-white tabular-nums">
                    <Gem size={15} className="text-amber-300" />
                    {formatCompactNumber(summary.totalGems)}
                  </p>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => navigate('/home', { replace: true })}
            className="flex min-h-[48px] w-full items-center justify-center rounded-full bg-brand-gradient px-5 text-sm font-bold text-white shadow-brand-glow cursor-pointer"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-black text-white">
      <div
        onClick={handleStageTap}
        className="relative flex h-[100dvh] w-full max-w-[480px] flex-col overflow-hidden bg-[#0B0B12]"
      >
        {/* Full-Screen Single OR Multi-Layout Live Stage */}
        {(() => {
          const layoutMeta = LIVE_STAGE_LAYOUTS.find((l) => l.id === stageLayout);
          const effectiveLayout: LiveStageLayout =
            stage !== 'live'
              ? stageLayout === 'card-frame'
                ? 'card-frame'
                : 'solo'
              : isSplitScreen
              ? layoutMeta?.needsCoHost
                ? stageLayout
                : 'split-vertical'
              : stageLayout === 'card-frame'
              ? 'card-frame'
              : 'solo';

          const removeBtn =
            (role === 'host' || role === 'cohost') && activeCoHost ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleRemoveCoHost(activeCoHost.userId);
                }}
                className="absolute right-2.5 top-2.5 z-20 inline-flex min-h-[28px] items-center gap-1 rounded-full bg-black/70 px-2.5 text-[10px] font-bold text-rose-300 backdrop-blur-md hover:bg-black/85 cursor-pointer"
              >
                <X size={12} />
                <span>{role === 'host' ? 'Remove' : 'Leave'}</span>
              </button>
            ) : null;

          if (effectiveLayout === 'card-frame') {
            return (
              <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#23113A] via-[#0F101A] to-[#2B0C20] px-5 py-16">
                <div className="relative h-full max-h-[68dvh] w-full max-w-[360px] overflow-hidden rounded-3xl border border-white/15 shadow-[0_24px_80px_rgba(236,72,153,0.22)]">
                  <LiveVideoTile
                    stream={stageHostDisplay.stream}
                    displayName={stageHostDisplay.name}
                    avatarUrl={stageHostDisplay.avatar}
                    isLocal={stageHostDisplay.isLocal}
                    mirrored={stageHostDisplay.mirrored}
                    mutedAudio={mutedPlayback}
                    camOff={stageHostDisplay.camOff}
                    micOff={stageHostDisplay.micOff}
                    filterId={filterId}
                    beauty={beauty}
                    connecting={stageHostDisplay.connecting}
                    roundedClass="rounded-3xl"
                  />
                </div>
              </div>
            );
          }

          if (effectiveLayout === 'dual-rounded' && stageCoHostDisplay) {
            return (
              <div className="absolute inset-0 grid grid-cols-2 items-center gap-2 bg-gradient-to-br from-[#1C1232] via-[#0B0B14] to-[#220E24] px-3 py-20">
                <div className="relative aspect-[3/5] w-full overflow-hidden rounded-3xl border border-white/15 shadow-2xl">
                  <LiveVideoTile
                    stream={stageHostDisplay.stream}
                    displayName={stageHostDisplay.name}
                    avatarUrl={stageHostDisplay.avatar}
                    label={`${stageHostDisplay.name} (Host)`}
                    isLocal={stageHostDisplay.isLocal}
                    mirrored={stageHostDisplay.mirrored}
                    mutedAudio={mutedPlayback}
                    camOff={stageHostDisplay.camOff}
                    micOff={stageHostDisplay.micOff}
                    filterId={filterId}
                    beauty={beauty}
                    connecting={stageHostDisplay.connecting}
                    roundedClass="rounded-3xl"
                  />
                </div>
                <div className="relative aspect-[3/5] w-full overflow-hidden rounded-3xl border border-white/15 shadow-2xl">
                  <LiveVideoTile
                    stream={stageCoHostDisplay.stream}
                    displayName={stageCoHostDisplay.name}
                    avatarUrl={stageCoHostDisplay.avatar}
                    label={stageCoHostDisplay.name}
                    isLocal={stageCoHostDisplay.isLocal}
                    mirrored={stageCoHostDisplay.mirrored}
                    mutedAudio={mutedPlayback}
                    camOff={stageCoHostDisplay.camOff}
                    micOff={stageCoHostDisplay.micOff}
                    filterId="normal"
                    connecting={stageCoHostDisplay.connecting}
                    roundedClass="rounded-3xl"
                  />
                  {removeBtn}
                </div>
              </div>
            );
          }

          if ((effectiveLayout === 'pip-corner' || effectiveLayout === 'pip-host-small') && stageCoHostDisplay) {
            const hostIsMain = effectiveLayout === 'pip-corner';
            const mainTile = hostIsMain ? stageHostDisplay : stageCoHostDisplay;
            const pipTile = hostIsMain ? stageCoHostDisplay : stageHostDisplay;
            return (
              <div className="absolute inset-0">
                <LiveVideoTile
                  stream={mainTile.stream}
                  displayName={mainTile.name}
                  avatarUrl={mainTile.avatar}
                  isLocal={mainTile.isLocal}
                  mirrored={mainTile.mirrored}
                  mutedAudio={mutedPlayback}
                  camOff={mainTile.camOff}
                  micOff={mainTile.micOff}
                  filterId={hostIsMain ? filterId : 'normal'}
                  beauty={hostIsMain ? beauty : null}
                  connecting={mainTile.connecting}
                />
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    if (role === 'host') {
                      setStageLayout(hostIsMain ? 'pip-host-small' : 'pip-corner');
                    }
                  }}
                  className="absolute left-3 top-[102px] z-20 aspect-[3/4] w-[112px] overflow-hidden rounded-2xl border-2 border-white/30 bg-black shadow-2xl cursor-pointer"
                >
                  <LiveVideoTile
                    stream={pipTile.stream}
                    displayName={pipTile.name}
                    avatarUrl={pipTile.avatar}
                    label={pipTile.name}
                    isLocal={pipTile.isLocal}
                    mirrored={pipTile.mirrored}
                    mutedAudio={mutedPlayback}
                    camOff={pipTile.camOff}
                    micOff={pipTile.micOff}
                    filterId={hostIsMain ? 'normal' : filterId}
                    beauty={hostIsMain ? null : beauty}
                    connecting={pipTile.connecting}
                    compact
                    roundedClass="rounded-2xl"
                  />
                  {removeBtn}
                </div>
              </div>
            );
          }

          if (effectiveLayout === 'spotlight' && stageCoHostDisplay) {
            return (
              <div className="absolute inset-0 flex flex-col gap-0.5 bg-black">
                <div className="relative flex-[7]">
                  <LiveVideoTile
                    stream={stageHostDisplay.stream}
                    displayName={stageHostDisplay.name}
                    avatarUrl={stageHostDisplay.avatar}
                    label={`${stageHostDisplay.name} (Host)`}
                    isLocal={stageHostDisplay.isLocal}
                    mirrored={stageHostDisplay.mirrored}
                    mutedAudio={mutedPlayback}
                    camOff={stageHostDisplay.camOff}
                    micOff={stageHostDisplay.micOff}
                    filterId={filterId}
                    beauty={beauty}
                    connecting={stageHostDisplay.connecting}
                  />
                </div>
                <div className="relative flex-[3]">
                  <LiveVideoTile
                    stream={stageCoHostDisplay.stream}
                    displayName={stageCoHostDisplay.name}
                    avatarUrl={stageCoHostDisplay.avatar}
                    label={stageCoHostDisplay.name}
                    isLocal={stageCoHostDisplay.isLocal}
                    mirrored={stageCoHostDisplay.mirrored}
                    mutedAudio={mutedPlayback}
                    camOff={stageCoHostDisplay.camOff}
                    micOff={stageCoHostDisplay.micOff}
                    filterId="normal"
                    connecting={stageCoHostDisplay.connecting}
                    compact
                  />
                  {removeBtn}
                </div>
              </div>
            );
          }

          const gridCls =
            effectiveLayout === 'split-horizontal' && stageCoHostDisplay
              ? 'grid-cols-2 gap-0.5 bg-black'
              : effectiveLayout === 'split-vertical' && stageCoHostDisplay
              ? 'grid-rows-2 gap-0.5 bg-black'
              : 'grid-rows-1';

          return (
            <div className={`absolute inset-0 grid ${gridCls}`}>
              <LiveVideoTile
                stream={stageHostDisplay.stream}
                displayName={stageHostDisplay.name}
                avatarUrl={stageHostDisplay.avatar}
                label={stageCoHostDisplay && stage === 'live' ? `${stageHostDisplay.name} (Host)` : undefined}
                isLocal={stageHostDisplay.isLocal}
                mirrored={stageHostDisplay.mirrored}
                mutedAudio={mutedPlayback}
                camOff={stageHostDisplay.camOff}
                micOff={stageHostDisplay.micOff}
                filterId={filterId}
                beauty={beauty}
                connecting={stageHostDisplay.connecting}
              />

              {stageCoHostDisplay && stage === 'live' && (
                <div className="relative h-full w-full">
                  <LiveVideoTile
                    stream={stageCoHostDisplay.stream}
                    displayName={stageCoHostDisplay.name}
                    avatarUrl={stageCoHostDisplay.avatar}
                    label={stageCoHostDisplay.name}
                    isLocal={stageCoHostDisplay.isLocal}
                    mirrored={stageCoHostDisplay.mirrored}
                    mutedAudio={mutedPlayback}
                    camOff={stageCoHostDisplay.camOff}
                    micOff={stageCoHostDisplay.micOff}
                    filterId="normal"
                    connecting={stageCoHostDisplay.connecting}
                  />
                  {removeBtn}
                </div>
              )}
            </div>
          );
        })()}

        {/* Contrast Top/Bottom Scrims */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-28 bg-gradient-to-b from-black/70 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-72 bg-gradient-to-t from-black/85 via-black/45 to-transparent"
        />

        {/* Floating Reaction Bursts */}
        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
          <AnimatePresence>
            {bursts.map((b) => (
              <motion.span
                key={b.id}
                initial={{ opacity: 0.95, y: 0, scale: 0.6 }}
                animate={{ opacity: 0, y: -320, scale: 1.35 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 2.1, ease: 'easeOut' }}
                style={{ left: `${b.xPct}%`, bottom: '110px' }}
                className="absolute text-3xl drop-shadow-lg"
              >
                {b.emoji}
              </motion.span>
            ))}
          </AnimatePresence>
        </div>

        {/* TOP BAR */}
        <header
          onClick={(e) => e.stopPropagation()}
          className="relative z-30 flex items-center justify-between gap-2 px-3.5 pt-3.5 pb-2 pt-safe"
        >
          {stage === 'setup' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  stopLocalMedia();
                  navigate(-1);
                }}
                aria-label="Close live setup"
                className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md cursor-pointer"
              >
                <ChevronLeft size={22} />
              </button>

              <div className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-xs font-bold backdrop-blur-md">
                <Radio size={13} className="text-[#EC4899]" />
                <span>Live Setup</span>
              </div>

              <div className="w-11" />
            </>
          ) : (
            <>
              <div className="flex min-w-0 items-center gap-2">
                <div className="flex min-w-0 items-center gap-2 rounded-full bg-black/50 py-1 pl-1 pr-3 backdrop-blur-md">
                  <Avatar
                    src={meta?.hostAvatarUrl ?? myAvatarUrl}
                    name={meta?.hostDisplayName ?? myDisplayName}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 truncate text-xs font-bold leading-tight">
                      <span className="truncate max-w-[90px]">
                        {meta?.hostUsername ?? myUsername}
                      </span>
                      {(meta?.hostVerified ?? myVerified) && <VerifiedBadge size={12} />}
                    </p>
                    <p className="flex items-center gap-1.5 text-[10px] font-semibold text-amber-300 tabular-nums">
                      <span>{formatLiveDuration(elapsedSec)}</span>
                      <span className="text-white/40">·</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Gem size={9} />
                        {formatCompactNumber(totalGiftScore)}
                      </span>
                    </p>
                  </div>
                </div>

                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-rose-600 px-1.5 py-1 text-[10px] font-extrabold tracking-wide text-white shadow">
                  <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                  LIVE
                </span>

                <button
                  type="button"
                  onClick={() => setViewersSheetOpen(true)}
                  className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md bg-black/50 px-2 text-[11px] font-bold text-white backdrop-blur-md tabular-nums cursor-pointer"
                >
                  <Eye size={12} />
                  <span>{viewers.length}</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* Top Supporters Podium Cluster */}
                <button
                  type="button"
                  onClick={() => setSupportersSheetOpen(true)}
                  aria-label="Top supporters leaderboard"
                  className="flex h-9 items-center gap-1 rounded-full bg-black/50 px-2 backdrop-blur-md cursor-pointer"
                >
                  {supporters.length > 0 ? (
                    <div className="flex -space-x-2">
                      {supporters.slice(0, 3).map((s, idx) => (
                        <div
                          key={s.userId}
                          className={`rounded-full ring-1 ${
                            idx === 0
                              ? 'ring-amber-300 z-30'
                              : idx === 1
                              ? 'ring-slate-300 z-20'
                              : 'ring-amber-600 z-10'
                          }`}
                        >
                          <Avatar src={s.avatarUrl} name={s.displayName} size="xs" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Trophy size={15} className="text-amber-300" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setMutedPlayback((m) => !m)}
                  aria-label={mutedPlayback ? 'Unmute audio and sound effects' : 'Mute audio and sound effects'}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md cursor-pointer"
                >
                  {mutedPlayback ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (role === 'host') {
                      setConfirmEndOpen(true);
                    } else {
                      closeAllPeerConnections();
                      stopLocalMedia();
                      navigate('/home', { replace: true });
                    }
                  }}
                  aria-label={role === 'host' ? 'End live stream' : 'Leave live stream'}
                  className={`flex h-9 items-center justify-center rounded-full text-xs font-bold backdrop-blur-md cursor-pointer ${
                    role === 'host'
                      ? 'bg-rose-600 px-3 text-white hover:bg-rose-500'
                      : 'w-9 bg-black/50 text-white'
                  }`}
                >
                  {role === 'host' ? 'End' : <X size={18} />}
                </button>
              </div>
            </>
          )}
        </header>

        {/* TikTok Gift Combo Banners + Full-Screen Luxury/Legend Takeover */}
        {stage === 'live' && (
          <LiveGiftOverlay
            banners={giftBanners}
            takeover={giftTakeover}
            goalCelebrationTitle={goalCelebrationTitle}
          />
        )}

        {/* LIVE GOAL BAR (Top Floating Progress Tracker) */}
        {stage === 'live' && goal && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (role === 'host') setGoalSheetOpen(true);
            }}
            className="relative z-30 mx-3.5 mt-0.5 flex items-center gap-2 rounded-full border border-white/15 bg-black/55 px-2.5 py-1 backdrop-blur-md text-left cursor-pointer"
          >
            <Target size={12} className="shrink-0 text-[#EC4899]" />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
                <span className="truncate text-white">{goal.title}</span>
                <span className="shrink-0 text-amber-300 tabular-nums">
                  {formatCompactNumber(goal.current)}/{formatCompactNumber(goal.target)}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <motion.div
                  animate={{
                    width: `${Math.min(100, Math.round((goal.current / Math.max(1, goal.target)) * 100))}%`,
                  }}
                  transition={{ type: 'spring', stiffness: 240, damping: 24 }}
                  className="h-full rounded-full bg-gradient-to-r from-[#EC4899] via-[#F59E0B] to-[#FDE047]"
                />
              </div>
            </div>
          </button>
        )}

        {/* SPLIT-SCREEN PK BATTLE BAR */}
        {stage === 'live' && pkBattle && (
          <div className="relative z-30 mt-2">
            <LiveBattleBar
              battle={pkBattle}
              isHost={role === 'host'}
              onTapBoost={handleBattleBoost}
              onRematch={activeCoHost ? () => handleStartBattle(pkBattle.durationSec) : undefined}
              onClose={() => {
                setPkBattle(null);
                pkBattleRef.current = null;
                void roomChannelRef.current?.send({
                  type: 'broadcast',
                  event: 'battle-update',
                  payload: { battle: null },
                });
              }}
            />
          </div>
        )}

        {/* Right Side Rail Controls (Setup & Host/Co-Host) */}
        {(stage === 'setup' || role === 'host' || role === 'cohost') && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-3 top-24 z-30 flex flex-col items-center gap-2.5"
          >
            <button
              type="button"
              onClick={handleFlipCamera}
              aria-label="Flip camera"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md cursor-pointer"
            >
              <RotateCcw size={18} />
            </button>
            <button
              type="button"
              onClick={handleToggleMic}
              aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
              className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                micEnabled ? 'bg-black/50 text-white' : 'bg-rose-600 text-white'
              }`}
            >
              {micEnabled ? <Mic size={18} /> : <MicOff size={18} />}
            </button>
            <button
              type="button"
              onClick={handleToggleCam}
              aria-label={camEnabled ? 'Turn camera off' : 'Turn camera on'}
              className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                camEnabled ? 'bg-black/50 text-white' : 'bg-rose-600 text-white'
              }`}
            >
              {camEnabled ? <Video size={18} /> : <VideoOff size={18} />}
            </button>
            {role === 'host' && (
              <>
                <button
                  type="button"
                  onClick={() => setShowFilters((s) => !s)}
                  aria-label="Open beauty looks and filters"
                  className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                    showFilters || filterId !== 'normal' || isLiveBeautyActive(beauty)
                      ? 'bg-[#EC4899] text-white shadow-[0_0_16px_rgba(236,72,153,0.45)]'
                      : 'bg-black/50 text-white'
                  }`}
                >
                  <Sparkles size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutSheetOpen(true)}
                  aria-label="Choose stage layout"
                  className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                    layoutSheetOpen || stageLayout !== 'solo'
                      ? 'bg-[#7C3AED] text-white'
                      : 'bg-black/50 text-white'
                  }`}
                >
                  <LayoutGrid size={18} />
                </button>
              </>
            )}
            {stage === 'live' && role === 'host' && (
              <>
                <button
                  type="button"
                  onClick={() => setGoalSheetOpen(true)}
                  aria-label="Set live gift goal"
                  className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                    goal ? 'bg-amber-500/85 text-[#111118]' : 'bg-black/50 text-white'
                  }`}
                >
                  <Target size={17} />
                </button>
                <button
                  type="button"
                  onClick={() => setPollSheetOpen(true)}
                  aria-label="Launch live poll"
                  className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                    activePoll ? 'bg-[#7C3AED] text-white' : 'bg-black/50 text-white'
                  }`}
                >
                  <BarChart3 size={17} />
                </button>
                {activeCoHost && (
                  <button
                    type="button"
                    onClick={() => setBattleSheetOpen(true)}
                    aria-label="Start PK battle"
                    className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                      pkBattle?.active
                        ? 'bg-gradient-to-tr from-rose-500 to-amber-500 text-white animate-pulse'
                        : 'bg-black/50 text-amber-300'
                    }`}
                  >
                    <Swords size={17} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleToggleRecording}
                  aria-label={isRecording ? 'Stop recording' : 'Record live broadcast'}
                  className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                    isRecording ? 'bg-rose-600 text-white animate-pulse' : 'bg-black/50 text-white'
                  }`}
                >
                  {isRecording ? <Square size={14} className="fill-white" /> : <Circle size={16} />}
                </button>
                <button
                  type="button"
                  onClick={() => setRequestsSheetOpen(true)}
                  aria-label="Co-host requests"
                  className="relative flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md cursor-pointer"
                >
                  <UserPlus size={17} />
                  {coHostRequests.length > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#EC4899] px-1 text-[10px] font-extrabold text-white tabular-nums">
                      {coHostRequests.length}
                    </span>
                  )}
                </button>
              </>
            )}
            {stage === 'live' && (
              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                aria-label="Share live link"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md cursor-pointer"
              >
                {copiedLink ? <Check size={17} className="text-emerald-400" /> : <Share2 size={16} />}
              </button>
            )}
          </div>
        )}

        {/* PRE-LIVE SETUP BOTTOM CONTROLS */}
        {stage === 'setup' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative z-30 mt-auto px-4 pb-6 pb-safe space-y-3.5"
          >
            {mediaError && (
              <div className="rounded-2xl border border-rose-500/40 bg-rose-500/20 px-4 py-2.5 text-xs font-semibold text-rose-100">
                {mediaError}
              </div>
            )}

            {/* Beauty & Filter controls open in LiveBeautySheet */}

            <input
              type="text"
              maxLength={80}
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="Add a live title..."
              className="w-full min-h-[46px] rounded-2xl border border-white/15 bg-black/50 px-4 text-sm font-medium text-white placeholder:text-white/55 backdrop-blur-md focus:border-[#EC4899] focus:outline-none"
            />

            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-black/50 p-1 backdrop-blur-md">
              <button
                type="button"
                onClick={() => setAudience('everyone')}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  audience === 'everyone' ? 'bg-white text-[#111118]' : 'text-white/75'
                }`}
              >
                <Users size={14} />
                <span>Everyone</span>
              </button>
              <button
                type="button"
                onClick={() => setAudience('close_friends')}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  audience === 'close_friends' ? 'bg-emerald-500 text-white' : 'text-white/75'
                }`}
              >
                <Star size={14} className={audience === 'close_friends' ? 'fill-white' : ''} />
                <span>Close Friends</span>
              </button>
            </div>

            <button
              type="button"
              disabled={isStarting || Boolean(mediaError)}
              onClick={() => void handleStartLive()}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-brand-gradient px-6 text-sm font-extrabold text-white shadow-brand-glow disabled:opacity-50 cursor-pointer"
            >
              <Radio size={18} />
              <span>{isStarting ? 'Starting Live...' : 'Go Live'}</span>
            </button>
          </div>
        )}

        {/* LIVE VIEW: COMMENTS, PIN, FILTERS, REACTIONS & INPUT */}
        {stage === 'live' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative z-30 mt-auto px-3.5 pb-4 pb-safe space-y-2.5"
          >
            {/* Broadcast Title */}
            {meta?.title && (
              <p className="text-xs font-bold text-white/90 drop-shadow truncate pr-14">
                {meta.title}
              </p>
            )}

            {/* Live Beauty Studio opens in LiveBeautySheet */}

            {/* Pinned Comment */}
            {pinnedMessage && (
              <button
                type="button"
                onClick={() => role === 'host' && handleTogglePinComment(pinnedMessage)}
                className="flex w-full items-center gap-2 rounded-2xl border border-[#EC4899]/50 bg-black/70 px-3 py-2 text-left backdrop-blur-md cursor-pointer"
              >
                <Pin size={13} className="shrink-0 text-[#EC4899]" />
                <div className="min-w-0 flex-1 text-xs">
                  <span className="font-bold text-white">{pinnedMessage.username}</span>{' '}
                  <span className="text-white/90">{pinnedMessage.text}</span>
                </div>
                {role === 'host' && <X size={13} className="shrink-0 text-white/60" />}
              </button>
            )}

            {/* Floating Interactive Live Poll */}
            {activePoll && (
              <div className="rounded-2xl border border-white/15 bg-black/70 p-3 backdrop-blur-md space-y-2 mr-12">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-white leading-tight">
                    📊 {activePoll.question}
                  </p>
                  {role === 'host' && (
                    <button
                      type="button"
                      onClick={handleClosePoll}
                      aria-label="Close poll"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/75 cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
                <div className="space-y-1.5">
                  {(() => {
                    const totalVotes = activePoll.options.reduce((sum, o) => sum + o.votes, 0);
                    return activePoll.options.map((opt) => {
                      const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
                      const picked = myPollVoteId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={Boolean(myPollVoteId)}
                          onClick={() => handleVotePoll(opt.id)}
                          className={`relative flex min-h-[34px] w-full items-center justify-between overflow-hidden rounded-xl border px-3 text-left text-[11px] font-bold cursor-pointer ${
                            picked ? 'border-[#EC4899]' : 'border-white/12 bg-white/5'
                          }`}
                        >
                          {myPollVoteId && (
                            <motion.span
                              initial={{ width: 0 }}
                              animate={{ width: `${pct}%` }}
                              className={`absolute inset-y-0 left-0 ${
                                picked ? 'bg-[#EC4899]/40' : 'bg-white/15'
                              }`}
                            />
                          )}
                          <span className="relative z-10 truncate pr-2">{opt.label}</span>
                          {myPollVoteId && (
                            <span className="relative z-10 shrink-0 tabular-nums text-white/90">
                              {pct}%
                            </span>
                          )}
                        </button>
                      );
                    });
                  })()}
                </div>
              </div>
            )}

            {/* Scrolling Live Comments Stream */}
            <div
              ref={chatScrollRef}
              className="no-scrollbar max-h-40 overflow-y-auto space-y-2 pr-14"
            >
              {messages.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleTogglePinComment(m)}
                  className={`flex w-full items-start gap-2 text-left ${
                    role === 'host' && m.kind === 'comment' ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <Avatar src={m.avatarUrl} name={m.displayName} size="xs" />
                  <div
                    className={`min-w-0 text-xs leading-snug drop-shadow ${
                      m.kind === 'gift'
                        ? 'rounded-xl border border-amber-300/35 bg-amber-500/20 px-2.5 py-1 backdrop-blur-sm'
                        : ''
                    }`}
                  >
                    <span className={`font-bold ${m.kind === 'gift' ? 'text-amber-200' : 'text-white'}`}>
                      {m.username}
                    </span>{' '}
                    <span
                      className={
                        m.kind === 'gift'
                          ? 'font-semibold text-white'
                          : m.kind === 'join' || m.kind === 'cohost_event'
                          ? 'text-white/70 italic'
                          : 'text-white/95'
                      }
                    >
                      {m.giftEmoji ? `${m.giftEmoji} ` : ''}
                      {m.text}
                    </span>
                  </div>
                </button>
              ))}
            </div>

            {/* Quick Reaction Chips */}
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {LIVE_REACTION_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => handleSendReaction(em)}
                  aria-label={`Send ${em} reaction`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/50 text-base backdrop-blur-md transition-transform active:scale-125 cursor-pointer"
                >
                  {em}
                </button>
              ))}

              {role === 'viewer' && !activeCoHost && (
                <button
                  type="button"
                  disabled={requestedCoHost}
                  onClick={handleRequestCoHost}
                  className="ml-auto inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-white/18 px-3 text-[11px] font-bold text-white backdrop-blur-md hover:bg-white/28 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <UserPlus size={13} />
                  <span>{requestedCoHost ? 'Requested' : 'Join live'}</span>
                </button>
              )}
            </div>

            {/* TikTok Tap-to-Combo Floating Button */}
            <AnimatePresence>
              {comboState && (
                <motion.button
                  key="combo-btn"
                  type="button"
                  initial={{ scale: 0.4, opacity: 0, y: 12 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  exit={{ scale: 0.4, opacity: 0 }}
                  whileTap={{ scale: 0.88 }}
                  onClick={() => {
                    const gift = getLiveGiftById(comboState.giftId);
                    void handleSendGift(
                      gift,
                      {
                        userId: comboState.recipientId,
                        name: comboState.recipientName,
                        role: comboState.recipientRole,
                      },
                      true
                    );
                  }}
                  className="absolute right-3.5 bottom-[74px] z-40 flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 border-amber-300 bg-gradient-to-tr from-[#EC4899] via-[#F59E0B] to-[#FDE047] text-white shadow-[0_0_24px_rgba(245,158,11,0.65)] cursor-pointer"
                >
                  <span className="text-xl leading-none">
                    {getLiveGiftById(comboState.giftId).emoji}
                  </span>
                  <span className="text-[10px] font-black tracking-tight text-[#111118]">
                    x{comboState.count} TAP
                  </span>
                </motion.button>
              )}
            </AnimatePresence>

            {/* Comment Composer + Gift Trigger */}
            <form onSubmit={handleSendComment} className="flex items-center gap-2">
              <input
                type="text"
                maxLength={200}
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="Say something..."
                className="min-h-[44px] flex-1 rounded-full border border-white/20 bg-black/50 px-4 text-sm text-white placeholder:text-white/55 backdrop-blur-md focus:border-[#EC4899] focus:outline-none"
              />
              {!commentInput.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    if (!giftRecipientId && meta?.hostId) {
                      setGiftRecipientId(meta.hostId);
                    }
                    setGiftDrawerOpen(true);
                  }}
                  aria-label="Send a gift"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#EC4899] via-[#F43F5E] to-[#F59E0B] text-white shadow-[0_0_16px_rgba(236,72,153,0.45)] active:scale-95 transition-transform cursor-pointer"
                >
                  <Gift size={19} />
                </button>
              )}
              {commentInput.trim() ? (
                <button
                  type="submit"
                  aria-label="Send comment"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-white shadow cursor-pointer"
                >
                  <Send size={17} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSendReaction('❤️')}
                  aria-label="Send heart"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/50 text-[#EC4899] backdrop-blur-md active:scale-125 transition-transform cursor-pointer"
                >
                  <Heart size={20} className="fill-[#EC4899]" />
                </button>
              )}
            </form>
          </div>
        )}

        {/* Viewers List Sheet */}
        {viewersSheetOpen && (
          <div
            onClick={() => setViewersSheetOpen(false)}
            className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[480px] max-h-[60dvh] rounded-t-3xl border-t border-white/12 bg-[#15151F] p-5 space-y-3 overflow-y-auto pb-safe"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold tabular-nums">
                  Watching live ({viewers.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setViewersSheetOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
              {viewers.length === 0 ? (
                <p className="py-6 text-center text-xs text-white/60">
                  No viewers yet — share your live link to invite friends!
                </p>
              ) : (
                <div className="space-y-2">
                  {viewers.map((v) => (
                    <div key={v.userId} className="flex items-center justify-between gap-3 py-1">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar src={v.avatarUrl} name={v.displayName} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold">{v.displayName}</p>
                          <p className="truncate text-[11px] text-white/55">@{v.username}</p>
                        </div>
                      </div>
                      {v.role === 'cohost' && (
                        <span className="text-[11px] font-bold text-[#EC4899]">Co-host</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-white/8 text-xs font-bold text-white cursor-pointer"
              >
                {copiedLink ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                <span>{copiedLink ? 'Copied live link' : 'Copy live link'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Co-Host Requests Sheet (Host only) */}
        {requestsSheetOpen && role === 'host' && (
          <div
            onClick={() => setRequestsSheetOpen(false)}
            className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[480px] max-h-[60dvh] rounded-t-3xl border-t border-white/12 bg-[#15151F] p-5 space-y-3 overflow-y-auto pb-safe"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold">
                  Co-Host Requests ({coHostRequests.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setRequestsSheetOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
              {coHostRequests.length === 0 ? (
                <p className="py-6 text-center text-xs text-white/60">
                  When viewers tap &ldquo;Join live&rdquo;, their requests show up here.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {coHostRequests.map((req) => (
                    <div key={req.userId} className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar src={req.avatarUrl} name={req.displayName} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold">{req.displayName}</p>
                          <p className="truncate text-[11px] text-white/55">@{req.username}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setCoHostRequests((prev) => prev.filter((r) => r.userId !== req.userId))
                          }
                          className="min-h-[34px] rounded-full border border-white/15 px-3 text-[11px] font-bold text-white/75 cursor-pointer"
                        >
                          Decline
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAcceptCoHost(req)}
                          className="min-h-[34px] rounded-full bg-brand-gradient px-3 text-[11px] font-bold text-white cursor-pointer"
                        >
                          Accept
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Confirm End Broadcast Modal */}
        {confirmEndOpen && (
          <div
            onClick={() => setConfirmEndOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-5"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[330px] rounded-3xl border border-white/12 bg-[#15151F] p-5 text-center space-y-4"
            >
              <h3 className="font-display text-base font-bold">End your live broadcast?</h3>
              <p className="text-xs text-white/65">
                All viewers will see that the broadcast has ended.
              </p>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmEndOpen(false)}
                  className="min-h-[44px] flex-1 rounded-full border border-white/15 text-xs font-bold text-white cursor-pointer"
                >
                  Keep Going
                </button>
                <button
                  type="button"
                  onClick={() => void handleEndLive()}
                  className="min-h-[44px] flex-1 rounded-full bg-rose-600 text-xs font-bold text-white cursor-pointer"
                >
                  End Live
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TikTok-Style Gift Drawer */}
        <LiveGiftDrawer
          open={giftDrawerOpen}
          onClose={() => setGiftDrawerOpen(false)}
          gemBalance={wallet?.gems ?? null}
          gemsLoading={walletLoading}
          recipients={[
            ...(meta
              ? [
                  {
                    userId: meta.hostId,
                    name: meta.hostUsername || meta.hostDisplayName,
                    role: 'host' as const,
                  },
                ]
              : [
                  {
                    userId: myId,
                    name: myUsername,
                    role: 'host' as const,
                  },
                ]),
            ...(activeCoHost
              ? [
                  {
                    userId: activeCoHost.userId,
                    name: activeCoHost.username || activeCoHost.displayName,
                    role: 'cohost' as const,
                  },
                ]
              : []),
          ]}
          selectedRecipientId={giftRecipientId || meta?.hostId || myId}
          onSelectRecipient={setGiftRecipientId}
          onSendGift={(gift, recipient, qty) => void handleSendGift(gift, recipient, false, qty)}
          onEarnGems={() => {
            setGiftDrawerOpen(false);
            navigate('/challenges');
          }}
          sendingGiftId={sendingGiftId}
          giftVaultOffline={giftVaultOffline}
        />

        {/* Top Supporters Leaderboard Sheet */}
        <LiveSupportersSheet
          open={supportersSheetOpen}
          onClose={() => setSupportersSheetOpen(false)}
          supporters={supporters}
          totalGiftScore={totalGiftScore}
        />

        {/* Host Set Goal Sheet */}
        <LiveGoalSheet
          open={goalSheetOpen}
          onClose={() => setGoalSheetOpen(false)}
          initialTitle={goal?.title}
          initialTarget={goal?.target}
          onSaveGoal={handleSaveGoal}
          onClearGoal={goal ? handleClearGoal : undefined}
        />

        {/* Host Launch Poll Sheet */}
        <LivePollSheet
          open={pollSheetOpen}
          onClose={() => setPollSheetOpen(false)}
          onLaunchPoll={handleLaunchPoll}
        />

        {/* Host Launch PK Battle Sheet */}
        {activeCoHost && (
          <LiveBattleLaunchSheet
            open={battleSheetOpen}
            onClose={() => setBattleSheetOpen(false)}
            coHostName={activeCoHost.displayName || activeCoHost.username}
            onStartBattle={handleStartBattle}
          />
        )}

        {/* Pro Beauty Looks, Retouch Sliders, Ring Light & Color Filters Sheet */}
        <LiveBeautySheet
          open={role === 'host' && showFilters}
          onClose={() => setShowFilters(false)}
          beauty={beauty}
          filterId={filterId}
          onChangeBeauty={setBeauty}
          onChangeFilter={setFilterId}
        />

        {/* Stage Layout Switcher Sheet */}
        <LiveLayoutSheet
          open={role === 'host' && layoutSheetOpen}
          onClose={() => setLayoutSheetOpen(false)}
          layout={stageLayout}
          hasCoHost={Boolean(activeCoHost)}
          onSelectLayout={(nextLayout) => {
            setStageLayout(nextLayout);
            showToast(
              `Layout switched to ${LIVE_STAGE_LAYOUTS.find((l) => l.id === nextLayout)?.label || nextLayout}`,
              'success'
            );
          }}
        />
      </div>
    </div>
  );
}
