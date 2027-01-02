import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Loader2,
  Music,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsAdultUser } from '../../hooks/useDating';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { useMusicStatus } from '../../hooks/useMusicStatus';
import {
  pauseCurrentMusic,
  startAudioSegment,
  stopAllMusic,
  subscribeAudioPlayback,
} from '../../lib/audioPreview';
import {
  fetchMusicPlaylists,
  fetchPlaylistSongs,
  formatMusicTime,
  MusicApiError,
  searchGlobalMusicCatalog,
  searchMusic,
  type MusicRegion,
  type MusicSearchFilters,
  type MusicSelectionDraft,
  type SoundstripeEnergy,
  type SoundstripePlaylist,
  type SoundstripeTagCategory,
  type SoundstripeTrack,
} from '../../lib/music';
import { MusicTermsSheet } from './MusicTermsSheet';
import { ActiveFilterChips, TagChips } from './TagChips';
import { TrackRow } from './TrackRow';
import { TrimStep } from './TrimStep';

type PickerTab =
  | MusicRegion
  | 'discover'
  | 'mood'
  | 'genre'
  | 'characteristic'
  | 'instrument';

interface MusicPickerProps {
  maxClipSec: number; // 15 story, 30 photo, min(90, videoDur) video/reel
  hasOriginalAudio: boolean;
  initialSelection?: MusicSelectionDraft | null;
  onConfirm: (selection: MusicSelectionDraft) => void;
  onRemove?: () => void;
  onClose: () => void;
}

const REGION_TABS: Array<{ id: MusicRegion; label: string }> = [
  { id: 'kenya', label: '🇰🇪 Kenya' },
  { id: 'africa', label: '🌍 Africa' },
  { id: 'world', label: '🌎 World' },
];

const SOUNDSTRIPE_TABS: Array<{
  id: 'discover' | SoundstripeTagCategory;
  label: string;
}> = [
  { id: 'discover', label: 'Curated' },
  { id: 'mood', label: 'Mood' },
  { id: 'genre', label: 'Genre' },
  { id: 'characteristic', label: 'Vibe' },
  { id: 'instrument', label: 'Instrument' },
];

const ARTIST_DIRECTORIES: Record<MusicRegion, Array<{ group: string; items: string[] }>> = {
  kenya: [
    {
      group: 'Kenyan Hitmakers & Afropop',
      items: [
        'Bien',
        'Sauti Sol',
        'Nyashinski',
        'Otile Brown',
        'Nviiri the Storyteller',
        'Bensoul',
        'Savara',
        'Fancy Fingers',
        'Chimano',
        'Nikita Kering',
        'Nadia Mukami',
        'Masauti',
        'Jovial',
        'Sanaipei Tande',
        'Willy Paul',
        'Bahati',
        'Bridget Blue',
        'Xenia Manasseh',
        'Karun',
        'Fena Gitu',
        'Watendawili',
        'Wanavokali',
        'Matata',
        'Arrow Bwoy',
        'Nameless',
        'Wahu',
        'Amani',
        'Habida',
        'Kagwe Mungai',
        'H_art the Band',
      ],
    },
    {
      group: 'Gengetone, Hip-Hop & Arbantone',
      items: [
        'Wakadinali',
        'Khaligraph Jones',
        'Mejja',
        'Lil Maina',
        'Buruklyn Boyz',
        'Boutross',
        'Breeder LW',
        'Femi One',
        'Ssaru',
        'Trio Mio',
        'Ndovu Kuu',
        'King Kaka',
        'Octopizzo',
        'Mbuzi Gang',
        'Boondocks Gang',
        'Ethic Entertainment',
        'Sailors',
        'Ochungulo Family',
        'Rekles',
        'Exray',
        'Jua Cali',
        'Nonini',
        'E-Sir',
        'Dyana Cods',
        'Maandy',
        'Tipsy Gee',
      ],
    },
    {
      group: 'Mugithi, Ohangla, Benga & Gospel',
      items: [
        'Samidoh',
        'Prince Indah',
        'Musa Jakadala',
        'Emma Jalamo',
        'Tony Nyadundo',
        'Jose Gatutura',
        'Salim Young',
        'Joyce Wa Mamaa',
        'Mercy Masika',
        'Eunice Njeri',
        'Gloria Muliro',
        'Size 8 Reborn',
        'Guardian Angel',
        'Daddy Owen',
        'Evelyn Wanjiru',
        'Pitson',
        'Moji Shortbabaa',
        'Kambua',
        'Reuben Kigame',
        'Christina Shusho',
        'Gengetone',
        'Kenyan Mugithi',
        'Kenyan Ohangla',
        'Kenyan Benga',
        'Kenyan Gospel',
      ],
    },
  ],
  africa: [
    {
      group: 'West Africa (Nigeria & Ghana)',
      items: [
        'Burna Boy',
        'Wizkid',
        'Davido',
        'Rema',
        'Asake',
        'Ayra Starr',
        'Omah Lay',
        'Tems',
        'Ckay',
        'Fireboy DML',
        'Joeboy',
        'Kizz Daniel',
        'Olamide',
        'Tiwa Savage',
        'Yemi Alade',
        'Simi',
        'Adekunle Gold',
        'Ruger',
        'Bnxn',
        'Shallipopi',
        'Seyi Vibez',
        'Zinoleesky',
        'Odumodublvck',
        'Mr Eazi',
        'Tekno',
        'Patoranking',
        'Flavour',
        'Phyno',
        'Victony',
        'Lojay',
        'Black Sherif',
        'Sarkodie',
        'Shatta Wale',
        'Stonebwoy',
        'King Promise',
        'Camidoh',
        'Gyakie',
        'Kuami Eugene',
        'KiDi',
      ],
    },
    {
      group: 'East & Central Africa (TZ, UG, RW, CD)',
      items: [
        'Diamond Platnumz',
        'Harmonize',
        'Zuchu',
        'Alikiba',
        'Marioo',
        'Rayvanny',
        'Mbosso',
        'Nandy',
        'Jux',
        'Jay Melody',
        'Lava Lava',
        'Eddy Kenzo',
        'Jose Chameleone',
        'Bebe Cool',
        'Sheebah',
        'Azawi',
        'Joshua Baraka',
        'Bruce Melodie',
        'The Ben',
        'Meddy',
        'Fally Ipupa',
        'Koffi Olomide',
        "Innoss'B",
        'Gaz Mawete',
        'Ferre Gola',
        'Magic System',
        'Didi B',
        'Bongo Flava',
        'African Rumba',
      ],
    },
    {
      group: 'South, Horn & North Africa',
      items: [
        'Tyla',
        'Kabza De Small',
        'DJ Maphorisa',
        'Uncle Waffles',
        'Focalistic',
        'Makhadzi',
        'Master KG',
        'Nasty C',
        'Kelvin Momo',
        'Tyler ICU',
        'Musa Keys',
        'Toss',
        'C4 Pedro',
        'Soraia Ramos',
        'Calema',
        'Jah Prayzah',
        'Winky D',
        'Teddy Afro',
        'Gims',
        'Tayc',
        'Dadju',
        'Aya Nakamura',
        'Saad Lamjarred',
        'Amr Diab',
        'Afrobeats',
        'Amapiano',
      ],
    },
  ],
  world: [
    {
      group: 'Global Pop, R&B & Hip-Hop',
      items: [
        'The Weeknd',
        'Kendrick Lamar',
        'SZA',
        'Drake',
        'Billie Eilish',
        'Bruno Mars',
        'Taylor Swift',
        'Rihanna',
        'Sabrina Carpenter',
        'Travis Scott',
        'Coldplay',
        'Dua Lipa',
        'Bad Bunny',
        'Chris Brown',
        'Beyonce',
        'Justin Bieber',
        'Ed Sheeran',
        'Ariana Grande',
        'Post Malone',
        'Lady Gaga',
      ],
    },
  ],
};

const QUICK_POPULAR_ARTISTS: Record<MusicRegion, string[]> = {
  kenya: [
    'Bien',
    'Sauti Sol',
    'Nyashinski',
    'Otile Brown',
    'Wakadinali',
    'Nikita Kering',
    'Bensoul',
    'Nviiri the Storyteller',
    'Mejja',
    'Khaligraph Jones',
    'Nadia Mukami',
    'Lil Maina',
    'Samidoh',
    'Prince Indah',
    'Bahati',
    'Mercy Masika',
  ],
  africa: [
    'Burna Boy',
    'Wizkid',
    'Davido',
    'Rema',
    'Asake',
    'Ayra Starr',
    'Tyla',
    'Diamond Platnumz',
    'Harmonize',
    'Zuchu',
    'Alikiba',
    'Fally Ipupa',
    'Kabza De Small',
    'Black Sherif',
    'Sarkodie',
    'Eddy Kenzo',
  ],
  world: [
    'The Weeknd',
    'Kendrick Lamar',
    'SZA',
    'Drake',
    'Billie Eilish',
    'Bruno Mars',
    'Taylor Swift',
    'Rihanna',
    'Sabrina Carpenter',
    'Travis Scott',
    'Coldplay',
    'Dua Lipa',
    'Bad Bunny',
    'Chris Brown',
  ],
};

const ENERGY_OPTIONS: Array<{ value: SoundstripeEnergy; label: string }> = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Med' },
  { value: 'high', label: 'High' },
];

function isRegionTab(t: PickerTab): t is MusicRegion {
  return t === 'kenya' || t === 'africa' || t === 'world';
}

export function MusicPicker({
  maxClipSec,
  hasOriginalAudio,
  initialSelection = null,
  onConfirm,
  onRemove,
  onClose,
}: MusicPickerProps) {
  const { status, enabled, termsAccepted, attribution } = useMusicStatus();
  const soundstripeEnabled = Boolean(status.soundstripeEnabled);
  const { ready: adultReady, isAdult, age } = useIsAdultUser();

  const [termsGateOpen, setTermsGateOpen] = useState(!termsAccepted);
  const [step, setStep] = useState<'browse' | 'trim'>(() =>
    initialSelection ? 'trim' : 'browse'
  );
  const [trimTrack, setTrimTrack] = useState<SoundstripeTrack | null>(
    initialSelection?.track ?? null
  );

  const [tab, setTab] = useState<PickerTab>('kenya');
  const [selectedArtist, setSelectedArtist] = useState<string>('');
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [directoryFilter, setDirectoryFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [filters, setFilters] = useState<MusicSearchFilters>({});
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);

  // Discover Playlists (only when Soundstripe enabled)
  const [playlists, setPlaylists] = useState<SoundstripePlaylist[]>([]);
  const [playlistsLoading, setPlaylistsLoading] = useState(false);
  const [playlistsError, setPlaylistsError] = useState<string | null>(null);
  const [selectedPlaylist, setSelectedPlaylist] = useState<SoundstripePlaylist | null>(null);

  // Tracks list
  const [tracks, setTracks] = useState<SoundstripeTrack[]>([]);
  const [tracksLoading, setTracksLoading] = useState(false);
  const [tracksLoadingMore, setTracksLoadingMore] = useState(false);
  const [tracksError, setTracksError] = useState<string | null>(null);
  const [hasNextPage, setHasNextPage] = useState(false);
  const pageRef = useRef(1);

  // Shared preview state
  const [playback, setPlayback] = useState({
    activeKey: null as string | null,
    playing: false,
    progress: 0,
    loadingKey: null as string | null,
  });

  useEffect(() => {
    setTermsGateOpen(!termsAccepted);
  }, [termsAccepted]);

  useEffect(() => {
    return subscribeAudioPlayback(setPlayback);
  }, []);

  useEffect(() => {
    return () => {
      stopAllMusic();
    };
  }, []);

  useEscapeKey(enabled && !termsGateOpen, () => {
    if (directoryOpen) {
      setDirectoryOpen(false);
      return;
    }
    if (step === 'trim') {
      stopAllMusic();
      setStep('browse');
      return;
    }
    stopAllMusic();
    onClose();
  });

  // Debounce search input (350ms, max 200 chars)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim().slice(0, 200));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const hasActiveFilters = useMemo(() => {
    return Boolean(
      (filters.mood && filters.mood.length > 0) ||
        (filters.genre && filters.genre.length > 0) ||
        (filters.characteristic && filters.characteristic.length > 0) ||
        (filters.instrument && filters.instrument.length > 0) ||
        filters.energy ||
        filters.instrumental ||
        filters.vocals ||
        filters.bpmMin !== undefined ||
        filters.bpmMax !== undefined ||
        filters.durationMin !== undefined ||
        filters.durationMax !== undefined
    );
  }, [filters]);

  const inGlobalMode = isRegionTab(tab);
  const showSearchResults =
    inGlobalMode || debouncedQuery.length > 0 || hasActiveFilters || tab !== 'discover';

  // Load curated playlists on Discover if Soundstripe enabled
  const loadPlaylists = useCallback(async () => {
    if (!enabled || !soundstripeEnabled || !termsAccepted) return;
    setPlaylistsLoading(true);
    setPlaylistsError(null);
    try {
      const res = await fetchMusicPlaylists(1);
      setPlaylists(res.playlists);
    } catch (err) {
      setPlaylistsError(
        err instanceof MusicApiError ? err.message : 'Music is taking a break, try again later'
      );
    } finally {
      setPlaylistsLoading(false);
    }
  }, [enabled, soundstripeEnabled, termsAccepted]);

  useEffect(() => {
    if (soundstripeEnabled && enabled && termsAccepted && playlists.length === 0) {
      void loadPlaylists();
    }
  }, [enabled, loadPlaylists, playlists.length, soundstripeEnabled, termsAccepted]);

  // Fetch global hits / search or Soundstripe playlist/search
  const loadTracks = useCallback(
    async (page: number, append: boolean) => {
      if (!enabled || !termsAccepted) return;

      if (inGlobalMode) {
        if (append) return;
        setTracksLoading(true);
        setTracksError(null);
        setHasNextPage(false);
        try {
          const effectiveQuery = debouncedQuery || selectedArtist;
          const list = await searchGlobalMusicCatalog({
            q: effectiveQuery,
            region: tab,
            limit: 60,
          });
          setTracks(list);
        } catch {
          setTracksError('Could not load songs right now. Please try again.');
        } finally {
          setTracksLoading(false);
          setTracksLoadingMore(false);
        }
        return;
      }

      if (selectedPlaylist && !hasActiveFilters && debouncedQuery.length === 0 && tab === 'discover') {
        if (append) setTracksLoadingMore(true);
        else setTracksLoading(true);
        setTracksError(null);
        try {
          const res = await fetchPlaylistSongs(selectedPlaylist.id, page);
          pageRef.current = page;
          setHasNextPage(res.hasNext);
          setTracks((prev) => {
            if (!append) return res.tracks;
            const seen = new Set(prev.map((t) => t.id));
            return [...prev, ...res.tracks.filter((t) => !seen.has(t.id))];
          });
        } catch (err) {
          setTracksError(
            err instanceof MusicApiError ? err.message : 'Music is taking a break, try again later'
          );
        } finally {
          setTracksLoading(false);
          setTracksLoadingMore(false);
        }
        return;
      }

      if (!showSearchResults) return;

      if (append) setTracksLoadingMore(true);
      else setTracksLoading(true);
      setTracksError(null);
      try {
        const res = await searchMusic({
          q: debouncedQuery,
          filters,
          page,
          pageSize: 20,
        });
        pageRef.current = page;
        setHasNextPage(res.hasNext);
        setTracks((prev) => {
          if (!append) return res.tracks;
          const seen = new Set(prev.map((t) => t.id));
          return [...prev, ...res.tracks.filter((t) => !seen.has(t.id))];
        });
      } catch (err) {
        setTracksError(
          err instanceof MusicApiError ? err.message : 'Music is taking a break, try again later'
        );
      } finally {
        setTracksLoading(false);
        setTracksLoadingMore(false);
      }
    },
    [
      debouncedQuery,
      enabled,
      filters,
      hasActiveFilters,
      inGlobalMode,
      selectedArtist,
      selectedPlaylist,
      showSearchResults,
      tab,
      termsAccepted,
    ]
  );

  useEffect(() => {
    if (!enabled || !termsAccepted) return;
    if (showSearchResults || selectedPlaylist) {
      pageRef.current = 1;
      void loadTracks(1, false);
    }
  }, [enabled, loadTracks, selectedPlaylist, showSearchResults, termsAccepted]);

  // Infinite scroll sentinel for Soundstripe paginated results
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!hasNextPage || tracksLoading || tracksLoadingMore || step !== 'browse') return;
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadTracks(pageRef.current + 1, true);
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, loadTracks, step, tracksLoading, tracksLoadingMore]);

  // Filter explicit songs out only when user has a confirmed under-18 birthdate
  const isConfirmedMinor = adultReady && age > 0 && !isAdult;
  const visibleTracks = useMemo(() => {
    if (!isConfirmedMinor) return tracks;
    return tracks.filter((t) => !t.explicit);
  }, [isConfirmedMinor, tracks]);

  const handleToggleTag = (category: SoundstripeTagCategory, tagName: string) => {
    setSelectedPlaylist(null);
    setFilters((prev) => {
      const current = prev[category] ?? [];
      const next = current.includes(tagName)
        ? current.filter((n) => n !== tagName)
        : [...current, tagName];
      return { ...prev, [category]: next };
    });
  };

  const activeFilterPills = useMemo(() => {
    const pills: Array<{ id: string; label: string; onRemove: () => void }> = [];
    const cats: SoundstripeTagCategory[] = ['mood', 'genre', 'characteristic', 'instrument'];
    for (const cat of cats) {
      for (const name of filters[cat] ?? []) {
        pills.push({
          id: `${cat}-${name}`,
          label: name,
          onRemove: () => handleToggleTag(cat, name),
        });
      }
    }
    if (filters.energy) {
      pills.push({
        id: 'energy',
        label: `Energy: ${filters.energy}`,
        onRemove: () => setFilters((p) => ({ ...p, energy: '' })),
      });
    }
    if (filters.instrumental) {
      pills.push({
        id: 'instrumental',
        label: 'Instrumental',
        onRemove: () => setFilters((p) => ({ ...p, instrumental: undefined })),
      });
    }
    if (filters.vocals) {
      pills.push({
        id: 'vocals',
        label: 'With vocals',
        onRemove: () => setFilters((p) => ({ ...p, vocals: undefined })),
      });
    }
    if (filters.bpmMin !== undefined || filters.bpmMax !== undefined) {
      pills.push({
        id: 'bpm',
        label: `BPM ${filters.bpmMin ?? 40}–${filters.bpmMax ?? 200}`,
        onRemove: () => setFilters((p) => ({ ...p, bpmMin: undefined, bpmMax: undefined })),
      });
    }
    if (filters.durationMin !== undefined || filters.durationMax !== undefined) {
      pills.push({
        id: 'duration',
        label: `${filters.durationMin ?? 0}s–${filters.durationMax ?? 300}s`,
        onRemove: () =>
          setFilters((p) => ({ ...p, durationMin: undefined, durationMax: undefined })),
      });
    }
    return pills;
  }, [filters]);

  const handleTogglePreview = (track: SoundstripeTrack) => {
    const key = `picker-${track.id}`;
    if (playback.activeKey === key && playback.playing) {
      pauseCurrentMusic();
      return;
    }
    void startAudioSegment({
      key,
      previewUrl: track.previewUrl,
      songId: track.id,
      startSec: 0,
      clipSec: Math.min(30, Math.max(1, track.durationSec || 30)),
      volume: 1,
      muted: false,
      loop: false,
      maxPreviewSec: 30,
    });
  };

  const handleSelectTrackForTrim = (track: SoundstripeTrack) => {
    stopAllMusic();
    setTrimTrack(track);
    setStep('trim');
  };

  const filteredDirectoryGroups = useMemo(() => {
    if (!isRegionTab(tab)) return [];
    const groups = ARTIST_DIRECTORIES[tab];
    const q = directoryFilter.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter((name) => name.toLowerCase().includes(q)),
      }))
      .filter((g) => g.items.length > 0);
  }, [directoryFilter, tab]);

  const totalDirectoryCount = useMemo(() => {
    if (!isRegionTab(tab)) return 0;
    return ARTIST_DIRECTORIES[tab].reduce((sum, g) => sum + g.items.length, 0);
  }, [tab]);

  if (!enabled) return null;

  if (termsGateOpen) {
    return (
      <MusicTermsSheet
        onAccepted={() => setTermsGateOpen(false)}
        onClose={() => {
          stopAllMusic();
          onClose();
        }}
      />
    );
  }

  const allTabs = soundstripeEnabled ? [...REGION_TABS, ...SOUNDSTRIPE_TABS] : REGION_TABS;
  const quickArtists = isRegionTab(tab) ? QUICK_POPULAR_ARTISTS[tab] : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add music"
      onClick={() => {
        stopAllMusic();
        onClose();
      }}
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm md:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[92dvh] max-h-[92dvh] md:h-[82dvh] md:max-h-[760px] w-full max-w-[480px] md:max-w-[600px] flex-col rounded-t-[32px] md:rounded-3xl border-t md:border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] text-[#111118] dark:text-[#F5F5FA] shadow-2xl overflow-hidden pb-safe md:pb-0"
      >
        {/* Drag handle & Header */}
        <div className="pt-2.5 px-5 pb-3 border-b border-black/6 dark:border-white/8 space-y-2.5">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-black/15 dark:bg-white/20" />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              {step === 'browse' && !inGlobalMode && selectedPlaylist && !hasActiveFilters && !debouncedQuery ? (
                <button
                  type="button"
                  onClick={() => setSelectedPlaylist(null)}
                  className="flex h-9 w-9 -ml-2 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  aria-label="Back to playlists"
                >
                  <ArrowLeft size={18} />
                </button>
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-gradient text-white">
                  <Music size={15} />
                </div>
              )}
              <h2 className="font-display text-base font-bold truncate">
                {step === 'trim'
                  ? 'Trim & Mix'
                  : !inGlobalMode && selectedPlaylist && !hasActiveFilters && !debouncedQuery
                  ? selectedPlaylist.name
                  : 'Add Music'}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => {
                stopAllMusic();
                onClose();
              }}
              aria-label="Close music picker"
              className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {step === 'trim' && trimTrack ? (
          <TrimStep
            track={trimTrack}
            maxClipSec={maxClipSec}
            hasOriginalAudio={hasOriginalAudio}
            initialStartSec={
              initialSelection?.track.id === trimTrack.id ? initialSelection.start_sec : 0
            }
            initialClipSec={
              initialSelection?.track.id === trimTrack.id ? initialSelection.clip_sec : undefined
            }
            initialMusicVolume={
              initialSelection?.track.id === trimTrack.id ? initialSelection.music_volume : 1
            }
            initialOriginalVolume={
              initialSelection?.track.id === trimTrack.id ? initialSelection.original_volume : 0.5
            }
            canRemove={Boolean(onRemove)}
            onBack={() => setStep('browse')}
            onRemove={onRemove}
            onConfirm={onConfirm}
          />
        ) : (
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Search & Tabs */}
            <div className="px-4 pt-3 pb-2 space-y-2.5 border-b border-black/6 dark:border-white/8">
              <div className="flex items-center rounded-2xl border border-black/10 dark:border-white/12 bg-[#F6F6FA] dark:bg-[#0B0B12] px-3">
                <Search size={16} className="text-[#76768C] shrink-0" />
                <input
                  type="search"
                  maxLength={200}
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setSelectedArtist('');
                    setSelectedPlaylist(null);
                  }}
                  placeholder="Search any Kenyan, African or world song/artist..."
                  aria-label="Search music"
                  className="w-full min-h-[42px] bg-transparent px-2.5 text-sm placeholder:text-[#76768C] focus:outline-none"
                />
                {(searchInput || selectedArtist) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setSelectedArtist('');
                    }}
                    aria-label="Clear search"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-[#76768C] hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Region & Optional Curated Tabs */}
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                {allTabs.map((t) => {
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setTab(t.id);
                        setSelectedArtist('');
                        setDirectoryOpen(false);
                        setDirectoryFilter('');
                        if (t.id === 'discover') setSelectedPlaylist(null);
                      }}
                      className={`min-h-[36px] shrink-0 rounded-full px-3.5 text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-brand-gradient text-white shadow-sm'
                          : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#525266] dark:text-[#B4B4C7]'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {/* Quick Artist Filter Pills & Full Musicians Directory toggle (Kenya / Africa / World) */}
              {inGlobalMode && (
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDirectoryOpen((o) => !o);
                    }}
                    className={`inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-bold transition-colors cursor-pointer ${
                      directoryOpen
                        ? 'bg-[#7C3AED] text-white'
                        : 'border border-[#7C3AED]/40 bg-[#7C3AED]/10 text-[#7C3AED] dark:text-[#C4B5FD]'
                    }`}
                  >
                    <Users size={11} />
                    <span>All Artists ({totalDirectoryCount})</span>
                    {directoryOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedArtist('');
                      setSearchInput('');
                      setDirectoryOpen(false);
                    }}
                    className={`min-h-[32px] shrink-0 rounded-full px-3 text-[11px] font-bold transition-colors cursor-pointer ${
                      selectedArtist === '' && !debouncedQuery
                        ? 'bg-[#EC4899] text-white'
                        : 'border border-black/10 dark:border-white/12 text-[#525266] dark:text-[#B4B4C7]'
                    }`}
                  >
                    Top Hits
                  </button>
                  {quickArtists.map((artist) => {
                    const active = selectedArtist === artist;
                    return (
                      <button
                        key={artist}
                        type="button"
                        onClick={() => {
                          setSearchInput('');
                          setDirectoryOpen(false);
                          setSelectedArtist((prev) => (prev === artist ? '' : artist));
                        }}
                        className={`min-h-[32px] shrink-0 rounded-full px-3 text-[11px] font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#EC4899] text-white'
                            : 'border border-black/10 dark:border-white/12 text-[#525266] dark:text-[#B4B4C7] hover:border-[#EC4899]/40'
                        }`}
                      >
                        {artist}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Quick Filters (Soundstripe tabs only) */}
              {!inGlobalMode && (
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {ENERGY_OPTIONS.map((opt) => {
                    const active = filters.energy === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setSelectedPlaylist(null);
                          setFilters((p) => ({
                            ...p,
                            energy: active ? '' : opt.value,
                          }));
                        }}
                        className={`min-h-[32px] shrink-0 rounded-full px-3 text-[11px] font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#EC4899] text-white'
                            : 'border border-black/10 dark:border-white/12 text-[#525266] dark:text-[#B4B4C7]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPlaylist(null);
                      setFilters((p) => ({
                        ...p,
                        instrumental: p.instrumental ? undefined : true,
                        vocals: undefined,
                      }));
                    }}
                    className={`min-h-[32px] shrink-0 rounded-full px-3 text-[11px] font-bold transition-colors cursor-pointer ${
                      filters.instrumental
                        ? 'bg-[#7C3AED] text-white'
                        : 'border border-black/10 dark:border-white/12 text-[#525266] dark:text-[#B4B4C7]'
                    }`}
                  >
                    Instrumental
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPlaylist(null);
                      setFilters((p) => ({
                        ...p,
                        vocals: p.vocals ? undefined : true,
                        instrumental: undefined,
                      }));
                    }}
                    className={`min-h-[32px] shrink-0 rounded-full px-3 text-[11px] font-bold transition-colors cursor-pointer ${
                      filters.vocals
                        ? 'bg-[#7C3AED] text-white'
                        : 'border border-black/10 dark:border-white/12 text-[#525266] dark:text-[#B4B4C7]'
                    }`}
                  >
                    With vocals
                  </button>

                  <button
                    type="button"
                    onClick={() => setMoreFiltersOpen((o) => !o)}
                    className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-full border border-black/10 dark:border-white/12 px-3 text-[11px] font-bold text-[#525266] dark:text-[#B4B4C7] cursor-pointer"
                  >
                    <SlidersHorizontal size={11} />
                    <span>More filters</span>
                    {moreFiltersOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  </button>
                </div>
              )}

              {/* Collapsible BPM & Duration Sliders */}
              {!inGlobalMode && moreFiltersOpen && (
                <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-[#F6F6FA] dark:bg-[#0B0B12] p-3 space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="flex justify-between font-semibold text-[#525266] dark:text-[#B4B4C7]">
                        <span>Min BPM</span>
                        <span className="tabular-nums">{filters.bpmMin ?? 40}</span>
                      </span>
                      <input
                        type="range"
                        min={40}
                        max={200}
                        step={5}
                        value={filters.bpmMin ?? 40}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setFilters((p) => ({
                            ...p,
                            bpmMin: v <= 40 ? undefined : v,
                          }));
                        }}
                        className="w-full accent-[#EC4899]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="flex justify-between font-semibold text-[#525266] dark:text-[#B4B4C7]">
                        <span>Max BPM</span>
                        <span className="tabular-nums">{filters.bpmMax ?? 200}</span>
                      </span>
                      <input
                        type="range"
                        min={40}
                        max={200}
                        step={5}
                        value={filters.bpmMax ?? 200}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setFilters((p) => ({
                            ...p,
                            bpmMax: v >= 200 ? undefined : v,
                          }));
                        }}
                        className="w-full accent-[#EC4899]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="flex justify-between font-semibold text-[#525266] dark:text-[#B4B4C7]">
                        <span>Min length</span>
                        <span className="tabular-nums">{filters.durationMin ?? 0}s</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={240}
                        step={15}
                        value={filters.durationMin ?? 0}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setFilters((p) => ({
                            ...p,
                            durationMin: v <= 0 ? undefined : v,
                          }));
                        }}
                        className="w-full accent-[#7C3AED]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="flex justify-between font-semibold text-[#525266] dark:text-[#B4B4C7]">
                        <span>Max length</span>
                        <span className="tabular-nums">{filters.durationMax ?? 300}s</span>
                      </span>
                      <input
                        type="range"
                        min={30}
                        max={300}
                        step={15}
                        value={filters.durationMax ?? 300}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setFilters((p) => ({
                            ...p,
                            durationMax: v >= 300 ? undefined : v,
                          }));
                        }}
                        className="w-full accent-[#7C3AED]"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Active Filters Summary */}
              {!inGlobalMode && (
                <ActiveFilterChips
                  items={activeFilterPills}
                  onClearAll={() => {
                    setFilters({});
                    setSearchInput('');
                  }}
                />
              )}
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              {/* Expandable Kenyan & African Artists & Genres Directory */}
              {inGlobalMode && directoryOpen && (
                <div className="rounded-2xl border border-black/10 dark:border-white/12 bg-[#F6F6FA] dark:bg-[#0B0B12] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="search"
                      value={directoryFilter}
                      onChange={(e) => setDirectoryFilter(e.target.value)}
                      placeholder="Filter artist or genre..."
                      className="min-h-[36px] flex-1 rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] px-3 text-xs focus:outline-none focus:border-[#EC4899]"
                    />
                    <button
                      type="button"
                      onClick={() => setDirectoryOpen(false)}
                      className="min-h-[36px] rounded-xl px-3 text-xs font-bold text-[#76768C] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                    >
                      Done
                    </button>
                  </div>

                  {filteredDirectoryGroups.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#76768C] dark:text-[#9898B0]">
                      No artist matched — try typing directly in the top search bar!
                    </p>
                  ) : (
                    <div className="max-h-72 overflow-y-auto space-y-3 pr-1">
                      {filteredDirectoryGroups.map((group) => (
                        <div key={group.group} className="space-y-1.5">
                          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#76768C] dark:text-[#9898B0]">
                            {group.group}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {group.items.map((name) => {
                              const active = selectedArtist === name;
                              return (
                                <button
                                  key={name}
                                  type="button"
                                  onClick={() => {
                                    setSearchInput('');
                                    setSelectedArtist(name);
                                    setDirectoryOpen(false);
                                  }}
                                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-brand-gradient text-white'
                                      : 'bg-white dark:bg-[#15151F] border border-black/8 dark:border-white/10 text-[#111118] dark:text-[#E8E8F2] hover:border-[#EC4899]/50'
                                  }`}
                                >
                                  {name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Soundstripe Tag Category Chips */}
              {!inGlobalMode && tab !== 'discover' && (
                <TagChips
                  category={tab as SoundstripeTagCategory}
                  selectedNames={filters[tab as SoundstripeTagCategory] ?? []}
                  onToggleTag={handleToggleTag}
                />
              )}

              {/* Curated Playlists Grid (Soundstripe Discover only) */}
              {!inGlobalMode && tab === 'discover' && !hasActiveFilters && !debouncedQuery && !selectedPlaylist ? (
                playlistsLoading ? (
                  <div className="grid grid-cols-2 gap-3">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-36 animate-pulse rounded-2xl bg-black/8 dark:bg-white/10"
                      />
                    ))}
                  </div>
                ) : playlistsError ? (
                  <div className="rounded-2xl border border-rose-500/25 bg-rose-500/8 p-6 text-center space-y-3">
                    <p className="text-xs font-semibold text-rose-500 dark:text-rose-200">
                      {playlistsError}
                    </p>
                    <button
                      type="button"
                      onClick={loadPlaylists}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-brand-gradient px-4 text-xs font-bold text-white cursor-pointer"
                    >
                      <RefreshCw size={13} />
                      <span>Retry</span>
                    </button>
                  </div>
                ) : playlists.length === 0 ? (
                  <p className="py-12 text-center text-xs text-[#76768C] dark:text-[#9898B0]">
                    No playlists ready right now. Try searching above 🎶
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#76768C] dark:text-[#9898B0]">
                      Curated Vibes
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {playlists.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => setSelectedPlaylist(pl)}
                          className="group relative flex flex-col overflow-hidden rounded-2xl border border-black/8 dark:border-white/10 bg-[#F6F6FA] dark:bg-[#0B0B12] text-left hover:border-[#EC4899]/50 cursor-pointer"
                        >
                          <div className="relative aspect-[16/10] w-full overflow-hidden bg-brand-gradient">
                            {pl.image ? (
                              <img
                                src={pl.image}
                                alt={pl.name}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-white/80">
                                <Music size={24} />
                              </div>
                            )}
                          </div>
                          <div className="p-2.5 space-y-0.5">
                            <p className="truncate text-xs font-bold">{pl.name}</p>
                            {pl.durationSec > 0 && (
                              <p className="text-[10.5px] text-[#76768C] dark:text-[#9898B0] tabular-nums">
                                {formatMusicTime(pl.durationSec)} total
                              </p>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )
              ) : tracksLoading ? (
                <div className="space-y-2.5">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-16 animate-pulse rounded-2xl bg-black/8 dark:bg-white/10"
                    />
                  ))}
                </div>
              ) : tracksError ? (
                <div className="rounded-2xl border border-rose-500/25 bg-rose-500/8 p-6 text-center space-y-3">
                  <p className="text-xs font-semibold text-rose-500 dark:text-rose-200">
                    {tracksError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadTracks(1, false)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-brand-gradient px-4 text-xs font-bold text-white cursor-pointer"
                  >
                    <RefreshCw size={13} />
                    <span>Retry</span>
                  </button>
                </div>
              ) : visibleTracks.length === 0 ? (
                <p className="py-12 text-center text-sm font-medium text-[#76768C] dark:text-[#9898B0]">
                  No songs match. Try searching another artist or song 🎶
                </p>
              ) : (
                <div className="space-y-2">
                  {visibleTracks.map((track) => {
                    const key = `picker-${track.id}`;
                    const isActive = playback.activeKey === key;
                    return (
                      <TrackRow
                        key={track.id}
                        track={track}
                        isActive={isActive}
                        isPlaying={isActive && playback.playing}
                        isLoading={playback.loadingKey === key}
                        progress={isActive ? playback.progress : 0}
                        onTogglePreview={handleTogglePreview}
                        onSelectTrack={handleSelectTrackForTrim}
                      />
                    );
                  })}

                  <div ref={sentinelRef} className="py-3 flex justify-center">
                    {tracksLoadingMore && (
                      <Loader2 size={20} className="animate-spin text-[#EC4899]" />
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Attribution footer ONLY if showCredit === true */}
        {attribution.showCredit && attribution.creditText && (
          <div className="border-t border-black/6 dark:border-white/8 px-5 py-2 text-center text-[11px] text-[#76768C] dark:text-[#9898B0]">
            {attribution.creditText}
          </div>
        )}
      </div>
    </div>
  );
}
