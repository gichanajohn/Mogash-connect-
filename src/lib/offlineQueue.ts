import { isOfflineNow } from './cache';
import { isSupabaseConfigured, supabase } from './supabase';

export type OfflineAction =
  | {
      id: string;
      userId: string;
      type: 'like';
      postId: string;
      liked: boolean;
      createdAt: string;
    }
  | {
      id: string;
      userId: string;
      type: 'save';
      postId: string;
      saved: boolean;
      createdAt: string;
    }
  | {
      id: string;
      userId: string;
      type: 'comment';
      tempId: string;
      postId: string;
      parentId: string | null;
      body: string;
      createdAt: string;
    }
  | {
      id: string;
      userId: string;
      type: 'message';
      tempId: string;
      conversationId: string;
      body: string;
      replyTo: string | null;
      storyId: string | null;
      postId: string | null;
      createdAt: string;
    };

type OfflineActionInput =
  | Omit<Extract<OfflineAction, { type: 'like' }>, 'id' | 'createdAt'>
  | Omit<Extract<OfflineAction, { type: 'save' }>, 'id' | 'createdAt'>
  | Omit<Extract<OfflineAction, { type: 'comment' }>, 'id' | 'createdAt'>
  | Omit<Extract<OfflineAction, { type: 'message' }>, 'id' | 'createdAt'>;

const QUEUE_KEY_PREFIX = 'tc_offline_queue_v1_';
const MAX_QUEUE_SIZE = 100;

const queueListeners = new Set<(userId: string, count: number) => void>();
let flushInProgress = false;

function storageKey(userId: string): string {
  return `${QUEUE_KEY_PREFIX}${userId}`;
}

function readQueue(userId: string): OfflineAction[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineAction[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(userId: string, items: OfflineAction[]): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const trimmed = items.slice(-MAX_QUEUE_SIZE);
    if (trimmed.length === 0) {
      window.localStorage.removeItem(storageKey(userId));
    } else {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(trimmed));
    }
    queueListeners.forEach((fn) => fn(userId, trimmed.length));
  } catch {
    // ignore storage quota errors
  }
}

export function getOfflineQueue(userId: string): OfflineAction[] {
  return readQueue(userId);
}

export function getOfflineQueueCount(userId: string | null | undefined): number {
  if (!userId) return 0;
  return readQueue(userId).length;
}

export function subscribeOfflineQueue(
  listener: (userId: string, count: number) => void
): () => void {
  queueListeners.add(listener);
  return () => {
    queueListeners.delete(listener);
  };
}

export function enqueueOfflineAction(input: OfflineActionInput): OfflineAction {
  const existing = readQueue(input.userId);
  const action: OfflineAction = {
    ...input,
    id: `oq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  } as OfflineAction;

  let next: OfflineAction[];
  if (action.type === 'like') {
    next = existing.filter((item) => !(item.type === 'like' && item.postId === action.postId));
    next.push(action);
  } else if (action.type === 'save') {
    next = existing.filter((item) => !(item.type === 'save' && item.postId === action.postId));
    next.push(action);
  } else {
    next = [...existing, action];
  }

  writeQueue(input.userId, next);
  return action;
}

export function removeOfflineAction(userId: string, matcher: (item: OfflineAction) => boolean): void {
  const existing = readQueue(userId);
  const next = existing.filter((item) => !matcher(item));
  if (next.length !== existing.length) {
    writeQueue(userId, next);
  }
}

export function getPendingLikesMap(userId: string): Map<string, boolean> {
  const map = new Map<string, boolean>();
  for (const item of readQueue(userId)) {
    if (item.type === 'like') map.set(item.postId, item.liked);
  }
  return map;
}

export function getPendingSavesMap(userId: string): Map<string, boolean> {
  const map = new Map<string, boolean>();
  for (const item of readQueue(userId)) {
    if (item.type === 'save') map.set(item.postId, item.saved);
  }
  return map;
}

export function getPendingCommentsForPost(userId: string, postId: string): Array<Extract<OfflineAction, { type: 'comment' }>> {
  return readQueue(userId).filter(
    (item): item is Extract<OfflineAction, { type: 'comment' }> =>
      item.type === 'comment' && item.postId === postId
  );
}

export function getPendingMessagesForConversation(
  userId: string,
  conversationId: string
): Array<Extract<OfflineAction, { type: 'message' }>> {
  return readQueue(userId).filter(
    (item): item is Extract<OfflineAction, { type: 'message' }> =>
      item.type === 'message' && item.conversationId === conversationId
  );
}

export function clearOfflineQueue(userId: string): void {
  writeQueue(userId, []);
}

async function processAction(action: OfflineAction): Promise<boolean> {
  if (action.type === 'like') {
    if (action.liked) {
      const { error } = await supabase
        .from('post_likes')
        .insert({ post_id: action.postId, user_id: action.userId });
      if (error && !String(error.message).toLowerCase().includes('duplicate')) {
        throw error;
      }
    } else {
      const { error } = await supabase
        .from('post_likes')
        .delete()
        .eq('post_id', action.postId)
        .eq('user_id', action.userId);
      if (error) throw error;
    }
    return true;
  }

  if (action.type === 'save') {
    if (action.saved) {
      const { error } = await supabase
        .from('saved_posts')
        .insert({ user_id: action.userId, post_id: action.postId });
      if (error && !String(error.message).toLowerCase().includes('duplicate')) {
        throw error;
      }
    } else {
      const { error } = await supabase
        .from('saved_posts')
        .delete()
        .eq('user_id', action.userId)
        .eq('post_id', action.postId);
      if (error) throw error;
    }
    return true;
  }

  if (action.type === 'comment') {
    const { error } = await supabase.from('comments').insert({
      post_id: action.postId,
      user_id: action.userId,
      parent_id: action.parentId,
      body: action.body,
    });
    if (error) throw error;
    return true;
  }

  if (action.type === 'message') {
    const { error } = await supabase.from('messages').insert({
      conversation_id: action.conversationId,
      sender_id: action.userId,
      body: action.body,
      reply_to: action.replyTo,
      story_id: action.storyId,
      post_id: action.postId,
    });
    if (error) throw error;
    return true;
  }

  return true;
}

export interface FlushResult {
  synced: number;
  remaining: number;
}

export async function flushOfflineQueue(userId: string): Promise<FlushResult> {
  if (!userId || !isSupabaseConfigured || isOfflineNow() || flushInProgress) {
    return { synced: 0, remaining: getOfflineQueueCount(userId) };
  }

  const queue = readQueue(userId);
  if (queue.length === 0) {
    return { synced: 0, remaining: 0 };
  }

  flushInProgress = true;
  let synced = 0;
  let touchedFeed = false;
  let touchedInbox = false;
  const remaining: OfflineAction[] = [];

  try {
    for (const action of queue) {
      if (isOfflineNow()) {
        remaining.push(action);
        continue;
      }
      try {
        await processAction(action);
        synced += 1;
        if (action.type === 'like' || action.type === 'save' || action.type === 'comment') {
          touchedFeed = true;
        }
        if (action.type === 'message') {
          touchedInbox = true;
        }
      } catch (err) {
        const msg = String((err as { message?: unknown })?.message ?? '').toLowerCase();
        const code = String((err as { code?: unknown })?.code ?? '');
        // Drop permanent constraint/foreign-key errors so the queue never loops forever
        const isPermanent =
          code === '23503' ||
          code === '22P02' ||
          msg.includes('foreign key') ||
          msg.includes('invalid input syntax');
        if (!isPermanent) {
          remaining.push(action);
        }
      }
    }

    writeQueue(userId, remaining);

    if (typeof window !== 'undefined' && synced > 0) {
      window.dispatchEvent(
        new CustomEvent('tc:offline-synced', { detail: { synced, remaining: remaining.length } })
      );
      if (touchedFeed) {
        window.dispatchEvent(new CustomEvent('tc:feed-refresh'));
      }
      if (touchedInbox) {
        window.dispatchEvent(new CustomEvent('tc:inbox-refresh'));
      }
    }

    return { synced, remaining: remaining.length };
  } finally {
    flushInProgress = false;
  }
}
