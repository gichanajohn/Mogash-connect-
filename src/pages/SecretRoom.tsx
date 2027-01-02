import {
  ArrowLeft,
  BarChart3,
  Bookmark,
  Camera,
  EyeOff,
  Film,
  ImagePlus,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  Mic,
  Music2,
  PictureInPicture2,
  Play,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Users,
  VenetianMask,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
} from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { BottomNav } from '../components/BottomNav';
import { GradientButton } from '../components/GradientButton';
import { InAppCameraModal } from '../components/media/InAppCameraModal';
import { MobileShell } from '../components/MobileShell';
import { FloatingMiniPlayer } from '../components/secret/FloatingMiniPlayer';
import {
  InRoomMediaViewer,
  type InRoomViewerPayload,
} from '../components/secret/InRoomMediaViewer';
import { SecretChillChat } from '../components/secret/SecretChillChat';
import { RichTextWithInRoomLinks, SecretLinkCard } from '../components/secret/SecretLinkCard';
import { SecretMediaCarousel } from '../components/secret/SecretMediaCarousel';
import { SecretMediaVault } from '../components/secret/SecretMediaVault';
import { SecretStealthOverlay } from '../components/secret/SecretStealthOverlay';
import { SecretVoiceRecorder } from '../components/secret/SecretVoiceRecorder';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../hooks/useAuth';
import { useIsAdultUser } from '../hooks/useDating';
import { useToast } from '../hooks/useToast';
import { uploadMedia } from '../lib/mediaUpload';
import {
  addSecretComment,
  buildMediaItemsWithExtras,
  castLocalPollVote,
  clearComposerDraft,
  createSecretPost,
  deleteSecretPost,
  fetchSecretChatMessages,
  fetchSecretComments,
  fetchSecretPosts,
  getPollVotes,
  getSavedRoomPin,
  loadComposerDraft,
  loadSavedQuickLinks,
  mergeRemotePollVote,
  saveComposerDraft,
  saveRoomPin,
  SECRET_MOODS,
  SECRET_REACTION_EMOJIS,
  toggleSecretBookmark,
  toggleSavedQuickLink,
  toggleSecretReaction,
  verifyAdultBirthDate,
  type SecretFeedSort,
  type SecretMoodId,
  type SecretPostMood,
  type SecretRoomChatMessage,
  type SecretRoomComment,
  type SecretRoomPost,
  type SecretSavedLinkItem,
} from '../lib/secretRoom';
import {
  enrichSecretLink,
  extractUrlsFromText,
  isPlayableMediaLink,
  normalizeUrlInput,
  splitSecretMediaExtras,
  type SecretLinkAttachment,
  type SecretMediaAttachment,
  type SecretMediaKind,
  type SecretPollPayload,
} from '../lib/secretRoomMedia';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { formatTimeAgo } from '../lib/timeUtils';
import { calculateAgeFromDob } from '../lib/validators';

import secretLoungeHeroImg from '../assets/images/secret_lounge_hero_1798403141110.jpg';

const UNDERAGE_LOCK_PREFIX = 'tc_secret_underage_lock_v1_';

const HERO_IMAGE = secretLoungeHeroImg;

interface TrackSearchItem {
  id: string;
  title: string;
  artist: string;
  artwork: string | null;
  previewUrl: string | null;
}

export function SecretRoom() {
  const navigate = useNavigate();
  const { user, profile, refreshProfile } = useAuth();
  const { ready: adultReady, isAdult, age } = useIsAdultUser();
  const { showToast } = useToast();

  const [dobInput, setDobInput] = useState('');
  const [dobConfirmed, setDobConfirmed] = useState(false);
  const [dobSaving, setDobSaving] = useState(false);
  const [underageLocked, setUnderageLocked] = useState(() => {
    try {
      return user?.id ? window.localStorage.getItem(`${UNDERAGE_LOCK_PREFIX}${user.id}`) === '1' : false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!user?.id) return;
    try {
      setUnderageLocked(window.localStorage.getItem(`${UNDERAGE_LOCK_PREFIX}${user.id}`) === '1');
    } catch {
      // ignore storage errors
    }
  }, [user?.id]);

  // Block Save (Ctrl+S / Cmd+S) and Print (Ctrl+P / Cmd+P) shortcuts inside Secret Room
  useEffect(() => {
    const blockSavePrint = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S' || e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        showToast('Downloads and saving are disabled inside Secret Room.', 'info');
      }
    };
    window.addEventListener('keydown', blockSavePrint);
    return () => window.removeEventListener('keydown', blockSavePrint);
  }, [showToast]);

  // Privacy Passcode & Stealth Cover Disguise
  const savedPin = user?.id ? getSavedRoomPin(user.id) : null;
  const [roomPin, setRoomPin] = useState<string | null>(() => savedPin);
  const [pinLocked, setPinLocked] = useState<boolean>(() => Boolean(savedPin));
  const [pinInput, setPinInput] = useState('');
  const [stealthOpen, setStealthOpen] = useState(false);
  const [pinSetupOpen, setPinSetupOpen] = useState(false);
  const [newPinDraft, setNewPinDraft] = useState('');
  const lastEscRef = useRef<number>(0);

  useEffect(() => {
    if (!user?.id) return;
    const p = getSavedRoomPin(user.id);
    setRoomPin(p);
    setPinLocked(Boolean(p));
  }, [user?.id]);

  // Room Section & Feed Filters
  const [activeView, setActiveView] = useState<'feed' | 'vault' | 'chat'>('feed');
  const [moodFilter, setMoodFilter] = useState<SecretMoodId>('all');
  const [sortBy, setSortBy] = useState<SecretFeedSort>('latest');
  const [searchQuery, setSearchQuery] = useState('');
  const [posts, setPosts] = useState<SecretRoomPost[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [usingLocalFallback, setUsingLocalFallback] = useState(false);

  // Presence & typing + live polls
  const [onlineCount, setOnlineCount] = useState(0);
  const [typingMap, setTypingMap] = useState<Record<string, { name: string; ts: number }>>({});
  const [pollRevision, setPollRevision] = useState(0);
  const realtimeChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTypingSentRef = useRef<number>(0);

  // Saved Quick Links
  const [savedLinks, setSavedLinks] = useState<SecretSavedLinkItem[]>(() => loadSavedQuickLinks());
  const savedLinksUrls = useMemo(() => new Set(savedLinks.map((s) => s.url)), [savedLinks]);

  // Theater Viewer + Queue + Mini-Player + Recent Session History
  const [viewerPayload, setViewerPayload] = useState<InRoomViewerPayload | null>(null);
  const [viewerQueue, setViewerQueue] = useState<InRoomViewerPayload[]>([]);
  const [viewerQueueIdx, setViewerQueueIdx] = useState(-1);
  const [miniPayload, setMiniPayload] = useState<InRoomViewerPayload | null>(null);
  const [recentViewerItems, setRecentViewerItems] = useState<InRoomViewerPayload[]>([]);

  // Composer State (auto-saved draft)
  const [composerOpen, setComposerOpen] = useState(false);
  const [draftMood, setDraftMood] = useState<SecretPostMood>('chill');
  const [draftBody, setDraftBody] = useState('');
  const [draftMedia, setDraftMedia] = useState<SecretMediaAttachment[]>([]);
  const [draftLinks, setDraftLinks] = useState<SecretLinkAttachment[]>([]);
  const [linkInput, setLinkInput] = useState('');
  const [linkAdding, setLinkAdding] = useState(false);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [aliasName, setAliasName] = useState('Midnight Guest');
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [pollEnabled, setPollEnabled] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [isDraggingComposer, setIsDraggingComposer] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraTarget, setCameraTarget] = useState<'composer' | 'chat'>('composer');
  const [chatCameraFile, setChatCameraFile] = useState<File | null>(null);
  const [musicPickerOpen, setMusicPickerOpen] = useState(false);
  const [musicQuery, setMusicQuery] = useState('');
  const [musicResults, setMusicResults] = useState<TrackSearchItem[]>([]);
  const [musicSearching, setMusicSearching] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Comments Drawer / Inline Comments
  const [expandedCommentsPostId, setExpandedCommentsPostId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, SecretRoomComment[]>>({});
  const [commentLoadingPostId, setCommentLoadingPostId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentAnon, setCommentAnon] = useState(false);
  const [commentSending, setCommentSending] = useState(false);
  const [deletePostId, setDeletePostId] = useState<string | null>(null);
  const [deletingPost, setDeletingPost] = useState(false);

  // Live Chill Chat State
  const [chatMessages, setChatMessages] = useState<SecretRoomChatMessage[]>([]);
  const [chatAnon, setChatAnon] = useState(false);

  const myDisplayName =
    profile?.display_name ||
    String(user?.user_metadata?.display_name ?? user?.email?.split('@')[0] ?? 'Member');
  const myUsername = profile?.username || 'member';

  // Restore saved composer draft once
  useEffect(() => {
    const draft = loadComposerDraft();
    if (draft) {
      setDraftMood(draft.mood || 'chill');
      setDraftBody(draft.body || '');
      setDraftLinks(Array.isArray(draft.links) ? draft.links : []);
      setIsAnonymous(Boolean(draft.isAnonymous));
      if (draft.aliasName) setAliasName(draft.aliasName);
      setIsSpoiler(Boolean(draft.isSpoiler));
      if (draft.pollQuestion) {
        setPollEnabled(true);
        setPollQuestion(draft.pollQuestion);
        setPollOptions(
          Array.isArray(draft.pollOptions) && draft.pollOptions.length >= 2
            ? draft.pollOptions
            : ['', '']
        );
      }
    }
    setDraftLoaded(true);
  }, []);

  // Auto-save composer draft
  useEffect(() => {
    if (!draftLoaded) return;
    if (!draftBody.trim() && draftLinks.length === 0 && !pollQuestion.trim()) {
      clearComposerDraft();
      return;
    }
    saveComposerDraft({
      mood: draftMood,
      body: draftBody,
      links: draftLinks,
      isAnonymous,
      aliasName,
      isSpoiler,
      pollQuestion: pollEnabled ? pollQuestion : '',
      pollOptions,
    });
  }, [
    aliasName,
    draftBody,
    draftLinks,
    draftLoaded,
    draftMood,
    isAnonymous,
    isSpoiler,
    pollEnabled,
    pollOptions,
    pollQuestion,
  ]);

  // Stealth Hide keyboard shortcut: Shift+H or double Escape (outside inputs), plus single-Escape modal dismissal
  useEffect(() => {
    if (!isAdult || pinLocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.shiftKey && (e.key === 'H' || e.key === 'h') && !isInput) {
        e.preventDefault();
        setViewerPayload(null);
        setMiniPayload(null);
        setStealthOpen(true);
        return;
      }

      if (e.key === 'Escape') {
        if (deletePostId) {
          if (!deletingPost) setDeletePostId(null);
          return;
        }
        if (musicPickerOpen) {
          setMusicPickerOpen(false);
          return;
        }
        if (pinSetupOpen) {
          setPinSetupOpen(false);
          setNewPinDraft('');
          return;
        }
        if (composerOpen) {
          if (!publishing && !uploadingFiles) setComposerOpen(false);
          return;
        }
        if (!viewerPayload && !cameraOpen) {
          const now = Date.now();
          if (now - lastEscRef.current < 420) {
            setMiniPayload(null);
            setStealthOpen(true);
            lastEscRef.current = 0;
          } else {
            lastEscRef.current = now;
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    cameraOpen,
    composerOpen,
    deletePostId,
    deletingPost,
    isAdult,
    musicPickerOpen,
    pinLocked,
    pinSetupOpen,
    publishing,
    uploadingFiles,
    viewerPayload,
  ]);

  // Viewer helpers
  const pushRecentItem = useCallback((payload: InRoomViewerPayload) => {
    const key = payload.kind === 'link' ? payload.link.url : payload.url;
    setRecentViewerItems((prev) => {
      const deduped = prev.filter((item) => (item.kind === 'link' ? item.link.url : item.url) !== key);
      return [payload, ...deduped].slice(0, 8);
    });
  }, []);

  const handleOpenViewer = useCallback(
    (payload: InRoomViewerPayload, queue?: InRoomViewerPayload[], queueIndex?: number) => {
      setMiniPayload(null);
      setViewerPayload(payload);
      setViewerQueue(queue ?? []);
      setViewerQueueIdx(typeof queueIndex === 'number' ? queueIndex : -1);
      pushRecentItem(payload);
    },
    [pushRecentItem]
  );

  const handleMinimizeToMini = useCallback(
    (payload: InRoomViewerPayload) => {
      setViewerPayload(null);
      setMiniPayload(payload);
      pushRecentItem(payload);
    },
    [pushRecentItem]
  );

  const handleToggleSaveLink = useCallback(
    (link: SecretLinkAttachment) => {
      const next = toggleSavedQuickLink(link);
      setSavedLinks(next);
      const savedNow = next.some((s) => s.url === link.url);
      showToast(savedNow ? 'Saved to Quick Links' : 'Removed from Quick Links', 'success');
    },
    [showToast]
  );

  const loadFeed = useCallback(async () => {
    if (!isAdult || pinLocked) return;
    setFeedLoading(true);
    try {
      const res = await fetchSecretPosts(moodFilter, 0, 60);
      setPosts(res.posts);
      setUsingLocalFallback(res.usingLocalFallback);
    } catch {
      showToast('Could not refresh the lounge right now.', 'error');
    } finally {
      setFeedLoading(false);
    }
  }, [isAdult, moodFilter, pinLocked, showToast]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const loadChat = useCallback(async () => {
    if (!isAdult || pinLocked) return;
    try {
      const res = await fetchSecretChatMessages(100);
      setChatMessages(res.messages);
      setUsingLocalFallback(res.usingLocalFallback);
    } catch {
      // silent retry available
    }
  }, [isAdult, pinLocked]);

  useEffect(() => {
    if (activeView === 'chat' && isAdult && !pinLocked) {
      void loadChat();
    }
  }, [activeView, isAdult, loadChat, pinLocked]);

  // Prune stale typing entries every 2s
  useEffect(() => {
    const id = window.setInterval(() => {
      const cutoff = Date.now() - 3200;
      setTypingMap((prev) => {
        let changed = false;
        const next: Record<string, { name: string; ts: number }> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (v.ts >= cutoff) next[k] = v;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 1500);
    return () => window.clearInterval(id);
  }, []);

  // Realtime: posts, chat messages, presence, typing broadcast, poll vote broadcast
  useEffect(() => {
    if (!isAdult || pinLocked || !isSupabaseConfigured || !user?.id) return;
    const ch = supabase.channel('secret-room-18-realtime', {
      config: { presence: { key: user.id } },
    });
    realtimeChannelRef.current = ch;

    ch.on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'secret_room_posts' },
      () => {
        if (!usingLocalFallback) void loadFeed();
      }
    )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'secret_room_chat_messages' },
        () => {
          if (!usingLocalFallback && activeView === 'chat') void loadChat();
        }
      )
      .on('presence', { event: 'sync' }, () => {
        const state = ch.presenceState();
        setOnlineCount(Object.keys(state).length);
      })
      .on('broadcast', { event: 'chat:typing' }, ({ payload }) => {
        const data = payload as { uid?: string; name?: string };
        if (!data?.uid || data.uid === user.id) return;
        setTypingMap((prev) => ({
          ...prev,
          [data.uid!]: { name: data.name || 'Someone', ts: Date.now() },
        }));
      })
      .on('broadcast', { event: 'poll:vote' }, ({ payload }) => {
        const data = payload as {
          uid?: string;
          postId?: string;
          optionId?: string;
          prevOptionId?: string | null;
        };
        if (!data?.postId || !data?.optionId || data.uid === user.id) return;
        mergeRemotePollVote(data.postId, data.optionId, data.prevOptionId);
        setPollRevision((r) => r + 1);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void ch.track({ uid: user.id, at: Date.now() });
        }
      });

    return () => {
      realtimeChannelRef.current = null;
      void supabase.removeChannel(ch);
    };
  }, [activeView, isAdult, loadChat, loadFeed, pinLocked, user?.id, usingLocalFallback]);

  const typingNames = useMemo(() => Object.values(typingMap).map((t) => t.name), [typingMap]);

  const notifyTyping = useCallback(() => {
    const ch = realtimeChannelRef.current;
    if (!ch || !user?.id) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < 1600) return;
    lastTypingSentRef.current = now;
    void ch.send({
      type: 'broadcast',
      event: 'chat:typing',
      payload: {
        uid: user.id,
        name: chatAnon ? aliasName.trim() || 'Midnight Guest' : myDisplayName,
      },
    });
  }, [aliasName, chatAnon, myDisplayName, user?.id]);

  const handleVotePoll = (postId: string, optionId: string) => {
    const prev = getPollVotes(postId).myOptionId;
    if (prev === optionId) return;
    castLocalPollVote(postId, optionId);
    setPollRevision((r) => r + 1);
    void realtimeChannelRef.current?.send({
      type: 'broadcast',
      event: 'poll:vote',
      payload: {
        uid: user?.id,
        postId,
        optionId,
        prevOptionId: prev,
      },
    });
  };

  // Filtered + Sorted Feed
  const displayedPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = !q
      ? posts
      : posts.filter(
          (p) =>
            p.body.toLowerCase().includes(q) ||
            p.author_name.toLowerCase().includes(q) ||
            p.links.some(
              (l) =>
                l.title.toLowerCase().includes(q) ||
                l.siteName.toLowerCase().includes(q) ||
                l.url.toLowerCase().includes(q)
            )
        );

    const list = [...filtered];
    if (sortBy === 'popular') {
      const hype = (p: SecretRoomPost) =>
        Object.values(p.reactions_summary).reduce((acc, n) => acc + n, 0);
      list.sort((a, b) => hype(b) - hype(a));
    } else if (sortBy === 'discussed') {
      list.sort((a, b) => b.comments_count - a.comments_count);
    } else if (sortBy === 'media') {
      const score = (p: SecretRoomPost) => {
        const { visualMedia } = splitSecretMediaExtras(p.media_items);
        return (visualMedia.length > 0 || p.links.length > 0 ? 1 : 0);
      };
      list.sort((a, b) => score(b) - score(a));
    }
    return list;
  }, [posts, searchQuery, sortBy]);

  const handleDobVerify = async () => {
    if (!dobInput) {
      showToast('Enter your birth date first.', 'error');
      return;
    }
    const check = calculateAgeFromDob(dobInput);
    if (!check.valid) {
      showToast(check.reason || 'Enter a real calendar birth date.', 'error');
      return;
    }
    if (!dobConfirmed) {
      showToast('Confirm that this is your real birth date and you are 18+.', 'error');
      return;
    }

    setDobSaving(true);
    try {
      if (!check.isAdult) {
        if (user?.id) {
          try {
            window.localStorage.setItem(`${UNDERAGE_LOCK_PREFIX}${user.id}`, '1');
          } catch {
            // ignore storage errors
          }
          setUnderageLocked(true);
        }
        try {
          await verifyAdultBirthDate(dobInput);
        } catch {
          // Expected must_be_18_plus lock error
        }
        showToast('Access denied. You must be 18 or older to enter the Secret Room.', 'error');
        navigate('/home', { replace: true });
        return;
      }

      await verifyAdultBirthDate(dobInput);
      await refreshProfile();
      showToast('Age verified · Welcome to the Secret Lounge.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('must_be_18_plus')) {
        if (user?.id) {
          try {
            window.localStorage.setItem(`${UNDERAGE_LOCK_PREFIX}${user.id}`, '1');
          } catch {
            // ignore
          }
          setUnderageLocked(true);
        }
        showToast('Access denied. You must be 18 or older to enter.', 'error');
        navigate('/home', { replace: true });
      } else {
        showToast('Could not verify age right now.', 'error');
      }
    } finally {
      setDobSaving(false);
    }
  };

  const uploadAndAttachFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setUploadingFiles(true);
    try {
      const uploaded: SecretMediaAttachment[] = [];
      for (const file of files.slice(0, 8)) {
        const mime = file.type.toLowerCase();
        const kind: SecretMediaKind = mime.startsWith('video/')
          ? 'video'
          : mime.startsWith('audio/')
            ? 'audio'
            : 'image';
        const uploadKind = kind === 'audio' ? 'voice' : 'post_media';
        const url = await uploadMedia(file, uploadKind);
        uploaded.push({
          id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          url,
          kind,
          name: file.name,
        });
      }
      setDraftMedia((prev) => [...prev, ...uploaded]);
      showToast(`Added ${uploaded.length} media item${uploaded.length > 1 ? 's' : ''}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploadingFiles(false);
    }
  };

  const handleMediaFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    await uploadAndAttachFiles(files);
  };

  const handleComposerPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData.items)
      .filter((item) => item.kind === 'file')
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (files.length > 0) {
      e.preventDefault();
      void uploadAndAttachFiles(files);
    }
  };

  const handleComposerDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingComposer(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      void uploadAndAttachFiles(files);
    }
  };

  const handleCameraCaptured = async (file: File) => {
    setCameraOpen(false);
    if (cameraTarget === 'chat') {
      setChatCameraFile(file);
      return;
    }
    await uploadAndAttachFiles([file]);
  };

  const handleAttachLink = async () => {
    const normalized = normalizeUrlInput(linkInput);
    if (!normalized) {
      showToast('Enter a valid website or video link.', 'error');
      return;
    }
    if (draftLinks.some((l) => l.url === normalized)) {
      setLinkInput('');
      return;
    }
    setLinkAdding(true);
    try {
      const enriched = await enrichSecretLink(normalized);
      setDraftLinks((prev) => [...prev, enriched]);
      setLinkInput('');
    } finally {
      setLinkAdding(false);
    }
  };

  const handleSearchMusic = async () => {
    const q = musicQuery.trim();
    if (!q) return;
    setMusicSearching(true);
    try {
      const res = await fetch(`/api/music/search?q=${encodeURIComponent(q)}&limit=8`);
      const json = (await res.json()) as { tracks?: TrackSearchItem[] };
      setMusicResults(Array.isArray(json.tracks) ? json.tracks : []);
    } catch {
      setMusicResults([]);
    } finally {
      setMusicSearching(false);
    }
  };

  const handlePublishPost = async () => {
    if (!user || publishing) return;
    const trimmed = draftBody.trim();
    const validPollOptions = pollOptions
      .map((label, idx) => ({ id: `opt-${idx + 1}`, label: label.trim() }))
      .filter((o) => o.label.length > 0);
    const pollPayload: SecretPollPayload | null =
      pollEnabled && pollQuestion.trim() && validPollOptions.length >= 2
        ? { question: pollQuestion.trim(), options: validPollOptions }
        : null;

    if (!trimmed && draftMedia.length === 0 && draftLinks.length === 0 && !pollPayload) {
      showToast('Drop a thought, photo, video, audio, link, or poll first.', 'error');
      return;
    }

    setPublishing(true);
    try {
      const inlineUrls = extractUrlsFromText(trimmed).filter(
        (u) => !draftLinks.some((dl) => dl.url === u)
      );
      const autoEnriched = await Promise.all(inlineUrls.slice(0, 3).map((u) => enrichSecretLink(u)));
      const finalLinks = [...draftLinks, ...autoEnriched];

      const finalMediaItems = buildMediaItemsWithExtras({
        mediaItems: draftMedia,
        poll: pollPayload,
        isSpoiler,
      });

      const { post, usingLocalFallback: isLocal } = await createSecretPost({
        userId: user.id,
        authorName: myDisplayName,
        authorUsername: myUsername,
        authorAvatar: profile?.avatar_url ?? null,
        authorVerified: Boolean(profile?.is_verified),
        mood: draftMood,
        body: trimmed,
        mediaItems: finalMediaItems,
        links: finalLinks,
        isAnonymous,
        aliasName: aliasName.trim() || 'Midnight Guest',
      });

      setPosts((prev) => [post, ...prev]);
      setUsingLocalFallback(isLocal);
      setDraftBody('');
      setDraftMedia([]);
      setDraftLinks([]);
      setLinkInput('');
      setIsSpoiler(false);
      setPollEnabled(false);
      setPollQuestion('');
      setPollOptions(['', '']);
      setVoiceOpen(false);
      clearComposerDraft();
      setComposerOpen(false);
      showToast('Dropped in the Secret Room.', 'success');
    } catch {
      showToast('Could not post right now.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleReaction = async (post: SecretRoomPost, emoji: string) => {
    if (!user) return;
    const nextEmoji = await toggleSecretReaction(post.id, user.id, emoji, post.my_reaction);
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== post.id) return p;
        const summary = { ...p.reactions_summary };
        if (p.my_reaction && summary[p.my_reaction]) {
          summary[p.my_reaction] = Math.max(0, summary[p.my_reaction] - 1);
          if (summary[p.my_reaction] === 0) delete summary[p.my_reaction];
        }
        if (nextEmoji) {
          summary[nextEmoji] = (summary[nextEmoji] || 0) + 1;
        }
        return { ...p, my_reaction: nextEmoji, reactions_summary: summary };
      })
    );
  };

  const handleToggleBookmark = async (post: SecretRoomPost) => {
    if (!user) return;
    const next = await toggleSecretBookmark(post.id, user.id, post.is_bookmarked);
    setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, is_bookmarked: next } : p)));
    showToast(next ? 'Saved in Secret Room' : 'Removed from Saved', 'success');
  };

  const handleConfirmDeletePost = async () => {
    if (!deletePostId || deletingPost) return;
    setDeletingPost(true);
    try {
      await deleteSecretPost(deletePostId);
      setPosts((prev) => prev.filter((p) => p.id !== deletePostId));
      setDeletePostId(null);
      showToast('Removed from Secret Room.', 'info');
    } catch {
      showToast('Could not remove post right now.', 'error');
    } finally {
      setDeletingPost(false);
    }
  };

  const handleToggleComments = async (postId: string) => {
    if (expandedCommentsPostId === postId) {
      setExpandedCommentsPostId(null);
      setCommentDraft('');
      return;
    }
    setExpandedCommentsPostId(postId);
    setCommentDraft('');
    setCommentLoadingPostId(postId);
    try {
      const list = await fetchSecretComments(postId);
      setCommentsByPost((prev) => ({ ...prev, [postId]: list }));
    } finally {
      setCommentLoadingPostId(null);
    }
  };

  const handleAddComment = async (postId: string) => {
    if (!user || !commentDraft.trim() || commentSending) return;
    setCommentSending(true);
    try {
      const newC = await addSecretComment({
        postId,
        userId: user.id,
        authorName: myDisplayName,
        authorUsername: myUsername,
        authorAvatar: profile?.avatar_url ?? null,
        body: commentDraft.trim(),
        isAnonymous: commentAnon,
        aliasName: aliasName.trim() || 'Midnight Guest',
      });
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] ?? []), newC],
      }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, comments_count: p.comments_count + 1 } : p))
      );
      setCommentDraft('');
    } finally {
      setCommentSending(false);
    }
  };

  // Loading age status
  if (!adultReady) {
    return (
      <MobileShell>
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-amber-400" aria-label="Verifying age" />
        </div>
      </MobileShell>
    );
  }

  // Strictly block verified or declared under-18 accounts
  const hasDobOnFile = Boolean(profile?.date_of_birth);
  if ((hasDobOnFile && !isAdult) || underageLocked) {
    return <Navigate to="/home" replace />;
  }

  // Gate 1: Adult Age Verification (for accounts missing DOB)
  if (!hasDobOnFile) {
    const liveDobCheck = dobInput ? calculateAgeFromDob(dobInput) : null;
    return (
      <MobileShell withBottomNavPadding desktopWidth="compact">
        <div className="flex flex-1 flex-col justify-center p-6">
          <div className="overflow-hidden rounded-3xl border border-white/12 bg-[#11111A] text-white shadow-2xl">
            <div className="relative h-44 w-full overflow-hidden bg-[#181826]">
              <img
                src={HERO_IMAGE}
                alt="Secret Lounge 18+"
                referrerPolicy="no-referrer"
                draggable={false}
                onContextMenu={(e) => e.preventDefault()}
                className="h-full w-full object-cover opacity-80"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#11111A] via-[#11111A]/50 to-transparent" />
              <div className="absolute bottom-4 left-5 right-5 flex items-center gap-2 text-amber-300">
                <ShieldCheck size={18} />
                <span className="text-xs font-semibold">Adults Only · 18+ Private Room</span>
              </div>
            </div>

            <div className="space-y-4 p-6">
              <h1 className="font-display text-2xl font-bold text-white">
                Verify Your Age to Enter
              </h1>
              <p className="text-sm leading-relaxed text-[#B4B4C7]">
                The Secret Room is strictly 18+ with downloads disabled. Once saved, your birth
                date is permanently locked on your account.
              </p>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#C0C0D4]">Date of birth</span>
                <input
                  type="date"
                  value={dobInput}
                  onChange={(e) => setDobInput(e.target.value)}
                  min="1905-01-01"
                  max={new Date().toISOString().split('T')[0]}
                  className="min-h-[46px] w-full rounded-2xl border border-white/15 bg-white/6 px-3.5 text-sm text-white"
                />
              </label>

              {liveDobCheck && !liveDobCheck.valid && (
                <p className="text-xs font-medium text-rose-400">
                  {liveDobCheck.reason || 'Enter a valid calendar date.'}
                </p>
              )}
              {liveDobCheck && liveDobCheck.valid && !liveDobCheck.isAdult && (
                <p className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs font-medium text-rose-300">
                  You must be 18 or older to enter. Submitting an under-18 date locks access.
                </p>
              )}

              <label className="flex items-start gap-2.5 text-xs leading-relaxed text-[#C0C0D4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={dobConfirmed}
                  onChange={(e) => setDobConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-amber-500 shrink-0"
                />
                <span>
                  I confirm this is my real date of birth, I am at least 18 years old, and I agree
                  not to download or redistribute content from this room.
                </span>
              </label>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => navigate('/home')}
                  className="flex min-h-[46px] flex-1 items-center justify-center rounded-2xl border border-white/15 text-xs font-semibold text-[#B4B4C7] hover:bg-white/6 cursor-pointer"
                >
                  Go Back
                </button>
                <GradientButton
                  onClick={() => void handleDobVerify()}
                  loading={dobSaving}
                  disabled={!dobInput || !dobConfirmed || Boolean(liveDobCheck && !liveDobCheck.valid)}
                >
                  Verify 18+ &amp; Enter
                </GradientButton>
              </div>
            </div>
          </div>
        </div>
        <BottomNav />
      </MobileShell>
    );
  }

  // Gate 2: Optional Personal Room Passcode Lock
  if (pinLocked) {
    return (
      <MobileShell withBottomNavPadding desktopWidth="compact">
        <div className="flex flex-1 flex-col justify-center p-6">
          <div className="rounded-3xl border border-white/12 bg-[#11111A] p-6 text-center text-white space-y-5 shadow-2xl">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-300">
              <Lock size={28} />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-xl font-bold">Secret Room Locked</h1>
              <p className="text-xs leading-relaxed text-[#9898B0]">
                Enter your personal passcode to reopen the lounge.
              </p>
            </div>
            <div className="space-y-3">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (pinInput === roomPin) {
                      setPinLocked(false);
                      setPinInput('');
                    } else {
                      showToast('Incorrect room passcode.', 'error');
                    }
                  }
                }}
                placeholder="Enter passcode"
                className="min-h-[46px] w-full rounded-2xl border border-white/15 bg-white/6 px-4 text-center text-base tracking-[0.35em] text-white"
              />
              <GradientButton
                onClick={() => {
                  if (pinInput === roomPin) {
                    setPinLocked(false);
                    setPinInput('');
                  } else {
                    showToast('Incorrect room passcode.', 'error');
                  }
                }}
              >
                <span className="inline-flex items-center gap-2">
                  <Unlock size={16} />
                  <span>Unlock Secret Room</span>
                </span>
              </GradientButton>
            </div>
            <button
              type="button"
              onClick={() => navigate('/home')}
              className="text-xs font-semibold text-[#9898B0] hover:text-white cursor-pointer"
            >
              Leave to Home Feed
            </button>
          </div>
        </div>
        <BottomNav />
      </MobileShell>
    );
  }

  return (
    <MobileShell withBottomNavPadding desktopWidth="wide">
      <div className="flex flex-1 flex-col bg-[#F4F4F9] dark:bg-[#07070C]">
        {/* Sticky Header */}
        <header className="sticky top-0 z-30 border-b border-black/8 dark:border-white/8 bg-[#F4F4F9]/92 dark:bg-[#07070C]/92 backdrop-blur-xl px-4 py-2.5">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate('/home')}
                aria-label="Back to Home"
                className="flex h-10 w-10 -ml-1.5 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <ArrowLeft size={20} />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-lg font-bold truncate">Secret Lounge · 18+</h1>
                <p className="text-[11px] text-[#6C6C84] dark:text-[#9898B0] truncate tabular-nums">
                  Private room · Age {age}+ · No downloads inside
                  {onlineCount > 0 ? ` · ${onlineCount} chilling now` : ''}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setPinSetupOpen(true)}
                aria-label="Room passcode lock settings"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-black/10 dark:border-white/12 bg-white/80 dark:bg-white/6 hover:border-amber-400/50 cursor-pointer"
              >
                <KeyRound size={16} className={roomPin ? 'text-amber-400' : 'text-[#76768C]'} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewerPayload(null);
                  setMiniPayload(null);
                  setStealthOpen(true);
                }}
                aria-label="Quick hide secret room"
                title="Disguise screen (Shift+H or double Esc)"
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/12 bg-white/80 dark:bg-white/6 px-3 text-xs font-semibold hover:border-rose-400/50 cursor-pointer whitespace-nowrap"
              >
                <EyeOff size={15} />
                <span className="hidden sm:inline">Hide</span>
              </button>
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-[#0D0D14] hover:bg-amber-400 cursor-pointer whitespace-nowrap"
              >
                <Plus size={16} />
                <span>Post</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Grid (max-w-7xl on desktop) */}
        <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-3.5 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_310px]">
          <main className="min-w-0 space-y-4">
            {/* Compact Atmospheric Hero Banner */}
            <div className="relative overflow-hidden rounded-3xl border border-black/10 dark:border-white/10 bg-[#12121D] text-white">
              <img
                src={HERO_IMAGE}
                alt="Secret Lounge ambiance"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover opacity-35"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0B0B13]/95 via-[#0B0B13]/82 to-transparent" />
              <div className="relative flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
                <div className="max-w-xl space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-amber-300">
                    Unrestricted 18+ Sanctuary
                  </p>
                  <h2 className="font-display text-xl sm:text-2xl font-bold leading-tight">
                    Post freely, play videos &amp; links right inside the room
                  </h2>
                  <p className="text-xs sm:text-sm text-[#C4C4D8]">
                    Anonymous mode, voice notes, polls, multi-media vault, floating mini-player &amp; instant disguise.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setComposerOpen(true)}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-2xl bg-white px-5 text-xs font-bold text-[#0D0D14] hover:bg-amber-200 transition-colors cursor-pointer"
                >
                  <Sparkles size={15} />
                  <span>Drop Something</span>
                </button>
              </div>
            </div>

            {/* Primary View Tabs: Lounge Wall | Media Vault | Chill Chat */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 dark:border-white/10 pb-2">
              <nav aria-label="Secret Room sections" className="flex items-center gap-1">
                {(
                  [
                    { id: 'feed', label: 'Lounge Wall' },
                    { id: 'vault', label: 'Media Vault' },
                    { id: 'chat', label: 'Chill Chat' },
                  ] as const
                ).map((tab) => {
                  const active = activeView === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveView(tab.id)}
                      className={`min-h-[40px] rounded-xl px-3.5 text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#0D0D14] text-white dark:bg-amber-500 dark:text-[#0D0D14]'
                          : 'text-[#5A5A70] dark:text-[#A4A4BA] hover:bg-black/5 dark:hover:bg-white/6'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </nav>

              {activeView === 'feed' && (
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Sort posts"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SecretFeedSort)}
                    className="h-9 rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#141421] px-2.5 text-xs font-semibold outline-none focus:border-amber-400"
                  >
                    <option value="latest">Latest</option>
                    <option value="popular">Most Hyped</option>
                    <option value="discussed">Most Discussed</option>
                    <option value="media">Media First</option>
                  </select>
                </div>
              )}
            </div>

            {/* VIEW 1: LOUNGE WALL */}
            {activeView === 'feed' && (
              <div className="space-y-4">
                {/* Search + Mood filter strip */}
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search
                      size={16}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C7C94]"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search drops, links, YouTube, Spotify, aliases…"
                      className="min-h-[42px] w-full rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#13131F] pl-10 pr-10 text-sm outline-none focus:border-amber-400"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-[#7C7C94] hover:text-[#111118] dark:hover:text-white cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {(
                      [
                        { id: 'all', label: 'All Vibes' },
                        ...SECRET_MOODS.map((m) => ({ id: m.id, label: m.label })),
                        { id: 'saved', label: 'Saved' },
                      ] as { id: SecretMoodId; label: string }[]
                    ).map((m) => {
                      const active = moodFilter === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setMoodFilter(m.id)}
                          className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-400/40'
                              : 'border border-transparent text-[#5A5A70] dark:text-[#9E9EB6] hover:bg-black/5 dark:hover:bg-white/6'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Draft Resume Banner */}
                {draftBody.trim().length > 0 && !composerOpen && (
                  <button
                    type="button"
                    onClick={() => setComposerOpen(true)}
                    className="flex w-full items-center justify-between gap-2 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-left text-xs cursor-pointer"
                  >
                    <span className="truncate font-semibold text-amber-800 dark:text-amber-200">
                      Unfinished draft: “{draftBody.trim().slice(0, 72)}”
                    </span>
                    <span className="shrink-0 font-bold text-amber-700 dark:text-amber-300">
                      Resume
                    </span>
                  </button>
                )}

                {feedLoading ? (
                  <div className="flex items-center justify-center py-16">
                    <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
                  </div>
                ) : displayedPosts.length === 0 ? (
                  <div className="rounded-3xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#13131F] p-10 text-center space-y-3">
                    <p className="font-display text-base font-bold">
                      {searchQuery.trim() || moodFilter !== 'all'
                        ? 'No matching drops'
                        : 'No drops here yet'}
                    </p>
                    <p className="text-xs text-[#6C6C84] dark:text-[#9898B0]">
                      {searchQuery.trim() || moodFilter !== 'all'
                        ? 'Try a different keyword or reset your vibe filter.'
                        : 'Be the first to share a video, confession, voice note, poll, or link in this vibe.'}
                    </p>
                    {searchQuery.trim() || moodFilter !== 'all' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setMoodFilter('all');
                        }}
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-black/12 dark:border-white/15 px-5 text-xs font-bold hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
                      >
                        Clear filters
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setComposerOpen(true)}
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-amber-500 px-5 text-xs font-bold text-[#0D0D14] hover:bg-amber-400 cursor-pointer"
                      >
                        <Plus size={15} />
                        <span>Create First Drop</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {displayedPosts.map((post) => {
                      const moodMeta = SECRET_MOODS.find((m) => m.id === post.mood);
                      const { visualMedia, poll, isSpoiler: postSpoiler } =
                        splitSecretMediaExtras(post.media_items);
                      const pollState = poll ? getPollVotes(post.id) : null;
                      // Touch pollRevision so votes immediately rerender
                      const totalPollVotes =
                        pollState && pollRevision >= 0
                          ? Object.values(pollState.counts).reduce((a, b) => a + b, 0)
                          : 0;
                      const isExpanded = expandedCommentsPostId === post.id;
                      const postComments = commentsByPost[post.id] ?? [];

                      return (
                        <article
                          key={post.id}
                          className="space-y-3.5 rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#13131F] p-4 sm:p-5"
                        >
                          {/* Header */}
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              {post.is_anonymous ? (
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1F1F30] text-amber-300">
                                  <VenetianMask size={19} />
                                </div>
                              ) : (
                                <Avatar
                                  src={post.author_avatar}
                                  name={post.author_name}
                                  size="md"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-sm font-bold text-[#0D0D14] dark:text-white">
                                    {post.author_name}
                                  </span>
                                  {post.author_verified && !post.is_anonymous && (
                                    <VerifiedBadge size={14} />
                                  )}
                                </div>
                                <p className="truncate text-[11px] text-[#6C6C84] dark:text-[#9898B0]">
                                  {post.is_anonymous ? 'Incognito' : `@${post.author_username}`} ·{' '}
                                  {moodMeta?.label || post.mood} · {formatTimeAgo(post.created_at)}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleToggleBookmark(post)}
                                aria-label={post.is_bookmarked ? 'Remove bookmark' : 'Save post'}
                                className={`flex h-9 w-9 items-center justify-center rounded-xl cursor-pointer ${
                                  post.is_bookmarked
                                    ? 'bg-amber-500/18 text-amber-500 dark:text-amber-300'
                                    : 'text-[#7C7C94] hover:bg-black/5 dark:hover:bg-white/8'
                                }`}
                              >
                                <Bookmark
                                  size={16}
                                  className={post.is_bookmarked ? 'fill-current' : ''}
                                />
                              </button>
                              {post.is_mine && (
                                <button
                                  type="button"
                                  onClick={() => setDeletePostId(post.id)}
                                  aria-label="Delete post"
                                  className="flex h-9 w-9 items-center justify-center rounded-xl text-[#7C7C94] hover:bg-rose-500/12 hover:text-rose-400 cursor-pointer"
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Body with in-room clickable links */}
                          {post.body && (
                            <div className="text-[#1A1A28] dark:text-[#F0F0F8]">
                              <RichTextWithInRoomLinks
                                text={post.body}
                                onOpenViewer={(payload) => handleOpenViewer(payload)}
                              />
                            </div>
                          )}

                          {/* Multi-media carousel with spoiler blur */}
                          {visualMedia.length > 0 && (
                            <SecretMediaCarousel
                              items={visualMedia}
                              isSpoiler={postSpoiler}
                              onOpenViewer={handleOpenViewer}
                              onMinimizeToMini={handleMinimizeToMini}
                            />
                          )}

                          {/* Embedded Lounge Poll */}
                          {poll && pollState && (
                            <div className="space-y-2 rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.025] dark:bg-[#191928] p-4">
                              <div className="flex items-center justify-between gap-2">
                                <p className="flex items-center gap-1.5 text-sm font-bold text-[#0D0D14] dark:text-white">
                                  <BarChart3 size={15} className="text-amber-400 shrink-0" />
                                  <span>{poll.question}</span>
                                </p>
                                <span className="shrink-0 text-[11px] font-medium text-[#6C6C84] dark:text-[#9898B0] tabular-nums">
                                  {totalPollVotes} {totalPollVotes === 1 ? 'vote' : 'votes'}
                                </span>
                              </div>
                              <div className="space-y-1.5">
                                {poll.options.map((opt) => {
                                  const count = pollState.counts[opt.id] || 0;
                                  const pct =
                                    totalPollVotes > 0
                                      ? Math.round((count / totalPollVotes) * 100)
                                      : 0;
                                  const selected = pollState.myOptionId === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => handleVotePoll(post.id, opt.id)}
                                      className={`relative w-full overflow-hidden rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors cursor-pointer ${
                                        selected
                                          ? 'border-amber-400/60 bg-amber-500/12 text-[#0D0D14] dark:text-white'
                                          : 'border-black/10 dark:border-white/10 bg-white dark:bg-[#141422] text-[#2A2A3C] dark:text-[#E2E2F0] hover:border-amber-400/40'
                                      }`}
                                    >
                                      {totalPollVotes > 0 && (
                                        <span
                                          className="pointer-events-none absolute inset-y-0 left-0 bg-amber-500/20 transition-all duration-300"
                                          style={{ width: `${pct}%` }}
                                        />
                                      )}
                                      <span className="relative flex items-center justify-between gap-2">
                                        <span>{opt.label}</span>
                                        {totalPollVotes > 0 && (
                                          <span className="tabular-nums text-[11px] font-bold">
                                            {pct}%
                                          </span>
                                        )}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* In-room link cards */}
                          {post.links.length > 0 && (
                            <div className="space-y-2.5">
                              {post.links.map((link, idx) => (
                                <SecretLinkCard
                                  key={`${post.id}-link-${idx}-${link.url}`}
                                  link={link}
                                  onOpenViewer={(payload) => handleOpenViewer(payload)}
                                  onMinimizeToMini={handleMinimizeToMini}
                                  isSaved={savedLinksUrls.has(link.url)}
                                  onToggleSaveLink={handleToggleSaveLink}
                                />
                              ))}
                            </div>
                          )}

                          {/* Reaction & comment bar */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/6 dark:border-white/8 pt-3">
                            <div className="flex flex-wrap items-center gap-1">
                              {SECRET_REACTION_EMOJIS.map((emoji) => {
                                const count = post.reactions_summary[emoji] || 0;
                                const active = post.my_reaction === emoji;
                                return (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => void handleReaction(post, emoji)}
                                    className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                                      active
                                        ? 'bg-amber-500/22 text-amber-700 dark:text-amber-300 border border-amber-400/40'
                                        : 'bg-black/4 dark:bg-white/6 hover:bg-black/8 dark:hover:bg-white/12'
                                    }`}
                                  >
                                    <span>{emoji}</span>
                                    {count > 0 && <span className="tabular-nums">{count}</span>}
                                  </button>
                                );
                              })}
                            </div>

                            <button
                              type="button"
                              onClick={() => void handleToggleComments(post.id)}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[#5A5A70] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
                            >
                              <MessageCircle size={15} />
                              <span className="tabular-nums">
                                {post.comments_count} {post.comments_count === 1 ? 'reply' : 'replies'}
                              </span>
                            </button>
                          </div>

                          {/* Expandable comments */}
                          {isExpanded && (
                            <div className="space-y-3 border-t border-black/6 dark:border-white/8 pt-3">
                              {commentLoadingPostId === post.id ? (
                                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                              ) : postComments.length === 0 ? (
                                <p className="text-xs text-[#6C6C84] dark:text-[#9898B0]">
                                  No replies yet. Start the conversation below.
                                </p>
                              ) : (
                                <div className="space-y-2">
                                  {postComments.map((c) => (
                                    <div
                                      key={c.id}
                                      className="rounded-2xl bg-black/[0.03] dark:bg-[#191928] px-3.5 py-2.5 text-xs space-y-1"
                                    >
                                      <div className="flex items-center gap-1.5 text-[11px] text-[#6C6C84] dark:text-[#9898B0]">
                                        <span className="font-bold text-[#0D0D14] dark:text-white">
                                          {c.author_name}
                                        </span>
                                        <span>· {formatTimeAgo(c.created_at)}</span>
                                      </div>
                                      <RichTextWithInRoomLinks
                                        text={c.body}
                                        onOpenViewer={(payload) => handleOpenViewer(payload)}
                                      />
                                    </div>
                                  ))}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setCommentAnon((v) => !v)}
                                  aria-label="Toggle anonymous reply"
                                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border cursor-pointer ${
                                    commentAnon
                                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-400'
                                      : 'border-black/10 dark:border-white/12 text-[#7C7C94]'
                                  }`}
                                >
                                  <VenetianMask size={15} />
                                </button>
                                <input
                                  type="text"
                                  value={commentDraft}
                                  onChange={(e) => setCommentDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                      e.preventDefault();
                                      void handleAddComment(post.id);
                                    }
                                  }}
                                  placeholder={commentAnon ? 'Reply anonymously…' : 'Write a reply…'}
                                  className="min-w-[160px] flex-1 rounded-xl border border-black/10 dark:border-white/12 bg-black/[0.02] dark:bg-[#191928] px-3 py-2 text-xs outline-none focus:border-amber-400"
                                />
                                <button
                                  type="button"
                                  disabled={commentSending || !commentDraft.trim()}
                                  onClick={() => void handleAddComment(post.id)}
                                  aria-label="Send reply"
                                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-[#0D0D14] disabled:opacity-45 cursor-pointer"
                                >
                                  <Send size={15} />
                                </button>
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* VIEW 2: MEDIA VAULT */}
            {activeView === 'vault' && (
              <SecretMediaVault
                posts={posts}
                savedLinks={savedLinks}
                onToggleSaveLink={handleToggleSaveLink}
                onOpenViewer={handleOpenViewer}
                onMinimizeToMini={handleMinimizeToMini}
              />
            )}

            {/* VIEW 3: LIVE CHILL CHAT */}
            {activeView === 'chat' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#13131F] px-3.5 py-2.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setChatAnon((v) => !v)}
                    className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 font-semibold cursor-pointer ${
                      chatAnon
                        ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                        : 'bg-black/5 dark:bg-white/6 text-[#4A4A5E] dark:text-[#C4C4D8]'
                    }`}
                  >
                    <VenetianMask size={14} />
                    <span>{chatAnon ? `Incognito as ${aliasName || 'Midnight Guest'}` : 'Chatting as yourself'}</span>
                  </button>
                  {onlineCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#6C6C84] dark:text-[#9898B0] tabular-nums">
                      <Users size={13} className="text-amber-400" />
                      {onlineCount} online
                    </span>
                  )}
                </div>

                <SecretChillChat
                  messages={chatMessages}
                  setMessages={setChatMessages}
                  userId={user?.id || 'local'}
                  authorName={myDisplayName}
                  authorUsername={myUsername}
                  authorAvatar={profile?.avatar_url ?? null}
                  isAnonymous={chatAnon}
                  aliasName={aliasName.trim() || 'Midnight Guest'}
                  typingNames={typingNames}
                  onNotifyTyping={notifyTyping}
                  onOpenViewer={(payload) => handleOpenViewer(payload)}
                  onMinimizeToMini={handleMinimizeToMini}
                  onOpenCamera={() => {
                    setCameraTarget('chat');
                    setCameraOpen(true);
                  }}
                  cameraFile={chatCameraFile}
                  onClearCameraFile={() => setChatCameraFile(null)}
                  savedLinksUrls={savedLinksUrls}
                  onToggleSaveLink={handleToggleSaveLink}
                  showToast={(msg) => showToast(msg, 'info')}
                />
              </div>
            )}
          </main>

          {/* Desktop Right Sidebar */}
          <aside className="hidden lg:flex lg:flex-col lg:gap-4">
            {/* Quick Drop */}
            <div className="space-y-3 rounded-3xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#13131F] p-5">
              <h3 className="font-display text-sm font-bold">Quick Drop</h3>
              <p className="text-xs leading-relaxed text-[#6C6C84] dark:text-[#9898B0]">
                Share videos, voice notes, polls, photos, or any URL — everything opens inside this room.
              </p>
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-xs font-bold text-[#0D0D14] hover:bg-amber-400 cursor-pointer"
              >
                <Plus size={15} />
                <span>New Post or Poll</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('vault')}
                className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-black/10 dark:border-white/12 text-xs font-semibold hover:bg-black/4 dark:hover:bg-white/6 cursor-pointer"
              >
                <Film size={14} />
                <span>Open Media Vault</span>
              </button>
            </div>

            {/* Saved Quick Links */}
            <div className="space-y-3 rounded-3xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#13131F] p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold">Saved Quick Links</h3>
                <span className="text-[11px] font-medium text-[#6C6C84] dark:text-[#9898B0] tabular-nums">
                  {savedLinks.length}
                </span>
              </div>
              {savedLinks.length === 0 ? (
                <p className="text-xs text-[#6C6C84] dark:text-[#9898B0]">
                  Bookmark any video or link card to launch it here in one tap.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {savedLinks.slice(0, 8).map((item) => (
                    <div
                      key={item.url}
                      className="flex items-center justify-between gap-2 rounded-xl bg-black/[0.03] dark:bg-[#191928] p-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenViewer({ kind: 'link', link: item.link })}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <p className="truncate text-xs font-semibold hover:text-amber-400">
                          {item.title}
                        </p>
                        <p className="truncate text-[10px] text-[#6C6C84] dark:text-[#9898B0]">
                          {item.siteName}
                        </p>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        {isPlayableMediaLink(item.link) && (
                          <button
                            type="button"
                            onClick={() => handleMinimizeToMini({ kind: 'link', link: item.link })}
                            aria-label="Play in mini-player"
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-amber-400 hover:bg-amber-500/15 cursor-pointer"
                          >
                            <PictureInPicture2 size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleSaveLink(item.link)}
                          aria-label="Remove saved link"
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#7C7C94] hover:text-rose-400 cursor-pointer"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Privacy Controls */}
            <div className="space-y-2.5 rounded-3xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#13131F] p-5">
              <h3 className="font-display text-sm font-bold">Room Privacy</h3>
              <p className="text-[11px] leading-relaxed text-[#6C6C84] dark:text-[#9898B0]">
                Press <strong className="text-[#0D0D14] dark:text-white">Shift + H</strong> or double-tap{' '}
                <strong className="text-[#0D0D14] dark:text-white">Esc</strong> to switch to Personal Notes instantly.
              </p>
              <button
                type="button"
                onClick={() => setStealthOpen(true)}
                className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-xl border border-black/10 dark:border-white/12 text-xs font-semibold hover:border-amber-400/50 cursor-pointer"
              >
                <EyeOff size={14} />
                <span>Open Stealth Notes</span>
              </button>
              <button
                type="button"
                onClick={() => setPinSetupOpen(true)}
                className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-xl border border-black/10 dark:border-white/12 text-xs font-semibold hover:border-amber-400/50 cursor-pointer"
              >
                <KeyRound size={14} />
                <span>{roomPin ? 'Update Room PIN' : 'Set Room PIN'}</span>
              </button>
            </div>
          </aside>
        </div>

        <BottomNav />
      </div>

      {/* Composer Modal */}
      {composerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create Secret Room drop"
          onClick={() => {
            if (!publishing && !uploadingFiles) setComposerOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingComposer(true);
            }}
            onDragLeave={() => setIsDraggingComposer(false)}
            onDrop={handleComposerDrop}
            className={`max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl sm:rounded-3xl border bg-white dark:bg-[#13131F] p-5 space-y-4 shadow-2xl ${
              isDraggingComposer
                ? 'border-amber-400 ring-2 ring-amber-400/40'
                : 'border-black/10 dark:border-white/12'
            }`}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold">Drop in Secret Lounge</h2>
                <p className="text-[11px] text-[#6C6C84] dark:text-[#9898B0]">
                  Paste media, drag files, add links, voice notes, or polls
                </p>
              </div>
              <button
                type="button"
                disabled={publishing || uploadingFiles}
                onClick={() => setComposerOpen(false)}
                aria-label="Close composer"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/6 dark:hover:bg-white/10 disabled:opacity-50 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Identity & Mood */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsAnonymous((v) => !v)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold cursor-pointer ${
                  isAnonymous
                    ? 'bg-amber-500/22 text-amber-700 dark:text-amber-300 border border-amber-400/45'
                    : 'bg-black/5 dark:bg-white/6 text-[#4A4A5E] dark:text-[#C4C4D8]'
                }`}
              >
                <VenetianMask size={14} />
                <span>{isAnonymous ? 'Anonymous' : 'Public Alias'}</span>
              </button>

              {isAnonymous && (
                <input
                  type="text"
                  value={aliasName}
                  onChange={(e) => setAliasName(e.target.value.slice(0, 32))}
                  placeholder="Alias name"
                  className="h-9 w-40 rounded-xl border border-black/10 dark:border-white/12 bg-black/[0.02] dark:bg-[#191928] px-3 text-xs outline-none focus:border-amber-400"
                />
              )}

              <select
                aria-label="Post mood"
                value={draftMood}
                onChange={(e) => setDraftMood(e.target.value as SecretPostMood)}
                className="h-9 rounded-xl border border-black/10 dark:border-white/12 bg-black/[0.02] dark:bg-[#191928] px-3 text-xs font-semibold outline-none"
              >
                {SECRET_MOODS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setIsSpoiler((s) => !s)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold cursor-pointer ${
                  isSpoiler
                    ? 'bg-rose-500/20 text-rose-500 dark:text-rose-300 border border-rose-400/40'
                    : 'bg-black/5 dark:bg-white/6 text-[#5A5A70] dark:text-[#A4A4BA]'
                }`}
              >
                <EyeOff size={13} />
                <span>Blur Media</span>
              </button>
            </div>

            <textarea
              value={draftBody}
              onChange={(e) => setDraftBody(e.target.value)}
              onPaste={handleComposerPaste}
              rows={4}
              placeholder="Write anything, paste a YouTube/Spotify/TikTok/X/Reddit link, or paste an image…"
              className="w-full resize-none rounded-2xl border border-black/10 dark:border-white/12 bg-black/[0.02] dark:bg-[#191928] p-3.5 text-sm leading-relaxed outline-none focus:border-amber-400"
            />

            {/* Voice Note Recorder */}
            {voiceOpen && (
              <SecretVoiceRecorder
                onAttach={(file) => {
                  setVoiceOpen(false);
                  void uploadAndAttachFiles([file]);
                }}
                onCancel={() => setVoiceOpen(false)}
              />
            )}

            {/* Poll Builder */}
            {pollEnabled && (
              <div className="space-y-2 rounded-2xl border border-amber-400/30 bg-amber-500/6 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                    Lounge Poll
                  </span>
                  <button
                    type="button"
                    onClick={() => setPollEnabled(false)}
                    className="text-xs text-[#6C6C84] hover:text-rose-400 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
                <input
                  type="text"
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder="Ask anything…"
                  className="w-full rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#161624] px-3 py-2 text-xs outline-none focus:border-amber-400"
                />
                <div className="space-y-1.5">
                  {pollOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) =>
                          setPollOptions((prev) =>
                            prev.map((o, i) => (i === idx ? e.target.value : o))
                          )
                        }
                        placeholder={`Option ${idx + 1}`}
                        className="flex-1 rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#161624] px-3 py-2 text-xs outline-none focus:border-amber-400"
                      />
                      {pollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove option"
                          className="text-[#7C7C94] hover:text-rose-400 cursor-pointer"
                        >
                          <X size={15} />
                        </button>
                      )}
                    </div>
                  ))}
                  {pollOptions.length < 4 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => [...prev, ''])}
                      className="text-xs font-semibold text-amber-600 dark:text-amber-300 hover:underline cursor-pointer"
                    >
                      + Add option
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Attached Media preview list */}
            {draftMedia.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {draftMedia.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center gap-2 rounded-xl border border-black/10 dark:border-white/12 bg-black/[0.03] dark:bg-[#1A1A29] px-3 py-1.5 text-xs"
                  >
                    <span className="max-w-[160px] truncate">{m.name || m.kind}</span>
                    <button
                      type="button"
                      onClick={() => setDraftMedia((prev) => prev.filter((item) => item.id !== m.id))}
                      aria-label="Remove media"
                      className="text-[#7C7C94] hover:text-rose-400 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Attached Links preview list */}
            {draftLinks.length > 0 && (
              <div className="space-y-1.5">
                {draftLinks.map((lnk) => (
                  <div
                    key={lnk.url}
                    className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/8 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium">
                      {lnk.siteName} · {lnk.title}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftLinks((prev) => prev.filter((item) => item.url !== lnk.url))
                      }
                      aria-label="Remove link"
                      className="text-[#7C7C94] hover:text-rose-400 cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Link Input Row */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Link2
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7C7C94]"
                />
                <input
                  type="url"
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAttachLink();
                    }
                  }}
                  placeholder="Attach YouTube, TikTok, Spotify, Drive, X, or any URL…"
                  className="min-h-[40px] w-full rounded-xl border border-black/10 dark:border-white/12 bg-black/[0.02] dark:bg-[#191928] pl-9 pr-3 text-xs outline-none focus:border-amber-400"
                />
              </div>
              <button
                type="button"
                disabled={linkAdding}
                onClick={() => void handleAttachLink()}
                className="min-h-[40px] rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 text-xs font-bold text-amber-700 dark:text-amber-300 disabled:opacity-50 cursor-pointer"
              >
                {linkAdding ? 'Checking…' : 'Add Link'}
              </button>
            </div>

            {/* Attachment Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/8 dark:border-white/10 pt-3">
              <div className="flex flex-wrap items-center gap-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,video/*,audio/*"
                  className="hidden"
                  onChange={(e) => void handleMediaFilePick(e)}
                />
                <button
                  type="button"
                  disabled={uploadingFiles}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-black/5 dark:bg-white/6 px-3 text-xs font-semibold hover:bg-black/10 dark:hover:bg-white/12 cursor-pointer"
                >
                  <ImagePlus size={15} />
                  <span>{uploadingFiles ? 'Uploading…' : 'Media'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCameraTarget('composer');
                    setCameraOpen(true);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-black/5 dark:bg-white/6 px-3 text-xs font-semibold hover:bg-black/10 dark:hover:bg-white/12 cursor-pointer"
                >
                  <Camera size={15} />
                  <span className="hidden sm:inline">Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceOpen((v) => !v)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold cursor-pointer ${
                    voiceOpen
                      ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                      : 'bg-black/5 dark:bg-white/6 hover:bg-black/10 dark:hover:bg-white/12'
                  }`}
                >
                  <Mic size={15} />
                  <span className="hidden sm:inline">Voice</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPollEnabled((v) => !v)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold cursor-pointer ${
                    pollEnabled
                      ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                      : 'bg-black/5 dark:bg-white/6 hover:bg-black/10 dark:hover:bg-white/12'
                  }`}
                >
                  <BarChart3 size={15} />
                  <span className="hidden sm:inline">Poll</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMusicPickerOpen(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-black/5 dark:bg-white/6 px-3 text-xs font-semibold hover:bg-black/10 dark:hover:bg-white/12 cursor-pointer"
                >
                  <Music2 size={15} />
                  <span className="hidden sm:inline">Track</span>
                </button>
              </div>

              <GradientButton onClick={() => void handlePublishPost()} loading={publishing}>
                Drop Post
              </GradientButton>
            </div>
          </div>
        </div>
      )}

      {/* Music Picker Modal */}
      {musicPickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setMusicPickerOpen(false)}
          className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-3xl border border-white/12 bg-[#13131F] p-5 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Attach Music Preview</h3>
              <button
                type="button"
                onClick={() => setMusicPickerOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={musicQuery}
                onChange={(e) => setMusicQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSearchMusic();
                }}
                placeholder="Search song or artist…"
                className="flex-1 rounded-xl border border-white/15 bg-white/6 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={() => void handleSearchMusic()}
                className="rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-[#0D0D14] cursor-pointer"
              >
                {musicSearching ? '…' : 'Search'}
              </button>
            </div>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {musicResults.map((track) => (
                <div
                  key={track.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white/6 p-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold">{track.title}</p>
                    <p className="truncate text-[11px] text-[#9898B0]">{track.artist}</p>
                  </div>
                  {track.previewUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftMedia((prev) => [
                          ...prev,
                          {
                            id: `track-${track.id}-${Date.now()}`,
                            url: track.previewUrl!,
                            kind: 'audio',
                            name: `${track.title} — ${track.artist}`,
                          },
                        ]);
                        setMusicPickerOpen(false);
                        showToast('Track attached!', 'success');
                      }}
                      className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-2.5 text-[11px] font-bold text-[#0D0D14] cursor-pointer"
                    >
                      <Play size={11} className="fill-current" />
                      <span>Add</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PIN Setup Modal */}
      {pinSetupOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => {
            setPinSetupOpen(false);
            setNewPinDraft('');
          }}
          className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm space-y-4 rounded-3xl border border-white/12 bg-[#13131F] p-6 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Room Passcode Lock</h3>
              <button
                type="button"
                onClick={() => {
                  setPinSetupOpen(false);
                  setNewPinDraft('');
                }}
                aria-label="Close passcode settings"
                className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-[#9898B0]">
              Set a 4–6 digit PIN to lock the Secret Room whenever you leave or trigger Stealth Notes.
            </p>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={newPinDraft}
              onChange={(e) => setNewPinDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (newPinDraft.length < 4) {
                    showToast('Use at least 4 digits.', 'error');
                    return;
                  }
                  if (user?.id) saveRoomPin(user.id, newPinDraft);
                  setRoomPin(newPinDraft);
                  setNewPinDraft('');
                  setPinSetupOpen(false);
                  showToast('Room PIN saved.', 'success');
                }
              }}
              placeholder="Enter 4–6 digits"
              className="w-full rounded-xl border border-white/15 bg-white/6 px-4 py-3 text-center text-lg tracking-[0.35em] text-white outline-none focus:border-amber-400"
            />
            <div className="flex gap-2">
              {roomPin && (
                <button
                  type="button"
                  onClick={() => {
                    if (user?.id) saveRoomPin(user.id, null);
                    setRoomPin(null);
                    setNewPinDraft('');
                    setPinSetupOpen(false);
                    showToast('Room PIN removed.', 'info');
                  }}
                  className="min-h-[42px] flex-1 rounded-xl border border-white/15 text-xs font-semibold text-rose-300 hover:bg-white/6 cursor-pointer"
                >
                  Remove PIN
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (newPinDraft.length < 4) {
                    showToast('Use at least 4 digits.', 'error');
                    return;
                  }
                  if (user?.id) saveRoomPin(user.id, newPinDraft);
                  setRoomPin(newPinDraft);
                  setNewPinDraft('');
                  setPinSetupOpen(false);
                  showToast('Room PIN saved.', 'success');
                }}
                className="min-h-[42px] flex-1 rounded-xl bg-amber-500 text-xs font-bold text-[#0D0D14] hover:bg-amber-400 cursor-pointer"
              >
                Save PIN
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Camera Modal */}
      {cameraOpen && (
        <InAppCameraModal
          open={cameraOpen}
          initialMode="photo"
          allowModeSwitch
          onClose={() => setCameraOpen(false)}
          onCapture={(result) => void handleCameraCaptured(result.file)}
        />
      )}

      {/* Theater Viewer with Queue, Speed, Loop, Bookmarks, Recent & Mini-Player */}
      <InRoomMediaViewer
        payload={viewerPayload}
        onClose={() => setViewerPayload(null)}
        queue={viewerQueue}
        queueIndex={viewerQueueIdx}
        onSelectQueueIndex={(idx) => {
          setViewerQueueIdx(idx);
          const next = viewerQueue[idx];
          if (next) {
            setViewerPayload(next);
            pushRecentItem(next);
          }
        }}
        onMinimizeToMini={handleMinimizeToMini}
        savedLinks={savedLinks}
        onToggleSaveLink={handleToggleSaveLink}
        recentItems={recentViewerItems}
        onSelectRecent={(item) => handleOpenViewer(item)}
      />

      {/* Docked Floating Mini-Player */}
      <FloatingMiniPlayer
        payload={miniPayload}
        onExpand={() => {
          if (miniPayload) {
            handleOpenViewer(miniPayload);
          }
        }}
        onClose={() => setMiniPayload(null)}
      />

      {/* Instant Stealth Disguise Overlay */}
      <SecretStealthOverlay
        open={stealthOpen}
        savedPin={roomPin}
        onUnlock={() => setStealthOpen(false)}
      />

      {/* Delete Post Confirmation Modal */}
      {deletePostId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete drop"
          onClick={() => !deletingPost && setDeletePostId(null)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[360px] space-y-4 rounded-3xl border border-white/12 bg-[#13131F] p-5 text-center text-white shadow-2xl"
          >
            <h3 className="font-display text-base font-bold">Delete this drop?</h3>
            <p className="text-xs leading-relaxed text-[#9898B0]">
              This removes the post and its media from the Secret Room permanently.
            </p>
            <div className="flex gap-2.5">
              <GradientButton
                variant="secondary"
                disabled={deletingPost}
                onClick={() => setDeletePostId(null)}
              >
                Cancel
              </GradientButton>
              <button
                type="button"
                disabled={deletingPost}
                onClick={() => void handleConfirmDeletePost()}
                className="min-h-[48px] w-full rounded-full bg-rose-600 px-5 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
              >
                {deletingPost ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </MobileShell>
  );
}
