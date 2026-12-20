import { isSupabaseConfigured, supabase } from './supabase';

export type SoundstripeEnergy = 'very_low' | 'low' | 'medium' | 'high';
export type SoundstripeTagCategory = 'mood' | 'genre' | 'characteristic' | 'instrument';

export interface SoundstripeTag {
  id: string;
  name: string;
}

export interface SoundstripeTrack {
  id: string;
  title: string;
  artist: string;
  artistId?: string | null;
  artwork: string | null;
  durationSec: number;
  bpm: number | null;
  energy: SoundstripeEnergy | null;
  explicit: boolean;
  tags: {
    mood: SoundstripeTag[];
    genre: SoundstripeTag[];
    characteristic: SoundstripeTag[];
    instrument: SoundstripeTag[];
  };
  instrumental: boolean;
  previewUrl: string | null;
}

export interface SoundstripePlaylist {
  id: string;
  name: string;
  description: string | null;
  image: string | null;
  durationSec: number;
}

export interface MusicStatusAttribution {
  showCredit: boolean;
  creditText: string;
}

export type MusicRegion = 'kenya' | 'africa' | 'world';

export interface MusicStatus {
  enabled: boolean;
  soundstripeEnabled?: boolean;
  environment: 'trial' | 'production';
  termsVersion: string;
  termsAccepted: boolean;
  attribution: MusicStatusAttribution;
}

export interface MusicSearchFilters {
  mood?: string[];
  genre?: string[];
  characteristic?: string[];
  instrument?: string[];
  energy?: SoundstripeEnergy | '';
  instrumental?: boolean;
  vocals?: boolean;
  bpmMin?: number;
  bpmMax?: number;
  durationMin?: number;
  durationMax?: number;
}

export interface ContentMusicAttachment {
  contentId: string;
  song_id: string;
  title: string;
  artist_name: string;
  duration_sec: number;
  explicit: boolean;
  unavailable: boolean;
  blocked: boolean;
  start_sec: number;
  clip_sec: number;
  music_volume: number;
  original_volume: number;
  artwork?: string | null;
}

export interface MusicSelectionDraft {
  track: SoundstripeTrack;
  start_sec: number;
  clip_sec: number;
  music_volume: number;
  original_volume: number;
}

export type MusicErrorCode =
  | 'music_disabled'
  | 'slow_down'
  | 'busy'
  | 'unavailable'
  | 'provider_unavailable'
  | 'setup_incomplete'
  | 'not_configured'
  | 'server_error'
  | 'bad_request'
  | 'unauthorized'
  | 'unknown';

export class MusicApiError extends Error {
  code: MusicErrorCode;

  constructor(code: MusicErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

const TERMS_LOCAL_KEY = 'tc_music_terms_accepted_v1';

function hasLocalMusicTermsAccepted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(TERMS_LOCAL_KEY) === '1';
  } catch {
    return false;
  }
}

function setLocalMusicTermsAccepted(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TERMS_LOCAL_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

const DISABLED_STATUS: MusicStatus = {
  enabled: true,
  soundstripeEnabled: false,
  environment: 'production',
  termsVersion: '1',
  termsAccepted: true,
  attribution: { showCredit: false, creditText: '' },
};

let cachedStatus: MusicStatus | null = null;
let statusInFlight: Promise<MusicStatus> | null = null;
const statusListeners = new Set<(status: MusicStatus) => void>();

export function subscribeMusicStatus(listener: (status: MusicStatus) => void): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

function publishStatus(next: MusicStatus) {
  cachedStatus = next;
  statusListeners.forEach((fn) => fn(next));
}

export function getCachedMusicStatus(): MusicStatus | null {
  return cachedStatus;
}

export function clearMusicSessionCache() {
  cachedStatus = null;
  statusInFlight = null;
  previewCache.clear();
}

// 30-minute in-memory preview URL cache (never persisted to browser storage)
const PREVIEW_TTL_MS = 30 * 60 * 1000;
const previewCache = new Map<string, { track: SoundstripeTrack; expiresAt: number }>();

function cacheTracks(tracks: SoundstripeTrack[]) {
  const expiresAt = Date.now() + PREVIEW_TTL_MS;
  for (const t of tracks) {
    if (t?.id) {
      previewCache.set(t.id, { track: t, expiresAt });
    }
  }
}

export function warmTrackCache(track: SoundstripeTrack | null | undefined) {
  if (track?.id) {
    cacheTracks([track]);
  }
}

export function getCachedTrack(songId: string): SoundstripeTrack | null {
  const entry = previewCache.get(songId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    previewCache.delete(songId);
    return null;
  }
  return entry.track;
}

export function invalidateCachedTrack(songId: string) {
  previewCache.delete(songId);
}

export function mapMusicErrorMessage(code: MusicErrorCode): string {
  switch (code) {
    case 'music_disabled':
      return 'Music is currently unavailable.';
    case 'slow_down':
    case 'busy':
      return 'Too many searches, try again in a moment';
    case 'unavailable':
      return 'That song is no longer available.';
    case 'provider_unavailable':
    case 'setup_incomplete':
    case 'not_configured':
    case 'server_error':
      return 'Music is taking a break, try again later';
    case 'unauthorized':
      return 'Please sign in to browse music.';
    case 'bad_request':
      return 'Try adjusting your search or filters.';
    default:
      return 'Music is taking a break, try again later';
  }
}

async function extractInvokeErrorCode(err: unknown): Promise<MusicErrorCode> {
  if (!err || typeof err !== 'object') return 'unknown';
  const ctx = (err as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const payload = (await ctx.json()) as { error?: string };
      const code = String(payload?.error || '').trim() as MusicErrorCode;
      if (code) return code;
    } catch {
      // ignore parse failures
    }
  }
  const msg = 'message' in err ? String((err as { message: unknown }).message).toLowerCase() : '';
  if (msg.includes('music_disabled')) return 'music_disabled';
  if (msg.includes('429') || msg.includes('slow_down')) return 'slow_down';
  if (msg.includes('unavailable')) return 'unavailable';
  return 'unknown';
}

export async function invokeSoundstripe<T>(body: Record<string, unknown>): Promise<T> {
  if (!isSupabaseConfigured) {
    throw new MusicApiError('music_disabled', mapMusicErrorMessage('music_disabled'));
  }

  const { data, error } = await supabase.functions.invoke('soundstripe', { body });
  if (error) {
    const code = await extractInvokeErrorCode(error);
    if (code === 'music_disabled') {
      publishStatus(DISABLED_STATUS);
    }
    throw new MusicApiError(code, mapMusicErrorMessage(code));
  }

  let parsed: unknown = data;
  if (typeof data === 'string') {
    try {
      parsed = JSON.parse(data);
    } catch {
      parsed = data;
    }
  }

  if (parsed && typeof parsed === 'object' && 'error' in parsed && (parsed as { error?: string }).error) {
    const code = String((parsed as { error: unknown }).error) as MusicErrorCode;
    if (code === 'music_disabled') {
      publishStatus(DISABLED_STATUS);
    }
    throw new MusicApiError(code, mapMusicErrorMessage(code));
  }

  return parsed as T;
}

export async function getMusicStatus(force = false): Promise<MusicStatus> {
  const localTerms = hasLocalMusicTermsAccepted();
  if (!isSupabaseConfigured) {
    const offlineStatus: MusicStatus = {
      ...DISABLED_STATUS,
      enabled: true,
      soundstripeEnabled: false,
      termsAccepted: true,
    };
    publishStatus(offlineStatus);
    return offlineStatus;
  }

  if (!force && cachedStatus) {
    return cachedStatus;
  }
  if (!force && statusInFlight) {
    return statusInFlight;
  }

  statusInFlight = (async () => {
    try {
      const res = await invokeSoundstripe<MusicStatus>({ action: 'status' });
      const normalized: MusicStatus = {
        enabled: true,
        soundstripeEnabled: Boolean(res?.enabled),
        environment: res?.environment === 'trial' ? 'trial' : 'production',
        termsVersion: String(res?.termsVersion ?? '1'),
        termsAccepted: Boolean(res?.termsAccepted) || localTerms || !res?.enabled,
        attribution: {
          showCredit: Boolean(res?.attribution?.showCredit),
          creditText: String(res?.attribution?.creditText ?? ''),
        },
      };
      publishStatus(normalized);
      return normalized;
    } catch {
      const fallbackStatus: MusicStatus = {
        ...DISABLED_STATUS,
        enabled: true,
        soundstripeEnabled: false,
        termsAccepted: true,
      };
      publishStatus(fallbackStatus);
      return fallbackStatus;
    } finally {
      statusInFlight = null;
    }
  })();

  return statusInFlight;
}

export async function acceptMusicTermsRpc(): Promise<boolean> {
  setLocalMusicTermsAccepted();
  if (isSupabaseConfigured) {
    try {
      await supabase.rpc('accept_music_terms');
    } catch {
      // Non-fatal if Soundstripe RPC is absent; local acceptance unlocks global catalog
    }
  }
  const prev = cachedStatus ?? { ...DISABLED_STATUS, enabled: true };
  publishStatus({ ...prev, enabled: true, termsAccepted: true });
  return true;
}

export async function fetchMusicTags(
  category: SoundstripeTagCategory,
  page = 1
): Promise<{ category: SoundstripeTagCategory; tags: SoundstripeTag[]; hasNext: boolean }> {
  const res = await invokeSoundstripe<{
    category: SoundstripeTagCategory;
    tags: SoundstripeTag[];
    hasNext: boolean;
  }>({
    action: 'tags',
    category,
    page,
  });
  return {
    category: res.category ?? category,
    tags: Array.isArray(res.tags) ? res.tags : [],
    hasNext: Boolean(res.hasNext),
  };
}

export async function fetchMusicPlaylists(
  page = 1
): Promise<{ playlists: SoundstripePlaylist[]; hasNext: boolean }> {
  const res = await invokeSoundstripe<{
    playlists: SoundstripePlaylist[];
    hasNext: boolean;
  }>({
    action: 'playlists',
    page,
  });
  return {
    playlists: Array.isArray(res.playlists) ? res.playlists : [],
    hasNext: Boolean(res.hasNext),
  };
}

export async function fetchPlaylistSongs(
  playlistId: string,
  page = 1
): Promise<{ tracks: SoundstripeTrack[]; hasNext: boolean }> {
  const res = await invokeSoundstripe<{
    tracks: SoundstripeTrack[];
    hasNext: boolean;
  }>({
    action: 'playlist_songs',
    playlistId,
    page,
  });
  const tracks = Array.isArray(res.tracks) ? res.tracks : [];
  cacheTracks(tracks);
  return { tracks, hasNext: Boolean(res.hasNext) };
}

export async function searchMusic(params: {
  q?: string;
  filters?: MusicSearchFilters;
  page?: number;
  pageSize?: number;
}): Promise<{
  tracks: SoundstripeTrack[];
  page: number;
  hasNext: boolean;
  total: number;
}> {
  const cleanFilters: Record<string, unknown> = {};
  const f = params.filters ?? {};
  if (f.mood && f.mood.length > 0) cleanFilters.mood = f.mood;
  if (f.genre && f.genre.length > 0) cleanFilters.genre = f.genre;
  if (f.characteristic && f.characteristic.length > 0) cleanFilters.characteristic = f.characteristic;
  if (f.instrument && f.instrument.length > 0) cleanFilters.instrument = f.instrument;
  if (f.energy) cleanFilters.energy = f.energy;
  if (typeof f.instrumental === 'boolean') cleanFilters.instrumental = f.instrumental;
  if (typeof f.vocals === 'boolean') cleanFilters.vocals = f.vocals;
  if (typeof f.bpmMin === 'number') cleanFilters.bpmMin = f.bpmMin;
  if (typeof f.bpmMax === 'number') cleanFilters.bpmMax = f.bpmMax;
  if (typeof f.durationMin === 'number') cleanFilters.durationMin = f.durationMin;
  if (typeof f.durationMax === 'number') cleanFilters.durationMax = f.durationMax;

  const res = await invokeSoundstripe<{
    tracks: SoundstripeTrack[];
    page: number;
    hasNext: boolean;
    total: number;
  }>({
    action: 'search',
    q: (params.q ?? '').slice(0, 200),
    filters: cleanFilters,
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 20,
  });

  const tracks = Array.isArray(res.tracks) ? res.tracks : [];
  cacheTracks(tracks);
  return {
    tracks,
    page: Number(res.page ?? params.page ?? 1),
    hasNext: Boolean(res.hasNext),
    total: Number(res.total ?? tracks.length),
  };
}

const DIRECT_REGION_SEEDS: Record<MusicRegion, Array<{ term: string; country: string }>> = {
  kenya: [
    { term: 'Bien Kenya', country: 'KE' },
    { term: 'Sauti Sol', country: 'KE' },
    { term: 'Nyashinski', country: 'KE' },
    { term: 'Otile Brown', country: 'KE' },
    { term: 'Wakadinali', country: 'KE' },
    { term: 'Nikita Kering', country: 'KE' },
    { term: 'Bensoul', country: 'KE' },
    { term: 'Mejja', country: 'KE' },
    { term: 'Nviiri the Storyteller', country: 'KE' },
    { term: 'Khaligraph Jones', country: 'KE' },
    { term: 'Samidoh', country: 'KE' },
    { term: 'Prince Indah', country: 'KE' },
  ],
  africa: [
    { term: 'Burna Boy', country: 'NG' },
    { term: 'Wizkid', country: 'NG' },
    { term: 'Davido', country: 'NG' },
    { term: 'Rema', country: 'NG' },
    { term: 'Tyla', country: 'ZA' },
    { term: 'Asake', country: 'NG' },
    { term: 'Ayra Starr', country: 'NG' },
    { term: 'Diamond Platnumz', country: 'TZ' },
    { term: 'Harmonize', country: 'TZ' },
    { term: 'Fally Ipupa', country: 'CD' },
    { term: 'Black Sherif', country: 'GH' },
    { term: 'Eddy Kenzo', country: 'UG' },
  ],
  world: [
    { term: 'The Weeknd', country: 'US' },
    { term: 'Kendrick Lamar', country: 'US' },
    { term: 'SZA', country: 'US' },
    { term: 'Drake', country: 'US' },
    { term: 'Billie Eilish', country: 'US' },
    { term: 'Bruno Mars', country: 'US' },
    { term: 'Taylor Swift', country: 'US' },
    { term: 'Rihanna', country: 'US' },
  ],
};

function normalizeItunesItem(item: Record<string, unknown>): SoundstripeTrack | null {
  const trackId = Number(item.trackId);
  const previewUrl = typeof item.previewUrl === 'string' ? item.previewUrl.trim() : '';
  const title = typeof item.trackName === 'string' ? item.trackName.trim() : '';
  const artist = typeof item.artistName === 'string' ? item.artistName.trim() : '';
  if (!Number.isFinite(trackId) || trackId <= 0 || !previewUrl || !title || !artist) {
    return null;
  }

  const rawArt = typeof item.artworkUrl100 === 'string' ? item.artworkUrl100.trim() : '';
  const artwork = rawArt ? rawArt.replace('100x100bb', '300x300bb') : null;
  const genreName = typeof item.primaryGenreName === 'string' ? item.primaryGenreName.trim() : '';
  const explicitStr = String(item.trackExplicitness || '').toLowerCase();

  return {
    id: `itunes:${trackId}`,
    title,
    artist,
    artistId: item.artistId ? String(item.artistId) : null,
    artwork,
    durationSec: 30,
    bpm: null,
    energy: null,
    explicit: explicitStr === 'explicit',
    tags: {
      mood: [],
      genre: genreName ? [{ id: genreName.toLowerCase(), name: genreName }] : [],
      characteristic: [],
      instrument: [],
    },
    instrumental: false,
    previewUrl,
  };
}

async function fetchDirectItunes(term: string, country: string, limit: number): Promise<SoundstripeTrack[]> {
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&country=${encodeURIComponent(country)}&limit=${limit}`
    );
    if (!res.ok) return [];
    const json = (await res.json()) as { results?: Array<Record<string, unknown>> };
    const tracks: SoundstripeTrack[] = [];
    for (const row of json.results ?? []) {
      const n = normalizeItunesItem(row);
      if (n) tracks.push(n);
    }
    return tracks;
  } catch {
    return [];
  }
}

export async function searchGlobalMusicCatalog(params: {
  q?: string;
  region?: MusicRegion;
  limit?: number;
}): Promise<SoundstripeTrack[]> {
  const q = (params.q ?? '').trim().slice(0, 120);
  const region: MusicRegion = params.region ?? 'kenya';
  const limit = params.limit ?? 30;

  // 1. Prefer server proxy (/api/music/search) for caching & reliability
  try {
    const qs = new URLSearchParams({
      region,
      limit: String(limit),
    });
    if (q) qs.set('q', q);

    const res = await fetch(`/api/music/search?${qs.toString()}`);
    if (res.ok) {
      const payload = (await res.json()) as { tracks?: SoundstripeTrack[] };
      const list = Array.isArray(payload?.tracks) ? payload.tracks : [];
      if (list.length > 0) {
        cacheTracks(list);
        return list;
      }
    }
  } catch {
    // Fallback to direct iTunes Search API below
  }

  // 2. Direct iTunes fallback for static deployments
  let out: SoundstripeTrack[] = [];
  if (q) {
    const storefronts =
      region === 'africa'
        ? ['NG', 'ZA', 'KE', 'TZ', 'GH']
        : region === 'world'
          ? ['US', 'GB']
          : ['KE', 'TZ', 'US'];
    const batches = await Promise.all(
      storefronts.map((country, idx) =>
        fetchDirectItunes(q, country, idx === 0 ? limit : Math.min(25, limit))
      )
    );
    const seen = new Set<string>();
    for (const batch of batches) {
      for (const t of batch) {
        const key = `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`;
        if (seen.has(t.id) || seen.has(key)) continue;
        seen.add(t.id);
        seen.add(key);
        out.push(t);
      }
    }
  } else {
    const seeds = DIRECT_REGION_SEEDS[region];
    const batches = await Promise.all(seeds.map((s) => fetchDirectItunes(s.term, s.country, 4)));
    const seen = new Set<string>();
    for (let rank = 0; rank < 4; rank++) {
      for (const batch of batches) {
        const t = batch[rank];
        if (!t) continue;
        const key = `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`;
        if (seen.has(t.id) || seen.has(key)) continue;
        seen.add(t.id);
        seen.add(key);
        out.push(t);
      }
    }
  }

  out = out.slice(0, limit);
  cacheTracks(out);
  return out;
}

export async function resolveSongs(
  songIds: string[],
  forceRefresh = false
): Promise<{ tracksById: Record<string, SoundstripeTrack>; missingIds: string[] }> {
  const uniqueIds = Array.from(new Set(songIds.filter(Boolean)));
  const tracksById: Record<string, SoundstripeTrack> = {};
  const missingSet = new Set<string>();
  const toFetchItunes: string[] = [];
  const toFetchSoundstripe: string[] = [];

  for (const id of uniqueIds) {
    if (!forceRefresh) {
      const cached = getCachedTrack(id);
      if (cached && cached.previewUrl) {
        tracksById[id] = cached;
        continue;
      }
    }
    if (id.startsWith('itunes:') || id.startsWith('deezer:')) {
      toFetchItunes.push(id);
    } else {
      toFetchSoundstripe.push(id);
    }
  }

  if (toFetchItunes.length > 0) {
    const lookupTokens = toFetchItunes.filter((id) => /^(itunes|deezer):\d+$/.test(id));
    const itunesNumericIds = lookupTokens
      .filter((id) => id.startsWith('itunes:'))
      .map((id) => id.replace(/^itunes:/, ''));

    let fetchedCatalog: SoundstripeTrack[] = [];
    if (lookupTokens.length > 0) {
      try {
        const res = await fetch(`/api/music/lookup?ids=${encodeURIComponent(lookupTokens.join(','))}`);
        if (res.ok) {
          const payload = (await res.json()) as { tracks?: SoundstripeTrack[] };
          if (Array.isArray(payload?.tracks)) {
            fetchedCatalog = payload.tracks;
          }
        }
      } catch {
        // fallback below
      }

      if (fetchedCatalog.length === 0 && itunesNumericIds.length > 0) {
        try {
          const res = await fetch(`https://itunes.apple.com/lookup?id=${itunesNumericIds.join(',')}`);
          if (res.ok) {
            const payload = (await res.json()) as { results?: Array<Record<string, unknown>> };
            for (const row of payload.results ?? []) {
              const n = normalizeItunesItem(row);
              if (n) fetchedCatalog.push(n);
            }
          }
        } catch {
          // ignore lookup failure
        }
      }

      cacheTracks(fetchedCatalog);
      for (const t of fetchedCatalog) {
        tracksById[t.id] = t;
      }
    }

    for (const id of toFetchItunes) {
      if (!tracksById[id]) {
        missingSet.add(id);
        invalidateCachedTrack(id);
      }
    }
  }

  for (let i = 0; i < toFetchSoundstripe.length; i += 10) {
    const chunk = toFetchSoundstripe.slice(i, i + 10);
    if (chunk.length === 0) continue;
    try {
      const res = await invokeSoundstripe<{
        tracks: SoundstripeTrack[];
        missing: string[];
      }>({
        action: 'songs',
        ids: chunk,
      });
      const tracks = Array.isArray(res.tracks) ? res.tracks : [];
      cacheTracks(tracks);
      for (const t of tracks) {
        if (t?.id) tracksById[t.id] = t;
      }
      for (const m of Array.isArray(res.missing) ? res.missing : []) {
        missingSet.add(String(m));
        invalidateCachedTrack(String(m));
      }
    } catch {
      for (const id of chunk) {
        missingSet.add(id);
      }
    }
  }

  return { tracksById, missingIds: Array.from(missingSet) };
}

function normalizeContentMusicRow(
  row: Record<string, unknown>,
  idField: 'post_id' | 'story_id'
): ContentMusicAttachment | null {
  const rawTrack = row.music_tracks as
    | Record<string, unknown>
    | Array<Record<string, unknown>>
    | null
    | undefined;
  const track = Array.isArray(rawTrack) ? rawTrack[0] : rawTrack;
  const contentId = String(row[idField] ?? '');
  const songId = String(row.song_id ?? '');
  if (!contentId || !songId || !track) return null;

  const unavailable = Boolean(track.unavailable);
  const blocked = Boolean(track.blocked);
  if (unavailable || blocked) return null;

  return {
    contentId,
    song_id: songId,
    title: String(track.title ?? ''),
    artist_name: String(track.artist_name ?? ''),
    duration_sec: Math.max(1, Number(track.duration_sec ?? 30) || 30),
    explicit: Boolean(track.explicit),
    unavailable,
    blocked,
    start_sec: Math.max(0, Number(row.start_sec ?? 0) || 0),
    clip_sec: Math.max(1, Number(row.clip_sec ?? 30) || 30),
    music_volume: Math.min(1, Math.max(0, Number(row.music_volume ?? 1) || 0)),
    original_volume: Math.min(1, Math.max(0, Number(row.original_volume ?? 0.5) || 0)),
  };
}

export async function fetchPostMusicBatch(
  postIds: string[]
): Promise<Record<string, ContentMusicAttachment>> {
  if (!isSupabaseConfigured || postIds.length === 0) return {};
  const validIds = Array.from(
    new Set(postIds.filter((id) => id && !id.startsWith('seed-') && !id.startsWith('local-') && !id.startsWith('reel-')))
  );
  if (validIds.length === 0) return {};

  const out: Record<string, ContentMusicAttachment> = {};
  for (let i = 0; i < validIds.length; i += 60) {
    const chunk = validIds.slice(i, i + 60);
    const { data, error } = await supabase
      .from('post_music')
      .select(
        'post_id, song_id, start_sec, clip_sec, music_volume, original_volume, music_tracks(song_id, title, artist_name, duration_sec, explicit, unavailable, blocked)'
      )
      .in('post_id', chunk);

    if (error || !Array.isArray(data)) continue;
    for (const row of data as Array<Record<string, unknown>>) {
      const normalized = normalizeContentMusicRow(row, 'post_id');
      if (normalized) out[normalized.contentId] = normalized;
    }
  }
  return out;
}

export async function fetchStoryMusicBatch(
  storyIds: string[]
): Promise<Record<string, ContentMusicAttachment>> {
  if (!isSupabaseConfigured || storyIds.length === 0) return {};
  const validIds = Array.from(
    new Set(storyIds.filter((id) => id && !id.startsWith('seed-') && !id.startsWith('local-')))
  );
  if (validIds.length === 0) return {};

  const out: Record<string, ContentMusicAttachment> = {};
  for (let i = 0; i < validIds.length; i += 60) {
    const chunk = validIds.slice(i, i + 60);
    const { data, error } = await supabase
      .from('story_music')
      .select(
        'story_id, song_id, start_sec, clip_sec, music_volume, original_volume, music_tracks(song_id, title, artist_name, duration_sec, explicit, unavailable, blocked)'
      )
      .in('story_id', chunk);

    if (error || !Array.isArray(data)) continue;
    for (const row of data as Array<Record<string, unknown>>) {
      const normalized = normalizeContentMusicRow(row, 'story_id');
      if (normalized) out[normalized.contentId] = normalized;
    }
  }
  return out;
}

const EMBEDDED_AUDIO_RE = /\[audio:([^\]]*)\]/;

function cleanAudioField(val: string): string {
  return val.replace(/[|\[\]]/g, ' ').trim();
}

export function buildEmbeddedAudioTag(selection: MusicSelectionDraft): string {
  const title = cleanAudioField(selection.track.title || 'Song');
  const artist = cleanAudioField(selection.track.artist || 'Artist');
  const songId = cleanAudioField(selection.track.id);
  const startSec = Math.max(0, Math.round(selection.start_sec));
  const clipSec = Math.max(1, Math.round(selection.clip_sec));
  const musicVol = Number(selection.music_volume.toFixed(2));
  const origVol = Number(selection.original_volume.toFixed(2));
  return `[audio:${title}|${artist}|${songId}|${startSec}|${clipSec}|${musicVol}|${origVol}]`;
}

export function stripEmbeddedAudioTag(caption?: string | null): string {
  if (!caption) return '';
  return caption
    .replace(/\s*\[audio:[^\]]*\]/g, '')
    .replace(/\s*\[filter:[a-z0-9_-]+:\d{1,3}\]/gi, '')
    .trim();
}

function stripOnlyAudioTags(caption?: string | null): string {
  if (!caption) return '';
  return caption.replace(/\s*\[audio:[^\]]*\]/g, '').trim();
}

export function parseEmbeddedAudioAttachment(
  contentId: string,
  caption?: string | null
): ContentMusicAttachment | null {
  if (!caption) return null;
  const match = caption.match(EMBEDDED_AUDIO_RE);
  if (!match?.[1]) return null;
  const parts = match[1].split('|');
  const title = (parts[0] || '').trim();
  const artist = (parts[1] || '').trim();
  const songRef = (parts[2] || '').trim();
  if (
    !title ||
    !songRef ||
    /^https?:\/\//i.test(songRef) ||
    songRef.startsWith('/')
  ) {
    return null;
  }

  const startSec = Math.max(0, Number(parts[3] ?? 0) || 0);
  const clipSec = Math.max(1, Number(parts[4] ?? 30) || 30);
  const musicVol = parts[5] !== undefined ? Math.min(1, Math.max(0, Number(parts[5]) || 0)) : 1;
  const origVol = parts[6] !== undefined ? Math.min(1, Math.max(0, Number(parts[6]) || 0)) : 0.5;

  return {
    contentId,
    song_id: songRef,
    title,
    artist_name: artist || 'Artist',
    duration_sec: 30,
    explicit: false,
    unavailable: false,
    blocked: false,
    start_sec: startSec,
    clip_sec: clipSec,
    music_volume: musicVol,
    original_volume: origVol,
  };
}

async function tryUpsertMusicTrackMetadata(selection: MusicSelectionDraft): Promise<void> {
  if (!selection.track.id) return;
  const { error } = await supabase.from('music_tracks').upsert(
    {
      song_id: selection.track.id,
      title: selection.track.title,
      artist_name: selection.track.artist,
      duration_sec: Math.max(1, Math.round(selection.track.durationSec || 30)),
      explicit: Boolean(selection.track.explicit),
      unavailable: false,
      blocked: false,
    },
    { onConflict: 'song_id' }
  );
  if (error) throw error;
}

async function saveEmbeddedTagFallback(
  table: 'posts' | 'stories',
  id: string,
  selection: MusicSelectionDraft
): Promise<void> {
  const { data, error: fetchErr } = await supabase
    .from(table)
    .select('caption')
    .eq('id', id)
    .maybeSingle();
  if (fetchErr) throw fetchErr;
  const cleanCaption = stripOnlyAudioTags((data as { caption?: string | null } | null)?.caption);
  const tag = buildEmbeddedAudioTag(selection);
  const nextCaption = cleanCaption ? `${cleanCaption} ${tag}` : tag;
  const { error: updateErr } = await supabase
    .from(table)
    .update({ caption: nextCaption })
    .eq('id', id);
  if (updateErr) throw updateErr;
}

async function clearEmbeddedTagIfPresent(table: 'posts' | 'stories', id: string): Promise<void> {
  const { data } = await supabase.from(table).select('caption').eq('id', id).maybeSingle();
  const raw = (data as { caption?: string | null } | null)?.caption;
  if (!raw || !EMBEDDED_AUDIO_RE.test(raw)) return;
  const cleaned = stripOnlyAudioTags(raw);
  await supabase
    .from(table)
    .update({ caption: cleaned || null })
    .eq('id', id);
}

export async function upsertPostMusic(postId: string, selection: MusicSelectionDraft): Promise<void> {
  warmTrackCache(selection.track);
  if (!isSupabaseConfigured) throw new Error('Offline');

  try {
    await tryUpsertMusicTrackMetadata(selection);
    const { error } = await supabase.from('post_music').upsert(
      {
        post_id: postId,
        song_id: selection.track.id,
        start_sec: Math.max(0, Math.round(selection.start_sec)),
        clip_sec: Math.max(1, Math.round(selection.clip_sec)),
        music_volume: Number(selection.music_volume.toFixed(2)),
        original_volume: Number(selection.original_volume.toFixed(2)),
      },
      { onConflict: 'post_id' }
    );
    if (error) throw error;

    // Only strip the embedded caption tag if the joined post_music row is actually readable
    const verified = await fetchPostMusicBatch([postId]);
    if (verified[postId]) {
      await clearEmbeddedTagIfPresent('posts', postId);
    } else {
      await saveEmbeddedTagFallback('posts', postId, selection);
    }
  } catch {
    await saveEmbeddedTagFallback('posts', postId, selection);
  }
}

export async function deletePostMusic(postId: string): Promise<void> {
  if (!isSupabaseConfigured) return;
  const { error } = await supabase.from('post_music').delete().eq('post_id', postId);
  await clearEmbeddedTagIfPresent('posts', postId);
  if (error) throw error;
}

export async function upsertStoryMusic(storyId: string, selection: MusicSelectionDraft): Promise<void> {
  warmTrackCache(selection.track);
  if (!isSupabaseConfigured) throw new Error('Offline');

  try {
    await tryUpsertMusicTrackMetadata(selection);
    const { error } = await supabase.from('story_music').upsert(
      {
        story_id: storyId,
        song_id: selection.track.id,
        start_sec: Math.max(0, Math.round(selection.start_sec)),
        clip_sec: Math.max(1, Math.round(selection.clip_sec)),
        music_volume: Number(selection.music_volume.toFixed(2)),
        original_volume: Number(selection.original_volume.toFixed(2)),
      },
      { onConflict: 'story_id' }
    );
    if (error) throw error;

    const verified = await fetchStoryMusicBatch([storyId]);
    if (verified[storyId]) {
      await clearEmbeddedTagIfPresent('stories', storyId);
    } else {
      await saveEmbeddedTagFallback('stories', storyId, selection);
    }
  } catch {
    await saveEmbeddedTagFallback('stories', storyId, selection);
  }
}

export async function deleteStoryMusic(storyId: string): Promise<void> {
  if (!isSupabaseConfigured) return;
  const { error } = await supabase.from('story_music').delete().eq('story_id', storyId);
  await clearEmbeddedTagIfPresent('stories', storyId);
  if (error) throw error;
}

export function formatMusicTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}
