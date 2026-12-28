import { isSupabaseConfigured, supabase } from './supabase';
import type {
  SecretLinkAttachment,
  SecretMediaAttachment,
  SecretPollPayload,
} from './secretRoomMedia';

export type SecretMoodId =
  | 'all'
  | 'chill'
  | 'videos'
  | 'links'
  | 'music'
  | 'confessions'
  | 'late_night'
  | 'saved';

export type SecretPostMood = Exclude<SecretMoodId, 'all' | 'saved'>;

export type SecretFeedSort = 'latest' | 'popular' | 'discussed' | 'media';

export const SECRET_MOODS: { id: SecretPostMood; label: string; emoji: string }[] = [
  { id: 'chill', label: 'Chill & Talk', emoji: '🍸' },
  { id: 'videos', label: 'Videos & Clips', emoji: '🎬' },
  { id: 'links', label: 'Links & Drops', emoji: '🔗' },
  { id: 'music', label: 'Music & Vibes', emoji: '🎧' },
  { id: 'confessions', label: 'Confessions', emoji: '🕯️' },
  { id: 'late_night', label: 'Late Night', emoji: '🌙' },
];

export const SECRET_REACTION_EMOJIS = ['🔥', '❤️', '😂', '🍸', '💯'] as const;

export interface SecretRoomPost {
  id: string;
  is_mine: boolean;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  author_verified: boolean;
  is_anonymous: boolean;
  mood: SecretPostMood;
  body: string;
  media_items: SecretMediaAttachment[];
  links: SecretLinkAttachment[];
  comments_count: number;
  reactions_summary: Record<string, number>;
  my_reaction: string | null;
  is_bookmarked: boolean;
  created_at: string;
}

export interface SecretRoomComment {
  id: string;
  post_id: string;
  is_mine: boolean;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  is_anonymous: boolean;
  body: string;
  created_at: string;
}

export interface SecretRoomChatMessage {
  id: string;
  is_mine: boolean;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  is_anonymous: boolean;
  body: string;
  media_url: string | null;
  media_kind: 'image' | 'video' | 'audio' | null;
  link_preview: SecretLinkAttachment | null;
  created_at: string;
}

export interface SecretComposerDraft {
  mood: SecretPostMood;
  body: string;
  links: SecretLinkAttachment[];
  isAnonymous: boolean;
  aliasName: string;
  isSpoiler: boolean;
  pollQuestion: string;
  pollOptions: string[];
}

export interface SecretSavedLinkItem {
  url: string;
  title: string;
  siteName: string;
  savedAt: string;
  link: SecretLinkAttachment;
}

const LOCAL_POSTS_KEY = 'tc_secret_room_posts_v1';
const LOCAL_COMMENTS_KEY = 'tc_secret_room_comments_v1';
const LOCAL_CHAT_KEY = 'tc_secret_room_chat_v1';
const PIN_STORAGE_PREFIX = 'tc_secret_pin_v1_';
const DRAFT_STORAGE_KEY = 'tc_secret_composer_draft_v1';
const SAVED_LINKS_KEY = 'tc_secret_saved_links_v1';
const POLL_VOTES_KEY = 'tc_secret_poll_votes_v1';
const STEALTH_NOTES_KEY = 'tc_secret_stealth_notes_v1';

export function isSecretSchemaMissingError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const msg = String(e.message ?? '').toLowerCase();
  return (
    e.code === '42P01' ||
    e.code === '42883' ||
    e.code === 'PGRST202' ||
    msg.includes('could not find the function') ||
    msg.includes('secret_room_') ||
    msg.includes('get_secret_room')
  );
}

export function getSavedRoomPin(userId: string): string | null {
  try {
    return window.localStorage.getItem(`${PIN_STORAGE_PREFIX}${userId}`) || null;
  } catch {
    return null;
  }
}

export function saveRoomPin(userId: string, pin: string | null): void {
  try {
    if (!pin) {
      window.localStorage.removeItem(`${PIN_STORAGE_PREFIX}${userId}`);
    } else {
      window.localStorage.setItem(`${PIN_STORAGE_PREFIX}${userId}`, pin);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadComposerDraft(): SecretComposerDraft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SecretComposerDraft;
  } catch {
    return null;
  }
}

export function saveComposerDraft(draft: SecretComposerDraft): void {
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // ignore quota errors
  }
}

export function clearComposerDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function loadSavedQuickLinks(): SecretSavedLinkItem[] {
  return readLocal<SecretSavedLinkItem>(SAVED_LINKS_KEY);
}

export function toggleSavedQuickLink(link: SecretLinkAttachment): SecretSavedLinkItem[] {
  const existing = loadSavedQuickLinks();
  const has = existing.some((item) => item.url === link.url);
  const next = has
    ? existing.filter((item) => item.url !== link.url)
    : [
        {
          url: link.url,
          title: link.title || link.siteName,
          siteName: link.siteName,
          savedAt: new Date().toISOString(),
          link,
        },
        ...existing,
      ].slice(0, 40);
  writeLocal(SAVED_LINKS_KEY, next);
  return next;
}

export function loadStealthNotes(): string {
  try {
    return (
      window.localStorage.getItem(STEALTH_NOTES_KEY) ||
      'Grocery list:\n• Milk & bread\n• Tomatoes & onions\n• Coffee\n\nReminders:\n• Call mom in the evening\n• Check electricity tokens'
    );
  } catch {
    return '';
  }
}

export function saveStealthNotes(text: string): void {
  try {
    window.localStorage.setItem(STEALTH_NOTES_KEY, text);
  } catch {
    // ignore storage errors
  }
}

interface PollVoteStore {
  [postId: string]: {
    myOptionId?: string;
    counts: Record<string, number>;
  };
}

export function getPollVotes(postId: string): {
  myOptionId: string | null;
  counts: Record<string, number>;
} {
  try {
    const raw = window.localStorage.getItem(POLL_VOTES_KEY);
    if (!raw) return { myOptionId: null, counts: {} };
    const map = JSON.parse(raw) as PollVoteStore;
    const entry = map[postId];
    return {
      myOptionId: entry?.myOptionId ?? null,
      counts: entry?.counts ?? {},
    };
  } catch {
    return { myOptionId: null, counts: {} };
  }
}

export function castLocalPollVote(
  postId: string,
  optionId: string
): { myOptionId: string; counts: Record<string, number> } {
  try {
    const raw = window.localStorage.getItem(POLL_VOTES_KEY);
    const map: PollVoteStore = raw ? (JSON.parse(raw) as PollVoteStore) : {};
    const current = map[postId] ?? { counts: {} };
    const nextCounts = { ...current.counts };
    if (current.myOptionId && nextCounts[current.myOptionId]) {
      nextCounts[current.myOptionId] = Math.max(0, nextCounts[current.myOptionId] - 1);
    }
    nextCounts[optionId] = (nextCounts[optionId] || 0) + 1;
    map[postId] = { myOptionId: optionId, counts: nextCounts };
    window.localStorage.setItem(POLL_VOTES_KEY, JSON.stringify(map));
    return { myOptionId: optionId, counts: nextCounts };
  } catch {
    return { myOptionId: optionId, counts: { [optionId]: 1 } };
  }
}

export function mergeRemotePollVote(postId: string, optionId: string, previousOptionId?: string | null): void {
  try {
    const raw = window.localStorage.getItem(POLL_VOTES_KEY);
    const map: PollVoteStore = raw ? (JSON.parse(raw) as PollVoteStore) : {};
    const current = map[postId] ?? { counts: {} };
    const nextCounts = { ...current.counts };
    if (previousOptionId && nextCounts[previousOptionId]) {
      nextCounts[previousOptionId] = Math.max(0, nextCounts[previousOptionId] - 1);
    }
    nextCounts[optionId] = (nextCounts[optionId] || 0) + 1;
    map[postId] = { ...current, counts: nextCounts };
    window.localStorage.setItem(POLL_VOTES_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function buildMediaItemsWithExtras(params: {
  mediaItems: SecretMediaAttachment[];
  poll?: SecretPollPayload | null;
  isSpoiler?: boolean;
}): SecretMediaAttachment[] {
  const out = [...params.mediaItems];
  if (params.poll && params.poll.options.length >= 2) {
    out.push({
      id: `poll-${Date.now()}`,
      url: '',
      kind: 'poll',
      poll: params.poll,
    });
  }
  if (params.isSpoiler) {
    out.push({
      id: `meta-spoiler-${Date.now()}`,
      url: '',
      kind: 'meta',
      spoiler: true,
    });
  }
  return out;
}

function readLocal<T>(key: string): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(key: string, items: T[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(items.slice(0, 120)));
  } catch {
    // ignore quota errors
  }
}

function normalizePostRow(row: Record<string, unknown>): SecretRoomPost {
  return {
    id: String(row.id ?? ''),
    is_mine: Boolean(row.is_mine),
    author_name: String(row.author_name ?? 'Guest'),
    author_username: String(row.author_username ?? 'guest'),
    author_avatar: row.author_avatar ? String(row.author_avatar) : null,
    author_verified: Boolean(row.author_verified),
    is_anonymous: Boolean(row.is_anonymous),
    mood: (String(row.mood ?? 'chill') as SecretPostMood) || 'chill',
    body: String(row.body ?? ''),
    media_items: Array.isArray(row.media_items) ? (row.media_items as SecretMediaAttachment[]) : [],
    links: Array.isArray(row.links) ? (row.links as SecretLinkAttachment[]) : [],
    comments_count: Number(row.comments_count ?? 0) || 0,
    reactions_summary:
      row.reactions_summary && typeof row.reactions_summary === 'object'
        ? (row.reactions_summary as Record<string, number>)
        : {},
    my_reaction: row.my_reaction ? String(row.my_reaction) : null,
    is_bookmarked: Boolean(row.is_bookmarked),
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

export async function verifyAdultBirthDate(dob: string): Promise<void> {
  if (!isSupabaseConfigured) return;
  const { data, error } = await supabase.rpc('verify_my_adult_dob', { p_dob: dob });
  if (error) {
    throw error;
  }
  if (data && typeof data === 'object' && (data as { ok?: boolean }).ok === false) {
    const errCode = (data as { error?: string }).error || 'must_be_18_plus';
    throw new Error(errCode);
  }
}

export async function fetchSecretPosts(
  mood: SecretMoodId = 'all',
  offset = 0,
  limit = 50
): Promise<{ posts: SecretRoomPost[]; usingLocalFallback: boolean }> {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.rpc('get_secret_room_feed', {
      p_mood: mood,
      p_limit: limit,
      p_offset: offset,
    });
    if (!error && Array.isArray(data)) {
      return {
        posts: data.map((r) => normalizePostRow(r as Record<string, unknown>)),
        usingLocalFallback: false,
      };
    }
    if (error && !isSecretSchemaMissingError(error)) {
      throw error;
    }
  }

  const allLocal = readLocal<SecretRoomPost>(LOCAL_POSTS_KEY);
  const filtered = allLocal.filter((p) => {
    if (mood === 'all') return true;
    if (mood === 'saved') return p.is_bookmarked;
    return p.mood === mood;
  });
  return {
    posts: filtered.slice(offset, offset + limit),
    usingLocalFallback: true,
  };
}

export async function createSecretPost(params: {
  userId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string | null;
  authorVerified: boolean;
  mood: SecretPostMood;
  body: string;
  mediaItems: SecretMediaAttachment[];
  links: SecretLinkAttachment[];
  isAnonymous: boolean;
  aliasName?: string;
}): Promise<{ post: SecretRoomPost; usingLocalFallback: boolean }> {
  const cleanAlias = params.aliasName?.trim().slice(0, 32) || 'Midnight Guest';
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('secret_room_posts')
      .insert({
        user_id: params.userId,
        mood: params.mood,
        body: params.body,
        media_items: params.mediaItems,
        links: params.links,
        is_anonymous: params.isAnonymous,
        alias_name: params.isAnonymous ? cleanAlias : null,
      })
      .select('id, created_at')
      .single();

    if (!error && data) {
      return {
        post: {
          id: String(data.id),
          is_mine: true,
          author_name: params.isAnonymous ? cleanAlias : params.authorName,
          author_username: params.isAnonymous ? 'incognito' : params.authorUsername,
          author_avatar: params.isAnonymous ? null : params.authorAvatar,
          author_verified: params.isAnonymous ? false : params.authorVerified,
          is_anonymous: params.isAnonymous,
          mood: params.mood,
          body: params.body,
          media_items: params.mediaItems,
          links: params.links,
          comments_count: 0,
          reactions_summary: {},
          my_reaction: null,
          is_bookmarked: false,
          created_at: String(data.created_at),
        },
        usingLocalFallback: false,
      };
    }
    if (error && !isSecretSchemaMissingError(error)) {
      throw error;
    }
  }

  const localPost: SecretRoomPost = {
    id: `local-sp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    is_mine: true,
    author_name: params.isAnonymous ? cleanAlias : params.authorName,
    author_username: params.isAnonymous ? 'incognito' : params.authorUsername,
    author_avatar: params.isAnonymous ? null : params.authorAvatar,
    author_verified: params.isAnonymous ? false : params.authorVerified,
    is_anonymous: params.isAnonymous,
    mood: params.mood,
    body: params.body,
    media_items: params.mediaItems,
    links: params.links,
    comments_count: 0,
    reactions_summary: {},
    my_reaction: null,
    is_bookmarked: false,
    created_at: new Date().toISOString(),
  };
  const existing = readLocal<SecretRoomPost>(LOCAL_POSTS_KEY);
  writeLocal(LOCAL_POSTS_KEY, [localPost, ...existing]);
  return { post: localPost, usingLocalFallback: true };
}

export async function deleteSecretPost(postId: string): Promise<void> {
  if (isSupabaseConfigured && !postId.startsWith('local-')) {
    const { error } = await supabase.from('secret_room_posts').delete().eq('id', postId);
    if (error && !isSecretSchemaMissingError(error)) throw error;
  }
  const existing = readLocal<SecretRoomPost>(LOCAL_POSTS_KEY);
  writeLocal(
    LOCAL_POSTS_KEY,
    existing.filter((p) => p.id !== postId)
  );
}

export async function toggleSecretReaction(
  postId: string,
  userId: string,
  emoji: string,
  currentEmoji: string | null
): Promise<string | null> {
  const nextEmoji = currentEmoji === emoji ? null : emoji;
  if (isSupabaseConfigured && !postId.startsWith('local-')) {
    if (!nextEmoji) {
      await supabase
        .from('secret_room_reactions')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', userId);
    } else {
      await supabase
        .from('secret_room_reactions')
        .upsert(
          { post_id: postId, user_id: userId, emoji: nextEmoji },
          { onConflict: 'post_id,user_id' }
        );
    }
  } else {
    const existing = readLocal<SecretRoomPost>(LOCAL_POSTS_KEY);
    writeLocal(
      LOCAL_POSTS_KEY,
      existing.map((p) => {
        if (p.id !== postId) return p;
        const nextSum = { ...p.reactions_summary };
        if (p.my_reaction && nextSum[p.my_reaction]) {
          nextSum[p.my_reaction] = Math.max(0, nextSum[p.my_reaction] - 1);
          if (nextSum[p.my_reaction] === 0) delete nextSum[p.my_reaction];
        }
        if (nextEmoji) {
          nextSum[nextEmoji] = (nextSum[nextEmoji] || 0) + 1;
        }
        return { ...p, my_reaction: nextEmoji, reactions_summary: nextSum };
      })
    );
  }
  return nextEmoji;
}

export async function toggleSecretBookmark(
  postId: string,
  userId: string,
  currentlySaved: boolean
): Promise<boolean> {
  const next = !currentlySaved;
  if (isSupabaseConfigured && !postId.startsWith('local-')) {
    if (next) {
      await supabase
        .from('secret_room_bookmarks')
        .upsert({ post_id: postId, user_id: userId }, { onConflict: 'user_id,post_id' });
    } else {
      await supabase
        .from('secret_room_bookmarks')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', userId);
    }
  } else {
    const existing = readLocal<SecretRoomPost>(LOCAL_POSTS_KEY);
    writeLocal(
      LOCAL_POSTS_KEY,
      existing.map((p) => (p.id === postId ? { ...p, is_bookmarked: next } : p))
    );
  }
  return next;
}

export async function fetchSecretComments(postId: string): Promise<SecretRoomComment[]> {
  if (isSupabaseConfigured && !postId.startsWith('local-')) {
    const { data, error } = await supabase.rpc('get_secret_post_comments', { p_post_id: postId });
    if (!error && Array.isArray(data)) {
      return data.map((r) => ({
        id: String(r.id),
        post_id: String(r.post_id),
        is_mine: Boolean(r.is_mine),
        author_name: String(r.author_name ?? 'Guest'),
        author_username: String(r.author_username ?? 'guest'),
        author_avatar: r.author_avatar ? String(r.author_avatar) : null,
        is_anonymous: Boolean(r.is_anonymous),
        body: String(r.body ?? ''),
        created_at: String(r.created_at),
      }));
    }
  }
  return readLocal<SecretRoomComment>(LOCAL_COMMENTS_KEY).filter((c) => c.post_id === postId);
}

export async function addSecretComment(params: {
  postId: string;
  userId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string | null;
  body: string;
  isAnonymous: boolean;
  aliasName?: string;
}): Promise<SecretRoomComment> {
  const cleanAlias = params.aliasName?.trim().slice(0, 32) || 'Midnight Guest';
  if (isSupabaseConfigured && !params.postId.startsWith('local-')) {
    const { data, error } = await supabase
      .from('secret_room_comments')
      .insert({
        post_id: params.postId,
        user_id: params.userId,
        body: params.body,
        is_anonymous: params.isAnonymous,
        alias_name: params.isAnonymous ? cleanAlias : null,
      })
      .select('id, created_at')
      .single();

    if (!error && data) {
      return {
        id: String(data.id),
        post_id: params.postId,
        is_mine: true,
        author_name: params.isAnonymous ? cleanAlias : params.authorName,
        author_username: params.isAnonymous ? 'incognito' : params.authorUsername,
        author_avatar: params.isAnonymous ? null : params.authorAvatar,
        is_anonymous: params.isAnonymous,
        body: params.body,
        created_at: String(data.created_at),
      };
    }
    if (error && !isSecretSchemaMissingError(error)) throw error;
  }

  const localComment: SecretRoomComment = {
    id: `local-sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    post_id: params.postId,
    is_mine: true,
    author_name: params.isAnonymous ? cleanAlias : params.authorName,
    author_username: params.isAnonymous ? 'incognito' : params.authorUsername,
    author_avatar: params.isAnonymous ? null : params.authorAvatar,
    is_anonymous: params.isAnonymous,
    body: params.body,
    created_at: new Date().toISOString(),
  };
  const existing = readLocal<SecretRoomComment>(LOCAL_COMMENTS_KEY);
  writeLocal(LOCAL_COMMENTS_KEY, [...existing, localComment]);

  const posts = readLocal<SecretRoomPost>(LOCAL_POSTS_KEY);
  writeLocal(
    LOCAL_POSTS_KEY,
    posts.map((p) => (p.id === params.postId ? { ...p, comments_count: p.comments_count + 1 } : p))
  );
  return localComment;
}

export async function fetchSecretChatMessages(limit = 100): Promise<{
  messages: SecretRoomChatMessage[];
  usingLocalFallback: boolean;
}> {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.rpc('get_secret_room_chat', { p_limit: limit });
    if (!error && Array.isArray(data)) {
      return {
        messages: data.map((r) => ({
          id: String(r.id),
          is_mine: Boolean(r.is_mine),
          author_name: String(r.author_name ?? 'Guest'),
          author_username: String(r.author_username ?? 'guest'),
          author_avatar: r.author_avatar ? String(r.author_avatar) : null,
          is_anonymous: Boolean(r.is_anonymous),
          body: String(r.body ?? ''),
          media_url: r.media_url ? String(r.media_url) : null,
          media_kind: (r.media_kind as SecretRoomChatMessage['media_kind']) || null,
          link_preview: r.link_preview ? (r.link_preview as SecretLinkAttachment) : null,
          created_at: String(r.created_at),
        })),
        usingLocalFallback: false,
      };
    }
    if (error && !isSecretSchemaMissingError(error)) throw error;
  }

  return {
    messages: readLocal<SecretRoomChatMessage>(LOCAL_CHAT_KEY).slice(-limit),
    usingLocalFallback: true,
  };
}

export async function sendSecretChatMessage(params: {
  userId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string | null;
  body: string;
  mediaUrl?: string | null;
  mediaKind?: 'image' | 'video' | 'audio' | null;
  linkPreview?: SecretLinkAttachment | null;
  isAnonymous: boolean;
  aliasName?: string;
}): Promise<SecretRoomChatMessage> {
  const cleanAlias = params.aliasName?.trim().slice(0, 32) || 'Midnight Guest';
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('secret_room_chat_messages')
      .insert({
        user_id: params.userId,
        body: params.body,
        media_url: params.mediaUrl ?? null,
        media_kind: params.mediaKind ?? null,
        link_preview: params.linkPreview ?? null,
        is_anonymous: params.isAnonymous,
        alias_name: params.isAnonymous ? cleanAlias : null,
      })
      .select('id, created_at')
      .single();

    if (!error && data) {
      return {
        id: String(data.id),
        is_mine: true,
        author_name: params.isAnonymous ? cleanAlias : params.authorName,
        author_username: params.isAnonymous ? 'incognito' : params.authorUsername,
        author_avatar: params.isAnonymous ? null : params.authorAvatar,
        is_anonymous: params.isAnonymous,
        body: params.body,
        media_url: params.mediaUrl ?? null,
        media_kind: params.mediaKind ?? null,
        link_preview: params.linkPreview ?? null,
        created_at: String(data.created_at),
      };
    }
    if (error && !isSecretSchemaMissingError(error)) throw error;
  }

  const localMsg: SecretRoomChatMessage = {
    id: `local-chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    is_mine: true,
    author_name: params.isAnonymous ? cleanAlias : params.authorName,
    author_username: params.isAnonymous ? 'incognito' : params.authorUsername,
    author_avatar: params.isAnonymous ? null : params.authorAvatar,
    is_anonymous: params.isAnonymous,
    body: params.body,
    media_url: params.mediaUrl ?? null,
    media_kind: params.mediaKind ?? null,
    link_preview: params.linkPreview ?? null,
    created_at: new Date().toISOString(),
  };
  const existing = readLocal<SecretRoomChatMessage>(LOCAL_CHAT_KEY);
  writeLocal(LOCAL_CHAT_KEY, [...existing, localMsg]);
  return localMsg;
}

export async function deleteSecretChatMessage(messageId: string): Promise<void> {
  if (isSupabaseConfigured && !messageId.startsWith('local-')) {
    const { error } = await supabase
      .from('secret_room_chat_messages')
      .delete()
      .eq('id', messageId);
    if (error && !isSecretSchemaMissingError(error)) throw error;
  }
  const existing = readLocal<SecretRoomChatMessage>(LOCAL_CHAT_KEY);
  writeLocal(
    LOCAL_CHAT_KEY,
    existing.filter((m) => m.id !== messageId)
  );
}
