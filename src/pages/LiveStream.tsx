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
  HelpCircle,
  LayoutGrid,
  Megaphone,
  MessageSquarePlus,
  Mic,
  MicOff,
  Pin,
  Plus,
  Radio,
  RotateCcw,
  Send,
  Share2,
  Sparkles,
  Square,
  Star,
  Swords,
  Target,
  Timer,
  Trophy,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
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
import { LiveShareSheet } from '../components/live/LiveShareSheet';
import {
  LiveAskQuestionSheet,
  LiveBattleLaunchSheet,
  LiveGoalSheet,
  LiveGuestsSheet,
  LivePollSheet,
  LiveSupportersSheet,
  LiveToolsSheet,
} from '../components/live/LiveSheets';
import {
  LiveEmptyGuestSlot,
  LiveHdFilterDefs,
  LiveVideoTile,
} from '../components/live/LiveVideoStage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../hooks/useAuth';
import { notifyInboxRefresh } from '../hooks/useConversations';
import { followUserRpc } from '../hooks/useFollow';
import { useToast } from '../hooks/useToast';
import { notifyWalletRefresh, useWallet } from '../hooks/useWallet';
import { buildAppShareUrl } from '../lib/cache';
import {
  acquireStreamWithFallback,
  getRealtimeVideoConstraints,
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
  LIVE_REACTION_EMOJIS,
  LIVE_STAGE_LAYOUTS,
  MAX_LIVE_GUESTS,
  type LiveAudience,
  type LiveBroadcastMeta,
  type LiveChatMessage,
  type LiveCoHostRequest,
  type LiveGiftEvent,
  type LiveGiftSupporter,
  type LiveGoal,
  type LiveGuestParticipant,
  type LiveHypeCountdown,
  type LivePKBattle,
  type LivePoll,
  type LiveQuestionItem,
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
import { acquireLiveLobbyBus, type LiveLobbyBusHandle } from '../lib/liveLobbyBus';
import {
  startLiveCompositeRecording,
  type LiveCompositeRecorderHandle,
} from '../lib/liveRecorder';
import {
  playBattleStartSound,
  playBattleVictorySound,
  playGoalReachedSound,
  playLiveGiftSound,
  playLiveSoundFx,
  type LiveSoundFxId,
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
  const [searchParams] = useSearchParams();
  const inviteConvoId = searchParams.get('inviteConvo')?.trim() || '';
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
  const [guestRemoteStreams, setGuestRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [peerMediaStates, setPeerMediaStates] = useState<
    Record<string, { micOff: boolean; camOff: boolean }>
  >({});
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [mutedPlayback, setMutedPlayback] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  // Full-Screen Live Composite Recording State
  const [isRecording, setIsRecording] = useState(false);
  const compositeRecorderRef = useRef<LiveCompositeRecorderHandle | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);

  // Live Interactive State
  const [elapsedSec, setElapsedSec] = useState(0);
  const [viewers, setViewers] = useState<LiveViewerInfo[]>([]);
  const [peakViewers, setPeakViewers] = useState(0);
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [pinnedMessage, setPinnedMessage] = useState<LiveChatMessage | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [likesCount, setLikesCount] = useState(0);
  const [likeMilestoneBanner, setLikeMilestoneBanner] = useState<string | null>(null);
  const [bursts, setBursts] = useState<LiveReactionBurst[]>([]);
  const [coHostRequests, setCoHostRequests] = useState<LiveCoHostRequest[]>([]);
  const [requestedCoHost, setRequestedCoHost] = useState(false);
  const [activeGuests, setActiveGuests] = useState<LiveGuestParticipant[]>([]);

  // Direct '+' Follow state for Host & Guest Boxes
  const [followedIds, setFollowedIds] = useState<Set<string>>(() => new Set());
  const [followBusyIds, setFollowBusyIds] = useState<Set<string>>(() => new Set());

  // TikTok-Level Gifts, Goal, Supporters, PK Battle, Poll & Special Live Tools State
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
  const [liveQuestions, setLiveQuestions] = useState<LiveQuestionItem[]>([]);
  const [pinnedQuestion, setPinnedQuestion] = useState<LiveQuestionItem | null>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [hypeCountdown, setHypeCountdown] = useState<LiveHypeCountdown | null>(null);
  const [hypeSecondsLeft, setHypeSecondsLeft] = useState(0);

  // Sheets & Modals
  const [viewersSheetOpen, setViewersSheetOpen] = useState(false);
  const [requestsSheetOpen, setRequestsSheetOpen] = useState(false);
  const [giftDrawerOpen, setGiftDrawerOpen] = useState(false);
  const [supportersSheetOpen, setSupportersSheetOpen] = useState(false);
  const [goalSheetOpen, setGoalSheetOpen] = useState(false);
  const [pollSheetOpen, setPollSheetOpen] = useState(false);
  const [battleSheetOpen, setBattleSheetOpen] = useState(false);
  const [toolsSheetOpen, setToolsSheetOpen] = useState(false);
  const [askQuestionOpen, setAskQuestionOpen] = useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Primary guest alias for PK Battle compatibility
  const activeCoHost = activeGuests[0] ?? null;
  const coHostRemoteStream = activeCoHost ? guestRemoteStreams[activeCoHost.userId] ?? null : null;

  // Refs for stable event & composite recorder callbacks
  const stageRef = useRef(stage);
  const roleRef = useRef(role);
  const localStreamRef = useRef<MediaStream | null>(null);
  const guestRemoteStreamsRef = useRef<Record<string, MediaStream>>({});
  const hostRemoteStreamRef = useRef<MediaStream | null>(null);
  const metaRef = useRef<LiveBroadcastMeta | null>(null);
  const activeGuestsRef = useRef<LiveGuestParticipant[]>(activeGuests);
  const activeCoHostRef = useRef<LiveGuestParticipant | null>(activeCoHost);
  const viewersRef = useRef<LiveViewerInfo[]>([]);
  const filterIdRef = useRef(filterId);
  const beautyRef = useRef(beauty);
  const stageLayoutRef = useRef(stageLayout);
  const startedAtRef = useRef<number>(Date.now());
  const elapsedSecRef = useRef(0);
  const peakViewersRef = useRef(0);
  const likesCountRef = useRef(0);
  const messagesCountRef = useRef(0);
  const messagesRef = useRef<LiveChatMessage[]>(messages);
  const pinnedMessageRef = useRef<LiveChatMessage | null>(pinnedMessage);
  const pinnedQuestionRef = useRef<LiveQuestionItem | null>(pinnedQuestion);
  const announcementRef = useRef<string | null>(announcement);
  const hypeCountdownRef = useRef<LiveHypeCountdown | null>(hypeCountdown);
  const giftBannersRef = useRef<ActiveGiftBanner[]>(giftBanners);
  const giftTakeoverRef = useRef<ActiveGiftTakeover | null>(giftTakeover);
  const burstsRef = useRef<LiveReactionBurst[]>(bursts);
  const totalGiftScoreRef = useRef(0);
  const totalGemsRef = useRef(0);
  const goalRef = useRef<LiveGoal | null>(null);
  const pkBattleRef = useRef<LivePKBattle | null>(null);
  const activePollRef = useRef<LivePoll | null>(null);
  const mutedPlaybackRef = useRef(mutedPlayback);
  const micEnabledRef = useRef(micEnabled);
  const camEnabledRef = useRef(camEnabled);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const seenGiftIdsRef = useRef<Set<string>>(new Set());
  const shownMilestonesRef = useRef<Set<number>>(new Set());
  const milestoneTimerRef = useRef<number | null>(null);
  const takeoverTimerRef = useRef<number | null>(null);
  const comboTimerRef = useRef<number | null>(null);
  const transientTimersRef = useRef<Set<number>>(new Set());
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const lastTapRef = useRef(0);

  const rtcConfigRef = useRef<RTCConfiguration>(TOURNAMENT_RTC_CONFIG);
  const roomChannelRef = useRef<RealtimeChannel | null>(null);
  const lobbyChannelRef = useRef<LiveLobbyBusHandle | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const peerStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const viewerReadyRetryRef = useRef<number | null>(null);
  const hostLeaveTimerRef = useRef<number | null>(null);
  const liveAnnouncedRef = useRef(false);
  const autoInvitedConvoRef = useRef(false);

  stageRef.current = stage;
  roleRef.current = role;
  localStreamRef.current = localStream;
  guestRemoteStreamsRef.current = guestRemoteStreams;
  hostRemoteStreamRef.current = hostRemoteStream;
  metaRef.current = meta;
  activeGuestsRef.current = activeGuests;
  activeCoHostRef.current = activeCoHost;
  viewersRef.current = viewers;
  filterIdRef.current = filterId;
  beautyRef.current = beauty;
  stageLayoutRef.current = stageLayout;
  elapsedSecRef.current = elapsedSec;
  peakViewersRef.current = peakViewers;
  likesCountRef.current = likesCount;
  messagesCountRef.current = messages.length;
  messagesRef.current = messages;
  pinnedMessageRef.current = pinnedMessage;
  pinnedQuestionRef.current = pinnedQuestion;
  announcementRef.current = announcement;
  hypeCountdownRef.current = hypeCountdown;
  giftBannersRef.current = giftBanners;
  giftTakeoverRef.current = giftTakeover;
  burstsRef.current = bursts;
  totalGiftScoreRef.current = totalGiftScore;
  totalGemsRef.current = totalGems;
  goalRef.current = goal;
  pkBattleRef.current = pkBattle;
  activePollRef.current = activePoll;
  mutedPlaybackRef.current = mutedPlayback;
  micEnabledRef.current = micEnabled;
  camEnabledRef.current = camEnabled;

  // Helpers
  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      transientTimersRef.current.delete(id);
      fn();
    }, ms);
    transientTimersRef.current.add(id);
    return id;
  }, []);

  const pushMessage = useCallback((msg: LiveChatMessage) => {
    if (seenMsgIdsRef.current.has(msg.id)) return;
    seenMsgIdsRef.current.add(msg.id);
    setMessages((prev) => [...prev.slice(-120), msg]);
  }, []);

  const spawnBurst = useCallback((emoji: string) => {
    const id = `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const xPct = 12 + Math.random() * 76;
    setBursts((prev) => [...prev.slice(-18), { id, emoji, xPct, createdAtMs: Date.now() }]);
    scheduleTimer(() => {
      setBursts((prev) => prev.filter((b) => b.id !== id));
    }, 2300);
  }, [scheduleTimer]);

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
          scheduleTimer(() => setGoalCelebrationTitle(null), 4200);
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
      scheduleTimer(() => {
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
    [myId, pushMessage, scheduleTimer, spawnBurst]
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
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // ignore
      }
      pcsRef.current.delete(peerId);
    }
    peerStreamsRef.current.delete(peerId);
    pendingIceRef.current.delete(peerId);
  }, []);

  const closeAllPeerConnections = useCallback(() => {
    if (viewerReadyRetryRef.current !== null) {
      window.clearInterval(viewerReadyRetryRef.current);
      viewerReadyRetryRef.current = null;
    }
    if (hostLeaveTimerRef.current !== null) {
      window.clearTimeout(hostLeaveTimerRef.current);
      hostLeaveTimerRef.current = null;
    }
    for (const [peerId, pc] of pcsRef.current.entries()) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // ignore
      }
      pcsRef.current.delete(peerId);
    }
    peerStreamsRef.current.clear();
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
        const { stream, fellBackToAudioOnly } = await acquireStreamWithFallback({
          wantVideo: true,
          wantAudio: true,
          facingMode: mode,
          videoConstraints: getRealtimeVideoConstraints(mode, {
            idealWidth: 960,
            idealHeight: 720,
            idealFps: 24,
          }),
          allowAudioOnlyFallback: true,
        });
        if (!fellBackToAudioOnly) {
          void normalizeCameraHardwareZoom(stream.getVideoTracks()[0]);
          setCamEnabled(true);
        } else {
          setCamEnabled(false);
          setMediaError('Camera unavailable — broadcasting audio only.');
        }
        setLocalStream(stream);
        localStreamRef.current = stream;
        setMicEnabled(true);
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

  const broadcastMediaState = useCallback(
    (nextMicEnabled: boolean, nextCamEnabled: boolean) => {
      if (!myId || (roleRef.current !== 'host' && roleRef.current !== 'cohost')) return;
      void roomChannelRef.current?.send({
        type: 'broadcast',
        event: 'media-state',
        payload: {
          userId: myId,
          micOff: !nextMicEnabled,
          camOff: !nextCamEnabled,
        },
      });
    },
    [myId]
  );

  // Toggle Mic / Cam / Flip
  const handleToggleMic = () => {
    const next = !micEnabled;
    setMicEnabled(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    broadcastMediaState(next, camEnabledRef.current);
  };

  const handleToggleCam = () => {
    const next = !camEnabled;
    setCamEnabled(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    broadcastMediaState(micEnabledRef.current, next);
  };

  const handleFlipCamera = async () => {
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const { stream: nextStream } = await acquireStreamWithFallback({
        wantVideo: true,
        wantAudio: false,
        facingMode: nextMode,
        videoConstraints: getRealtimeVideoConstraints(nextMode, {
          idealWidth: 960,
          idealHeight: 720,
          idealFps: 24,
        }),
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

  // Full-Screen Live Composite Recording (captures stage tiles, filters, HUD overlays, gifts, comments & mixed audio)
  const stopRecording = useCallback(() => {
    const rec = compositeRecorderRef.current;
    if (!rec) return;
    rec.stop();
    compositeRecorderRef.current = null;
    setIsRecording(false);
  }, []);

  const handleToggleRecording = () => {
    if (isRecording) {
      stopRecording();
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      showToast('Recording is not supported in this browser.', 'error');
      return;
    }
    try {
      const handle = startLiveCompositeRecording(
        () => ({
          stageElement: stageContainerRef.current,
          hostUsername: metaRef.current?.hostUsername || myUsername,
          hostDisplayName: metaRef.current?.hostDisplayName || myDisplayName,
          title: metaRef.current?.title || titleInput.trim() || undefined,
          elapsedSec: elapsedSecRef.current,
          viewerCount: viewersRef.current.length,
          likesCount: likesCountRef.current,
          totalGiftScore: totalGiftScoreRef.current,
          filterId: filterIdRef.current,
          beauty: beautyRef.current,
          goal: goalRef.current,
          pkBattle: pkBattleRef.current,
          activePoll: activePollRef.current,
          pinnedMessage: pinnedMessageRef.current,
          pinnedQuestion: pinnedQuestionRef.current,
          announcement: announcementRef.current,
          hypeCountdown: hypeCountdownRef.current,
          messages: messagesRef.current,
          giftBanners: giftBannersRef.current,
          giftTakeover: giftTakeoverRef.current,
          bursts: burstsRef.current,
          localStream: localStreamRef.current,
          remoteStreams: [
            ...(hostRemoteStreamRef.current ? [hostRemoteStreamRef.current] : []),
            ...Object.values(guestRemoteStreamsRef.current),
          ],
          micEnabled: micEnabledRef.current,
        }),
        (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `theophilux-live-full-${Date.now()}.webm`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          scheduleTimer(() => URL.revokeObjectURL(url), 4000);
          showToast('Saved full-screen live replay with overlays!', 'success');
        },
        (errMsg) => {
          showToast(errMsg, 'error');
          setIsRecording(false);
          compositeRecorderRef.current = null;
        }
      );
      compositeRecorderRef.current = handle;
      setIsRecording(true);
      showToast('Recording full live screen (video, guests, gifts & chat)...', 'info');
    } catch {
      showToast('Could not start screen recording right now.', 'error');
    }
  };

  // Load current user's follow list so '+' follow badges on Host & Guest Boxes stay accurate
  useEffect(() => {
    if (!myId || !isSupabaseConfigured) return;
    let active = true;
    void supabase
      .from('follows')
      .select('following_id')
      .eq('follower_id', myId)
      .then(({ data }) => {
        if (!active || !data) return;
        const next = new Set<string>();
        for (const row of data as Array<{ following_id: string }>) {
          if (row?.following_id) next.add(row.following_id);
        }
        setFollowedIds(next);
      });
    return () => {
      active = false;
    };
  }, [myId]);

  // Direct TikTok-style '+' Follow handler for any Guest Box or Host
  const handleQuickFollow = useCallback(
    async (targetUserId: string, labelName?: string) => {
      if (!myId || !targetUserId || targetUserId === myId) return;
      if (followedIds.has(targetUserId) || followBusyIds.has(targetUserId)) return;

      setFollowBusyIds((prev) => {
        const next = new Set(prev);
        next.add(targetUserId);
        return next;
      });
      // Optimistic follow update
      setFollowedIds((prev) => {
        const next = new Set(prev);
        next.add(targetUserId);
        return next;
      });

      try {
        await followUserRpc(targetUserId);
        showToast(labelName ? `Following ${labelName}!` : 'Followed!', 'success');
      } catch {
        // Revert only if RPC failed
        setFollowedIds((prev) => {
          const next = new Set(prev);
          next.delete(targetUserId);
          return next;
        });
        showToast('Could not follow right now.', 'error');
      } finally {
        setFollowBusyIds((prev) => {
          const next = new Set(prev);
          next.delete(targetUserId);
          return next;
        });
      }
    },
    [followBusyIds, followedIds, myId, showToast]
  );

  // Like milestone celebration tracker
  const triggerLikeIncrement = useCallback((delta = 1) => {
    setLikesCount((prev) => {
      const next = prev + delta;
      const milestones = [50, 100, 250, 500, 1000, 2500, 5000, 10000];
      for (const m of milestones) {
        if (prev < m && next >= m && !shownMilestonesRef.current.has(m)) {
          shownMilestonesRef.current.add(m);
          setLikeMilestoneBanner(`${formatCompactNumber(m)} Live Likes! ❤️🔥`);
          playLiveSoundFx('sparkle', mutedPlaybackRef.current);
          if (milestoneTimerRef.current) window.clearTimeout(milestoneTimerRef.current);
          milestoneTimerRef.current = window.setTimeout(() => setLikeMilestoneBanner(null), 3200);
          break;
        }
      }
      return next;
    });
  }, []);

  // Hype countdown live second tick
  useEffect(() => {
    if (!hypeCountdown) {
      setHypeSecondsLeft(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((hypeCountdown.endsAtMs - Date.now()) / 1000));
      setHypeSecondsLeft(left);
      if (left <= 0) {
        setHypeCountdown(null);
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [hypeCountdown]);

  // WebRTC Signaling helpers (supports Host + up to 8 Guest Boxes)
  const ensurePeerConnection = useCallback(
    (peerId: string, sendRole: 'sender' | 'receiver', channel: RealtimeChannel) => {
      const existing = pcsRef.current.get(peerId);
      if (existing) {
        try {
          existing.onicecandidate = null;
          existing.ontrack = null;
          existing.onconnectionstatechange = null;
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
        const merged = peerStreamsRef.current.get(peerId) ?? new MediaStream();
        if (ev.streams[0]) {
          for (const t of ev.streams[0].getTracks()) {
            if (!merged.getTracks().some((x) => x.id === t.id)) {
              merged.addTrack(t);
            }
          }
        }
        if (ev.track && !merged.getTracks().some((x) => x.id === ev.track.id)) {
          merged.addTrack(ev.track);
        }
        peerStreamsRef.current.set(peerId, merged);

        const pushFreshStream = () => {
          const current = peerStreamsRef.current.get(peerId);
          if (!current) return;
          const liveTracks = current.getTracks().filter((t) => t.readyState !== 'ended');
          const freshStream = new MediaStream(liveTracks);
          const currentMeta = metaRef.current;
          if (currentMeta && peerId === currentMeta.hostId) {
            setHostRemoteStream(freshStream);
          } else {
            setGuestRemoteStreams((prev) => ({
              ...prev,
              [peerId]: freshStream,
            }));
          }
        };

        if (ev.track) {
          ev.track.onunmute = pushFreshStream;
          ev.track.onended = pushFreshStream;
        }
        pushFreshStream();
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          if (sendRole === 'sender' && localStreamRef.current && roomChannelRef.current === channel) {
            scheduleTimer(() => {
              if (
                pcsRef.current.get(peerId) === pc &&
                stageRef.current === 'live' &&
                roomChannelRef.current === channel
              ) {
                void sendOfferToPeerRef.current(peerId, channel, true);
              }
            }, 1200);
          } else {
            setGuestRemoteStreams((prev) => {
              if (!(peerId in prev)) return prev;
              const next = { ...prev };
              delete next[peerId];
              return next;
            });
          }
        }
      };

      return pc;
    },
    [myId, scheduleTimer]
  );

  const sendOfferToPeer = useCallback(
    async (peerId: string, channel: RealtimeChannel, force = false) => {
      if (!localStreamRef.current || !peerId || peerId === myId) return;
      const existing = pcsRef.current.get(peerId);
      if (
        !force &&
        existing &&
        (existing.connectionState === 'connected' || existing.connectionState === 'connecting')
      ) {
        return;
      }

      const rtcConfig = await fetchTournamentRtcConfig(force);
      rtcConfigRef.current = rtcConfig;
      if (!localStreamRef.current || roomChannelRef.current !== channel) return;

      const pc = ensurePeerConnection(peerId, 'sender', channel);
      const isRemoteBroadcaster =
        peerId === metaRef.current?.hostId ||
        activeGuestsRef.current.some((g) => g.userId === peerId);
      try {
        const offer = await pc.createOffer({
          iceRestart: force,
          offerToReceiveAudio: roleRef.current === 'host' || isRemoteBroadcaster,
          offerToReceiveVideo: roleRef.current === 'host' || isRemoteBroadcaster,
        });
        await pc.setLocalDescription(offer);
        await channel.send({
          type: 'broadcast',
          event: 'rtc-offer',
          payload: {
            from: myId,
            to: peerId,
            fromRole: roleRef.current,
            sdp: pc.localDescription ?? offer,
          },
        });
      } catch {
        // ignore transient negotiation errors
      }
    },
    [ensurePeerConnection, myId]
  );

  const sendOfferToPeerRef = useRef(sendOfferToPeer);
  sendOfferToPeerRef.current = sendOfferToPeer;

  // Publish / update host presence inside global Lobby so StoriesRow updates instantly
  const updateLobbyPresence = useCallback(
    async (lobbyBus: LiveLobbyBusHandle, override?: Partial<LiveBroadcastMeta>) => {
      const m = metaRef.current;
      if (!m || roleRef.current !== 'host') return;
      const firstGuest = activeGuestsRef.current[0] ?? null;
      const next: LiveBroadcastMeta = {
        ...m,
        viewerCount: viewersRef.current.length,
        likesCount: likesCountRef.current,
        filterId: filterIdRef.current,
        stageLayout: stageLayoutRef.current,
        beauty: beautyRef.current,
        coHostId: firstGuest?.userId ?? null,
        coHostDisplayName: firstGuest?.displayName ?? null,
        coHostUsername: firstGuest?.username ?? null,
        coHostAvatarUrl: firstGuest?.avatarUrl ?? null,
        guests: activeGuestsRef.current,
        totalGiftScore: totalGiftScoreRef.current,
        totalGems: totalGemsRef.current,
        goal: goalRef.current,
        pkBattle: pkBattleRef.current,
        activePoll: activePollRef.current,
        pinnedQuestion: pinnedQuestionRef.current,
        announcement: announcementRef.current,
        hypeCountdown: hypeCountdownRef.current,
        ...override,
      };
      metaRef.current = next;
      setMeta(next);
      await lobbyBus.trackHost(next);
    },
    []
  );

  // Sync filter, beauty look, guests & stage layout changes to viewers, room presence + lobby while Host is live
  useEffect(() => {
    if (stage !== 'live' || role !== 'host') return;
    const baseMeta = metaRef.current;
    const firstGuest = activeGuests[0] ?? null;
    const nextMeta: LiveBroadcastMeta | null = baseMeta
      ? {
          ...baseMeta,
          viewerCount: viewersRef.current.length,
          likesCount,
          filterId,
          stageLayout,
          beauty,
          coHostId: firstGuest?.userId ?? null,
          coHostDisplayName: firstGuest?.displayName ?? null,
          coHostUsername: firstGuest?.username ?? null,
          coHostAvatarUrl: firstGuest?.avatarUrl ?? null,
          guests: activeGuests,
          totalGiftScore: totalGiftScoreRef.current,
          totalGems: totalGemsRef.current,
          goal: goalRef.current,
          pkBattle: pkBattleRef.current,
          activePoll: activePollRef.current,
          pinnedQuestion,
          announcement,
          hypeCountdown,
        }
      : null;

    if (nextMeta) {
      metaRef.current = nextMeta;
    }

    if (roomChannelRef.current) {
      void roomChannelRef.current.send({
        type: 'broadcast',
        event: 'meta-update',
        payload: {
          filterId,
          stageLayout,
          beauty,
          guests: activeGuests,
          coHost: activeGuests[0] ?? null,
          likesCount,
          announcement,
          pinnedQuestion,
          hypeCountdown,
        },
      });
      if (nextMeta) {
        void roomChannelRef.current.track({
          userId: myId,
          username: myUsername,
          displayName: myDisplayName,
          avatarUrl: myAvatarUrl,
          isVerified: myVerified,
          role: 'host',
          joinedAtMs: nextMeta.startedAtMs,
          roomMeta: nextMeta,
        });
      }
    }
    if (lobbyChannelRef.current) {
      void updateLobbyPresence(lobbyChannelRef.current, {
        filterId,
        stageLayout,
        beauty,
        guests: activeGuests,
        likesCount,
        announcement,
        pinnedQuestion,
        hypeCountdown,
      });
    }
  }, [
    activeGuests,
    announcement,
    beauty,
    filterId,
    hypeCountdown,
    likesCount,
    myAvatarUrl,
    myDisplayName,
    myId,
    myUsername,
    myVerified,
    pinnedQuestion,
    role,
    stage,
    stageLayout,
    updateLobbyPresence,
  ]);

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
          if (hostLeaveTimerRef.current !== null) {
            window.clearTimeout(hostLeaveTimerRef.current);
            hostLeaveTimerRef.current = null;
          }
          metaRef.current = foundHost;
          setMeta(foundHost);
          setFilterId(foundHost.filterId || 'normal');
          if (foundHost.stageLayout) {
            setStageLayout(foundHost.stageLayout);
          }
          if (foundHost.beauty) {
            setBeauty(foundHost.beauty);
          }
          if (typeof foundHost.likesCount === 'number' && foundHost.likesCount > likesCountRef.current) {
            setLikesCount(foundHost.likesCount);
          }
          if (Array.isArray(foundHost.guests)) {
            setActiveGuests(foundHost.guests);
          } else if (foundHost.coHostId) {
            setActiveGuests([
              {
                userId: foundHost.coHostId,
                username: foundHost.coHostUsername || 'guest',
                displayName: foundHost.coHostDisplayName || 'Guest',
                avatarUrl: foundHost.coHostAvatarUrl || null,
              },
            ]);
          } else {
            setActiveGuests([]);
            setGuestRemoteStreams({});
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
          if (foundHost.announcement !== undefined) {
            setAnnouncement(foundHost.announcement ?? null);
          }
          if (foundHost.pinnedQuestion !== undefined) {
            setPinnedQuestion(foundHost.pinnedQuestion ?? null);
          }
          if (foundHost.hypeCountdown !== undefined) {
            setHypeCountdown(foundHost.hypeCountdown ?? null);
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
              setActiveGuests((prev) => prev.filter((g) => g.userId !== uid));
              setPeerMediaStates((prev) => {
                if (!(uid in prev)) return prev;
                const next = { ...prev };
                delete next[uid];
                return next;
              });
              setGuestRemoteStreams((prev) => {
                if (!(uid in prev)) return prev;
                const next = { ...prev };
                delete next[uid];
                return next;
              });
              if (!joiningAsHost && metaRef.current?.hostId === uid) {
                if (hostLeaveTimerRef.current !== null) {
                  window.clearTimeout(hostLeaveTimerRef.current);
                }
                // Brief grace window prevents kicking viewers during a momentary host Wi-Fi blip
                hostLeaveTimerRef.current = window.setTimeout(() => {
                  const state = channel.presenceState() as Record<string, Array<Record<string, unknown>>>;
                  const hostStillPresent = Object.values(state).some((entries) =>
                    entries.some((e) => String(e?.userId || '') === uid && e?.role === 'host')
                  );
                  if (!hostStillPresent && stageRef.current === 'live') {
                    setEndReason('The host left the broadcast.');
                    setStage('ended');
                  }
                }, 4500);
              }
            }
          }
        })
        .on('broadcast', { event: 'viewer-ready' }, ({ payload }) => {
          const viewerId = String(payload?.userId || '');
          if (!viewerId || viewerId === myId) return;
          if (roleRef.current === 'host' || roleRef.current === 'cohost') {
            void sendOfferToPeer(viewerId, channel, Boolean(payload?.force));
            void channel.send({
              type: 'broadcast',
              event: 'media-state',
              payload: {
                userId: myId,
                micOff: !micEnabledRef.current,
                camOff: !camEnabledRef.current,
              },
            });
          }
        })
        .on('broadcast', { event: 'media-state' }, ({ payload }) => {
          const uid = String(payload?.userId || '');
          if (!uid || uid === myId) return;
          setPeerMediaStates((prev) => ({
            ...prev,
            [uid]: {
              micOff: Boolean(payload?.micOff),
              camOff: Boolean(payload?.camOff),
            },
          }));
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
          const count = Math.max(1, Math.min(20, Number(payload?.count) || 1));
          spawnBurst(emoji);
          triggerLikeIncrement(count);
        })
        .on('broadcast', { event: 'question-submit' }, ({ payload }) => {
          const q = payload as LiveQuestionItem;
          if (!q?.id || !q?.text) return;
          setLiveQuestions((prev) =>
            prev.some((x) => x.id === q.id) ? prev : [...prev.slice(-30), q]
          );
          if (roleRef.current === 'host') {
            showToast(`Q&A from @${q.username}`, 'info');
          }
        })
        .on('broadcast', { event: 'sound-fx' }, ({ payload }) => {
          const fx = payload?.fx as LiveSoundFxId | undefined;
          if (fx) {
            playLiveSoundFx(fx, mutedPlaybackRef.current);
          }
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
          if (typeof payload?.likesCount === 'number' && payload.likesCount > likesCountRef.current) {
            setLikesCount(payload.likesCount);
          }
          if (payload && 'announcement' in payload) {
            setAnnouncement((payload.announcement as string | null) ?? null);
          }
          if (payload && 'pinnedQuestion' in payload) {
            setPinnedQuestion((payload.pinnedQuestion as LiveQuestionItem | null) ?? null);
          }
          if (payload && 'hypeCountdown' in payload) {
            setHypeCountdown((payload.hypeCountdown as LiveHypeCountdown | null) ?? null);
          }
          if (Array.isArray(payload?.guests)) {
            const nextList = payload.guests as LiveGuestParticipant[];
            setActiveGuests(nextList);
            const activeIds = new Set(nextList.map((g) => g.userId));
            setGuestRemoteStreams((prev) => {
              const cleaned: Record<string, MediaStream> = {};
              for (const [k, v] of Object.entries(prev)) {
                if (activeIds.has(k)) cleaned[k] = v;
              }
              return cleaned;
            });
          } else if (payload && 'coHost' in payload) {
            const ch = payload.coHost as LiveGuestParticipant | null;
            setActiveGuests(ch ? [ch] : []);
            if (!ch) setGuestRemoteStreams({});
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
        .on('broadcast', { event: 'cohost-declined' }, ({ payload }) => {
          if (String(payload?.userId || '') !== myId) return;
          setRequestedCoHost(false);
          showToast('The host declined your join request right now.', 'info');
        })
        .on('broadcast', { event: 'cohost-failed' }, ({ payload }) => {
          const failedId = String(payload?.userId || '');
          const failedName = String(payload?.displayName || 'Guest');
          if (!failedId) return;
          setActiveGuests((prev) => prev.filter((g) => g.userId !== failedId));
          setGuestRemoteStreams((prev) => {
            if (!(failedId in prev)) return prev;
            const next = { ...prev };
            delete next[failedId];
            return next;
          });
          if (roleRef.current === 'host') {
            showToast(`${failedName} could not turn on camera/mic to join.`, 'error');
          }
        })
        .on('broadcast', { event: 'cohost-accepted' }, async ({ payload }) => {
          if (String(payload?.userId || '') !== myId) return;
          setRequestedCoHost(false);
          const stream = await acquireCameraMic('user');
          if (!stream) {
            showToast('Could not access camera/mic to join as guest.', 'error');
            void channel.send({
              type: 'broadcast',
              event: 'cohost-failed',
              payload: { userId: myId, displayName: myDisplayName },
            });
            return;
          }
          setRole('cohost');
          roleRef.current = 'cohost';
          void channel.track({
            userId: myId,
            username: myUsername,
            displayName: myDisplayName,
            avatarUrl: myAvatarUrl,
            isVerified: myVerified,
            role: 'cohost',
            joinedAtMs: Date.now(),
          });
          setActiveGuests((prev) => {
            if (prev.some((g) => g.userId === myId)) return prev;
            return [
              ...prev,
              {
                userId: myId,
                username: myUsername,
                displayName: myDisplayName,
                avatarUrl: myAvatarUrl,
                isVerified: myVerified,
                joinedAtMs: Date.now(),
              },
            ];
          });
          showToast("You're now live in a guest box!", 'success');

          // Mesh WebRTC to Host, active Guests, and all Viewers
          const hostId = metaRef.current?.hostId;
          if (hostId) {
            void sendOfferToPeer(hostId, channel);
          }
          for (const g of activeGuestsRef.current) {
            if (g.userId !== myId) {
              void sendOfferToPeer(g.userId, channel);
            }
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
            setActiveGuests((prev) => prev.filter((g) => g.userId !== myId));
            void channel.track({
              userId: myId,
              username: myUsername,
              displayName: myDisplayName,
              avatarUrl: myAvatarUrl,
              isVerified: myVerified,
              role: 'viewer',
              joinedAtMs: Date.now(),
            });
            showToast('You returned to watching live.', 'info');
            void channel.send({
              type: 'broadcast',
              event: 'viewer-ready',
              payload: { userId: myId },
            });
          } else if (targetId) {
            setActiveGuests((prev) => prev.filter((g) => g.userId !== targetId));
            setGuestRemoteStreams((prev) => {
              if (!(targetId in prev)) return prev;
              const next = { ...prev };
              delete next[targetId];
              return next;
            });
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
            stopRecording();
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

          // Announce in global Live Lobby via shared bus so StoriesRow & LiveAlertWatcher update instantly
          if (lobbyChannelRef.current) {
            lobbyChannelRef.current.release();
            lobbyChannelRef.current = null;
          }
          const lobbyBus = acquireLiveLobbyBus();
          if (lobbyBus) {
            lobbyChannelRef.current = lobbyBus;
            const payloadMeta = metaRef.current || hostMetaOverride;
            void lobbyBus.trackHost(payloadMeta);
            if (!liveAnnouncedRef.current) {
              liveAnnouncedRef.current = true;
              void lobbyBus.announceLiveStarted(payloadMeta);
            }
          }

          // If launched via "Go Live & invite this chat", auto-post the live invite card into that chat
          if (inviteConvoId && !autoInvitedConvoRef.current && user) {
            autoInvitedConvoRef.current = true;
            const liveUrl = buildAppShareUrl(`/live/${encodeURIComponent(targetRoomId)}`);
            void supabase
              .from('messages')
              .insert({
                conversation_id: inviteConvoId,
                sender_id: user.id,
                body: `🔴 I just went LIVE: ${hostMetaOverride.title}\n${liveUrl}`,
              })
              .then(({ error }) => {
                if (!error) {
                  notifyInboxRefresh();
                  showToast('Live invite sent to your chat!', 'success');
                }
              });
          }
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

          // Retry viewer-ready periodically until host video stream is actually connected
          if (viewerReadyRetryRef.current !== null) {
            window.clearInterval(viewerReadyRetryRef.current);
          }
          viewerReadyRetryRef.current = window.setInterval(() => {
            if (stageRef.current !== 'live' || roomChannelRef.current !== channel) {
              if (viewerReadyRetryRef.current !== null) {
                window.clearInterval(viewerReadyRetryRef.current);
                viewerReadyRetryRef.current = null;
              }
              return;
            }
            const hostId = metaRef.current?.hostId;
            const hostPc = hostId ? pcsRef.current.get(hostId) : undefined;
            const hasConnectedHostStream =
              Boolean(hostRemoteStreamRef.current?.getTracks().some((t) => t.readyState === 'live')) &&
              (!hostPc || hostPc.connectionState === 'connected' || hostPc.connectionState === 'connecting');
            if (!hasConnectedHostStream) {
              void channel.send({
                type: 'broadcast',
                event: 'viewer-ready',
                payload: {
                  userId: myId,
                  force: Boolean(hostPc && hostPc.connectionState === 'failed'),
                },
              });
            }
          }, 4000);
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
      stopRecording,
      triggerLikeIncrement,
      updateLobbyPresence,
    ]
  );

  const connectToRoomRef = useRef(connectToRoom);
  connectToRoomRef.current = connectToRoom;

  // Auto-join when arriving via /live/:roomId (viewer route) — only re-run if route or signed-in user changes
  useEffect(() => {
    if (isSetupRoute || !paramRoomId || !myId) return;
    setActiveRoomId(paramRoomId);
    setRole('viewer');
    roleRef.current = 'viewer';
    setStage('live');
    void connectToRoomRef.current(paramRoomId, false);

    return () => {
      stopRecording();
      closeAllPeerConnections();
      stopLocalMedia();
      if (roomChannelRef.current) {
        void supabase.removeChannel(roomChannelRef.current);
        roomChannelRef.current = null;
      }
      if (lobbyChannelRef.current) {
        lobbyChannelRef.current.release();
        lobbyChannelRef.current = null;
      }
    };
  }, [closeAllPeerConnections, isSetupRoute, myId, paramRoomId, stopLocalMedia, stopRecording]);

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
        likesCount: 0,
        filterId,
        stageLayout,
        beauty,
        guests: [],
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
      await lobbyChannelRef.current.untrackHost();
      lobbyChannelRef.current.release();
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

  // Send reaction burst (with milestone-aware like counter)
  const handleSendReaction = (emoji: string) => {
    spawnBurst(emoji);
    triggerLikeIncrement(1);
    playLiveSoundFx('pop', mutedPlaybackRef.current);
    void roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'reaction',
      payload: { emoji, userId: myId, count: 1 },
    });
  };

  // Viewer submits Q&A Question
  const handleSubmitQuestion = (text: string) => {
    if (!myId || !roomChannelRef.current) return;
    const q: LiveQuestionItem = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: myId,
      username: myUsername,
      displayName: myDisplayName,
      avatarUrl: myAvatarUrl,
      text: text.slice(0, 140),
      createdAtMs: Date.now(),
    };
    setLiveQuestions((prev) => [...prev.slice(-30), q]);
    void roomChannelRef.current.send({
      type: 'broadcast',
      event: 'question-submit',
      payload: q,
    });
    showToast('Question sent to host!', 'success');
  };

  const handlePlaySoundFx = (fx: LiveSoundFxId) => {
    playLiveSoundFx(fx, mutedPlaybackRef.current);
    void roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'sound-fx',
      payload: { fx },
    });
  };

  // Viewer requests to join Guest Box (up to 8 boxes)
  const handleRequestCoHost = () => {
    if (requestedCoHost || !roomChannelRef.current || !myId) return;
    if (activeGuests.length >= MAX_LIVE_GUESTS) {
      showToast(`All ${MAX_LIVE_GUESTS} guest boxes are full right now.`, 'info');
      return;
    }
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
    showToast('Join request sent to host!', 'success');
  };

  const addGuestToStage = async (guest: LiveGuestParticipant) => {
    if (activeGuestsRef.current.some((g) => g.userId === guest.userId)) return;
    if (activeGuestsRef.current.length >= MAX_LIVE_GUESTS) {
      showToast(`Guest Box limit (${MAX_LIVE_GUESTS}) reached.`, 'info');
      return;
    }
    const nextGuests = [...activeGuestsRef.current, guest];
    activeGuestsRef.current = nextGuests;
    setActiveGuests(nextGuests);
    // Automatically expand stage to Guest Box 8 when 2+ guests are on screen unless already multi-box
    if (
      nextGuests.length >= 2 &&
      stageLayoutRef.current !== 'guest-box-8' &&
      stageLayoutRef.current !== 'guest-box-4'
    ) {
      setStageLayout(nextGuests.length > 3 ? 'guest-box-8' : 'guest-box-4');
    }
    await roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'cohost-accepted',
      payload: { userId: guest.userId },
    });
    pushMessage({
      id: `ch-${Date.now()}-${guest.userId}`,
      userId: guest.userId,
      username: guest.username,
      displayName: guest.displayName,
      avatarUrl: guest.avatarUrl,
      isVerified: Boolean(guest.isVerified),
      text: `joined guest box #${nextGuests.length}`,
      kind: 'cohost_event',
      createdAtMs: Date.now(),
    });
  };

  const handleAcceptCoHost = async (req: LiveCoHostRequest) => {
    setCoHostRequests((prev) => prev.filter((r) => r.userId !== req.userId));
    await addGuestToStage({
      userId: req.userId,
      username: req.username,
      displayName: req.displayName,
      avatarUrl: req.avatarUrl,
      isVerified: req.isVerified,
      joinedAtMs: Date.now(),
    });
  };

  const handleInviteViewerToBox = async (v: LiveViewerInfo) => {
    await addGuestToStage({
      userId: v.userId,
      username: v.username,
      displayName: v.displayName,
      avatarUrl: v.avatarUrl,
      isVerified: v.isVerified,
      joinedAtMs: Date.now(),
    });
    showToast(`Invited ${v.displayName} into Guest Box!`, 'success');
  };

  const handleToggleGuestMute = (targetUserId: string) => {
    setActiveGuests((prev) =>
      prev.map((g) => (g.userId === targetUserId ? { ...g, micMuted: !g.micMuted } : g))
    );
  };

  const handleRemoveCoHost = async (targetUserId: string) => {
    setActiveGuests((prev) => prev.filter((g) => g.userId !== targetUserId));
    setGuestRemoteStreams((prev) => {
      if (!(targetUserId in prev)) return prev;
      const next = { ...prev };
      delete next[targetUserId];
      return next;
    });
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
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setCopiedLink(true);
      showToast('Live link copied!', 'success');
      scheduleTimer(() => setCopiedLink(false), 1800);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = shareUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        ta.remove();
        setCopiedLink(true);
        showToast('Live link copied!', 'success');
        scheduleTimer(() => setCopiedLink(false), 1800);
      } catch {
        showToast('Could not copy link right now.', 'error');
      }
    }
  };

  // Close open live sheets/modals with Escape key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmEndOpen) setConfirmEndOpen(false);
      else if (shareSheetOpen) setShareSheetOpen(false);
      else if (giftDrawerOpen) setGiftDrawerOpen(false);
      else if (viewersSheetOpen) setViewersSheetOpen(false);
      else if (supportersSheetOpen) setSupportersSheetOpen(false);
      else if (goalSheetOpen) setGoalSheetOpen(false);
      else if (pollSheetOpen) setPollSheetOpen(false);
      else if (battleSheetOpen) setBattleSheetOpen(false);
      else if (requestsSheetOpen) setRequestsSheetOpen(false);
      else if (toolsSheetOpen) setToolsSheetOpen(false);
      else if (askQuestionOpen) setAskQuestionOpen(false);
      else if (layoutSheetOpen) setLayoutSheetOpen(false);
      else if (showFilters) setShowFilters(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    askQuestionOpen,
    battleSheetOpen,
    confirmEndOpen,
    giftDrawerOpen,
    goalSheetOpen,
    layoutSheetOpen,
    pollSheetOpen,
    requestsSheetOpen,
    shareSheetOpen,
    showFilters,
    supportersSheetOpen,
    toolsSheetOpen,
    viewersSheetOpen,
  ]);

  // Cleanup if host navigates away
  useEffect(() => {
    const timers = transientTimersRef.current;
    return () => {
      if (milestoneTimerRef.current) window.clearTimeout(milestoneTimerRef.current);
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
      stopRecording();
      closeAllPeerConnections();
      if (lobbyChannelRef.current) {
        void lobbyChannelRef.current.untrackHost();
        lobbyChannelRef.current.release();
        lobbyChannelRef.current = null;
      }
      if (roomChannelRef.current) {
        void supabase.removeChannel(roomChannelRef.current);
      }
    };
  }, [closeAllPeerConnections, stopRecording]);

  const isSplitScreen = activeGuests.length > 0;

  const stageHostDisplay = useMemo(() => {
    if (role === 'host') {
      return {
        userId: myId,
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
    const hostMedia = meta?.hostId ? peerMediaStates[meta.hostId] : undefined;
    return {
      userId: meta?.hostId ?? '',
      stream: hostRemoteStream,
      name: meta?.hostDisplayName || 'Host',
      avatar: meta?.hostAvatarUrl ?? null,
      isLocal: false,
      mirrored: false,
      camOff: Boolean(hostMedia?.camOff),
      micOff: Boolean(hostMedia?.micOff),
      connecting: !hostRemoteStream,
    };
  }, [
    camEnabled,
    facingMode,
    hostRemoteStream,
    localStream,
    meta?.hostAvatarUrl,
    meta?.hostDisplayName,
    meta?.hostId,
    micEnabled,
    myAvatarUrl,
    myDisplayName,
    myId,
    peerMediaStates,
    role,
  ]);

  const stageGuestsList = useMemo(
    () =>
      activeGuests.slice(0, MAX_LIVE_GUESTS).map((g) => {
        const isMe = g.userId === myId && role === 'cohost';
        if (isMe) {
          return {
            userId: g.userId,
            username: myUsername,
            stream: localStream,
            name: myDisplayName,
            avatar: myAvatarUrl,
            isLocal: true,
            mirrored: facingMode === 'user',
            camOff: !camEnabled,
            micOff: !micEnabled || Boolean(g.micMuted),
            connecting: false,
          };
        }
        const remote = guestRemoteStreams[g.userId] ?? null;
        const guestMedia = peerMediaStates[g.userId];
        return {
          userId: g.userId,
          username: g.username,
          stream: remote,
          name: g.displayName || g.username,
          avatar: g.avatarUrl,
          isLocal: false,
          mirrored: false,
          camOff: Boolean(guestMedia?.camOff),
          micOff: Boolean(g.micMuted || guestMedia?.micOff),
          connecting: !remote,
        };
      }),
    [
      activeGuests,
      camEnabled,
      facingMode,
      guestRemoteStreams,
      localStream,
      micEnabled,
      myAvatarUrl,
      myDisplayName,
      myId,
      myUsername,
      peerMediaStates,
      role,
    ]
  );

  const stageCoHostDisplay = stageGuestsList[0] ?? null;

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
                <p className="text-[11px] text-white/55">Live Likes</p>
                <p className="text-lg font-extrabold tabular-nums">{formatCompactNumber(summary.totalLikes)}</p>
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

  const hostUserId = meta?.hostId || (role === 'host' ? myId : '');
  const showHostFollowPlus = Boolean(
    stage === 'live' && hostUserId && hostUserId !== myId
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black text-white">
      <LiveHdFilterDefs />
      <div
        ref={stageContainerRef}
        onClick={handleStageTap}
        className="relative flex h-[100dvh] md:h-[calc(100dvh-2rem)] w-full max-w-[480px] md:max-w-[520px] md:rounded-3xl md:border md:border-white/12 md:shadow-2xl flex-col overflow-hidden bg-[#0B0B12]"
      >
        {/* Full-Screen Single OR Multi-Layout / Guest Box 8 Live Stage */}
        {(() => {
          const layoutMeta = LIVE_STAGE_LAYOUTS.find((l) => l.id === stageLayout);
          const isMultiGuestMode =
            stage === 'live' &&
            (stageLayout === 'guest-box-8' ||
              stageLayout === 'guest-box-4' ||
              stageGuestsList.length >= 2);

          if (isMultiGuestMode) {
            const targetBoxes =
              stageLayout === 'guest-box-4' && stageGuestsList.length <= 3
                ? 4
                : 9;
            const gridColsRows =
              targetBoxes === 4
                ? 'grid-cols-2 grid-rows-2'
                : 'grid-cols-3 grid-rows-3';
            const emptySeatCount = Math.max(0, targetBoxes - 1 - stageGuestsList.length);

            return (
              <div
                className={`absolute inset-0 grid ${gridColsRows} gap-1.5 bg-gradient-to-b from-[#1A102E] via-[#0B0B14] to-[#1A0C1D] px-2 pt-[70px] pb-[118px]`}
              >
                {/* Box #1: Host */}
                <div className="relative h-full w-full overflow-hidden rounded-2xl border border-[#EC4899]/40 shadow-lg">
                  <LiveVideoTile
                    stream={stageHostDisplay.stream}
                    displayName={stageHostDisplay.name}
                    avatarUrl={stageHostDisplay.avatar}
                    userId={stageHostDisplay.userId}
                    label={`${stageHostDisplay.name} · Host`}
                    isHost
                    isLocal={stageHostDisplay.isLocal}
                    mirrored={stageHostDisplay.mirrored}
                    mutedAudio={mutedPlayback}
                    camOff={stageHostDisplay.camOff}
                    micOff={stageHostDisplay.micOff}
                    filterId={filterId}
                    beauty={beauty}
                    connecting={stageHostDisplay.connecting}
                    compact
                    roundedClass="rounded-2xl"
                    showFollowPlus={showHostFollowPlus}
                    isFollowed={followedIds.has(hostUserId)}
                    followBusy={followBusyIds.has(hostUserId)}
                    onQuickFollow={(uid) => void handleQuickFollow(uid, stageHostDisplay.name)}
                  />
                </div>

                {/* Occupied Guest Boxes (up to 8 Guests) */}
                {stageGuestsList.map((g) => {
                  const canManageBox = role === 'host' || g.userId === myId;
                  return (
                    <div
                      key={g.userId}
                      className="relative h-full w-full overflow-hidden rounded-2xl border border-white/15 bg-black shadow-lg"
                    >
                      <LiveVideoTile
                        stream={g.stream}
                        displayName={g.name}
                        avatarUrl={g.avatar}
                        userId={g.userId}
                        label={g.name}
                        isLocal={g.isLocal}
                        mirrored={g.mirrored}
                        mutedAudio={mutedPlayback || g.micOff}
                        camOff={g.camOff}
                        micOff={g.micOff}
                        filterId="normal"
                        connecting={g.connecting}
                        compact
                        roundedClass="rounded-2xl"
                        showFollowPlus={g.userId !== myId}
                        isFollowed={followedIds.has(g.userId)}
                        followBusy={followBusyIds.has(g.userId)}
                        onQuickFollow={(uid) => void handleQuickFollow(uid, g.name)}
                      />
                      {canManageBox && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleRemoveCoHost(g.userId);
                          }}
                          aria-label={role === 'host' ? `Remove ${g.name}` : 'Leave guest box'}
                          className="absolute right-1.5 top-1.5 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-rose-300 backdrop-blur-md hover:bg-rose-600 hover:text-white cursor-pointer"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  );
                })}

                {/* Open Interactive Empty Guest Seats up to Box 8 */}
                {Array.from({ length: emptySeatCount }).map((_, idx) => {
                  const seatNumber = stageGuestsList.length + idx + 1;
                  return (
                    <LiveEmptyGuestSlot
                      key={`empty-seat-${seatNumber}`}
                      seatNumber={seatNumber}
                      isHost={role === 'host'}
                      requested={requestedCoHost}
                      onAction={() => {
                        if (role === 'host') {
                          setRequestsSheetOpen(true);
                        } else {
                          handleRequestCoHost();
                        }
                      }}
                    />
                  );
                })}
              </div>
            );
          }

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
            (role === 'host' || role === 'cohost') && stageCoHostDisplay ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleRemoveCoHost(stageCoHostDisplay.userId);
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
                    userId={stageHostDisplay.userId}
                    isHost
                    isLocal={stageHostDisplay.isLocal}
                    mirrored={stageHostDisplay.mirrored}
                    mutedAudio={mutedPlayback}
                    camOff={stageHostDisplay.camOff}
                    micOff={stageHostDisplay.micOff}
                    filterId={filterId}
                    beauty={beauty}
                    connecting={stageHostDisplay.connecting}
                    roundedClass="rounded-3xl"
                    showFollowPlus={showHostFollowPlus}
                    isFollowed={followedIds.has(hostUserId)}
                    followBusy={followBusyIds.has(hostUserId)}
                    onQuickFollow={(uid) => void handleQuickFollow(uid, stageHostDisplay.name)}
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
                    userId={stageHostDisplay.userId}
                    label={`${stageHostDisplay.name} (Host)`}
                    isHost
                    isLocal={stageHostDisplay.isLocal}
                    mirrored={stageHostDisplay.mirrored}
                    mutedAudio={mutedPlayback}
                    camOff={stageHostDisplay.camOff}
                    micOff={stageHostDisplay.micOff}
                    filterId={filterId}
                    beauty={beauty}
                    connecting={stageHostDisplay.connecting}
                    roundedClass="rounded-3xl"
                    showFollowPlus={showHostFollowPlus}
                    isFollowed={followedIds.has(hostUserId)}
                    followBusy={followBusyIds.has(hostUserId)}
                    onQuickFollow={(uid) => void handleQuickFollow(uid, stageHostDisplay.name)}
                  />
                </div>
                <div className="relative aspect-[3/5] w-full overflow-hidden rounded-3xl border border-white/15 shadow-2xl">
                  <LiveVideoTile
                    stream={stageCoHostDisplay.stream}
                    displayName={stageCoHostDisplay.name}
                    avatarUrl={stageCoHostDisplay.avatar}
                    userId={stageCoHostDisplay.userId}
                    label={stageCoHostDisplay.name}
                    isLocal={stageCoHostDisplay.isLocal}
                    mirrored={stageCoHostDisplay.mirrored}
                    mutedAudio={mutedPlayback || stageCoHostDisplay.micOff}
                    camOff={stageCoHostDisplay.camOff}
                    micOff={stageCoHostDisplay.micOff}
                    filterId="normal"
                    connecting={stageCoHostDisplay.connecting}
                    roundedClass="rounded-3xl"
                    showFollowPlus={stageCoHostDisplay.userId !== myId}
                    isFollowed={followedIds.has(stageCoHostDisplay.userId)}
                    followBusy={followBusyIds.has(stageCoHostDisplay.userId)}
                    onQuickFollow={(uid) => void handleQuickFollow(uid, stageCoHostDisplay.name)}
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
                  userId={mainTile.userId}
                  isHost={hostIsMain}
                  isLocal={mainTile.isLocal}
                  mirrored={mainTile.mirrored}
                  mutedAudio={mutedPlayback || mainTile.micOff}
                  camOff={mainTile.camOff}
                  micOff={mainTile.micOff}
                  filterId={hostIsMain ? filterId : 'normal'}
                  beauty={hostIsMain ? beauty : null}
                  connecting={mainTile.connecting}
                  showFollowPlus={mainTile.userId !== myId}
                  isFollowed={followedIds.has(mainTile.userId)}
                  followBusy={followBusyIds.has(mainTile.userId)}
                  onQuickFollow={(uid) => void handleQuickFollow(uid, mainTile.name)}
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
                    userId={pipTile.userId}
                    label={pipTile.name}
                    isHost={!hostIsMain}
                    isLocal={pipTile.isLocal}
                    mirrored={pipTile.mirrored}
                    mutedAudio={mutedPlayback || pipTile.micOff}
                    camOff={pipTile.camOff}
                    micOff={pipTile.micOff}
                    filterId={hostIsMain ? 'normal' : filterId}
                    beauty={hostIsMain ? null : beauty}
                    connecting={pipTile.connecting}
                    compact
                    roundedClass="rounded-2xl"
                    showFollowPlus={pipTile.userId !== myId}
                    isFollowed={followedIds.has(pipTile.userId)}
                    followBusy={followBusyIds.has(pipTile.userId)}
                    onQuickFollow={(uid) => void handleQuickFollow(uid, pipTile.name)}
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
                    userId={stageHostDisplay.userId}
                    label={`${stageHostDisplay.name} (Host)`}
                    isHost
                    isLocal={stageHostDisplay.isLocal}
                    mirrored={stageHostDisplay.mirrored}
                    mutedAudio={mutedPlayback}
                    camOff={stageHostDisplay.camOff}
                    micOff={stageHostDisplay.micOff}
                    filterId={filterId}
                    beauty={beauty}
                    connecting={stageHostDisplay.connecting}
                    showFollowPlus={showHostFollowPlus}
                    isFollowed={followedIds.has(hostUserId)}
                    followBusy={followBusyIds.has(hostUserId)}
                    onQuickFollow={(uid) => void handleQuickFollow(uid, stageHostDisplay.name)}
                  />
                </div>
                <div className="relative flex-[3]">
                  <LiveVideoTile
                    stream={stageCoHostDisplay.stream}
                    displayName={stageCoHostDisplay.name}
                    avatarUrl={stageCoHostDisplay.avatar}
                    userId={stageCoHostDisplay.userId}
                    label={stageCoHostDisplay.name}
                    isLocal={stageCoHostDisplay.isLocal}
                    mirrored={stageCoHostDisplay.mirrored}
                    mutedAudio={mutedPlayback || stageCoHostDisplay.micOff}
                    camOff={stageCoHostDisplay.camOff}
                    micOff={stageCoHostDisplay.micOff}
                    filterId="normal"
                    connecting={stageCoHostDisplay.connecting}
                    compact
                    showFollowPlus={stageCoHostDisplay.userId !== myId}
                    isFollowed={followedIds.has(stageCoHostDisplay.userId)}
                    followBusy={followBusyIds.has(stageCoHostDisplay.userId)}
                    onQuickFollow={(uid) => void handleQuickFollow(uid, stageCoHostDisplay.name)}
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
                userId={stageHostDisplay.userId}
                label={stageCoHostDisplay && stage === 'live' ? `${stageHostDisplay.name} (Host)` : undefined}
                isHost
                isLocal={stageHostDisplay.isLocal}
                mirrored={stageHostDisplay.mirrored}
                mutedAudio={mutedPlayback}
                camOff={stageHostDisplay.camOff}
                micOff={stageHostDisplay.micOff}
                filterId={filterId}
                beauty={beauty}
                connecting={stageHostDisplay.connecting}
                showFollowPlus={showHostFollowPlus && Boolean(stageCoHostDisplay)}
                isFollowed={followedIds.has(hostUserId)}
                followBusy={followBusyIds.has(hostUserId)}
                onQuickFollow={(uid) => void handleQuickFollow(uid, stageHostDisplay.name)}
              />

              {stageCoHostDisplay && stage === 'live' && (
                <div className="relative h-full w-full">
                  <LiveVideoTile
                    stream={stageCoHostDisplay.stream}
                    displayName={stageCoHostDisplay.name}
                    avatarUrl={stageCoHostDisplay.avatar}
                    userId={stageCoHostDisplay.userId}
                    label={stageCoHostDisplay.name}
                    isLocal={stageCoHostDisplay.isLocal}
                    mirrored={stageCoHostDisplay.mirrored}
                    mutedAudio={mutedPlayback || stageCoHostDisplay.micOff}
                    camOff={stageCoHostDisplay.camOff}
                    micOff={stageCoHostDisplay.micOff}
                    filterId="normal"
                    connecting={stageCoHostDisplay.connecting}
                    showFollowPlus={stageCoHostDisplay.userId !== myId}
                    isFollowed={followedIds.has(stageCoHostDisplay.userId)}
                    followBusy={followBusyIds.has(stageCoHostDisplay.userId)}
                    onQuickFollow={(uid) => void handleQuickFollow(uid, stageCoHostDisplay.name)}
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
          className="relative z-30 flex items-center justify-between gap-1.5 px-3 pt-3 pb-1.5 pt-safe"
        >
          {stage === 'setup' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  stopLocalMedia();
                  if (window.history.length > 1) {
                    navigate(-1);
                  } else {
                    navigate('/live');
                  }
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
              <div className="flex min-w-0 items-center gap-1.5">
                <div className="flex min-w-0 items-center gap-1.5 rounded-full bg-black/55 py-1 pl-1 pr-2 backdrop-blur-md">
                  <Avatar
                    src={meta?.hostAvatarUrl ?? myAvatarUrl}
                    name={meta?.hostDisplayName ?? myDisplayName}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 truncate text-xs font-bold leading-tight">
                      <span className="truncate max-w-[78px]">
                        {meta?.hostUsername ?? myUsername}
                      </span>
                      {(meta?.hostVerified ?? myVerified) && <VerifiedBadge size={12} />}
                    </p>
                    <p className="flex items-center gap-1 text-[10px] font-semibold text-amber-300 tabular-nums">
                      <span>{formatLiveDuration(elapsedSec)}</span>
                      <span className="text-white/40">·</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Gem size={9} />
                        {formatCompactNumber(totalGiftScore)}
                      </span>
                    </p>
                  </div>
                  {showHostFollowPlus && !followedIds.has(hostUserId) && (
                    <button
                      type="button"
                      disabled={followBusyIds.has(hostUserId)}
                      onClick={() => void handleQuickFollow(hostUserId, meta?.hostDisplayName)}
                      aria-label="Follow host"
                      className="ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#FE2C55] to-[#EC4899] text-white shadow cursor-pointer"
                    >
                      <Plus size={13} strokeWidth={3} />
                    </button>
                  )}
                </div>

                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-rose-600 px-1.5 py-1 text-[10px] font-extrabold tracking-wide text-white shadow">
                  <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                  LIVE
                </span>

                <button
                  type="button"
                  onClick={() => setViewersSheetOpen(true)}
                  aria-label="Viewers"
                  className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md bg-black/55 px-1.5 text-[11px] font-bold text-white backdrop-blur-md tabular-nums cursor-pointer"
                >
                  <Eye size={11} />
                  <span>{formatCompactNumber(viewers.length)}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSendReaction('❤️')}
                  aria-label="Live likes count"
                  className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md bg-[#EC4899]/25 border border-[#EC4899]/40 px-1.5 text-[11px] font-bold text-rose-100 backdrop-blur-md tabular-nums active:scale-110 transition-transform cursor-pointer"
                >
                  <Heart size={11} className="fill-[#EC4899] text-[#EC4899]" />
                  <span>{formatCompactNumber(likesCount)}</span>
                </button>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {/* Top Supporters Podium Cluster */}
                <button
                  type="button"
                  onClick={() => setSupportersSheetOpen(true)}
                  aria-label="Top supporters leaderboard"
                  className="flex h-8 items-center gap-1 rounded-full bg-black/50 px-2 backdrop-blur-md cursor-pointer"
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
                    <Trophy size={14} className="text-amber-300" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setMutedPlayback((m) => !m)}
                  aria-label={mutedPlayback ? 'Unmute audio and sound effects' : 'Mute audio and sound effects'}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md cursor-pointer"
                >
                  {mutedPlayback ? <VolumeX size={15} /> : <Volume2 size={15} />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (role === 'host') {
                      setConfirmEndOpen(true);
                    } else {
                      stopRecording();
                      closeAllPeerConnections();
                      stopLocalMedia();
                      navigate('/home', { replace: true });
                    }
                  }}
                  aria-label={role === 'host' ? 'End live stream' : 'Leave live stream'}
                  className={`flex h-8 items-center justify-center rounded-full text-xs font-bold backdrop-blur-md cursor-pointer ${
                    role === 'host'
                      ? 'bg-rose-600 px-2.5 text-white hover:bg-rose-500'
                      : 'w-8 bg-black/50 text-white'
                  }`}
                >
                  {role === 'host' ? 'End' : <X size={16} />}
                </button>
              </div>
            </>
          )}
        </header>

        {/* Like Milestone Celebration Pill */}
        <AnimatePresence>
          {stage === 'live' && likeMilestoneBanner && (
            <motion.div
              initial={{ opacity: 0, y: -12, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.9 }}
              className="pointer-events-none relative z-30 mx-auto mt-1 rounded-full bg-gradient-to-r from-[#FE2C55] via-[#EC4899] to-[#F59E0B] px-3.5 py-1 text-[11px] font-black text-white shadow-lg"
            >
              {likeMilestoneBanner}
            </motion.div>
          )}
        </AnimatePresence>

        {/* TikTok Gift Combo Banners + Full-Screen Luxury/Legend Takeover */}
        {stage === 'live' && (
          <LiveGiftOverlay
            banners={giftBanners}
            takeover={giftTakeover}
            goalCelebrationTitle={goalCelebrationTitle}
          />
        )}

        {/* Host Pinned Topic / Announcement Banner */}
        {stage === 'live' && announcement && (
          <div className="relative z-30 mx-3.5 mt-1 flex items-center gap-2 rounded-2xl border border-violet-400/40 bg-violet-950/75 px-3 py-1.5 backdrop-blur-md">
            <Megaphone size={13} className="shrink-0 text-violet-300" />
            <p className="min-w-0 flex-1 truncate text-[11px] font-bold text-white">
              {announcement}
            </p>
            {role === 'host' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setAnnouncement(null);
                }}
                aria-label="Clear announcement"
                className="text-white/60 hover:text-white cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
          </div>
        )}

        {/* LIVE GOAL BAR (Top Floating Progress Tracker) */}
        {stage === 'live' && goal && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (role === 'host') setGoalSheetOpen(true);
            }}
            className="relative z-30 mx-3.5 mt-1 flex items-center gap-2 rounded-full border border-white/15 bg-black/55 px-2.5 py-1 backdrop-blur-md text-left cursor-pointer"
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

        {/* Hype Countdown Blitz Pill */}
        {stage === 'live' && hypeCountdown && hypeSecondsLeft > 0 && (
          <div className="relative z-30 mx-3.5 mt-1 inline-flex w-fit items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1 text-[11px] font-black text-[#111118] shadow-lg">
            <Timer size={12} />
            <span>{hypeCountdown.label}</span>
            <span className="tabular-nums rounded bg-black/15 px-1.5 py-0.5 text-[10px]">
              {hypeSecondsLeft}s
            </span>
          </div>
        )}

        {/* Pinned Q&A Question Card */}
        {stage === 'live' && pinnedQuestion && (
          <div className="relative z-30 mx-3.5 mt-1.5 mr-14 rounded-2xl border border-sky-400/50 bg-slate-950/85 p-2.5 backdrop-blur-md shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-sky-300">
                <HelpCircle size={11} />
                Q&amp;A · @{pinnedQuestion.username}
              </span>
              {role === 'host' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPinnedQuestion(null);
                  }}
                  aria-label="Unpin question"
                  className="text-white/60 hover:text-white cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>
            <p className="mt-0.5 text-xs font-bold text-white leading-snug">
              {pinnedQuestion.text}
            </p>
          </div>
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

        {/* Right Side Rail Controls */}
        {(stage === 'setup' || stage === 'live') && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-2.5 top-20 z-30 flex flex-col items-center gap-2"
          >
            {(stage === 'setup' || role === 'host' || role === 'cohost') && (
              <>
                <button
                  type="button"
                  onClick={handleFlipCamera}
                  aria-label="Flip camera"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md cursor-pointer"
                >
                  <RotateCcw size={17} />
                </button>
                <button
                  type="button"
                  onClick={handleToggleMic}
                  aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                  className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                    micEnabled ? 'bg-black/50 text-white' : 'bg-rose-600 text-white'
                  }`}
                >
                  {micEnabled ? <Mic size={17} /> : <MicOff size={17} />}
                </button>
                <button
                  type="button"
                  onClick={handleToggleCam}
                  aria-label={camEnabled ? 'Turn camera off' : 'Turn camera on'}
                  className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                    camEnabled ? 'bg-black/50 text-white' : 'bg-rose-600 text-white'
                  }`}
                >
                  {camEnabled ? <Video size={17} /> : <VideoOff size={17} />}
                </button>
              </>
            )}
            {role === 'host' && (
              <>
                <button
                  type="button"
                  onClick={() => setShowFilters((s) => !s)}
                  aria-label="Open 8K beauty looks and filters"
                  className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                    showFilters || filterId !== 'normal' || isLiveBeautyActive(beauty)
                      ? 'bg-[#EC4899] text-white shadow-[0_0_16px_rgba(236,72,153,0.45)]'
                      : 'bg-black/50 text-white'
                  }`}
                >
                  <Sparkles size={17} />
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutSheetOpen(true)}
                  aria-label="Choose stage layout & guest box 8"
                  className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                    layoutSheetOpen || stageLayout !== 'solo'
                      ? 'bg-[#7C3AED] text-white'
                      : 'bg-black/50 text-white'
                  }`}
                >
                  <LayoutGrid size={17} />
                </button>
              </>
            )}
            {stage === 'live' && role === 'host' && (
              <>
                <button
                  type="button"
                  onClick={() => setToolsSheetOpen(true)}
                  aria-label="Open live creator tools"
                  className={`relative flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                    toolsSheetOpen || announcement || pinnedQuestion || hypeCountdown
                      ? 'bg-gradient-to-tr from-[#EC4899] to-[#7C3AED] text-white'
                      : 'bg-black/50 text-white'
                  }`}
                >
                  <Wand2 size={17} />
                  {liveQuestions.length > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-sky-500 px-1 text-[9px] font-black text-white">
                      {liveQuestions.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setGoalSheetOpen(true)}
                  aria-label="Set live gift goal"
                  className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                    goal ? 'bg-amber-500/85 text-[#111118]' : 'bg-black/50 text-white'
                  }`}
                >
                  <Target size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setPollSheetOpen(true)}
                  aria-label="Launch live poll"
                  className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                    activePoll ? 'bg-[#7C3AED] text-white' : 'bg-black/50 text-white'
                  }`}
                >
                  <BarChart3 size={16} />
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
                    <Swords size={16} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRequestsSheetOpen(true)}
                  aria-label="Guest box manager & requests"
                  className="relative flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md cursor-pointer"
                >
                  <UserPlus size={16} />
                  {(coHostRequests.length > 0 || activeGuests.length > 0) && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#EC4899] px-1 text-[9px] font-extrabold text-white tabular-nums">
                      {coHostRequests.length > 0 ? coHostRequests.length : activeGuests.length}
                    </span>
                  )}
                </button>
              </>
            )}
            {stage === 'live' && (
              <>
                <button
                  type="button"
                  onClick={handleToggleRecording}
                  aria-label={isRecording ? 'Stop full screen recording' : 'Record full live screen'}
                  title={isRecording ? 'Stop live screen recording' : 'Record full live screen'}
                  className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md cursor-pointer ${
                    isRecording ? 'bg-rose-600 text-white animate-pulse shadow-[0_0_16px_rgba(225,29,72,0.75)]' : 'bg-black/50 text-white'
                  }`}
                >
                  {isRecording ? <Square size={14} className="fill-white" /> : <Circle size={16} />}
                </button>
                <button
                  type="button"
                  onClick={() => setShareSheetOpen(true)}
                  aria-label="Share live stream"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md cursor-pointer"
                >
                  {copiedLink ? <Check size={16} className="text-emerald-400" /> : <Share2 size={16} />}
                </button>
              </>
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
              className="no-scrollbar max-h-36 overflow-y-auto space-y-2 pr-14"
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

            {/* Quick Reaction Chips + Ask Q&A + Join Guest Box 8 */}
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

              {role !== 'host' && (
                <button
                  type="button"
                  onClick={() => setAskQuestionOpen(true)}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full bg-sky-500/25 border border-sky-400/35 px-2.5 text-[11px] font-bold text-sky-100 backdrop-blur-md hover:bg-sky-500/40 cursor-pointer whitespace-nowrap"
                >
                  <MessageSquarePlus size={13} />
                  <span>Q&amp;A</span>
                </button>
              )}

              {role === 'viewer' && activeGuests.length < MAX_LIVE_GUESTS && (
                <button
                  type="button"
                  disabled={requestedCoHost}
                  onClick={handleRequestCoHost}
                  className="ml-auto inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-white/18 px-3 text-[11px] font-bold text-white backdrop-blur-md hover:bg-white/28 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <UserPlus size={13} />
                  <span>
                    {requestedCoHost
                      ? 'Requested'
                      : `Join Box (${activeGuests.length}/${MAX_LIVE_GUESTS})`}
                  </span>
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

            {/* Comment Composer + Gift Trigger + Like Tapper */}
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
                  className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/55 text-[#EC4899] backdrop-blur-md active:scale-125 transition-transform cursor-pointer"
                >
                  <Heart size={20} className="fill-[#EC4899]" />
                  {likesCount > 0 && (
                    <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 rounded-full bg-[#FE2C55] px-1.5 text-[8.5px] font-black text-white tabular-nums shadow">
                      {formatCompactNumber(likesCount)}
                    </span>
                  )}
                </button>
              )}
            </form>
          </div>
        )}

        {/* Viewers List Sheet */}
        {viewersSheetOpen && (
          <div
            onClick={() => setViewersSheetOpen(false)}
            className="fixed inset-0 z-40 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm md:p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[480px] max-h-[60dvh] md:max-h-[70dvh] rounded-t-3xl md:rounded-3xl border-t md:border border-white/12 bg-[#15151F] p-5 space-y-3 overflow-y-auto pb-safe md:pb-5 shadow-2xl"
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
                      <div className="flex items-center gap-1.5 shrink-0">
                        {v.role === 'cohost' && (
                          <span className="text-[11px] font-bold text-[#EC4899]">Guest</span>
                        )}
                        {v.userId !== myId && !followedIds.has(v.userId) && (
                          <button
                            type="button"
                            onClick={() => void handleQuickFollow(v.userId, v.displayName)}
                            aria-label={`Follow ${v.displayName}`}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-tr from-[#FE2C55] to-[#EC4899] text-white cursor-pointer"
                          >
                            <Plus size={13} strokeWidth={3} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyShareLink()}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/8 text-xs font-bold text-white cursor-pointer"
                >
                  {copiedLink ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                  <span>{copiedLink ? 'Copied' : 'Copy link'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewersSheetOpen(false);
                    setShareSheetOpen(true);
                  }}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full bg-brand-gradient text-xs font-bold text-white cursor-pointer"
                >
                  <Share2 size={14} />
                  <span>Invite to live</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Multi-Guest Box 8 Manager & Requests Sheet (Host only) */}
        <LiveGuestsSheet
          open={requestsSheetOpen && role === 'host'}
          onClose={() => setRequestsSheetOpen(false)}
          guests={activeGuests}
          requests={coHostRequests}
          viewers={viewers}
          onAcceptRequest={(req) => void handleAcceptCoHost(req)}
          onDeclineRequest={(uid) => {
            setCoHostRequests((prev) => prev.filter((r) => r.userId !== uid));
            void roomChannelRef.current?.send({
              type: 'broadcast',
              event: 'cohost-declined',
              payload: { userId: uid },
            });
          }}
          onInviteViewer={(v) => void handleInviteViewerToBox(v)}
          onRemoveGuest={(uid) => void handleRemoveCoHost(uid)}
          onToggleMuteGuest={handleToggleGuestMute}
        />

        {/* Share Live to Chats, Friends, WhatsApp & Link */}
        <LiveShareSheet
          open={shareSheetOpen}
          roomId={activeRoomId}
          hostUsername={role === 'host' ? myUsername : meta?.hostUsername || 'host'}
          title={role === 'host' ? meta?.title || titleInput || `${myDisplayName} is live` : meta?.title || 'Live broadcast'}
          onClose={() => setShareSheetOpen(false)}
        />

        {/* Host Special Creator Tools Sheet */}
        <LiveToolsSheet
          open={toolsSheetOpen && role === 'host'}
          onClose={() => setToolsSheetOpen(false)}
          announcement={announcement}
          onSetAnnouncement={(text) => setAnnouncement(text)}
          questions={liveQuestions}
          pinnedQuestion={pinnedQuestion}
          onPinQuestion={(q) => setPinnedQuestion(q)}
          onStartHype={(label, durationSec) =>
            setHypeCountdown({
              id: `hype-${Date.now()}`,
              label,
              durationSec,
              endsAtMs: Date.now() + durationSec * 1000,
            })
          }
          onClearHype={() => setHypeCountdown(null)}
          hypeActive={Boolean(hypeCountdown && hypeSecondsLeft > 0)}
          onPlaySoundFx={handlePlaySoundFx}
        />

        {/* Viewer Ask Q&A Sheet */}
        <LiveAskQuestionSheet
          open={askQuestionOpen}
          onClose={() => setAskQuestionOpen(false)}
          onSubmitQuestion={handleSubmitQuestion}
        />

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
            ...activeGuests.map((g) => ({
              userId: g.userId,
              name: g.username || g.displayName,
              role: 'cohost' as const,
            })),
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

        {/* Pro 8K Beauty Looks, Retouch Sliders, Ring Light & Color Filters Sheet */}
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
          hasCoHost={activeGuests.length > 0}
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
