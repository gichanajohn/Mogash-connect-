import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Bookmark,
  Camera,
  Captions,
  Columns2,
  Copy,
  Film,
  Flag,
  Gauge,
  Layers,
  LayoutTemplate,
  Mic,
  Pause,
  Play,
  Plus,
  Rows2,
  Scissors,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FilterStrip } from '../components/media/FilterStrip';
import {
  InAppCameraModal,
  type InAppCameraCaptureResult,
} from '../components/media/InAppCameraModal';
import { MusicPicker } from '../components/music/MusicPicker';
import { StudioPreviewCanvas } from '../components/studio/StudioPreviewCanvas';
import {
  AudioMixSheet,
  AutoCaptionsSheet,
  ClipEditSheet,
  DraftsSheet,
  EffectsFormatSheet,
  ExportPublishSheet,
  SfxBeatsSheet,
  StickersSheet,
  TemplatesSheet,
  TextEditorSheet,
} from '../components/studio/StudioSheets';
import { StudioTimeline } from '../components/studio/StudioTimeline';
import { useAuth } from '../hooks/useAuth';
import { useMusicStatus } from '../hooks/useMusicStatus';
import { useToast } from '../hooks/useToast';
import { stopAllMusic } from '../lib/audioPreview';
import { removeCachedByPrefix } from '../lib/cache';
import {
  buildEmbeddedFilterTag,
  DEFAULT_FILTER_STATE,
  type ActiveFilterState,
} from '../lib/filters';
import {
  captureVideoThumbnail,
  isImageFile,
  isVideoFile,
} from '../lib/imageUtils';
import { uploadMedia } from '../lib/mediaUpload';
import {
  buildEmbeddedAudioTag,
  resolveSongs,
  upsertPostMusic,
  warmTrackCache,
  type MusicSelectionDraft,
} from '../lib/music';
import { CURATED_REELS } from '../lib/reelsData';
import {
  computeTimelineOffsets,
  deleteStudioDraft,
  findActiveClipAtTime,
  formatStudioTime,
  generateBpmBeats,
  loadStudioDrafts,
  saveStudioDraft,
  splitCaptionIntoTimedLayers,
  STUDIO_ASPECT_RATIOS,
  STUDIO_SPEEDS,
  STUDIO_TEMPLATES,
  STUDIO_TRANSITIONS,
  type StudioAspectRatio,
  type StudioBgStyle,
  type StudioClip,
  type StudioDraft,
  type StudioDuetLayout,
  type StudioEffect,
  type StudioMusicTrack,
  type StudioPipLayer,
  type StudioSfxMarker,
  type StudioStickerLayer,
  type StudioTemplate,
  type StudioTextLayer,
  type StudioVoiceover,
} from '../lib/studio';
import { exportStudioProject } from '../lib/studioExport';
import { playStudioSfx, type StudioSfxId } from '../lib/studioSfx';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

type ActivePanel =
  | null
  | 'trim'
  | 'speed'
  | 'fx'
  | 'filters'
  | 'sfx'
  | 'templates'
  | 'text'
  | 'captions'
  | 'audio'
  | 'stickers'
  | 'drafts'
  | 'music'
  | 'export';

interface UndoSnapshot {
  clips: StudioClip[];
  textLayers: StudioTextLayer[];
  stickerLayers: StudioStickerLayer[];
  filter: ActiveFilterState;
}

export function Studio() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, profile } = useAuth();
  const { showToast } = useToast();
  const { enabled: musicEnabled } = useMusicStatus();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pipFileInputRef = useRef<HTMLInputElement | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const voiceoverAudioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameMsRef = useRef<number>(0);
  const lastPlayedTimeRef = useRef<number>(0);
  const createdBlobUrlsRef = useRef<Set<string>>(new Set());
  const exportedUrlRef = useRef<string | null>(null);
  const locationTouchedRef = useRef(false);

  const [clips, setClips] = useState<StudioClip[]>([]);
  const [remixClip, setRemixClip] = useState<StudioClip | null>(null);
  const [duetLayout, setDuetLayout] = useState<StudioDuetLayout>('none');
  const [filter, setFilter] = useState<ActiveFilterState>(DEFAULT_FILTER_STATE);
  const [aspectRatio, setAspectRatio] = useState<StudioAspectRatio>('9:16');
  const [bgStyle, setBgStyle] = useState<StudioBgStyle>('black');
  const [effect, setEffect] = useState<StudioEffect>('none');
  const [textLayers, setTextLayers] = useState<StudioTextLayer[]>([]);
  const [stickerLayers, setStickerLayers] = useState<StudioStickerLayer[]>([]);
  const [pipLayers, setPipLayers] = useState<StudioPipLayer[]>([]);
  const [sfxMarkers, setSfxMarkers] = useState<StudioSfxMarker[]>([]);
  const [beatMarkers, setBeatMarkers] = useState<number[]>([]);
  const [music, setMusic] = useState<StudioMusicTrack | null>(null);
  const [musicDraft, setMusicDraft] = useState<MusicSelectionDraft | null>(null);
  const [voiceover, setVoiceover] = useState<StudioVoiceover | null>(null);
  const [originalVolume, setOriginalVolume] = useState(0.8);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [addYoursPrompt, setAddYoursPrompt] = useState<string>('');

  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);
  const [selectedPipId, setSelectedPipId] = useState<string | null>(null);

  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);

  const [activePanel, setActivePanel] = useState<ActivePanel>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [editingTextLayer, setEditingTextLayer] = useState<StudioTextLayer | null>(null);

  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [drafts, setDrafts] = useState<StudioDraft[]>(() => loadStudioDrafts());

  // Export & publish state
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [exportStatus, setExportStatus] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportedBlob, setExportedBlob] = useState<Blob | null>(null);
  const [exportedUrl, setExportedUrl] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState(profile?.county || '');
  const [joinedClasses, setJoinedClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedClassId, setSelectedClassId] = useState('');

  exportedUrlRef.current = exportedUrl;

  const { items: offsets, totalDurationSec } = useMemo(
    () => computeTimelineOffsets(clips),
    [clips]
  );

  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  );

  const pushUndo = useCallback(() => {
    setUndoStack((prev) =>
      [...prev, { clips, textLayers, stickerLayers, filter }].slice(-20)
    );
  }, [clips, filter, stickerLayers, textLayers]);

  const handleUndo = () => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setClips(last.clips);
      setTextLayers(last.textLayers);
      setStickerLayers(last.stickerLayers);
      setFilter(last.filter);
      return prev.slice(0, -1);
    });
  };

  // Stop global audio preview on mount and release blob URLs on unmount
  useEffect(() => {
    stopAllMusic();
    const blobUrls = createdBlobUrlsRef.current;
    return () => {
      blobUrls.forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      });
      blobUrls.clear();
      if (exportedUrlRef.current) {
        try {
          URL.revokeObjectURL(exportedUrlRef.current);
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Sync default county location once profile finishes loading
  useEffect(() => {
    if (!locationTouchedRef.current && !location && profile?.county) {
      setLocation(profile.county);
    }
  }, [location, profile?.county]);

  // Load joined classes for optional Class publishing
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

  // Handle query params: ?template=<id>, ?songId=<id>, ?remix=<reelId>
  useEffect(() => {
    const tplId = searchParams.get('template');
    if (tplId) {
      const found = STUDIO_TEMPLATES.find((t) => t.id === tplId);
      if (found) {
        setActiveTemplateId(found.id);
        setFilter({
          presetId: found.filterPresetId,
          intensity: 100,
          adjustments: { ...DEFAULT_FILTER_STATE.adjustments },
        });
        setAddYoursPrompt(found.addYoursPrompt || '');
        setTextLayers(
          found.texts.map((t, i) => ({
            ...t,
            id: `tpl-txt-${Date.now()}-${i}`,
          }))
        );
      }
    }

    const songId = searchParams.get('songId');
    if (songId) {
      resolveSongs([songId], false)
        .then(({ tracksById }) => {
          const track = tracksById[songId];
          if (!track) return;
          setMusic({
            songId: track.id,
            title: track.title,
            artist: track.artist,
            artwork: track.artwork,
            previewUrl: track.previewUrl,
            startSec: 0,
            durationSec: track.durationSec || 30,
            volume: 0.85,
          });
          setMusicDraft({
            track,
            start_sec: 0,
            clip_sec: Math.min(30, Math.max(1, Math.floor(track.durationSec || 30))),
            music_volume: 0.85,
            original_volume: 0.5,
          });
        })
        .catch(() => {});
    }

    const remixId = searchParams.get('remix');
    if (remixId) {
      const localMatch = CURATED_REELS.find((r) => r.id === remixId);
      if (localMatch) {
        setRemixClip({
          id: `remix-${localMatch.id}`,
          kind: 'video',
          url: localMatch.videoUrl,
          thumbnailUrl: localMatch.posterUrl,
          name: `@${localMatch.username}`,
          sourceDurationSec: 15,
          trimStartSec: 0,
          trimEndSec: 15,
          speed: 1,
          volume: 0.7,
          transitionIn: 'none',
          isRemixSource: true,
        });
        setDuetLayout('side-by-side');
        setCaption(`Duet with @${localMatch.username} `);
        return;
      }

      if (isSupabaseConfigured) {
        supabase
          .from('feed_posts')
          .select('id, media_url, media, username')
          .eq('id', remixId)
          .maybeSingle()
          .then(({ data }) => {
            if (!data) return;
            const mediaList = (data.media as Array<{ url: string; kind: string }> | null) ?? [];
            const videoUrl =
              mediaList.find((m) => m.kind === 'video')?.url ||
              mediaList[0]?.url ||
              String(data.media_url);
            setRemixClip({
              id: `remix-${String(data.id)}`,
              kind: 'video',
              url: videoUrl,
              thumbnailUrl: String(data.media_url || ''),
              name: `@${String(data.username || 'creator')}`,
              sourceDurationSec: 15,
              trimStartSec: 0,
              trimEndSec: 15,
              speed: 1,
              volume: 0.7,
              transitionIn: 'none',
              isRemixSource: true,
            });
            setDuetLayout('side-by-side');
            setCaption(`Duet with @${String(data.username || 'creator')} `);
          });
      }
    }
  }, [searchParams]);

  // Playback RAF loop
  useEffect(() => {
    if (!isPlaying || totalDurationSec <= 0) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      musicAudioRef.current?.pause();
      voiceoverAudioRef.current?.pause();
      return;
    }

    lastFrameMsRef.current = performance.now();
    lastPlayedTimeRef.current = currentTimeSec;

    if (musicAudioRef.current && music?.previewUrl) {
      musicAudioRef.current.muted = muted;
      musicAudioRef.current.volume = Math.max(0, Math.min(1, music.volume));
      const target = (music.startSec || 0) + (currentTimeSec % Math.max(1, music.durationSec || 30));
      if (Math.abs(musicAudioRef.current.currentTime - target) > 0.5) {
        try {
          musicAudioRef.current.currentTime = target;
        } catch {}
      }
      musicAudioRef.current.play().catch(() => {});
    }

    if (voiceoverAudioRef.current && voiceover?.url && currentTimeSec < voiceover.durationSec) {
      voiceoverAudioRef.current.muted = muted;
      voiceoverAudioRef.current.volume = Math.max(0, Math.min(1, voiceover.volume));
      try {
        voiceoverAudioRef.current.currentTime = currentTimeSec;
      } catch {}
      voiceoverAudioRef.current.play().catch(() => {});
    }

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastFrameMsRef.current) / 1000);
      lastFrameMsRef.current = now;

      setCurrentTimeSec((prev) => {
        const next = prev + dt;
        const from = lastPlayedTimeRef.current;
        if (!muted && next > from) {
          for (const marker of sfxMarkers) {
            if (marker.timeSec >= from && marker.timeSec < next) {
              playStudioSfx(marker.sfxId as StudioSfxId);
            }
          }
        }
        lastPlayedTimeRef.current = next;
        if (next >= totalDurationSec) {
          setIsPlaying(false);
          lastPlayedTimeRef.current = 0;
          return 0;
        }
        return next;
      });
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, totalDurationSec, muted, music?.previewUrl, music?.volume, voiceover?.url, sfxMarkers]);

  const addFilesAsClips = async (files: File[]) => {
    const newClips: StudioClip[] = [];
    for (const file of files) {
      if (isVideoFile(file)) {
        const url = URL.createObjectURL(file);
        createdBlobUrlsRef.current.add(url);
        let dur = 5;
        let thumbUrl: string | undefined;
        try {
          const thumb = await captureVideoThumbnail(file);
          dur = Math.max(1, Math.min(60, thumb.duration || 5));
          thumbUrl = thumb.previewUrl;
        } catch {
          // keep default duration
        }
        newClips.push({
          id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'video',
          url,
          name: file.name,
          sourceDurationSec: dur,
          trimStartSec: 0,
          trimEndSec: dur,
          speed: 1,
          volume: 1,
          transitionIn: clips.length + newClips.length > 0 ? 'fade' : 'none',
          thumbnailUrl: thumbUrl,
          file,
        });
      } else if (isImageFile(file)) {
        const url = URL.createObjectURL(file);
        createdBlobUrlsRef.current.add(url);
        newClips.push({
          id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'image',
          url,
          name: file.name,
          sourceDurationSec: 3,
          trimStartSec: 0,
          trimEndSec: 3,
          speed: 1,
          volume: 0,
          transitionIn: clips.length + newClips.length > 0 ? 'fade' : 'none',
          thumbnailUrl: url,
          file,
        });
      }
    }

    if (newClips.length === 0) {
      showToast('Pick valid photo or video files.', 'warning');
      return;
    }

    pushUndo();
    setClips((prev) => {
      const merged = [...prev, ...newClips];
      if (!selectedClipId) setSelectedClipId(newClips[0].id);
      return merged;
    });
    showToast(`Added ${newClips.length} clip${newClips.length > 1 ? 's' : ''} to timeline`, 'success');
  };

  const handleFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (list.length > 0) void addFilesAsClips(list);
  };

  const handlePipFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isImageFile(file) && !isVideoFile(file)) {
      showToast('Pick a photo or video for overlay.', 'warning');
      return;
    }
    const start = Number(currentTimeSec.toFixed(1));
    const end = Number(Math.min(Math.max(4, totalDurationSec || 6), start + 4).toFixed(1));
    const pipUrl = URL.createObjectURL(file);
    createdBlobUrlsRef.current.add(pipUrl);
    const pip: StudioPipLayer = {
      id: `pip-${Date.now()}`,
      kind: isVideoFile(file) ? 'video' : 'image',
      url: pipUrl,
      name: file.name.slice(0, 18),
      x: 74,
      y: 26,
      sizePct: 30,
      rounded: true,
      startSec: start,
      endSec: Math.max(start + 1, end),
    };
    setPipLayers((prev) => [...prev, pip]);
    setSelectedPipId(pip.id);
    showToast('Overlay added — drag it anywhere on the preview', 'success');
  };

  const handleDropBeat = () => {
    const t = Number(currentTimeSec.toFixed(2));
    setBeatMarkers((prev) => {
      if (prev.some((b) => Math.abs(b - t) < 0.15)) return prev;
      return [...prev, t].sort((a, b) => a - b);
    });
    showToast(`Beat pinned at ${formatStudioTime(t)}`, 'info');
  };

  const handleCaptureCover = () => {
    const active = findActiveClipAtTime(offsets, currentTimeSec);
    if (!active) return;
    const thumb = active.item.clip.thumbnailUrl || (active.item.clip.kind === 'image' ? active.item.clip.url : null);
    if (thumb) {
      setCoverUrl(thumb);
      showToast('Cover frame set from timeline', 'success');
    } else {
      showToast('No preview thumbnail for this frame yet', 'info');
    }
  };

  const handleCameraCapture = (res: InAppCameraCaptureResult) => {
    void addFilesAsClips([res.file]);
    if (res.filterId && res.filterId !== 'normal') {
      setFilter({
        presetId: res.filterId,
        intensity: 100,
        adjustments: { ...DEFAULT_FILTER_STATE.adjustments },
      });
    }
  };

  const handleSplitAtPlayhead = () => {
    const active = findActiveClipAtTime(offsets, currentTimeSec);
    if (!active) {
      showToast('Add a clip first.', 'info');
      return;
    }
    const { item, sourceTimeSec } = active;
    if (
      sourceTimeSec - item.clip.trimStartSec < 0.45 ||
      item.clip.trimEndSec - sourceTimeSec < 0.45
    ) {
      showToast('Move the playhead away from clip edges to split.', 'info');
      return;
    }

    pushUndo();
    const first: StudioClip = {
      ...item.clip,
      trimEndSec: Number(sourceTimeSec.toFixed(2)),
    };
    const second: StudioClip = {
      ...item.clip,
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      trimStartSec: Number(sourceTimeSec.toFixed(2)),
      transitionIn: 'none',
    };

    setClips((prev) => {
      const copy = [...prev];
      copy.splice(item.index, 1, first, second);
      return copy;
    });
    setSelectedClipId(second.id);
    showToast('Clip split at playhead', 'success');
  };

  const handleDuplicateClip = () => {
    if (!selectedClip) return;
    pushUndo();
    const clone: StudioClip = {
      ...selectedClip,
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    const idx = clips.findIndex((c) => c.id === selectedClip.id);
    setClips((prev) => {
      const copy = [...prev];
      copy.splice(idx + 1, 0, clone);
      return copy;
    });
    setSelectedClipId(clone.id);
  };

  const handleDeleteClip = () => {
    if (!selectedClip) return;
    pushUndo();
    setClips((prev) => {
      const next = prev.filter((c) => c.id !== selectedClip.id);
      setSelectedClipId(next[0]?.id ?? null);
      if (next.length === 0) {
        setCurrentTimeSec(0);
      } else {
        const nextTotal = computeTimelineOffsets(next).totalDurationSec;
        setCurrentTimeSec((t) => Math.min(t, Math.max(0, nextTotal)));
      }
      return next;
    });
  };

  const handleMoveClip = (dir: -1 | 1) => {
    if (!selectedClip) return;
    const idx = clips.findIndex((c) => c.id === selectedClip.id);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= clips.length) return;
    pushUndo();
    setClips((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const handleCycleTransition = (clipId: string) => {
    pushUndo();
    setClips((prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        const currIdx = STUDIO_TRANSITIONS.findIndex((t) => t.id === c.transitionIn);
        const next = STUDIO_TRANSITIONS[(currIdx + 1) % STUDIO_TRANSITIONS.length];
        return { ...c, transitionIn: next.id };
      })
    );
  };

  const handleApplyTemplate = (tpl: StudioTemplate) => {
    pushUndo();
    setActiveTemplateId(tpl.id);
    setAddYoursPrompt(tpl.addYoursPrompt || '');
    setFilter({
      presetId: tpl.filterPresetId,
      intensity: 100,
      adjustments: { ...DEFAULT_FILTER_STATE.adjustments },
    });
    setTextLayers(
      tpl.texts.map((t, i) => ({
        ...t,
        id: `tpl-txt-${Date.now()}-${i}`,
      }))
    );
    setClips((prev) =>
      prev.map((c, i) => ({
        ...c,
        speed: tpl.speedPattern[i % tpl.speedPattern.length] ?? 1,
        transitionIn: i === 0 ? 'none' : tpl.transitions[i % tpl.transitions.length] ?? 'fade',
        trimEndSec:
          c.kind === 'image'
            ? tpl.suggestedClipDurations[i % tpl.suggestedClipDurations.length] ?? 2.5
            : c.trimEndSec,
      }))
    );
    showToast(`Applied "${tpl.name}" template`, 'success');
  };

  const handleAddText = () => {
    const start = Number(currentTimeSec.toFixed(1));
    const end = Number(Math.min(Math.max(3, totalDurationSec || 5), start + 2.5).toFixed(1));
    const draft: StudioTextLayer = {
      id: `txt-${Date.now()}`,
      text: 'Your text here',
      startSec: start,
      endSec: Math.max(start + 0.8, end),
      x: 50,
      y: 42,
      fontSize: 22,
      color: '#FFFFFF',
      style: 'boxed',
      motion: 'pop',
    };
    setEditingTextLayer(draft);
    setActivePanel('text');
  };

  const handleSaveTextLayer = (layer: StudioTextLayer) => {
    pushUndo();
    setTextLayers((prev) => {
      const exists = prev.some((t) => t.id === layer.id);
      return exists ? prev.map((t) => (t.id === layer.id ? layer : t)) : [...prev, layer];
    });
    setSelectedTextId(layer.id);
  };

  const handlePickSticker = (emoji: string) => {
    pushUndo();
    const start = Number(currentTimeSec.toFixed(1));
    const end = Number(Math.min(Math.max(3, totalDurationSec || 5), start + 2.5).toFixed(1));
    const item: StudioStickerLayer = {
      id: `stk-${Date.now()}`,
      emoji,
      startSec: start,
      endSec: Math.max(start + 0.8, end),
      x: 50,
      y: 35,
      size: 46,
    };
    setStickerLayers((prev) => [...prev, item]);
    setSelectedStickerId(item.id);
  };

  const handleGenerateCaptions = (script: string) => {
    pushUndo();
    const layers = splitCaptionIntoTimedLayers(
      script,
      Math.max(3, totalDurationSec || 8),
      0
    );
    setTextLayers((prev) => [...prev, ...layers]);
    showToast(`Created ${layers.length} timed captions`, 'success');
  };

  const handleSaveDraft = () => {
    const draft: StudioDraft = {
      id: `draft-${Date.now()}`,
      title: textLayers[0]?.text.slice(0, 32) || caption.slice(0, 32) || `Studio Edit (${clips.length} clips)`,
      updatedAt: new Date().toISOString(),
      templateId: activeTemplateId,
      filter,
      textLayers,
      stickerLayers,
      music,
      duetLayout,
      clipCount: clips.length,
      totalDurationSec,
      addYoursPrompt,
    };
    setDrafts(saveStudioDraft(draft));
    showToast('Draft saved to device', 'success');
  };

  const handleLoadDraft = (draft: StudioDraft) => {
    setActiveTemplateId(draft.templateId ?? null);
    setFilter(draft.filter);
    setTextLayers(draft.textLayers);
    setStickerLayers(draft.stickerLayers);
    setMusic(draft.music);
    setDuetLayout(draft.duetLayout);
    setAddYoursPrompt(draft.addYoursPrompt || '');
    showToast('Draft loaded — add clips if needed', 'info');
  };

  const handleStartExport = async () => {
    if (clips.length === 0) {
      showToast('Add at least one clip to export.', 'warning');
      return;
    }
    setIsPlaying(false);
    setExportError(null);
    setExportedBlob(null);
    if (exportedUrl) {
      URL.revokeObjectURL(exportedUrl);
      setExportedUrl(null);
    }
    setExporting(true);
    setExportPct(0);
    setActivePanel('export');

    try {
      const ratioMeta =
        STUDIO_ASPECT_RATIOS.find((r) => r.id === aspectRatio) ?? STUDIO_ASPECT_RATIOS[0];
      const blob = await exportStudioProject({
        clips,
        remixClip,
        duetLayout,
        filter,
        effect,
        bgStyle,
        textLayers,
        stickerLayers,
        pipLayers,
        music,
        voiceover,
        originalVolume,
        width: ratioMeta.width,
        height: ratioMeta.height,
        onProgress: (pct, label) => {
          setExportPct(pct);
          setExportStatus(label);
        },
      });
      setExportedBlob(blob);
      setExportedUrl(URL.createObjectURL(blob));
      if (!coverUrl && previewThumb) {
        setCoverUrl(previewThumb);
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadExport = () => {
    if (!exportedUrl) return;
    const a = document.createElement('a');
    a.href = exportedUrl;
    a.download = `theophilux-studio-${Date.now()}.webm`;
    a.click();
    showToast('Downloading video...', 'success');
  };

  const handlePublishReel = async () => {
    if (!exportedBlob || !user || publishing) return;
    setPublishing(true);
    try {
      const tag = buildEmbeddedFilterTag(filter);
      const promptTag = addYoursPrompt ? `[Add Yours: ${addYoursPrompt}]` : '';
      const audioTag = musicEnabled && musicDraft ? buildEmbeddedAudioTag(musicDraft) : '';
      if (musicEnabled && musicDraft) {
        warmTrackCache(musicDraft.track);
      }
      const finalCaption = [caption.trim(), promptTag, tag, audioTag].filter(Boolean).join(' ');

      let finalVideoUrl = exportedUrl || '';

      if (isSupabaseConfigured) {
        finalVideoUrl = await uploadMedia(exportedBlob, 'post_media', undefined, {
          fileName: `studio-${Date.now()}.webm`,
        });

        const { data: createdPost, error: postErr } = await supabase
          .from('posts')
          .insert({
            user_id: user.id,
            media_url: finalVideoUrl,
            caption: finalCaption || null,
            location: location.trim().slice(0, 60) || null,
            is_reel: true,
            class_id: selectedClassId || null,
          })
          .select('id')
          .single();

        if (postErr) throw postErr;

        await supabase.from('post_media').insert({
          post_id: String(createdPost.id),
          url: finalVideoUrl,
          kind: 'video',
          position: 0,
        });

        if (musicEnabled && musicDraft) {
          await upsertPostMusic(String(createdPost.id), musicDraft).catch(() => {});
        }
      }

      // Always mirror to local reels feed when offline or as instant preview
      if (!isSupabaseConfigured) {
        const localReel = {
          id: `user-reel-${Date.now()}`,
          userId: user.id,
          username: profile?.username || 'you',
          displayName: profile?.display_name || 'You',
          avatarUrl: profile?.avatar_url || null,
          videoUrl: finalVideoUrl,
          caption: finalCaption || 'Made in Video Studio',
          audioTitle: music?.title || 'Original Audio',
          audioArtist: music?.artist || profile?.display_name || 'You',
          audioCoverUrl: music?.artwork || profile?.avatar_url || undefined,
          audioUrl: music?.previewUrl || undefined,
          likesCount: 0,
          commentsCount: 0,
          likedByMe: false,
          savedByMe: false,
          county: profile?.county || 'Nairobi',
        };
        try {
          const raw = localStorage.getItem('theophilux_user_reels');
          const parsed = raw ? JSON.parse(raw) : [];
          const existing = Array.isArray(parsed) ? parsed : [];
          localStorage.setItem('theophilux_user_reels', JSON.stringify([localReel, ...existing]));
        } catch {
          // ignore storage quota or corrupted local cache errors
        }
      }

      removeCachedByPrefix('feed_');
      window.dispatchEvent(new CustomEvent('tc:feed-refresh'));
      showToast('Reel published!', 'success');
      navigate('/reels', { replace: true });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not publish Reel.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const previewThumb =
    selectedClip?.thumbnailUrl ||
    clips[0]?.thumbnailUrl ||
    clips[0]?.url ||
    '';

  const hasUnsavedWork =
    clips.length > 0 || textLayers.length > 0 || stickerLayers.length > 0 || pipLayers.length > 0;

  const leaveStudio = () => {
    setIsPlaying(false);
    if (window.history.length > 1) navigate(-1);
    else navigate('/reels');
  };

  const handleRequestExit = () => {
    if (exporting) return;
    if (hasUnsavedWork && !publishing) {
      setIsPlaying(false);
      setExitConfirmOpen(true);
      return;
    }
    leaveStudio();
  };

  // Keep latest handlers in a ref for clean global keyboard shortcuts
  const shortcutsRef = useRef({
    clipsCount: clips.length,
    undoCount: undoStack.length,
    activePanel,
    cameraOpen,
    exitConfirmOpen,
    selectedStickerId,
    selectedPipId,
    handleUndo,
    handleSplitAtPlayhead,
    pushUndo,
  });
  shortcutsRef.current = {
    clipsCount: clips.length,
    undoCount: undoStack.length,
    activePanel,
    cameraOpen,
    exitConfirmOpen,
    selectedStickerId,
    selectedPipId,
    handleUndo,
    handleSplitAtPlayhead,
    pushUndo,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const s = shortcutsRef.current;

      if (e.key === 'Escape') {
        if (s.exitConfirmOpen) {
          setExitConfirmOpen(false);
        } else if (s.cameraOpen) {
          setCameraOpen(false);
        } else if (s.activePanel) {
          setEditingTextLayer(null);
          setActivePanel(null);
        }
        return;
      }

      if (isTyping || s.cameraOpen || s.exitConfirmOpen) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (s.undoCount > 0) {
          e.preventDefault();
          s.handleUndo();
        }
        return;
      }

      if (s.activePanel && s.activePanel !== 'speed' && s.activePanel !== 'filters') {
        return;
      }

      if (e.code === 'Space' && s.clipsCount > 0) {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key.toLowerCase() === 'm' && !e.metaKey && !e.ctrlKey) {
        setMuted((m) => !m);
      } else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey && s.clipsCount > 0) {
        s.handleSplitAtPlayhead();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (s.selectedStickerId) {
          e.preventDefault();
          s.pushUndo();
          setStickerLayers((prev) => prev.filter((item) => item.id !== s.selectedStickerId));
          setSelectedStickerId(null);
        } else if (s.selectedPipId) {
          e.preventDefault();
          setPipLayers((prev) => prev.filter((item) => item.id !== s.selectedPipId));
          setSelectedPipId(null);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toolButtons = [
    { id: 'add', label: 'Add', Icon: Plus, onClick: () => fileInputRef.current?.click() },
    { id: 'camera', label: 'Shoot', Icon: Camera, onClick: () => setCameraOpen(true) },
    {
      id: 'trim',
      label: 'Trim',
      Icon: SlidersHorizontal,
      onClick: () => {
        if (!selectedClip) {
          showToast('Select a clip on the timeline first.', 'info');
          return;
        }
        setActivePanel('trim');
      },
    },
    { id: 'split', label: 'Split', Icon: Scissors, onClick: handleSplitAtPlayhead },
    { id: 'speed', label: 'Speed', Icon: Gauge, onClick: () => setActivePanel(activePanel === 'speed' ? null : 'speed') },
    { id: 'fx', label: 'FX', Icon: Wand2, onClick: () => setActivePanel('fx') },
    { id: 'filters', label: 'Filters', Icon: Sparkles, onClick: () => setActivePanel(activePanel === 'filters' ? null : 'filters') },
    { id: 'pip', label: 'PiP', Icon: Layers, onClick: () => pipFileInputRef.current?.click() },
    { id: 'sfx', label: 'SFX', Icon: AudioLines, onClick: () => setActivePanel('sfx') },
    { id: 'text', label: 'Text', Icon: Type, onClick: handleAddText },
    { id: 'captions', label: 'Captions', Icon: Captions, onClick: () => setActivePanel('captions') },
    { id: 'audio', label: 'Audio', Icon: Mic, onClick: () => setActivePanel('audio') },
    { id: 'stickers', label: 'Stickers', Icon: Smile, onClick: () => setActivePanel('stickers') },
    { id: 'templates', label: 'Templates', Icon: LayoutTemplate, onClick: () => setActivePanel('templates') },
  ];

  return (
    <div className="fixed inset-0 md:left-[224px] lg:left-[256px] xl:left-[272px] flex flex-col bg-[#09090D] text-white overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/*,image/*"
        onChange={handleFilePick}
        className="hidden"
      />
      <input
        ref={pipFileInputRef}
        type="file"
        accept="video/*,image/*"
        onChange={handlePipFilePick}
        className="hidden"
      />
      {music?.previewUrl && (
        <audio ref={musicAudioRef} src={music.previewUrl} loop preload="auto" className="hidden" />
      )}
      {voiceover?.url && (
        <audio ref={voiceoverAudioRef} src={voiceover.url} preload="auto" className="hidden" />
      )}

      {/* Top Studio Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/8 px-3 sm:px-5 pt-safe">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleRequestExit}
            aria-label="Exit Studio"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-white/80 hover:bg-white/10 cursor-pointer"
          >
            <X size={20} />
          </button>
          <span className="font-display text-sm font-bold whitespace-nowrap">
            Video Studio
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-white/75 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
          >
            <Undo2 size={18} />
          </button>
          <button
            type="button"
            onClick={() => setActivePanel('drafts')}
            title="Drafts"
            aria-label="Drafts"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-white/75 hover:bg-white/10 cursor-pointer"
          >
            <Bookmark size={18} />
          </button>
          <button
            type="button"
            disabled={clips.length === 0}
            onClick={() => void handleStartExport()}
            className="min-h-[38px] rounded-xl bg-[#EC4899] px-4 text-xs font-bold text-white whitespace-nowrap hover:bg-[#DB2777] disabled:opacity-40 cursor-pointer"
          >
            Export
          </button>
        </div>
      </header>

      {/* Main Stage */}
      <main className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-4 py-2">
        <StudioPreviewCanvas
          offsets={offsets}
          currentTimeSec={currentTimeSec}
          isPlaying={isPlaying}
          muted={muted}
          originalVolume={originalVolume}
          filter={filter}
          aspectRatio={aspectRatio}
          bgStyle={bgStyle}
          effect={effect}
          textLayers={textLayers}
          stickerLayers={stickerLayers}
          pipLayers={pipLayers}
          selectedTextId={selectedTextId}
          selectedStickerId={selectedStickerId}
          selectedPipId={selectedPipId}
          remixClip={remixClip}
          duetLayout={duetLayout}
          addYoursPrompt={addYoursPrompt || undefined}
          onSelectText={(id) => {
            setSelectedTextId(id);
            if (id) {
              const found = textLayers.find((t) => t.id === id);
              if (found) {
                setEditingTextLayer(found);
                setActivePanel('text');
              }
            }
          }}
          onSelectSticker={setSelectedStickerId}
          onSelectPip={setSelectedPipId}
          onMoveText={(id, x, y) =>
            setTextLayers((prev) => prev.map((t) => (t.id === id ? { ...t, x, y } : t)))
          }
          onMoveSticker={(id, x, y) =>
            setStickerLayers((prev) => prev.map((s) => (s.id === id ? { ...s, x, y } : s)))
          }
          onMovePip={(id, x, y) =>
            setPipLayers((prev) => prev.map((p) => (p.id === id ? { ...p, x, y } : p)))
          }
          onAddMediaClick={() => fileInputRef.current?.click()}
        />

        {/* Selected Sticker / PiP Quick Delete */}
        {(selectedStickerId || selectedPipId) && (
          <div className="mt-2 flex items-center gap-2">
            {selectedStickerId && (
              <button
                type="button"
                onClick={() => {
                  pushUndo();
                  setStickerLayers((prev) => prev.filter((s) => s.id !== selectedStickerId));
                  setSelectedStickerId(null);
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-rose-500/20 border border-rose-500/35 px-3 text-xs font-semibold text-rose-200 cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Remove sticker</span>
              </button>
            )}
            {selectedPipId && (
              <button
                type="button"
                onClick={() => {
                  setPipLayers((prev) => prev.filter((p) => p.id !== selectedPipId));
                  setSelectedPipId(null);
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-sky-500/20 border border-sky-500/35 px-3 text-xs font-semibold text-sky-100 cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Remove overlay</span>
              </button>
            )}
          </div>
        )}
      </main>

      {/* Transport & Quick Clip Actions */}
      <div className="flex h-12 shrink-0 items-center justify-between border-t border-white/8 bg-[#0E0E15] px-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={clips.length === 0}
            onClick={() => setIsPlaying((p) => !p)}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#09090D] disabled:opacity-35 cursor-pointer"
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} className="ml-0.5" />}
          </button>
          <span className="text-xs font-semibold text-white/80 tabular-nums">
            {formatStudioTime(currentTimeSec)}{' '}
            <span className="text-white/40">/ {formatStudioTime(totalDurationSec)}</span>
          </span>
        </div>

        <div className="flex items-center gap-1">
          {remixClip && (
            <>
              <button
                type="button"
                onClick={() =>
                  setDuetLayout((l) => (l === 'side-by-side' ? 'top-bottom' : 'side-by-side'))
                }
                aria-label="Switch Duet layout"
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/8 text-white/85 cursor-pointer"
              >
                {duetLayout === 'side-by-side' ? <Rows2 size={15} /> : <Columns2 size={15} />}
              </button>
            </>
          )}

          {selectedClip && (
            <>
              <button
                type="button"
                onClick={() => handleMoveClip(-1)}
                aria-label="Move clip left"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-white/65 hover:bg-white/10 cursor-pointer"
              >
                <ArrowLeft size={15} />
              </button>
              <button
                type="button"
                onClick={() => handleMoveClip(1)}
                aria-label="Move clip right"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-white/65 hover:bg-white/10 cursor-pointer"
              >
                <ArrowRight size={15} />
              </button>
              <button
                type="button"
                onClick={handleDuplicateClip}
                aria-label="Duplicate clip"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-white/65 hover:bg-white/10 cursor-pointer"
              >
                <Copy size={14} />
              </button>
              <button
                type="button"
                onClick={handleDeleteClip}
                aria-label="Delete clip"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
              >
                <Trash2 size={14} />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleDropBeat}
            title="Pin beat marker here"
            aria-label="Drop beat marker"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-amber-300 hover:bg-amber-400/15 cursor-pointer"
          >
            <Flag size={14} />
          </button>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            title={muted ? 'Unmute (M)' : 'Mute (M)'}
            aria-label={muted ? 'Unmute preview' : 'Mute preview'}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-white/75 hover:bg-white/10 cursor-pointer"
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>
      </div>

      {/* Inline Contextual Strip: Speed / Filters */}
      {activePanel === 'speed' && selectedClip && (
        <div className="flex items-center justify-between border-t border-white/8 bg-[#13131A] px-4 py-2.5">
          <span className="text-xs font-semibold text-white/70">Clip Speed</span>
          <div className="flex items-center gap-1.5">
            {STUDIO_SPEEDS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => {
                  pushUndo();
                  setClips((prev) =>
                    prev.map((c) => (c.id === selectedClip.id ? { ...c, speed: spd } : c))
                  );
                }}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-bold tabular-nums cursor-pointer ${
                  selectedClip.speed === spd
                    ? 'bg-[#EC4899] text-white'
                    : 'bg-white/8 text-white/70'
                }`}
              >
                {spd}×
              </button>
            ))}
          </div>
        </div>
      )}

      {activePanel === 'filters' && (
        <div className="max-h-48 overflow-y-auto">
          <FilterStrip
            previewSrc={previewThumb}
            value={filter}
            onChange={setFilter}
            variant="dark"
          />
        </div>
      )}

      {/* Multi-Track Timeline */}
      <StudioTimeline
        offsets={offsets}
        totalDurationSec={totalDurationSec}
        currentTimeSec={currentTimeSec}
        selectedClipId={selectedClipId}
        selectedTextId={selectedTextId}
        selectedPipId={selectedPipId}
        textLayers={textLayers}
        pipLayers={pipLayers}
        beatMarkers={beatMarkers}
        sfxMarkers={sfxMarkers}
        music={music}
        voiceover={voiceover}
        onSeek={(sec) => {
          lastPlayedTimeRef.current = sec;
          setCurrentTimeSec(sec);
        }}
        onSelectClip={(id) => setSelectedClipId(id)}
        onCycleTransition={handleCycleTransition}
        onSelectText={(id) => {
          setSelectedTextId(id);
          const found = textLayers.find((t) => t.id === id);
          if (found) {
            setEditingTextLayer(found);
            setActivePanel('text');
          }
        }}
        onSelectPip={(id) => setSelectedPipId(id)}
        onPlaySfx={(sfxId) => playStudioSfx(sfxId as StudioSfxId)}
        onAddClipClick={() => fileInputRef.current?.click()}
        onAddMusicClick={() => setActivePanel('music')}
        onOpenVoiceover={() => setActivePanel('audio')}
      />

      {/* Bottom Tool Dock */}
      <nav className="no-scrollbar flex shrink-0 items-center gap-1 overflow-x-auto bg-[#0E0E15] px-2 py-2 pb-safe">
        {toolButtons.map(({ id, label, Icon, onClick }) => {
          const isActive = activePanel === id;
          return (
            <button
              key={id}
              type="button"
              onClick={onClick}
              className={`flex min-h-[50px] min-w-[58px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl px-2 text-[10.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                isActive
                  ? 'bg-white/12 text-[#EC4899]'
                  : 'text-white/75 hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals & Sheets */}
      {activePanel === 'templates' && (
        <TemplatesSheet
          activeTemplateId={activeTemplateId}
          onApply={handleApplyTemplate}
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'text' && editingTextLayer && (
        <TextEditorSheet
          layer={editingTextLayer}
          totalDurationSec={totalDurationSec || 10}
          onSave={handleSaveTextLayer}
          onDelete={
            textLayers.some((t) => t.id === editingTextLayer.id)
              ? () => {
                  pushUndo();
                  setTextLayers((prev) => prev.filter((t) => t.id !== editingTextLayer.id));
                  setSelectedTextId(null);
                }
              : undefined
          }
          onClose={() => {
            setEditingTextLayer(null);
            setActivePanel(null);
          }}
        />
      )}

      {activePanel === 'stickers' && (
        <StickersSheet
          onPick={handlePickSticker}
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'captions' && (
        <AutoCaptionsSheet
          totalDurationSec={totalDurationSec || 8}
          onGenerate={handleGenerateCaptions}
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'audio' && (
        <AudioMixSheet
          music={music}
          voiceover={voiceover}
          originalVolume={originalVolume}
          onChangeOriginalVolume={setOriginalVolume}
          onChangeMusicVolume={(v) => setMusic((m) => (m ? { ...m, volume: v } : null))}
          onChangeVoiceoverVolume={(v) => setVoiceover((vo) => (vo ? { ...vo, volume: v } : null))}
          onOpenMusicPicker={() => setActivePanel('music')}
          onRemoveMusic={() => {
            setMusic(null);
            setMusicDraft(null);
          }}
          onVoiceoverRecorded={(vo) => {
            if (voiceover?.url && voiceover.url !== vo.url && createdBlobUrlsRef.current.has(voiceover.url)) {
              try {
                URL.revokeObjectURL(voiceover.url);
              } catch {
                // ignore
              }
              createdBlobUrlsRef.current.delete(voiceover.url);
            }
            if (vo.url.startsWith('blob:')) {
              createdBlobUrlsRef.current.add(vo.url);
            }
            setVoiceover(vo);
            showToast(`Voiceover recorded (${vo.durationSec}s)`, 'success');
          }}
          onRemoveVoiceover={() => {
            if (voiceover?.url && createdBlobUrlsRef.current.has(voiceover.url)) {
              try {
                URL.revokeObjectURL(voiceover.url);
              } catch {
                // ignore
              }
              createdBlobUrlsRef.current.delete(voiceover.url);
            }
            setVoiceover(null);
          }}
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'drafts' && (
        <DraftsSheet
          drafts={drafts}
          onSaveCurrent={handleSaveDraft}
          onLoadDraft={handleLoadDraft}
          onDeleteDraft={(id) => setDrafts(deleteStudioDraft(id))}
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'music' && musicEnabled && (
        <MusicPicker
          maxClipSec={Math.min(90, Math.max(15, Math.ceil(totalDurationSec || 30)))}
          hasOriginalAudio={clips.some((c) => c.kind === 'video')}
          initialSelection={musicDraft}
          onConfirm={(sel) => {
            setMusicDraft(sel);
            setMusic({
              songId: sel.track.id,
              title: sel.track.title,
              artist: sel.track.artist,
              artwork: sel.track.artwork,
              previewUrl: sel.track.previewUrl,
              startSec: sel.start_sec,
              durationSec: sel.clip_sec,
              volume: sel.music_volume,
            });
            setOriginalVolume(sel.original_volume);
            setActivePanel(null);
            showToast(`Sound added: ${sel.track.title}`, 'success');
          }}
          onRemove={
            music
              ? () => {
                  setMusic(null);
                  setMusicDraft(null);
                  setActivePanel(null);
                }
              : undefined
          }
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'trim' && selectedClip && (
        <ClipEditSheet
          clip={selectedClip}
          onUpdate={(patch) => {
            setClips((prev) =>
              prev.map((c) => (c.id === selectedClip.id ? { ...c, ...patch } : c))
            );
          }}
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'fx' && (
        <EffectsFormatSheet
          effect={effect}
          aspectRatio={aspectRatio}
          bgStyle={bgStyle}
          onEffectChange={setEffect}
          onAspectChange={setAspectRatio}
          onBgStyleChange={setBgStyle}
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'sfx' && (
        <SfxBeatsSheet
          currentTimeSec={currentTimeSec}
          sfxMarkers={sfxMarkers}
          beatCount={beatMarkers.length}
          onAddSfx={(sfxId, label) => {
            const marker: StudioSfxMarker = {
              id: `sfx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              sfxId,
              label,
              timeSec: Number(currentTimeSec.toFixed(2)),
            };
            setSfxMarkers((prev) => [...prev, marker].sort((a, b) => a.timeSec - b.timeSec));
          }}
          onRemoveSfx={(id) => setSfxMarkers((prev) => prev.filter((m) => m.id !== id))}
          onDropBeat={handleDropBeat}
          onGenerateBpm={(bpm) => {
            const beats = generateBpmBeats(bpm, totalDurationSec || 12);
            setBeatMarkers(beats);
            showToast(`Added ${beats.length} beat markers (${bpm} BPM)`, 'success');
          }}
          onClearBeats={() => setBeatMarkers([])}
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'export' && (
        <ExportPublishSheet
          exporting={exporting}
          exportPct={exportPct}
          exportStatus={exportStatus}
          exportError={exportError}
          exportedUrl={exportedUrl}
          coverUrl={coverUrl}
          aspectRatio={aspectRatio}
          publishing={publishing}
          caption={caption}
          location={location}
          classes={joinedClasses}
          selectedClassId={selectedClassId}
          onCaptureCover={handleCaptureCover}
          onCaptionChange={setCaption}
          onLocationChange={(val) => {
            locationTouchedRef.current = true;
            setLocation(val);
          }}
          onClassChange={setSelectedClassId}
          onDownload={handleDownloadExport}
          onPublish={() => void handlePublishReel()}
          onClose={() => setActivePanel(null)}
        />
      )}

      {exitConfirmOpen && (
        <div
          onClick={() => setExitConfirmOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[340px] rounded-3xl border border-white/12 bg-[#15151F] p-5 text-center space-y-4 shadow-2xl"
          >
            <div className="space-y-1.5">
              <h3 className="font-display text-base font-bold text-white">
                Leave Video Studio?
              </h3>
              <p className="text-xs text-white/65">
                You have unsaved clips or edits on your timeline. Save a draft first or discard them.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  handleSaveDraft();
                  setExitConfirmOpen(false);
                  leaveStudio();
                }}
                className="min-h-[44px] w-full rounded-full bg-[#EC4899] px-4 text-xs font-bold text-white hover:bg-[#DB2777] cursor-pointer"
              >
                Save draft &amp; leave
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setExitConfirmOpen(false)}
                  className="min-h-[42px] flex-1 rounded-full border border-white/15 text-xs font-bold text-white hover:bg-white/5 cursor-pointer"
                >
                  Keep editing
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExitConfirmOpen(false);
                    leaveStudio();
                  }}
                  className="min-h-[42px] flex-1 rounded-full bg-rose-600/90 text-xs font-bold text-white hover:bg-rose-600 cursor-pointer"
                >
                  Discard
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <InAppCameraModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        initialMode="video"
        allowModeSwitch
        maxDurationSec={60}
        onCapture={handleCameraCapture}
      />

      {clips.length > 0 && !activePanel && (
        <span className="sr-only">
          <Film size={1} />
        </span>
      )}
    </div>
  );
}
