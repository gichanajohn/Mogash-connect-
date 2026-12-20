import { useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { useAuth } from './useAuth';

export interface UserNote {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
  text: string;
  songId?: string | null;
  songTitle?: string | null;
  songArtist?: string | null;
  songArtwork?: string | null;
  songPreviewUrl?: string | null;
  songStartSec?: number;
  audience: 'everyone' | 'close_friends';
  createdAt: string;
  expiresAt: string;
  isFollowing?: boolean;
}

const LOCAL_NOTE_KEY_PREFIX = 'tc_my_note_v1_';
const NOTES_REALTIME_CHANNEL = 'tc-user-notes-v1';

function readLocalOwnNote(userId: string): UserNote | null {
  try {
    const raw = window.localStorage.getItem(`${LOCAL_NOTE_KEY_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserNote;
    if (!parsed?.expiresAt || new Date(parsed.expiresAt).getTime() <= Date.now()) {
      window.localStorage.removeItem(`${LOCAL_NOTE_KEY_PREFIX}${userId}`);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalOwnNote(userId: string, note: UserNote | null) {
  try {
    if (!note) {
      window.localStorage.removeItem(`${LOCAL_NOTE_KEY_PREFIX}${userId}`);
    } else {
      window.localStorage.setItem(`${LOCAL_NOTE_KEY_PREFIX}${userId}`, JSON.stringify(note));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function formatNoteTimeLeft(expiresAt: string): string {
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Expired';
  const hrs = Math.floor(diffMs / 3_600_000);
  if (hrs >= 1) return `${hrs}h left`;
  const mins = Math.max(1, Math.floor(diffMs / 60_000));
  return `${mins}m left`;
}

export function useUserNotes() {
  const { user, profile } = useAuth();
  const myId = user?.id ?? '';
  const [notes, setNotes] = useState<UserNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbOffline, setDbOffline] = useState(false);

  const fetchNotes = useCallback(async () => {
    if (!myId) {
      setNotes([]);
      setLoading(false);
      return;
    }

    if (!isSupabaseConfigured) {
      const own = readLocalOwnNote(myId);
      setNotes(own ? [own] : []);
      setDbOffline(true);
      setLoading(false);
      return;
    }

    try {
      // Load follow graph in parallel so followers' notes appear first (and close_friends stays mutual)
      const [notesRes, followingRes, followersRes] = await Promise.all([
        supabase
          .from('user_notes')
          .select(
            'user_id, text, song_id, song_title, song_artist, song_artwork, song_preview_url, song_start_sec, audience, created_at, expires_at'
          )
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false })
          .limit(60),
        supabase.from('follows').select('following_id').eq('follower_id', myId),
        supabase.from('follows').select('follower_id').eq('following_id', myId),
      ]);

      const { data, error } = notesRes;
      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (
          error.code === '42P01' ||
          error.code === 'PGRST205' ||
          msg.includes('user_notes') ||
          msg.includes('does not exist')
        ) {
          setDbOffline(true);
          const own = readLocalOwnNote(myId);
          setNotes(own ? [own] : []);
          return;
        }
        throw error;
      }

      setDbOffline(false);

      const followingSet = new Set(
        ((followingRes.data ?? []) as Array<{ following_id: string }>).map((r) => String(r.following_id))
      );
      const followerSet = new Set(
        ((followersRes.data ?? []) as Array<{ follower_id: string }>).map((r) => String(r.follower_id))
      );

      const rows = ((data ?? []) as Array<Record<string, unknown>>).filter((r) => {
        const uid = String(r.user_id);
        if (uid === myId) return true;
        if (r.audience === 'close_friends') {
          return followingSet.has(uid) && followerSet.has(uid);
        }
        return true;
      });

      const userIds = Array.from(new Set(rows.map((r) => String(r.user_id))));
      const profileMap = new Map<
        string,
        { username: string; display_name: string; avatar_url: string | null; is_verified: boolean }
      >();

      if (userIds.length > 0) {
        const { data: profilesData } = await supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url, is_verified')
          .in('id', userIds);

        for (const p of (profilesData ?? []) as Array<Record<string, unknown>>) {
          profileMap.set(String(p.id), {
            username: String(p.username ?? 'member'),
            display_name: String(p.display_name ?? p.username ?? 'Member'),
            avatar_url: p.avatar_url ? String(p.avatar_url) : null,
            is_verified: Boolean(p.is_verified),
          });
        }
      }

      const mapped: UserNote[] = rows.map((r) => {
        const uid = String(r.user_id);
        const prof = profileMap.get(uid);
        return {
          userId: uid,
          username: prof?.username || (uid === myId ? profile?.username || 'you' : 'member'),
          displayName:
            prof?.display_name || (uid === myId ? profile?.display_name || 'You' : 'Member'),
          avatarUrl: prof?.avatar_url ?? (uid === myId ? profile?.avatar_url ?? null : null),
          isVerified: Boolean(prof?.is_verified),
          text: String(r.text ?? ''),
          songId: r.song_id ? String(r.song_id) : null,
          songTitle: r.song_title ? String(r.song_title) : null,
          songArtist: r.song_artist ? String(r.song_artist) : null,
          songArtwork: r.song_artwork ? String(r.song_artwork) : null,
          songPreviewUrl: r.song_preview_url ? String(r.song_preview_url) : null,
          songStartSec: Number(r.song_start_sec ?? 0) || 0,
          audience: r.audience === 'close_friends' ? 'close_friends' : 'everyone',
          createdAt: String(r.created_at),
          expiresAt: String(r.expires_at),
          isFollowing: followingSet.has(uid),
        };
      });

      // Keep local own note visible if DB doesn't have it yet
      if (!mapped.some((n) => n.userId === myId)) {
        const localOwn = readLocalOwnNote(myId);
        if (localOwn) mapped.unshift(localOwn);
      }

      // Sort: people you follow first, then music notes, then newest
      mapped.sort((a, b) => {
        if (a.userId === myId) return -1;
        if (b.userId === myId) return 1;
        if (Boolean(a.isFollowing) !== Boolean(b.isFollowing)) {
          return a.isFollowing ? -1 : 1;
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      setNotes(mapped);
    } catch {
      const own = readLocalOwnNote(myId);
      setNotes(own ? [own] : []);
    } finally {
      setLoading(false);
    }
  }, [myId, profile?.avatar_url, profile?.display_name, profile?.username]);

  useEffect(() => {
    void fetchNotes();
    if (!isSupabaseConfigured || !myId) return;

    const channel = supabase
      .channel(NOTES_REALTIME_CHANNEL)
      .on('broadcast', { event: 'note-updated' }, ({ payload }) => {
        const incoming = (payload as { note?: UserNote | null; deletedUserId?: string } | null);
        if (incoming?.deletedUserId) {
          setNotes((prev) => prev.filter((n) => n.userId !== incoming.deletedUserId));
          return;
        }
        if (incoming?.note && incoming.note.userId) {
          const incomingNote = incoming.note;
          if (incomingNote.audience === 'everyone' || incomingNote.userId === myId) {
            setNotes((prev) => {
              const without = prev.filter((n) => n.userId !== incomingNote.userId);
              return [incomingNote, ...without];
            });
          }
        }
        void fetchNotes();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchNotes, myId]);

  const broadcastNoteEvent = useCallback((payload: Record<string, unknown>) => {
    if (!isSupabaseConfigured) return;
    const ch = supabase.channel(NOTES_REALTIME_CHANNEL);
    ch.subscribe((st) => {
      if (st === 'SUBSCRIBED') {
        void ch.send({ type: 'broadcast', event: 'note-updated', payload });
        window.setTimeout(() => void supabase.removeChannel(ch), 600);
      }
    });
  }, []);

  const saveMyNote = useCallback(
    async (input: {
      text: string;
      audience: 'everyone' | 'close_friends';
      songId?: string | null;
      songTitle?: string | null;
      songArtist?: string | null;
      songArtwork?: string | null;
      songPreviewUrl?: string | null;
      songStartSec?: number;
    }) => {
      if (!myId) return;
      const now = new Date();
      const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const localNote: UserNote = {
        userId: myId,
        username: profile?.username || 'you',
        displayName: profile?.display_name || 'You',
        avatarUrl: profile?.avatar_url ?? null,
        isVerified: Boolean(profile?.is_verified),
        text: input.text.trim().slice(0, 60),
        songId: input.songId ?? null,
        songTitle: input.songTitle ?? null,
        songArtist: input.songArtist ?? null,
        songArtwork: input.songArtwork ?? null,
        songPreviewUrl: input.songPreviewUrl ?? null,
        songStartSec: input.songStartSec ?? 0,
        audience: input.audience,
        createdAt: now.toISOString(),
        expiresAt: expires.toISOString(),
      };

      writeLocalOwnNote(myId, localNote);
      setNotes((prev) => [localNote, ...prev.filter((n) => n.userId !== myId)]);

      if (isSupabaseConfigured && !dbOffline) {
        const { error } = await supabase.from('user_notes').upsert(
          {
            user_id: myId,
            text: localNote.text,
            song_id: localNote.songId,
            song_title: localNote.songTitle,
            song_artist: localNote.songArtist,
            song_artwork: localNote.songArtwork,
            song_preview_url: localNote.songPreviewUrl,
            song_start_sec: localNote.songStartSec,
            audience: localNote.audience,
            created_at: localNote.createdAt,
            expires_at: localNote.expiresAt,
          },
          { onConflict: 'user_id' }
        );
        if (error) {
          setDbOffline(true);
        }
      }

      broadcastNoteEvent({ userId: myId, note: localNote });
    },
    [
      broadcastNoteEvent,
      dbOffline,
      myId,
      profile?.avatar_url,
      profile?.display_name,
      profile?.is_verified,
      profile?.username,
    ]
  );

  const deleteMyNote = useCallback(async () => {
    if (!myId) return;
    writeLocalOwnNote(myId, null);
    setNotes((prev) => prev.filter((n) => n.userId !== myId));
    if (isSupabaseConfigured && !dbOffline) {
      await supabase.from('user_notes').delete().eq('user_id', myId);
    }
    broadcastNoteEvent({ deletedUserId: myId });
  }, [broadcastNoteEvent, dbOffline, myId]);

  const myNote = notes.find((n) => n.userId === myId) ?? null;
  const friendNotes = notes.filter((n) => n.userId !== myId);

  return {
    notes,
    myNote,
    friendNotes,
    loading,
    dbOffline,
    saveMyNote,
    deleteMyNote,
    refreshNotes: fetchNotes,
  };
}
