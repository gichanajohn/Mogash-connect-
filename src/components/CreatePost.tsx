import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Film,
  GripVertical,
  ImagePlus,
  Loader2,
  MapPin,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Tag,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useIsAdmin } from '../hooks/useIsAdmin';
import { useMediaStatus } from '../hooks/useMediaStatus';
import { useMusicStatus } from '../hooks/useMusicStatus';
import { useToast } from '../hooks/useToast';
import { pauseCurrentMusic, startAudioSegment, stopAllMusic, subscribeAudioPlayback } from '../lib/audioPreview';
import { removeCachedByPrefix } from '../lib/cache';
import {
  captureVideoThumbnail,
  createFallbackVideoPoster,
  cropAndCompressPostImage,
  isImageFile,
  isVideoFile,
  readFileAsObjectOrDataUrl,
} from '../lib/imageUtils';
import {
  extractUploadErrorDetails,
  MediaUploadError,
  uploadMedia,
  validateVideoBeforeUpload,
} from '../lib/mediaUpload';
import {
  bakeFilterToBlob,
  buildEmbeddedFilterTag,
  computeFilterValues,
  DEFAULT_FILTER_STATE,
  isFilterActive,
  type ActiveFilterState,
} from '../lib/filters';
import {
  buildEmbeddedAudioTag,
  resolveSongs,
  upsertPostMusic,
  warmTrackCache,
  type MusicSelectionDraft,
} from '../lib/music';
import {
  enhanceCaptionWithAi,
  generateCaptionFromPhotoWithAi,
  moderateTextWithAi,
  type CaptionTone,
  type ModerationResult,
} from '../lib/aiEngine';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { PersonSummary } from '../lib/types';
import { Avatar } from './Avatar';
import { BottomNav } from './BottomNav';
import { GradientButton } from './GradientButton';
import { FilterOverlayLayer, FilterStrip } from './media/FilterStrip';
import { InAppCameraModal, type InAppCameraCaptureResult } from './media/InAppCameraModal';
import { ReelTrimmer } from './media/ReelTrimmer';
import { MentionInput } from './MentionInput';
import { MobileShell } from './MobileShell';
import { MusicPicker } from './music/MusicPicker';
import { VerifiedBadge } from './VerifiedBadge';

const MAX_CAPTION = 300;
const MAX_CAROUSEL_ITEMS = 10;

interface DraftMediaItem {
  id: string;
  kind: 'image' | 'video';
  file?: File;
  uploadBlob: Blob;
  previewUrl: string;
  thumbnailBlob?: Blob;
  thumbnailPreviewUrl?: string;
  durationSec?: number;
  sizeLabel: string;
  uploadStatus?: 'idle' | 'uploading' | 'done' | 'error';
  uploadProgress?: number;
  uploadedUrl?: string;
  uploadedThumbUrl?: string;
  filter?: ActiveFilterState;
}

export function CreatePost() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, profile } = useAuth();
  const { isAdmin } = useIsAdmin();
  const { showToast } = useToast();
  const { enabled: musicEnabled } = useMusicStatus();
  const { limits: mediaLimits } = useMediaStatus();

  const initialMode = searchParams.get('type') === 'reel' ? 'reel' : 'post';
  const [postMode, setPostMode] = useState<'post' | 'reel'>(initialMode);

  // Inputs
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const reelInputRef = useRef<HTMLInputElement>(null);
  const reelRecordInputRef = useRef<HTMLInputElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const [liveCameraOpen, setLiveCameraOpen] = useState(false);
  const [liveCameraMode, setLiveCameraMode] = useState<'photo' | 'video'>('photo');
  const [capturedSpeed, setCapturedSpeed] = useState<number>(1);

  // Carousel media items (up to 10 photos/videos)
  const [mediaItems, setMediaItems] = useState<DraftMediaItem[]>([]);
  const [activePreviewIdx, setActivePreviewIdx] = useState(0);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // Reel single video
  const [reelItem, setReelItem] = useState<DraftMediaItem | null>(null);
  const [audioTitle, setAudioTitle] = useState('Original Audio · Kenya Vibes');

  // Soundstripe attached music
  const [musicSelection, setMusicSelection] = useState<MusicSelectionDraft | null>(null);
  const [showMusicPicker, setShowMusicPicker] = useState(false);
  const [songAudioPlaying, setSongAudioPlaying] = useState(false);
  const [comparingOriginal, setComparingOriginal] = useState(false);

  // Extra IG fields
  const DRAFT_KEY = user ? `tc_post_draft_v1_${user.id}` : 'tc_post_draft_v1_guest';
  const promptParam = searchParams.get('prompt');
  const [caption, setCaption] = useState(() => (promptParam ? promptParam.slice(0, MAX_CAPTION) : ''));
  const [location, setLocation] = useState('');
  const [savedDraftOffer, setSavedDraftOffer] = useState<{ caption: string; location: string } | null>(null);
  const [taggedPeople, setTaggedPeople] = useState<PersonSummary[]>([]);

  // Check for saved draft on mount (only when no ?prompt= prefill is active)
  useEffect(() => {
    if (promptParam) return;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { caption?: string; location?: string };
      if ((parsed.caption && parsed.caption.trim()) || (parsed.location && parsed.location.trim())) {
        setSavedDraftOffer({
          caption: String(parsed.caption ?? ''),
          location: String(parsed.location ?? ''),
        });
      }
    } catch {
      // ignore storage errors
    }
  }, [DRAFT_KEY, promptParam]);

  // Auto-save caption/location draft so flaky mobile data never loses work
  useEffect(() => {
    if (!caption.trim() && !location.trim()) return;
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ caption, location, updatedAt: Date.now() })
      );
    } catch {
      // ignore storage errors
    }
  }, [DRAFT_KEY, caption, location]);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [tagQuery, setTagQuery] = useState('');
  const [tagResults, setTagResults] = useState<PersonSummary[]>([]);
  const [searchingTags, setSearchingTags] = useState(false);

  useEscapeKey(tagModalOpen, () => setTagModalOpen(false));

  const [commentsOff, setCommentsOff] = useState(false);
  const [hideLikes, setHideLikes] = useState(false);

  const [joinedClasses, setJoinedClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>(
    () => searchParams.get('classId') ?? ''
  );

  const [step, setStep] = useState<'pick' | 'details'>('pick');
  const [processing, setProcessing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<{
    message: string;
    statusCode?: string | number;
  } | null>(null);
  const [showErrorDetails, setShowErrorDetails] = useState(false);
  const [failedIndices, setFailedIndices] = useState<number[]>([]);
  const draftPostIdRef = useRef<string | null>(null);

  // Inline non-chatbot AI Caption Booster & Safety Check
  const [aiTone, setAiTone] = useState<CaptionTone>('punchy');
  const [aiPolishing, setAiPolishing] = useState(false);
  const [aiVisionLoading, setAiVisionLoading] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<{
    captions: string[];
    hashtags: string[];
    altText?: string;
  } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiCheckingSafety, setAiCheckingSafety] = useState(false);
  const [safetyWarning, setSafetyWarning] = useState<ModerationResult | null>(null);

  const preselectSongId = searchParams.get('songId');

  useEffect(() => {
    const unsub = subscribeAudioPlayback((st) => {
      setSongAudioPlaying(st.activeKey === 'create-post-preview' && st.playing);
    });
    return () => {
      unsub();
      stopAllMusic();
    };
  }, []);

  useEffect(() => {
    if (!musicEnabled || !preselectSongId) return;
    let cancelled = false;
    resolveSongs([preselectSongId], false)
      .then(({ tracksById }) => {
        if (cancelled) return;
        const track = tracksById[preselectSongId];
        if (!track) return;
        const cap = Math.min(30, Math.max(1, Math.floor(track.durationSec || 30)));
        setMusicSelection({
          track,
          start_sec: 0,
          clip_sec: cap,
          music_volume: 1,
          original_volume: 0.5,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [musicEnabled, preselectSongId]);

  useEffect(() => {
    if (!user || !isSupabaseConfigured) return;
    let active = true;

    supabase
      .from('class_members')
      .select('class_id, classes(id, name)')
      .eq('user_id', user.id)
      .then(({ data }) => {
        if (!active || !data) return;
        const mapped: Array<{ id: string; name: string }> = [];
        for (const row of data as Array<Record<string, unknown>>) {
          const rawCls = row.classes as
            | { id?: string; name?: string }
            | Array<{ id?: string; name?: string }>
            | null
            | undefined;
          const cls = Array.isArray(rawCls) ? rawCls[0] : rawCls;
          const id = cls?.id ? String(cls.id) : row.class_id ? String(row.class_id) : '';
          const name = cls?.name ? String(cls.name) : '';
          if (id && name) mapped.push({ id, name });
        }
        mapped.sort((a, b) => a.name.localeCompare(b.name));
        setJoinedClasses(mapped);
      });

    return () => {
      active = false;
    };
  }, [user]);

  // Search profiles for tagging
  useEffect(() => {
    if (!tagModalOpen || !isSupabaseConfigured) return;
    let cancelled = false;
    setSearchingTags(true);

    const timer = window.setTimeout(async () => {
      try {
        let query = supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url, county, is_verified')
          .limit(20);

        const q = tagQuery.trim().replace(/[%_]/g, '');
        if (q) {
          query = query.or(`username.ilike.%${q}%,display_name.ilike.%${q}%`);
        }

        const { data } = await query;
        if (cancelled) return;
        const list = ((data ?? []) as PersonSummary[]).filter((p) => p.id !== user?.id);
        list.sort((a, b) => Number(Boolean(b.is_verified)) - Number(Boolean(a.is_verified)));
        setTagResults(list);
      } catch {
        if (!cancelled) setTagResults([]);
      } finally {
        if (!cancelled) setSearchingTags(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tagModalOpen, tagQuery, user?.id]);

  const processSingleImageFile = async (file: File): Promise<DraftMediaItem> => {
    const { src, revoke } = await readFileAsObjectOrDataUrl(file);
    try {
      const { blob, previewUrl } = await cropAndCompressPostImage(src);
      return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        kind: 'image',
        file,
        uploadBlob: blob,
        previewUrl,
        sizeLabel: `${Math.max(1, Math.round(blob.size / 1024))} KB`,
        uploadStatus: 'idle',
        uploadProgress: 0,
      };
    } finally {
      revoke();
    }
  };

  const processSingleVideoFile = async (file: File): Promise<DraftMediaItem> => {
    await validateVideoBeforeUpload(file);

    let thumbBlob: Blob | undefined;
    let thumbPreview: string | undefined;
    let duration = 0;

    try {
      const thumb = await captureVideoThumbnail(file);
      thumbBlob = thumb.blob;
      thumbPreview = thumb.previewUrl;
      duration = thumb.duration;
    } catch {
      try {
        const fallback = await createFallbackVideoPoster();
        thumbBlob = fallback.blob;
        thumbPreview = fallback.previewUrl;
      } catch {
        // Proceed without poster if canvas failed
      }
    }

    if (duration > 0) {
      try {
        await validateVideoBeforeUpload(file, { durationSec: duration });
      } catch (err) {
        if (thumbPreview) URL.revokeObjectURL(thumbPreview);
        throw err;
      }
    }

    const videoUrl = URL.createObjectURL(file);
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind: 'video',
      file,
      uploadBlob: file,
      previewUrl: videoUrl,
      thumbnailBlob: thumbBlob,
      thumbnailPreviewUrl: thumbPreview,
      durationSec: duration > 0 ? Math.round(duration) : 30,
      sizeLabel: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
      uploadStatus: 'idle',
      uploadProgress: 0,
    };
  };

  const handleCarouselFilesChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = MAX_CAROUSEL_ITEMS - mediaItems.length;
    if (remainingSlots <= 0) {
      setError('You can select up to 10 photos or videos per post.');
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      showToast(`Only the first ${remainingSlots} item(s) were added (max 10).`, 'warning');
    }

    setProcessing(true);
    setError(null);
    setErrorDetails(null);
    setShowErrorDetails(false);
    try {
      const processed: DraftMediaItem[] = [];
      for (const file of toProcess) {
        if (isImageFile(file)) {
          processed.push(await processSingleImageFile(file));
        } else if (isVideoFile(file)) {
          processed.push(await processSingleVideoFile(file));
        } else {
          showToast(`Skipped unsupported file "${file.name}".`, 'warning');
        }
      }

      if (processed.length > 0) {
        setMediaItems((prev) => [...prev, ...processed]);
        setStep('details');
      }
    } catch (err) {
      console.error('UPLOAD_ERROR', err);
      setError(err instanceof Error ? err.message : 'Could not prepare one of your files.');
      setErrorDetails(extractUploadErrorDetails(err));
    } finally {
      setProcessing(false);
    }
  };

  const handleReelFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!isVideoFile(file)) {
      setError('Please pick a valid MP4, WebM, or MOV video for your Reel.');
      return;
    }

    setProcessing(true);
    setError(null);
    setErrorDetails(null);
    setShowErrorDetails(false);
    try {
      const item = await processSingleVideoFile(file);
      if (reelItem) {
        URL.revokeObjectURL(reelItem.previewUrl);
        if (reelItem.thumbnailPreviewUrl) URL.revokeObjectURL(reelItem.thumbnailPreviewUrl);
      }
      setReelItem(item);
      draftPostIdRef.current = null;
      setStep('details');
    } catch (err) {
      console.error('UPLOAD_ERROR', err);
      setError(err instanceof Error ? err.message : 'Could not load that video.');
      setErrorDetails(extractUploadErrorDetails(err));
    } finally {
      setProcessing(false);
    }
  };

  const handleLiveCameraCapture = async (result: InAppCameraCaptureResult) => {
    setProcessing(true);
    setError(null);
    setErrorDetails(null);
    setShowErrorDetails(false);
    try {
      const initialFilter =
        result.filterId && result.filterId !== 'normal'
          ? {
              presetId: result.filterId,
              intensity: 100,
              adjustments: { ...DEFAULT_FILTER_STATE.adjustments },
            }
          : undefined;

      if (result.kind === 'video') {
        setCapturedSpeed(result.speed || 1);
        const item = await processSingleVideoFile(result.file);
        const enriched: DraftMediaItem = {
          ...item,
          durationSec: result.durationSec || item.durationSec,
          filter: initialFilter,
        };
        if (postMode === 'reel') {
          if (reelItem) {
            URL.revokeObjectURL(reelItem.previewUrl);
            if (reelItem.thumbnailPreviewUrl) URL.revokeObjectURL(reelItem.thumbnailPreviewUrl);
          }
          setReelItem(enriched);
          draftPostIdRef.current = null;
        } else {
          setMediaItems((prev) => [...prev, enriched].slice(0, MAX_CAROUSEL_ITEMS));
        }
        setStep('details');
      } else {
        const item = await processSingleImageFile(result.file);
        setMediaItems((prev) => [...prev, item].slice(0, MAX_CAROUSEL_ITEMS));
        setStep('details');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare your capture.');
      setErrorDetails(extractUploadErrorDetails(err));
    } finally {
      setProcessing(false);
    }
  };

  const handleTrimApplied = (trimmedBlob: Blob, startSec: number, endSec: number) => {
    const newUrl = URL.createObjectURL(trimmedBlob);
    const nextDuration = Math.max(1, Math.round(endSec - startSec));
    const nextFile = new File([trimmedBlob], `trimmed-${Date.now()}.webm`, {
      type: trimmedBlob.type || 'video/webm',
    });
    const nextSize = `${(trimmedBlob.size / (1024 * 1024)).toFixed(1)} MB`;

    if (postMode === 'reel' && reelItem) {
      URL.revokeObjectURL(reelItem.previewUrl);
      setReelItem({
        ...reelItem,
        file: nextFile,
        uploadBlob: trimmedBlob,
        previewUrl: newUrl,
        durationSec: nextDuration,
        sizeLabel: nextSize,
        uploadedUrl: undefined,
        uploadStatus: 'idle',
      });
    } else if (mediaItems[activePreviewIdx]?.kind === 'video') {
      const old = mediaItems[activePreviewIdx];
      URL.revokeObjectURL(old.previewUrl);
      setMediaItems((prev) =>
        prev.map((m, idx) =>
          idx === activePreviewIdx
            ? {
                ...m,
                file: nextFile,
                uploadBlob: trimmedBlob,
                previewUrl: newUrl,
                durationSec: nextDuration,
                sizeLabel: nextSize,
                uploadedUrl: undefined,
                uploadStatus: 'idle',
              }
            : m
        )
      );
    }
    showToast(`Trimmed to ${nextDuration}s!`, 'success');
  };

  const removeMediaAt = (idx: number) => {
    draftPostIdRef.current = null;
    setMediaItems((prev) => {
      const target = prev[idx];
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        if (target.thumbnailPreviewUrl) URL.revokeObjectURL(target.thumbnailPreviewUrl);
      }
      const next = prev.filter((_, i) => i !== idx);
      if (next.length === 0) setStep('pick');
      else if (activePreviewIdx >= next.length) setActivePreviewIdx(next.length - 1);
      return next;
    });
  };

  const moveMediaItem = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= mediaItems.length || fromIdx === toIdx) return;
    setMediaItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
    setActivePreviewIdx(toIdx);
  };

  const toggleTaggedPerson = (person: PersonSummary) => {
    setTaggedPeople((prev) => {
      const exists = prev.some((p) => p.id === person.id);
      if (exists) return prev.filter((p) => p.id !== person.id);
      if (prev.length >= 10) {
        showToast('You can tag up to 10 people per post.', 'warning');
        return prev;
      }
      return [...prev, person];
    });
  };

  const executePublish = async (retryFailedOnly = false) => {
    if (!user || uploading) return;

    if (postMode === 'reel' && !reelItem) {
      setError('Please select a video for your Reel.');
      return;
    }
    if (postMode === 'post' && mediaItems.length === 0) {
      setError('Please select at least 1 photo or video.');
      return;
    }

    let activeUserId = user.id;

    if (isSupabaseConfigured) {
      let {
        data: { session },
        error: sessionErr,
      } = await supabase.auth.getSession();

      const expiresSoon =
        typeof session?.expires_at === 'number' &&
        session.expires_at * 1000 <= Date.now() + 90_000;

      if (sessionErr || !session?.user || expiresSoon) {
        const refreshed = await supabase.auth.refreshSession();
        if (!refreshed.error && refreshed.data.session?.user) {
          session = refreshed.data.session;
          sessionErr = null;
        }
      }

      if (sessionErr || !session?.user) {
        setError('Please log in again');
        showToast('Please log in again', 'error');
        navigate('/login', { replace: true });
        return;
      }
      activeUserId = session.user.id;
    }

    setUploading(true);
    setUploadProgress(5);
    setError(null);
    setErrorDetails(null);
    setShowErrorDetails(false);
    if (!retryFailedOnly) {
      setFailedIndices([]);
    }

    try {
      const stamp = Date.now();

      if (postMode === 'reel' && reelItem) {
        let finalVideoUrl = reelItem.uploadedUrl || reelItem.previewUrl;
        let finalThumbUrl =
          reelItem.uploadedThumbUrl || reelItem.thumbnailPreviewUrl || reelItem.previewUrl;

        if (isSupabaseConfigured) {
          if (!reelItem.uploadedUrl) {
            setReelItem((prev) =>
              prev ? { ...prev, uploadStatus: 'uploading', uploadProgress: 5 } : prev
            );
            try {
              finalVideoUrl = await uploadMedia(
                reelItem.uploadBlob,
                'post_media',
                (pct) => {
                  setUploadProgress(Math.round(5 + pct * 0.7));
                  setReelItem((prev) =>
                    prev ? { ...prev, uploadStatus: 'uploading', uploadProgress: pct } : prev
                  );
                },
                { fileName: reelItem.file?.name || 'reel.mp4' }
              );
              setReelItem((prev) =>
                prev
                  ? {
                      ...prev,
                      uploadStatus: 'done',
                      uploadProgress: 100,
                      uploadedUrl: finalVideoUrl,
                    }
                  : prev
              );
            } catch (vidErr) {
              setReelItem((prev) =>
                prev ? { ...prev, uploadStatus: 'error', uploadProgress: 0 } : prev
              );
              setFailedIndices([0]);
              throw vidErr;
            }
          }

          setUploadProgress(78);
          if (reelItem.thumbnailBlob && !reelItem.uploadedThumbUrl) {
            try {
              finalThumbUrl = await uploadMedia(
                reelItem.thumbnailBlob,
                'post_media',
                undefined,
                { fileName: 'reel-thumb.jpg' }
              );
              setReelItem((prev) =>
                prev ? { ...prev, uploadedThumbUrl: finalThumbUrl } : prev
              );
            } catch {
              finalThumbUrl = finalVideoUrl;
            }
          }

          setUploadProgress(86);
          const reelFilterTag = reelItem.filter ? buildEmbeddedFilterTag(reelItem.filter) : '';
          const reelAudioTag =
            musicEnabled && musicSelection ? buildEmbeddedAudioTag(musicSelection) : '';
          if (musicEnabled && musicSelection) {
            warmTrackCache(musicSelection.track);
          }
          const finalReelCaption =
            [caption.trim(), reelFilterTag, reelAudioTag].filter(Boolean).join(' ') || null;
          let postId = draftPostIdRef.current;
          if (!postId) {
            const { data: createdPost, error: postErr } = await supabase
              .from('posts')
              .insert({
                user_id: activeUserId,
                media_url: finalThumbUrl,
                caption: finalReelCaption,
                location: location.trim().slice(0, 60) || null,
                is_reel: true,
                comments_off: commentsOff,
                hide_likes: hideLikes,
                class_id: selectedClassId || null,
              })
              .select('id')
              .single();

            if (postErr) throw postErr;
            postId = String(createdPost.id);
            draftPostIdRef.current = postId;
          }

          const resolvedPostId = postId;
          const { error: reelMediaErr } = await supabase.from('post_media').insert({
            post_id: resolvedPostId,
            url: finalVideoUrl,
            kind: 'video',
            position: 0,
          });
          if (reelMediaErr) throw reelMediaErr;

          const insertedPost = { id: resolvedPostId };

          if (taggedPeople.length > 0) {
            await supabase.from('post_tags').insert(
              taggedPeople.map((p) => ({
                post_id: insertedPost.id,
                user_id: p.id,
              }))
            );
          }

          if (musicEnabled && musicSelection) {
            const draftMusic = musicSelection;
            try {
              await upsertPostMusic(insertedPost.id, draftMusic);
            } catch {
              // Embedded [audio:...] tag in caption already preserves playback & metadata
            }
          }
        }

        try {
          const reelAudioTag =
            musicEnabled && musicSelection ? buildEmbeddedAudioTag(musicSelection) : '';
          const localReel = {
            id: `user-reel-${stamp}`,
            userId: user.id,
            username: profile?.username || user.email?.split('@')[0] || 'you',
            displayName: profile?.display_name || 'You',
            avatarUrl: profile?.avatar_url || null,
            videoUrl: finalVideoUrl,
            caption:
              [
                caption.trim() || 'My new reel on Theophilux Connect 🔥',
                reelItem.filter ? buildEmbeddedFilterTag(reelItem.filter) : '',
                reelAudioTag,
              ]
                .filter(Boolean)
                .join(' '),
            audioTitle:
              musicSelection?.track.title || audioTitle.trim() || 'Original Audio',
            audioArtist: musicSelection?.track.artist || profile?.display_name || 'You',
            audioCoverUrl:
              musicSelection?.track.artwork || profile?.avatar_url || undefined,
            audioUrl: musicSelection?.track.previewUrl || undefined,
            likesCount: 0,
            commentsCount: 0,
            sharesCount: 0,
            likedByMe: false,
            savedByMe: false,
            isFollowing: false,
            county: profile?.county || 'Nairobi',
          };
          const rawExisting = localStorage.getItem('theophilux_user_reels');
          const existing = rawExisting ? JSON.parse(rawExisting) : [];
          localStorage.setItem('theophilux_user_reels', JSON.stringify([localReel, ...existing]));
        } catch {}

        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch {}
        removeCachedByPrefix('feed_');
        window.dispatchEvent(new CustomEvent('tc:feed-refresh'));
        setFailedIndices([]);
        setUploadProgress(100);
        showToast('Reel published! 🎬🔥', 'success');
        navigate('/reels', { replace: true });
        return;
      }

      // Carousel / Single Post upload
      const uploadedUrls: Array<string | undefined> = mediaItems.map((m) => m.uploadedUrl);
      let firstThumbUrl: string | undefined = mediaItems[0]?.uploadedThumbUrl;

      if (isSupabaseConfigured) {
        const total = mediaItems.length;
        const nextFailed: number[] = [];
        let firstFriendlyError: string | null = null;

        for (let i = 0; i < total; i++) {
          const item = mediaItems[i];
          if (item.uploadedUrl && (!retryFailedOnly || item.uploadStatus === 'done')) {
            uploadedUrls[i] = item.uploadedUrl;
            if (i === 0 && item.kind === 'video' && item.thumbnailBlob && !firstThumbUrl) {
              try {
                firstThumbUrl = await uploadMedia(item.thumbnailBlob, 'post_media', undefined, {
                  fileName: 'thumb.jpg',
                });
                setMediaItems((prev) =>
                  prev.map((m, idx) =>
                    idx === i ? { ...m, uploadedThumbUrl: firstThumbUrl } : m
                  )
                );
              } catch {
                firstThumbUrl = item.uploadedUrl;
              }
            }
            continue;
          }

          setMediaItems((prev) =>
            prev.map((m, idx) =>
              idx === i ? { ...m, uploadStatus: 'uploading', uploadProgress: 5 } : m
            )
          );

          try {
            const fileName =
              item.kind === 'video'
                ? item.file?.name || `video-${i}.mp4`
                : `photo-${i}.jpg`;

            let blobToUpload = item.uploadBlob;
            if (item.kind === 'image' && item.filter && isFilterActive(item.filter)) {
              try {
                blobToUpload = await bakeFilterToBlob(item.previewUrl, item.filter);
              } catch {
                blobToUpload = item.uploadBlob;
              }
            }

            const publicUrl = await uploadMedia(
              blobToUpload,
              'post_media',
              (pct) => {
                setMediaItems((prev) =>
                  prev.map((m, idx) =>
                    idx === i ? { ...m, uploadStatus: 'uploading', uploadProgress: pct } : m
                  )
                );
                const overall = Math.round(10 + ((i + pct / 100) / total) * 65);
                setUploadProgress(Math.min(78, overall));
              },
              { fileName }
            );

            uploadedUrls[i] = publicUrl;

            let thumbPublicUrl = item.uploadedThumbUrl;
            if (i === 0 && item.kind === 'video' && item.thumbnailBlob && !thumbPublicUrl) {
              try {
                thumbPublicUrl = await uploadMedia(item.thumbnailBlob, 'post_media', undefined, {
                  fileName: 'thumb.jpg',
                });
              } catch {
                thumbPublicUrl = publicUrl;
              }
              firstThumbUrl = thumbPublicUrl;
            }

            setMediaItems((prev) =>
              prev.map((m, idx) =>
                idx === i
                  ? {
                      ...m,
                      uploadStatus: 'done',
                      uploadProgress: 100,
                      uploadedUrl: publicUrl,
                      uploadedThumbUrl: thumbPublicUrl,
                    }
                  : m
              )
            );
          } catch (fileErr) {
            console.error('UPLOAD_ERROR', fileErr);
            nextFailed.push(i);
            if (!firstFriendlyError) {
              firstFriendlyError =
                fileErr instanceof MediaUploadError
                  ? fileErr.message
                  : 'Some files could not upload. Check your connection and retry.';
              setErrorDetails(extractUploadErrorDetails(fileErr));
            }
            setMediaItems((prev) =>
              prev.map((m, idx) =>
                idx === i ? { ...m, uploadStatus: 'error', uploadProgress: 0 } : m
              )
            );
          }
        }

        if (nextFailed.length > 0) {
          setFailedIndices(nextFailed);
          setError(firstFriendlyError || 'Some files failed to upload.');
          setUploadProgress(0);
          return;
        }

        setFailedIndices([]);
        const uploadedMedia: Array<{ url: string; kind: 'image' | 'video'; position: number }> =
          mediaItems.map((item, idx) => {
            const url = uploadedUrls[idx];
            if (!url || url.startsWith('blob:')) {
              throw new MediaUploadError(
                'upload_failed',
                'One or more media items did not finish uploading. Please retry.'
              );
            }
            return {
              url,
              kind: item.kind,
              position: idx,
            };
          });

        const coverMediaUrl =
          mediaItems[0].kind === 'video'
            ? firstThumbUrl && !firstThumbUrl.startsWith('blob:')
              ? firstThumbUrl
              : uploadedMedia[0].url
            : uploadedMedia[0].url;

        setUploadProgress(82);
        const firstVideoFilter = mediaItems.find((m) => m.kind === 'video' && m.filter)?.filter;
        const postFilterTag = firstVideoFilter ? buildEmbeddedFilterTag(firstVideoFilter) : '';
        const postAudioTag =
          musicEnabled && musicSelection ? buildEmbeddedAudioTag(musicSelection) : '';
        if (musicEnabled && musicSelection) {
          warmTrackCache(musicSelection.track);
        }
        const finalCaption = [caption.trim(), postFilterTag, postAudioTag].filter(Boolean).join(' ');

        let postId = draftPostIdRef.current;
        if (!postId) {
          const { data: createdPost, error: postErr } = await supabase
            .from('posts')
            .insert({
              user_id: activeUserId,
              media_url: coverMediaUrl,
              caption: finalCaption || null,
              location: location.trim().slice(0, 60) || null,
              is_reel: false,
              comments_off: commentsOff,
              hide_likes: hideLikes,
              class_id: selectedClassId || null,
            })
            .select('id')
            .single();

          if (postErr) throw postErr;
          postId = String(createdPost.id);
          draftPostIdRef.current = postId;
        }
        const insertedPost = { id: postId };

        setUploadProgress(90);
        if (uploadedMedia.length > 0) {
          const { error: mediaErr } = await supabase.from('post_media').insert(
            uploadedMedia.map((m) => ({
              post_id: insertedPost.id,
              url: m.url,
              kind: m.kind,
              position: m.position,
            }))
          );
          if (mediaErr) throw mediaErr;
        }

        if (taggedPeople.length > 0) {
          await supabase.from('post_tags').insert(
            taggedPeople.map((p) => ({
              post_id: insertedPost.id,
              user_id: p.id,
            }))
          );
        }

        if (musicEnabled && musicSelection) {
          const draftMusic = musicSelection;
          try {
            await upsertPostMusic(insertedPost.id, draftMusic);
          } catch {
            // Embedded [audio:...] tag in posts.caption already preserves song metadata & playback
          }
        }
      } else {
        const firstVideoFilter = mediaItems.find((m) => m.kind === 'video' && m.filter)?.filter;
        const postFilterTag = firstVideoFilter ? buildEmbeddedFilterTag(firstVideoFilter) : '';
        const postAudioTag =
          musicEnabled && musicSelection ? buildEmbeddedAudioTag(musicSelection) : '';
        if (musicEnabled && musicSelection) {
          warmTrackCache(musicSelection.track);
        }
        const finalCaption = [caption.trim(), postFilterTag, postAudioTag].filter(Boolean).join(' ');
        const localPost = {
          id: `local-post-${stamp}`,
          user_id: user.id,
          username: profile?.username || 'you',
          display_name: profile?.display_name || 'You',
          avatar_url: profile?.avatar_url || null,
          county: profile?.county || 'Nairobi',
          location: location.trim() || null,
          media_url: mediaItems[0].thumbnailPreviewUrl || mediaItems[0].previewUrl,
          media: mediaItems.map((m, idx) => ({
            url: m.previewUrl,
            kind: m.kind,
            position: idx,
          })),
          caption: finalCaption || null,
          audio_title: musicEnabled && musicSelection ? musicSelection.track.title : null,
          audio_artist: musicEnabled && musicSelection ? musicSelection.track.artist : null,
          audio_url: musicEnabled && musicSelection ? musicSelection.track.previewUrl : null,
          comments_off: commentsOff,
          hide_likes: hideLikes,
          created_at: new Date().toISOString(),
          likes_count: 0,
          comments_count: 0,
          liked_by_me: false,
          saved_by_me: false,
        };
        try {
          const raw = localStorage.getItem('theophilux_user_posts');
          const parsed = raw ? JSON.parse(raw) : [];
          const existing = Array.isArray(parsed) ? parsed : [];
          localStorage.setItem('theophilux_user_posts', JSON.stringify([localPost, ...existing]));
        } catch {
          // ignore storage quota or corrupted local cache errors
        }
      }

      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {}
      removeCachedByPrefix('feed_');
      window.dispatchEvent(new CustomEvent('tc:feed-refresh'));
      draftPostIdRef.current = null;
      setUploadProgress(100);
      showToast(
        mediaItems.length > 1
          ? `Carousel (${mediaItems.length} slides) shared! 🔥`
          : 'Post shared with the squad! 🔥',
        'success'
      );
      navigate(selectedClassId ? `/classes/${selectedClassId}` : '/home', { replace: true });
    } catch (err) {
      const details = extractUploadErrorDetails(err);
      const isRlsErr =
        String(details.statusCode ?? '') === '42501' ||
        details.message.toLowerCase().includes('row-level security');
      if (isRlsErr) {
        console.error('POST_PUBLISH_ERROR', err);
      } else {
        console.error('UPLOAD_ERROR', err);
      }
      const friendly =
        err instanceof MediaUploadError
          ? err.message
          : isRlsErr
          ? isAdmin
            ? 'Your media uploaded, but a database permission/trigger rule (42501) blocked saving the post.'
            : 'Could not save your post right now. Please try again in a moment.'
          : 'Could not upload your media right now. Check your connection and try again.';
      setError(friendly);
      setErrorDetails(details);
      setUploadProgress(0);
    } finally {
      setUploading(false);
    }
  };

  const handleAiPolishCaption = async (overrideTone?: CaptionTone) => {
    const toneToUse = overrideTone ?? aiTone;
    if (overrideTone) setAiTone(overrideTone);
    const trimmed = caption.trim();
    if (!trimmed) {
      setAiError('Type a few words first so AI can rewrite your caption.');
      return;
    }
    setAiPolishing(true);
    setAiError(null);
    try {
      const result = await enhanceCaptionWithAi({
        caption: trimmed,
        tone: toneToUse,
        location: location.trim() || undefined,
        mediaKind: postMode,
      });
      setAiSuggestions(result);
    } catch (err) {
      setAiSuggestions(null);
      setAiError(err instanceof Error ? err.message : 'Could not polish caption right now.');
    } finally {
      setAiPolishing(false);
    }
  };

  const handleAiCaptionFromPhoto = async (overrideTone?: CaptionTone) => {
    const toneToUse = overrideTone ?? aiTone;
    if (overrideTone) setAiTone(overrideTone);
    const activeItem = postMode === 'reel' ? reelItem : mediaItems[activePreviewIdx] ?? mediaItems[0];
    const imageSrc =
      activeItem?.kind === 'video' ? activeItem.thumbnailPreviewUrl : activeItem?.previewUrl;
    if (!imageSrc) {
      setAiError('Select a photo or video frame first so AI can see it.');
      return;
    }
    setAiVisionLoading(true);
    setAiError(null);
    try {
      const result = await generateCaptionFromPhotoWithAi({
        imageSrc,
        tone: toneToUse,
        hint: caption.trim() || undefined,
        location: location.trim() || undefined,
      });
      setAiSuggestions(result);
    } catch (err) {
      setAiSuggestions(null);
      setAiError(err instanceof Error ? err.message : 'Could not analyze photo right now.');
    } finally {
      setAiVisionLoading(false);
    }
  };

  const handlePublish = async () => {
    const trimmed = caption.trim();
    if (trimmed && !uploading && !aiCheckingSafety) {
      setAiCheckingSafety(true);
      setSafetyWarning(null);
      try {
        const verdict = await moderateTextWithAi({ text: trimmed, context: 'post' });
        if (!verdict.safe) {
          setSafetyWarning(verdict);
          setAiCheckingSafety(false);
          return;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('THEOPHILUX_GEMINI_API_KEY') || msg.includes('GEMINI_API_KEY')) {
          // Key not attached yet — let user post normally without faking an AI verdict
          showToast('AI safety check unavailable right now.', 'info');
        }
      } finally {
        setAiCheckingSafety(false);
      }
    }
    void executePublish(false);
  };

  const handleRetryFailed = () => {
    void executePublish(true);
  };

  const displayName = profile?.display_name || user?.user_metadata?.display_name || 'You';
  const username = profile?.username || user?.user_metadata?.username || 'member';
  const currentCarouselItem = mediaItems[activePreviewIdx] ?? mediaItems[0];

  const hasVideoInPost = useMemo(() => {
    if (postMode === 'reel') return Boolean(reelItem);
    return mediaItems.some((m) => m.kind === 'video');
  }, [mediaItems, postMode, reelItem]);

  const maxClipSec = useMemo(() => {
    if (postMode === 'reel') {
      return Math.min(90, Math.max(1, Math.round(reelItem?.durationSec || 60)));
    }
    const videoDur = mediaItems.find((m) => m.kind === 'video')?.durationSec;
    if (videoDur && videoDur > 0) {
      return Math.min(90, Math.max(1, Math.round(videoDur)));
    }
    return 30;
  }, [mediaItems, postMode, reelItem?.durationSec]);

  return (
    <MobileShell withBottomNavPadding>
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleCarouselFilesChange}
        className="hidden"
      />
      <input
        ref={mediaInputRef}
        type="file"
        accept="image/*,video/mp4,video/webm,video/quicktime,video/*"
        multiple
        onChange={handleCarouselFilesChange}
        className="hidden"
      />
      <input
        ref={reelInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/*"
        onChange={handleReelFileChange}
        className="hidden"
      />
      <input
        ref={reelRecordInputRef}
        type="file"
        accept="video/*"
        capture="environment"
        onChange={handleReelFileChange}
        className="hidden"
      />

      <div className="flex flex-1 flex-col px-5 pt-5 pb-6">
        <header className="flex items-center justify-between pb-3 border-b border-black/6 dark:border-white/8">
          <button
            type="button"
            onClick={() => {
              if (step === 'details') setStep('pick');
              else navigate('/home');
            }}
            aria-label="Go back"
            className="flex h-11 w-11 -ml-2 items-center justify-center rounded-full text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="font-display text-base font-bold">
            {postMode === 'reel' ? 'Create Reel 🎬' : 'New Post 📸'}
          </h1>
          <div className="w-11" aria-hidden="true" />
        </header>

        {/* Mode Toggle: Post (Carousel) vs Reel */}
        {step === 'pick' && (
          <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-2xl bg-black/6 dark:bg-[#15151F] p-1 border border-black/5 dark:border-white/8">
            <button
              type="button"
              onClick={() => {
                setPostMode('post');
                setError(null);
              }}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                postMode === 'post'
                  ? 'bg-brand-gradient text-white shadow-brand-glow'
                  : 'text-[#525266] dark:text-[#9898B0]'
              }`}
            >
              <ImagePlus size={15} />
              <span>Post / Carousel</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPostMode('reel');
                setError(null);
              }}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                postMode === 'reel'
                  ? 'bg-brand-gradient text-white shadow-brand-glow'
                  : 'text-[#525266] dark:text-[#9898B0]'
              }`}
            >
              <Film size={15} />
              <span>Reel</span>
            </button>
          </div>
        )}

        <main className="mt-4 flex flex-1 flex-col space-y-5">
          {step === 'pick' && (
            <div className="my-auto rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-6 text-center space-y-5">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-brand-glow">
                {processing ? (
                  <Loader2 size={28} className="animate-spin" />
                ) : postMode === 'reel' ? (
                  <Film size={28} />
                ) : (
                  <Sparkles size={28} />
                )}
              </div>

              <div className="space-y-1.5">
                <h2 className="font-display text-xl font-bold">
                  {postMode === 'reel' ? 'Share a Video Reel 🎬' : 'Create a Post or Carousel ✨'}
                </h2>
                <p className="text-sm text-[#525266] dark:text-[#B4B4C7]">
                  {postMode === 'reel'
                    ? `Pick or record a vertical video up to 60 seconds (max ${mediaLimits.videoMB} MB).`
                    : 'Select up to 10 photos or videos, reorder slides, tag friends, and add music.'}
                </p>
              </div>

              {postMode === 'reel' ? (
                <div className="space-y-2.5 pt-1">
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => {
                        setLiveCameraMode('video');
                        setLiveCameraOpen(true);
                      }}
                      className="flex min-h-[52px] items-center justify-center gap-2 rounded-full border border-black/10 dark:border-white/12 bg-black/[0.03] dark:bg-white/[0.04] px-4 text-sm font-semibold hover:border-[#EC4899]/60 cursor-pointer"
                    >
                      <Camera size={18} className="text-[#EC4899]" />
                      <span>Live Camera</span>
                    </button>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => reelInputRef.current?.click()}
                      className="flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-brand-gradient px-4 text-sm font-bold text-white shadow-brand-glow cursor-pointer"
                    >
                      <Video size={18} />
                      <span>Pick video</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/studio')}
                    className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full border border-[#EC4899]/35 bg-[#EC4899]/10 px-4 text-xs font-bold text-[#EC4899] hover:bg-[#EC4899]/15 cursor-pointer"
                  >
                    <Film size={15} />
                    <span>Open Video Studio (Multi-clip, Captions & Templates)</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => {
                      setLiveCameraMode('photo');
                      setLiveCameraOpen(true);
                    }}
                    className="flex min-h-[52px] items-center justify-center gap-2 rounded-full border border-black/10 dark:border-white/12 bg-black/[0.03] dark:bg-white/[0.04] px-4 text-sm font-semibold hover:border-[#EC4899]/60 cursor-pointer"
                  >
                    <Camera size={18} className="text-[#EC4899]" />
                    <span>Live Camera</span>
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => mediaInputRef.current?.click()}
                    className="flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-brand-gradient px-4 text-sm font-bold text-white shadow-brand-glow cursor-pointer"
                  >
                    <ImagePlus size={18} />
                    <span>Gallery (1–10)</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {step === 'details' && (
            <div className="space-y-4">
              {/* Preview Card */}
              <div className="overflow-hidden rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F]">
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <Avatar src={profile?.avatar_url} name={displayName} size="sm" ring />
                    <div>
                      <p className="flex items-center gap-1 text-xs font-bold">
                        <span>{username}</span>
                        {profile?.is_verified && <VerifiedBadge size={12} />}
                      </p>
                      <p className="text-[11px] text-[#76768C] dark:text-[#9898B0]">
                        {location.trim() || profile?.county || 'Kenya'} ·{' '}
                        {postMode === 'reel'
                          ? 'Reel 🎬'
                          : mediaItems.length > 1
                          ? `${activePreviewIdx + 1}/${mediaItems.length}`
                          : 'Post'}
                      </p>
                    </div>
                  </div>
                  {postMode === 'reel' && reelItem ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500 tabular-nums">
                      <Volume2 size={13} /> {reelItem.sizeLabel}
                    </span>
                  ) : currentCarouselItem ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500 tabular-nums">
                      <Check size={12} /> {currentCarouselItem.sizeLabel}
                    </span>
                  ) : null}
                </div>

                <div className="aspect-[4/5] w-full bg-black overflow-hidden relative flex items-center justify-center">
                  {(() => {
                    const activeItem = postMode === 'reel' ? reelItem : currentCarouselItem;
                    const activeFilter = activeItem?.filter ?? DEFAULT_FILTER_STATE;
                    const computed = computeFilterValues(activeFilter);
                    const applyFilter = isFilterActive(activeFilter) && !comparingOriginal;
                    const filterStyle = applyFilter ? { filter: computed.cssFilter } : undefined;

                    return (
                      <>
                        {postMode === 'reel' && reelItem ? (
                          <>
                            {reelItem.thumbnailPreviewUrl && (
                              <img
                                src={reelItem.thumbnailPreviewUrl}
                                alt=""
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0 h-full w-full scale-115 object-cover blur-2xl opacity-50"
                              />
                            )}
                            <video
                              ref={previewVideoRef}
                              src={reelItem.previewUrl}
                              poster={reelItem.thumbnailPreviewUrl}
                              preload="metadata"
                              controls
                              autoPlay
                              playsInline
                              style={filterStyle}
                              className="relative h-full w-full object-contain"
                            />
                          </>
                        ) : currentCarouselItem?.kind === 'video' ? (
                          <>
                            {currentCarouselItem.thumbnailPreviewUrl && (
                              <img
                                src={currentCarouselItem.thumbnailPreviewUrl}
                                alt=""
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0 h-full w-full scale-115 object-cover blur-2xl opacity-50"
                              />
                            )}
                            <video
                              ref={previewVideoRef}
                              src={currentCarouselItem.previewUrl}
                              poster={currentCarouselItem.thumbnailPreviewUrl}
                              preload="metadata"
                              controls
                              playsInline
                              style={filterStyle}
                              className="relative h-full w-full object-contain"
                            />
                          </>
                        ) : currentCarouselItem ? (
                          <>
                            <img
                              src={currentCarouselItem.previewUrl}
                              alt=""
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 h-full w-full scale-115 object-cover blur-2xl opacity-50"
                            />
                            <img
                              src={currentCarouselItem.previewUrl}
                              alt="Selected preview"
                              style={filterStyle}
                              className="relative h-full w-full object-contain"
                            />
                          </>
                        ) : null}

                        {applyFilter && (
                          <FilterOverlayLayer
                            overlay={computed.overlay}
                            overlayOpacity={computed.overlayOpacity}
                            fade={computed.fade}
                            vignette={computed.vignette}
                            coolTintOpacity={computed.coolTintOpacity}
                            warmTintOpacity={computed.warmTintOpacity}
                          />
                        )}

                        {activeItem && isFilterActive(activeFilter) && (
                          <button
                            type="button"
                            onPointerDown={() => setComparingOriginal(true)}
                            onPointerUp={() => setComparingOriginal(false)}
                            onPointerLeave={() => setComparingOriginal(false)}
                            onPointerCancel={() => setComparingOriginal(false)}
                            className="absolute bottom-3 right-3 z-20 rounded-full bg-black/65 px-2.5 py-1 text-[10.5px] font-bold text-white backdrop-blur-md cursor-pointer select-none"
                          >
                            {comparingOriginal ? 'Original' : 'Hold: Original'}
                          </button>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* Instagram-Style Top Filters & Adjust Studio */}
              {(() => {
                const activeItem = postMode === 'reel' ? reelItem : currentCarouselItem;
                const thumbSrc =
                  activeItem?.kind === 'video'
                    ? activeItem.thumbnailPreviewUrl || ''
                    : activeItem?.previewUrl || '';
                if (!activeItem) return null;
                return (
                  <FilterStrip
                    previewSrc={thumbSrc || undefined}
                    allowAdjust={activeItem.kind === 'image'}
                    value={activeItem.filter ?? DEFAULT_FILTER_STATE}
                    onChange={(nextFilter) => {
                      if (postMode === 'reel') {
                        setReelItem((prev) => (prev ? { ...prev, filter: nextFilter } : prev));
                      } else {
                        setMediaItems((prev) =>
                          prev.map((m, idx) =>
                            idx === activePreviewIdx
                              ? { ...m, filter: nextFilter, uploadedUrl: undefined, uploadStatus: 'idle' }
                              : m
                          )
                        );
                      }
                    }}
                  />
                );
              })()}

              {/* Interactive Filmstrip Reel / Video Trimmer */}
              {(() => {
                const activeVid =
                  postMode === 'reel'
                    ? reelItem
                    : currentCarouselItem?.kind === 'video'
                    ? currentCarouselItem
                    : null;
                if (!activeVid) return null;
                return (
                  <ReelTrimmer
                    videoUrl={activeVid.previewUrl}
                    durationSec={activeVid.durationSec || 30}
                    videoRef={previewVideoRef}
                    maxClipSec={postMode === 'reel' ? 60 : 90}
                    playbackSpeed={postMode === 'reel' ? capturedSpeed : 1}
                    onTrimApplied={handleTrimApplied}
                    onTrimError={(msg) => showToast(msg, 'error')}
                  />
                );
              })()}

              {/* Carousel Slide Reorder Strip (Drag or Arrows + Add More) */}
              {postMode === 'post' && (
                <div className="space-y-2 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Slides ({mediaItems.length}/10) · Drag or tap arrows to reorder</span>
                    {mediaItems.length < MAX_CAROUSEL_ITEMS && (
                      <button
                        type="button"
                        onClick={() => mediaInputRef.current?.click()}
                        className="inline-flex items-center gap-1 text-[#EC4899] font-bold cursor-pointer"
                      >
                        <Plus size={14} /> Add more
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                    {mediaItems.map((item, idx) => (
                      <div
                        key={item.id}
                        draggable
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragIndex !== null && dragIndex !== idx) {
                            moveMediaItem(dragIndex, idx);
                          }
                          setDragIndex(null);
                        }}
                        className={`relative shrink-0 w-20 rounded-xl border p-1 transition-all ${
                          idx === activePreviewIdx
                            ? 'border-[#EC4899] bg-[#EC4899]/10'
                            : 'border-black/10 dark:border-white/10'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActivePreviewIdx(idx)}
                          className="relative block h-20 w-full overflow-hidden rounded-lg bg-black cursor-pointer"
                        >
                          <img
                            src={
                              item.kind === 'video'
                                ? item.thumbnailPreviewUrl || item.previewUrl
                                : item.previewUrl
                            }
                            alt={`Slide ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                          {item.kind === 'video' && (
                            <span className="absolute bottom-1 right-1 rounded bg-black/70 p-0.5 text-white">
                              <Video size={10} />
                            </span>
                          )}
                          <span className="absolute top-1 left-1 flex items-center gap-0.5 rounded bg-black/70 px-1 text-[10px] font-bold text-white">
                            <GripVertical size={9} />
                            {idx + 1}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => removeMediaAt(idx)}
                          aria-label={`Remove slide ${idx + 1}`}
                          className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white shadow cursor-pointer"
                        >
                          <X size={11} />
                        </button>

                        <div className="mt-1 flex items-center justify-between px-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveMediaItem(idx, idx - 1)}
                            aria-label="Move left"
                            className="rounded p-0.5 text-[#76768C] disabled:opacity-30 hover:text-[#111118] dark:hover:text-white cursor-pointer"
                          >
                            <ArrowLeft size={12} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === mediaItems.length - 1}
                            onClick={() => moveMediaItem(idx, idx + 1)}
                            aria-label="Move right"
                            className="rounded p-0.5 text-[#76768C] disabled:opacity-30 hover:text-[#111118] dark:hover:text-white cursor-pointer"
                          >
                            <ArrowRight size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Soundstripe Music Attachment (for Posts & Reels) */}
              {musicEnabled && (
                <div className="space-y-2">
                  {musicSelection ? (
                    <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (songAudioPlaying) {
                            pauseCurrentMusic();
                          } else {
                            void startAudioSegment({
                              key: 'create-post-preview',
                              previewUrl: musicSelection.track.previewUrl,
                              songId: musicSelection.track.id,
                              startSec: musicSelection.start_sec,
                              clipSec: musicSelection.clip_sec,
                              volume: musicSelection.music_volume,
                              muted: false,
                              loop: true,
                              maxPreviewSec: 90,
                            });
                          }
                        }}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                      >
                        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-gradient text-white">
                          {songAudioPlaying ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            {musicSelection.track.title}
                          </p>
                          <p className="truncate text-[11px] text-[#76768C] dark:text-[#9898B0]">
                            {musicSelection.track.artist} · {musicSelection.clip_sec}s
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            stopAllMusic();
                            setShowMusicPicker(true);
                          }}
                          className="min-h-[34px] rounded-full border border-black/10 dark:border-white/15 px-3 text-[11px] font-bold hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            stopAllMusic();
                            setMusicSelection(null);
                          }}
                          aria-label="Remove music"
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[#76768C] hover:text-rose-500 cursor-pointer"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowMusicPicker(true)}
                      className="flex min-h-[46px] w-full items-center justify-between rounded-2xl border border-dashed border-[#EC4899]/50 bg-[#EC4899]/5 px-4 text-xs font-bold text-[#EC4899] hover:bg-[#EC4899]/10 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Music size={16} />
                        <span>Add Music</span>
                      </span>
                      <span className="rounded-lg bg-[#EC4899] px-2.5 py-1 text-[11px] text-white font-bold">
                        + Add Song
                      </span>
                    </button>
                  )}
                </div>
              )}

              {postMode === 'reel' && !musicSelection && (
                <div className="space-y-1.5">
                  <label htmlFor="audio-title" className="flex items-center gap-1.5 text-xs font-semibold">
                    <Music size={14} className="text-[#EC4899]" />
                    <span>Original Audio Label</span>
                  </label>
                  <input
                    id="audio-title"
                    type="text"
                    maxLength={60}
                    value={audioTitle}
                    onChange={(e) => setAudioTitle(e.target.value)}
                    className="w-full min-h-[46px] rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-4 text-sm focus:border-[#EC4899] focus:outline-none"
                  />
                </div>
              )}

              {/* Restore Saved Draft Banner */}
              {savedDraftOffer && !caption && !location && (
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#EC4899]/30 bg-[#EC4899]/8 px-3.5 py-2.5 text-xs">
                  <span className="font-semibold text-[#111118] dark:text-white truncate">
                    Restore saved draft?
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setCaption(savedDraftOffer.caption.slice(0, MAX_CAPTION));
                        setLocation(savedDraftOffer.location.slice(0, 60));
                        setSavedDraftOffer(null);
                      }}
                      className="rounded-full bg-[#EC4899] px-3 py-1 font-bold text-white cursor-pointer"
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSavedDraftOffer(null);
                        try {
                          localStorage.removeItem(DRAFT_KEY);
                        } catch {
                          // ignore
                        }
                      }}
                      className="rounded-full border border-black/10 dark:border-white/15 px-2.5 py-1 font-semibold text-[#525266] dark:text-[#B4B4C7] cursor-pointer"
                    >
                      Discard
                    </button>
                  </div>
                </div>
              )}

              {/* Caption with @mention autocomplete */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="post-caption" className="font-semibold">
                    Caption
                  </label>
                  <span className="text-[#76768C] dark:text-[#9898B0] tabular-nums">
                    {caption.length} / {MAX_CAPTION}
                  </span>
                </div>
                <MentionInput
                  id="post-caption"
                  multiline
                  rows={3}
                  maxLength={MAX_CAPTION}
                  placeholder="Write a caption, add #hashtags or @mention friends..."
                  value={caption}
                  onChange={setCaption}
                  className="w-full rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-4 py-3 text-sm text-[#111118] dark:text-[#F5F5FA] placeholder:text-[#76768C] focus:border-[#EC4899] focus:outline-none resize-none"
                />

                {/* 1-tap Smart Hashtag Chips */}
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pt-1">
                  {['#254', '#Nairobi', '#CampusLife', '#KenyaVibes', '#Gengetone', '#FoodieKE', '#Mombasa', '#Kisumu', '#TechKE', '#OOTD254'].map(
                    (tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          if (caption.toLowerCase().includes(tag.toLowerCase())) return;
                          const sep = caption.trim().length > 0 && !caption.endsWith(' ') ? ' ' : '';
                          setCaption((prev) => `${prev}${sep}${tag}`.slice(0, MAX_CAPTION));
                        }}
                        className="shrink-0 rounded-full border border-black/8 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.05] px-2.5 py-1 text-[11px] font-bold text-[#525266] dark:text-[#B4B4C7] hover:border-[#EC4899]/50 hover:text-[#EC4899] transition-colors cursor-pointer"
                      >
                        {tag}
                      </button>
                    )
                  )}
                </div>

                {/* Inline AI Caption & Hashtag Booster (no chatbot) */}
                <div className="mt-2 rounded-2xl border border-[#7C3AED]/20 dark:border-[#7C3AED]/30 bg-gradient-to-br from-[#7C3AED]/[0.05] to-[#EC4899]/[0.05] p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#7C3AED] dark:text-[#C4B5FD]">
                      <Sparkles size={14} />
                      <span>AI Caption Polish</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {(['punchy', 'funny', 'clean', 'sheng'] as CaptionTone[]).map((tone) => (
                        <button
                          key={tone}
                          type="button"
                          onClick={() => {
                            setAiTone(tone);
                            if (caption.trim() && aiSuggestions) {
                              void handleAiPolishCaption(tone);
                            }
                          }}
                          className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold capitalize transition-colors cursor-pointer ${
                            aiTone === tone
                              ? 'bg-[#7C3AED] text-white'
                              : 'bg-black/[0.05] dark:bg-white/[0.08] text-[#525266] dark:text-[#B4B4C7] hover:text-[#7C3AED]'
                          }`}
                        >
                          {tone}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={aiVisionLoading || aiPolishing}
                      onClick={() => void handleAiCaptionFromPhoto()}
                      className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-brand-gradient px-3 text-xs font-bold text-white shadow-sm disabled:opacity-60 cursor-pointer"
                    >
                      {aiVisionLoading ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Reading photo...</span>
                        </>
                      ) : (
                        <>
                          <Camera size={14} />
                          <span>Write from photo</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={aiPolishing || aiVisionLoading}
                      onClick={() => void handleAiPolishCaption()}
                      className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[#7C3AED]/12 hover:bg-[#7C3AED]/20 dark:bg-[#7C3AED]/25 dark:hover:bg-[#7C3AED]/35 px-3 text-xs font-bold text-[#6D28D9] dark:text-[#DDD6FE] disabled:opacity-60 cursor-pointer"
                    >
                      {aiPolishing ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Polishing draft...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles size={14} />
                          <span>Rewrite draft &amp; tags</span>
                        </>
                      )}
                    </button>
                  </div>

                  {aiError && (
                    <p className="text-[11.5px] font-medium text-rose-600 dark:text-rose-400">
                      {aiError}
                    </p>
                  )}

                  {aiSuggestions && (
                    <div className="space-y-2">
                      {aiSuggestions.altText && (
                        <p className="rounded-lg bg-black/[0.04] dark:bg-white/[0.06] px-2.5 py-1.5 text-[11px] text-[#525266] dark:text-[#B4B4C7]">
                          <span className="font-bold text-[#7C3AED] dark:text-[#C4B5FD]">AI saw:</span>{' '}
                          {aiSuggestions.altText}
                        </p>
                      )}
                      <div className="space-y-1.5">
                        {aiSuggestions.captions.map((opt, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => {
                              setCaption(opt.slice(0, MAX_CAPTION));
                              setSafetyWarning(null);
                              showToast('Caption applied!', 'success');
                            }}
                            className="w-full rounded-xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-3 py-2 text-left text-xs leading-snug text-[#111118] dark:text-[#F5F5FA] hover:border-[#EC4899]/60 cursor-pointer transition-colors"
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                      {aiSuggestions.hashtags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {aiSuggestions.hashtags.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => {
                                if (caption.toLowerCase().includes(tag.toLowerCase())) return;
                                const sep = caption.trim().length > 0 && !caption.endsWith(' ') ? ' ' : '';
                                setCaption((prev) => `${prev}${sep}${tag}`.slice(0, MAX_CAPTION));
                              }}
                              className="rounded-full border border-[#7C3AED]/30 bg-white dark:bg-[#15151F] px-2.5 py-1 text-[11px] font-bold text-[#7C3AED] dark:text-[#C4B5FD] hover:border-[#EC4899] hover:text-[#EC4899] cursor-pointer"
                            >
                              + {tag}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Inline AI Safety Check Warning */}
                {safetyWarning && (
                  <div
                    role="alert"
                    className="mt-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-start gap-2 text-amber-700 dark:text-amber-300">
                      <ShieldAlert size={16} className="shrink-0 mt-0.5" />
                      <div className="space-y-1 min-w-0">
                        <p className="font-bold">AI Safety Check flagged this caption</p>
                        <p className="leading-snug opacity-90">{safetyWarning.reason}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {safetyWarning.suggestion && (
                        <button
                          type="button"
                          onClick={() => {
                            setCaption(safetyWarning.suggestion.slice(0, MAX_CAPTION));
                            setSafetyWarning(null);
                          }}
                          className="min-h-[34px] rounded-full bg-amber-600 px-3 text-[11px] font-bold text-white cursor-pointer"
                        >
                          Use safer rewrite
                        </button>
                      )}
                      {safetyWarning.severity !== 'high' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSafetyWarning(null);
                            void executePublish(false);
                          }}
                          className="min-h-[34px] rounded-full border border-amber-500/40 px-3 text-[11px] font-semibold text-amber-700 dark:text-amber-300 cursor-pointer"
                        >
                          Post anyway
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSafetyWarning(null)}
                        className="min-h-[34px] rounded-full px-2.5 text-[11px] font-semibold text-[#525266] dark:text-[#B4B4C7] cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Location */}
              <div className="space-y-1.5">
                <label htmlFor="post-location" className="flex items-center gap-1.5 text-xs font-semibold">
                  <MapPin size={14} className="text-[#EC4899]" />
                  <span>Location</span>
                </label>
                <input
                  id="post-location"
                  type="text"
                  maxLength={60}
                  placeholder="Add location (e.g. Westlands, Nairobi)"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full min-h-[46px] rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-4 text-sm placeholder:text-[#76768C] focus:border-[#EC4899] focus:outline-none"
                />
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pt-0.5">
                  {Array.from(
                    new Set([
                      ...(profile?.county ? [profile.county] : []),
                      'Nairobi',
                      'Mombasa',
                      'Kisumu',
                      'Nakuru',
                      'Eldoret',
                    ])
                  ).map((place) => (
                    <button
                      key={place}
                      type="button"
                      onClick={() => setLocation(place)}
                      className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                        location === place
                          ? 'border-[#EC4899] bg-[#EC4899]/12 text-[#EC4899]'
                          : 'border-black/8 dark:border-white/10 text-[#76768C] dark:text-[#9898B0] hover:border-[#EC4899]/50'
                      }`}
                    >
                      {place}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tag People */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setTagModalOpen(true)}
                  className="flex min-h-[46px] w-full items-center justify-between rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-4 text-sm font-medium cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Tag size={15} className="text-[#EC4899]" />
                    <span>Tag people</span>
                  </span>
                  <span className="text-xs font-semibold text-[#76768C] dark:text-[#9898B0]">
                    {taggedPeople.length > 0 ? `${taggedPeople.length} tagged` : 'Add'}
                  </span>
                </button>

                {taggedPeople.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {taggedPeople.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleTaggedPerson(p)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#EC4899]/12 px-2.5 py-1 text-xs font-semibold text-[#EC4899] cursor-pointer"
                      >
                        <span>@{p.username}</span>
                        <X size={12} />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Post to Class */}
              <div className="space-y-1.5">
                <label htmlFor="post-class-select" className="block text-xs font-semibold">
                  Post to class
                </label>
                <select
                  id="post-class-select"
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="w-full min-h-[46px] rounded-2xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-3.5 text-sm focus:border-[#EC4899] focus:outline-none"
                >
                  <option value="">Main feed (Everyone)</option>
                  {joinedClasses.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Privacy / Post Switches */}
              <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] divide-y divide-black/6 dark:divide-white/8">
                <label className="flex min-h-[50px] items-center justify-between px-4 py-2 cursor-pointer">
                  <span className="text-sm font-medium">Turn off commenting</span>
                  <input
                    type="checkbox"
                    checked={commentsOff}
                    onChange={(e) => setCommentsOff(e.target.checked)}
                    className="h-5 w-5 accent-[#EC4899] cursor-pointer"
                  />
                </label>
                <label className="flex min-h-[50px] items-center justify-between px-4 py-2 cursor-pointer">
                  <span className="text-sm font-medium">Hide like count</span>
                  <input
                    type="checkbox"
                    checked={hideLikes}
                    onChange={(e) => setHideLikes(e.target.checked)}
                    className="h-5 w-5 accent-[#EC4899] cursor-pointer"
                  />
                </label>
              </div>

              {/* Upload Progress (overall + per-file) */}
              {(uploading || failedIndices.length > 0) && (
                <div className="space-y-2 rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-3.5">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span>
                      {uploading
                        ? 'Uploading media...'
                        : `${failedIndices.length} ${failedIndices.length === 1 ? 'file' : 'files'} failed`}
                    </span>
                    <span className="tabular-nums font-bold">{uploadProgress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        failedIndices.length > 0 && !uploading ? 'bg-rose-500' : 'bg-brand-gradient'
                      }`}
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                  {postMode === 'post' && mediaItems.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {mediaItems.map((item, idx) => (
                        <div key={item.id} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-[#525266] dark:text-[#B4B4C7]">
                            <span className="truncate">
                              {item.kind === 'video' ? 'Video' : 'Photo'} {idx + 1} · {item.sizeLabel}
                            </span>
                            <span className="tabular-nums font-semibold">
                              {item.uploadStatus === 'done'
                                ? 'Done ✓'
                                : item.uploadStatus === 'error'
                                ? 'Failed'
                                : `${item.uploadProgress ?? 0}%`}
                            </span>
                          </div>
                          <div className="h-1 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
                            <div
                              className={`h-full rounded-full transition-all duration-200 ${
                                item.uploadStatus === 'error'
                                  ? 'bg-rose-500'
                                  : item.uploadStatus === 'done'
                                  ? 'bg-emerald-500'
                                  : 'bg-[#EC4899]'
                              }`}
                              style={{ width: `${item.uploadProgress ?? 0}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-3">
                <GradientButton
                  variant="secondary"
                  disabled={uploading}
                  onClick={() => setStep('pick')}
                >
                  Back
                </GradientButton>
                <GradientButton
                  onClick={() => void handlePublish()}
                  loading={uploading || aiCheckingSafety}
                >
                  {aiCheckingSafety
                    ? 'Checking safety...'
                    : postMode === 'reel'
                    ? 'Publish Reel 🚀'
                    : 'Share Post 📸'}
                </GradientButton>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-500 dark:text-rose-300 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{error}</span>
                {failedIndices.length > 0 && !uploading && (
                  <button
                    type="button"
                    onClick={handleRetryFailed}
                    className="min-h-[36px] shrink-0 rounded-full bg-rose-600 hover:bg-rose-500 px-3.5 py-1 text-xs font-bold text-white cursor-pointer"
                  >
                    Retry failed files ({failedIndices.length})
                  </button>
                )}
              </div>

              {isAdmin && errorDetails && (
                <div className="pt-1 border-t border-rose-500/20">
                  <button
                    type="button"
                    onClick={() => setShowErrorDetails((p) => !p)}
                    className="text-xs font-semibold underline hover:opacity-80 cursor-pointer"
                  >
                    {showErrorDetails ? 'Hide details' : 'Show details'}
                  </button>
                  {showErrorDetails && (
                    <div className="mt-1.5 rounded-xl bg-black/20 p-2.5 text-[11px] font-mono break-all text-rose-200 space-y-0.5">
                      {errorDetails.statusCode !== undefined && (
                        <p>Status: {String(errorDetails.statusCode)}</p>
                      )}
                      <p>Message: {errorDetails.message}</p>
                      {String(errorDetails.statusCode ?? '') === '42501' && (
                        <p className="pt-1 font-sans text-amber-300">
                          Tip: Run the “Fix Post Upload &amp; Comments RLS SQL” from Admin → Dashboard in
                          your Supabase SQL Editor.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Tag People Modal */}
      {tagModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tag people"
          onClick={() => setTagModalOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80dvh] w-full max-w-[440px] flex-col rounded-t-3xl sm:rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] shadow-2xl overflow-hidden pb-safe"
          >
            <div className="flex items-center justify-between border-b border-black/6 dark:border-white/8 px-4 py-3">
              <h3 className="font-display text-base font-bold">Tag people ({taggedPeople.length}/10)</h3>
              <button
                type="button"
                onClick={() => setTagModalOpen(false)}
                aria-label="Close tag people"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3 border-b border-black/6 dark:border-white/8">
              <div className="flex items-center rounded-2xl border border-black/10 dark:border-white/12 bg-[#F6F6FA] dark:bg-[#0B0B12] px-3">
                <Search size={15} className="text-[#76768C]" />
                <input
                  type="search"
                  placeholder="Search by username or name..."
                  value={tagQuery}
                  onChange={(e) => setTagQuery(e.target.value)}
                  className="w-full min-h-[42px] bg-transparent px-2 text-sm focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {searchingTags ? (
                <div className="flex justify-center py-6">
                  <Loader2 size={20} className="animate-spin text-[#EC4899]" />
                </div>
              ) : tagResults.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#76768C]">No profiles found.</p>
              ) : (
                tagResults.map((person) => {
                  const isTagged = taggedPeople.some((p) => p.id === person.id);
                  return (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => toggleTaggedPerson(person)}
                      className="flex min-h-[48px] w-full items-center justify-between rounded-2xl px-2.5 py-2 hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
                    >
                      <div className="flex min-w-0 items-center gap-3 text-left">
                        <Avatar
                          src={person.avatar_url}
                          name={person.display_name || person.username}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1 text-sm font-bold truncate">
                            <span className="truncate">@{person.username}</span>
                            {person.is_verified && <VerifiedBadge size={12} />}
                          </p>
                          <p className="text-xs text-[#76768C] dark:text-[#9898B0] truncate">
                            {person.display_name}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full border text-xs ${
                          isTagged
                            ? 'border-[#EC4899] bg-[#EC4899] text-white'
                            : 'border-black/20 dark:border-white/25'
                        }`}
                      >
                        {isTagged && <Check size={13} />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {showMusicPicker && musicEnabled && (
        <MusicPicker
          maxClipSec={maxClipSec}
          hasOriginalAudio={hasVideoInPost}
          initialSelection={musicSelection}
          onConfirm={(sel) => {
            setMusicSelection(sel);
            setShowMusicPicker(false);
            showToast(`Added "${sel.track.title}" 🎵`, 'success');
          }}
          onRemove={
            musicSelection
              ? () => {
                  setMusicSelection(null);
                  setShowMusicPicker(false);
                }
              : undefined
          }
          onClose={() => setShowMusicPicker(false)}
        />
      )}

      <InAppCameraModal
        open={liveCameraOpen}
        onClose={() => setLiveCameraOpen(false)}
        initialMode={liveCameraMode}
        allowModeSwitch={postMode === 'post'}
        maxDurationSec={postMode === 'reel' ? 60 : 60}
        onCapture={(res) => void handleLiveCameraCapture(res)}
      />

      <BottomNav />
    </MobileShell>
  );
}
