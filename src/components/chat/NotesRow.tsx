import {
  Music,
  Pause,
  Pencil,
  Play,
  Plus,
  Send,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { notifyInboxRefresh } from '../../hooks/useConversations';
import { useToast } from '../../hooks/useToast';
import {
  formatNoteTimeLeft,
  useUserNotes,
  type UserNote,
} from '../../hooks/useUserNotes';
import {
  pauseCurrentMusic,
  startAudioSegment,
  stopAllMusic,
  subscribeAudioPlayback,
} from '../../lib/audioPreview';
import type { MusicSelectionDraft } from '../../lib/music';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { Avatar } from '../Avatar';
import { MusicPicker } from '../music/MusicPicker';
import { VerifiedBadge } from '../VerifiedBadge';

const QUICK_NOTE_REACTIONS = ['❤️', '🔥', '😂', '😍', '🎵'] as const;

function NoteEqualizerBars({ playing }: { playing: boolean }) {
  return (
    <span className="inline-flex h-2.5 items-end gap-[2px] shrink-0" aria-hidden="true">
      <span
        className={`w-[2px] rounded-full bg-[#EC4899] transition-all ${
          playing ? 'h-2.5 animate-pulse' : 'h-1.5'
        }`}
      />
      <span
        className={`w-[2px] rounded-full bg-[#EC4899] transition-all ${
          playing ? 'h-1.5 animate-bounce' : 'h-2.5'
        }`}
      />
      <span
        className={`w-[2px] rounded-full bg-[#EC4899] transition-all ${
          playing ? 'h-2 animate-pulse' : 'h-1'
        }`}
      />
    </span>
  );
}

export function NotesRow() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { showToast } = useToast();
  const { myNote, friendNotes, saveMyNote, deleteMyNote } = useUserNotes();

  const [composeOpen, setComposeOpen] = useState(false);
  const [viewingNote, setViewingNote] = useState<UserNote | null>(null);
  const [noteText, setNoteText] = useState('');
  const [audience, setAudience] = useState<'everyone' | 'close_friends'>('everyone');
  const [musicDraft, setMusicDraft] = useState<MusicSelectionDraft | null>(null);
  const [musicPickerOpen, setMusicPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [activeAudioKey, setActiveAudioKey] = useState<string | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioProgress, setAudioProgress] = useState(0);

  useEffect(() => {
    const unsub = subscribeAudioPlayback((st) => {
      setActiveAudioKey(st.activeKey);
      setAudioPlaying(st.playing);
      setAudioProgress(st.progress ?? 0);
    });
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!composeOpen && !viewingNote) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || musicPickerOpen) return;
      if (viewingNote) {
        if (activeAudioKey === `note-${viewingNote.userId}`) stopAllMusic();
        setViewingNote(null);
      } else if (composeOpen) {
        setComposeOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeAudioKey, composeOpen, musicPickerOpen, viewingNote]);

  const stopNoteAudio = (noteUserId?: string) => {
    if (!noteUserId) {
      if (activeAudioKey?.startsWith('note-')) stopAllMusic();
      return;
    }
    if (activeAudioKey === `note-${noteUserId}`) stopAllMusic();
  };

  const openComposer = () => {
    setViewingNote(null);
    setNoteText(myNote?.text || '');
    setAudience(myNote?.audience || 'everyone');
    setMusicDraft(
      myNote?.songId && myNote.songTitle
        ? {
            track: {
              id: myNote.songId,
              title: myNote.songTitle,
              artist: myNote.songArtist || 'Artist',
              artistId: null,
              artwork: myNote.songArtwork || null,
              durationSec: 30,
              bpm: null,
              energy: null,
              explicit: false,
              tags: { mood: [], genre: [], characteristic: [], instrument: [] },
              instrumental: false,
              previewUrl: myNote.songPreviewUrl || null,
            },
            start_sec: myNote.songStartSec || 0,
            clip_sec: 15,
            music_volume: 1,
            original_volume: 0,
          }
        : null
    );
    setComposeOpen(true);
  };

  const handleSaveNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!noteText.trim() && !musicDraft) return;
    setSaving(true);
    try {
      await saveMyNote({
        text: noteText.trim(),
        audience,
        songId: musicDraft?.track.id ?? null,
        songTitle: musicDraft?.track.title ?? null,
        songArtist: musicDraft?.track.artist ?? null,
        songArtwork: musicDraft?.track.artwork ?? null,
        songPreviewUrl: musicDraft?.track.previewUrl ?? null,
        songStartSec: musicDraft?.start_sec ?? 0,
      });
      setComposeOpen(false);
      showToast(
        audience === 'close_friends'
          ? 'Note shared with Close Friends for 24h!'
          : 'Note shared with your followers for 24h!',
        'success'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNote = async () => {
    stopNoteAudio(user?.id);
    await deleteMyNote();
    setComposeOpen(false);
    setViewingNote(null);
    showToast('Note removed.', 'info');
  };

  const togglePlayNoteSong = (note: UserNote) => {
    const key = `note-${note.userId}`;
    if (activeAudioKey === key && audioPlaying) {
      pauseCurrentMusic();
      return;
    }
    const fallbackQuery = [note.songTitle, note.songArtist].filter(Boolean).join(' ').trim();
    void startAudioSegment({
      key,
      songId: note.songId ?? undefined,
      previewUrl: note.songPreviewUrl ?? null,
      fallbackQuery: fallbackQuery || undefined,
      startSec: note.songStartSec ?? 0,
      clipSec: 20,
      volume: 1,
      muted: false,
      loop: true,
      maxPreviewSec: 30,
      onError: () => {
        showToast('Could not load song preview right now.', 'error');
      },
    });
  };

  const sendReplyMessage = async (targetNote: UserNote, messageBody: string) => {
    if (!messageBody.trim() || !isSupabaseConfigured || !user) return;
    setSendingReply(true);
    try {
      const { data: cid, error: dmErr } = await supabase.rpc('get_or_create_dm', {
        other: targetNote.userId,
      });
      if (dmErr || !cid) throw dmErr || new Error('DM unavailable');
      const context = targetNote.text
        ? `"${targetNote.text}"`
        : targetNote.songTitle
        ? `🎵 ${targetNote.songTitle}`
        : 'your note';
      const { error: msgErr } = await supabase.from('messages').insert({
        conversation_id: String(cid),
        sender_id: user.id,
        body: `Replied to your note (${context}): ${messageBody.trim()}`,
      });
      if (msgErr) throw msgErr;
      notifyInboxRefresh();
      setReplyText('');
      stopNoteAudio(targetNote.userId);
      setViewingNote(null);
      navigate(`/chats/${cid}`);
    } catch {
      showToast('Could not send reply right now.', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  const handleReplyToNote = (e: FormEvent) => {
    e.preventDefault();
    if (!viewingNote) return;
    void sendReplyMessage(viewingNote, replyText);
  };

  const myName = profile?.display_name || user?.user_metadata?.display_name || 'You';
  const isMyNotePlaying = Boolean(myNote && activeAudioKey === `note-${myNote.userId}` && audioPlaying);

  return (
    <>
      <section
        aria-label="Notes"
        className="mb-3 -mx-4 px-4 pt-3 pb-1 overflow-x-auto no-scrollbar"
      >
        <div className="flex items-end gap-3.5">
          {/* Your Note Bubble (Instagram position #1) */}
          <div className="flex w-[80px] shrink-0 flex-col items-center">
            <div className="relative flex flex-col items-center">
              <button
                type="button"
                onClick={() => {
                  if (myNote) {
                    setViewingNote(myNote);
                    if (myNote.songId || myNote.songPreviewUrl) {
                      togglePlayNoteSong(myNote);
                    }
                  } else {
                    openComposer();
                  }
                }}
                className="relative mb-1.5 max-w-[84px] min-h-[30px] rounded-2xl border border-black/8 dark:border-white/14 bg-white dark:bg-[#1E1E2E] px-2.5 py-1.5 text-center shadow-[0_6px_18px_rgba(0,0,0,0.08)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.45)] cursor-pointer transition-transform active:scale-95"
              >
                {myNote ? (
                  <div className="space-y-0.5">
                    {myNote.songTitle && (
                      <p className="flex items-center justify-center gap-1 text-[8.5px] font-bold text-[#EC4899]">
                        <NoteEqualizerBars playing={isMyNotePlaying} />
                        <span className="truncate max-w-[54px]">{myNote.songTitle}</span>
                      </p>
                    )}
                    {myNote.text && (
                      <p className="line-clamp-2 text-[9.5px] font-semibold leading-tight text-[#111118] dark:text-white">
                        {myNote.text}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-[10px] font-semibold text-[#76768C] dark:text-[#A4A4BC]">
                    Note...
                  </p>
                )}
                {/* Double thought-bubble tail dots */}
                <span className="absolute -bottom-[5px] left-4 h-2.5 w-2.5 rounded-full border-b border-r border-black/8 dark:border-white/12 bg-white dark:bg-[#1E1E2E]" />
                <span className="absolute -bottom-[10px] left-3 h-1.5 w-1.5 rounded-full bg-white dark:bg-[#1E1E2E] border border-black/6 dark:border-white/10" />
              </button>

              <button
                type="button"
                onClick={openComposer}
                aria-label={myNote ? 'Edit your note' : 'Add a note'}
                className="relative cursor-pointer transition-transform active:scale-95"
              >
                <Avatar
                  src={profile?.avatar_url}
                  name={myName}
                  size="md"
                  ring={myNote?.audience === 'close_friends'}
                />
                <span className="absolute -right-0.5 -bottom-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#F6F6FA] dark:border-[#0B0B12] bg-brand-gradient text-white shadow">
                  {myNote ? <Pencil size={9} strokeWidth={2.6} /> : <Plus size={11} strokeWidth={3} />}
                </span>
              </button>
            </div>
            <span className="mt-1.5 w-full truncate text-center text-[10.5px] font-medium text-[#76768C] dark:text-[#9898B0]">
              Your note
            </span>
          </div>

          {/* Followers & Friends Active 24h Notes */}
          {friendNotes.map((note) => {
            const isClose = note.audience === 'close_friends';
            const hasSong = Boolean(note.songId || note.songPreviewUrl || note.songTitle);
            const isThisPlaying = activeAudioKey === `note-${note.userId}` && audioPlaying;

            return (
              <div
                key={note.userId}
                className="flex w-[80px] shrink-0 flex-col items-center"
              >
                <div className="relative flex flex-col items-center">
                  {/* Floating thought bubble */}
                  <button
                    type="button"
                    onClick={() => {
                      setViewingNote(note);
                      setReplyText('');
                      if (hasSong) {
                        togglePlayNoteSong(note);
                      }
                    }}
                    className={`relative mb-1.5 max-w-[84px] min-h-[30px] rounded-2xl border px-2.5 py-1.5 text-center shadow-[0_6px_18px_rgba(0,0,0,0.08)] dark:shadow-[0_6px_20px_rgba(0,0,0,0.45)] cursor-pointer transition-transform active:scale-95 ${
                      isClose
                        ? 'border-emerald-400/60 bg-emerald-500/12 dark:bg-emerald-950/75'
                        : isThisPlaying
                        ? 'border-[#EC4899]/70 bg-white dark:bg-[#23192D]'
                        : 'border-black/8 dark:border-white/14 bg-white dark:bg-[#1E1E2E]'
                    }`}
                  >
                    {note.songTitle && (
                      <p className="flex items-center justify-center gap-1 text-[8.5px] font-bold text-[#EC4899]">
                        <NoteEqualizerBars playing={isThisPlaying} />
                        <span className="truncate max-w-[52px]">{note.songTitle}</span>
                      </p>
                    )}
                    {note.text && (
                      <p className="line-clamp-2 text-[9.5px] font-semibold leading-tight text-[#111118] dark:text-white">
                        {note.text}
                      </p>
                    )}
                    <span
                      className={`absolute -bottom-[5px] left-4 h-2.5 w-2.5 rounded-full ${
                        isClose
                          ? 'bg-emerald-500/35'
                          : 'border-b border-r border-black/8 dark:border-white/12 bg-white dark:bg-[#1E1E2E]'
                      }`}
                    />
                    <span
                      className={`absolute -bottom-[10px] left-3 h-1.5 w-1.5 rounded-full ${
                        isClose
                          ? 'bg-emerald-500/30'
                          : 'bg-white dark:bg-[#1E1E2E] border border-black/6 dark:border-white/10'
                      }`}
                    />
                  </button>

                  {/* Avatar + 1-Tap quick listen button for music notes */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setViewingNote(note);
                        setReplyText('');
                        if (hasSong) {
                          togglePlayNoteSong(note);
                        }
                      }}
                      className="cursor-pointer transition-transform active:scale-95 block"
                    >
                      <Avatar
                        src={note.avatarUrl}
                        name={note.displayName}
                        size="md"
                        ring={isClose || isThisPlaying}
                      />
                    </button>
                    {hasSong && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePlayNoteSong(note);
                        }}
                        aria-label={isThisPlaying ? `Pause ${note.songTitle}` : `Listen to ${note.songTitle}`}
                        className={`absolute -right-1 -bottom-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#F6F6FA] dark:border-[#0B0B12] shadow cursor-pointer ${
                          isThisPlaying
                            ? 'bg-[#EC4899] text-white'
                            : 'bg-[#111118] text-white dark:bg-white dark:text-[#111118]'
                        }`}
                      >
                        {isThisPlaying ? (
                          <Pause size={8} fill="currentColor" />
                        ) : (
                          <Play size={8} fill="currentColor" className="ml-[1px]" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
                <span className="mt-1.5 w-full truncate text-center text-[10.5px] font-semibold text-[#111118] dark:text-[#E8E8F2]">
                  {note.username}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Compose / Edit My Note Modal */}
      <AnimatePresence>
        {composeOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setComposeOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          >
            <motion.form
              initial={{ scale: 0.92, y: 16 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.92, y: 16 }}
              onSubmit={(e) => void handleSaveNote(e)}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[360px] rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-extrabold text-[#111118] dark:text-white">
                  {myNote ? 'Edit Note' : 'New Note'}
                </h3>
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  aria-label="Close note composer"
                  className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Live Preview Thought Bubble over Avatar */}
              <div className="flex flex-col items-center pt-1 pb-1">
                <div className="relative mb-2.5 max-w-[240px] rounded-3xl border border-black/10 dark:border-white/12 bg-[#F6F6FA] dark:bg-[#0B0B12] px-4 py-2.5 text-center shadow-sm">
                  {musicDraft && (
                    <p className="mb-0.5 flex items-center justify-center gap-1 text-[10px] font-bold text-[#EC4899] truncate">
                      <Music size={10} />
                      <span className="truncate">{musicDraft.track.title}</span>
                    </p>
                  )}
                  <input
                    type="text"
                    maxLength={60}
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Share a thought..."
                    autoFocus
                    className="w-full bg-transparent text-center text-sm font-semibold text-[#111118] dark:text-white placeholder:text-[#76768C] focus:outline-none"
                  />
                  <span className="absolute -bottom-1.5 left-10 h-3 w-3 rounded-full bg-[#F6F6FA] dark:bg-[#0B0B12] border-b border-r border-black/8 dark:border-white/10" />
                </div>
                <Avatar
                  src={profile?.avatar_url}
                  name={myName}
                  size="lg"
                  ring={audience === 'close_friends'}
                />
                <p className="mt-1.5 text-[11px] font-semibold text-[#76768C] tabular-nums">
                  {noteText.length}/60 · Shown on Chats & your Profile for 24h
                </p>
              </div>

              {/* Attach Music Chip */}
              <button
                type="button"
                onClick={() => setMusicPickerOpen(true)}
                className="flex min-h-[42px] w-full items-center justify-between gap-2 rounded-2xl border border-black/10 dark:border-white/12 bg-[#F6F6FA] dark:bg-[#0B0B12] px-3.5 text-xs font-bold text-[#111118] dark:text-white cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Music size={15} className="text-[#EC4899] shrink-0" />
                  <span className="truncate">
                    {musicDraft
                      ? `${musicDraft.track.title} · ${musicDraft.track.artist}`
                      : 'Add a song clip'}
                  </span>
                </span>
                {musicDraft && (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setMusicDraft(null);
                    }}
                    className="text-[11px] text-rose-500 font-bold"
                  >
                    Remove
                  </span>
                )}
              </button>

              {/* Audience Selector */}
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-black/5 dark:bg-[#0B0B12] p-1">
                <button
                  type="button"
                  onClick={() => setAudience('everyone')}
                  className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    audience === 'everyone'
                      ? 'bg-white dark:bg-[#1E1E2C] text-[#111118] dark:text-white shadow-sm'
                      : 'text-[#76768C]'
                  }`}
                >
                  <Users size={13} />
                  <span>All Followers</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAudience('close_friends')}
                  className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    audience === 'close_friends'
                      ? 'bg-emerald-500 text-white shadow-sm'
                      : 'text-[#76768C]'
                  }`}
                >
                  <Star size={13} className={audience === 'close_friends' ? 'fill-white' : ''} />
                  <span>Close Friends</span>
                </button>
              </div>

              <div className="flex gap-2">
                {myNote && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteNote()}
                    aria-label="Delete note"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-500 cursor-pointer"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving || (!noteText.trim() && !musicDraft)}
                  className="min-h-[44px] flex-1 rounded-full bg-brand-gradient px-5 text-xs font-extrabold text-white shadow-brand-glow disabled:opacity-45 cursor-pointer"
                >
                  {saving ? 'Sharing...' : 'Share Note'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* View Note Sheet (Own or Follower) + Listen + React + Reply */}
      <AnimatePresence>
        {viewingNote && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              stopNoteAudio(viewingNote.userId);
              setViewingNote(null);
            }}
            className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/65 backdrop-blur-sm md:p-6"
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[480px] md:max-w-[440px] rounded-t-3xl md:rounded-3xl border-t md:border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] p-5 space-y-4 pb-safe md:pb-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    stopNoteAudio(viewingNote.userId);
                    setViewingNote(null);
                    navigate(`/u/${viewingNote.username}`);
                  }}
                  className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                >
                  <Avatar
                    src={viewingNote.avatarUrl}
                    name={viewingNote.displayName}
                    size="sm"
                    ring={viewingNote.audience === 'close_friends'}
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 truncate text-sm font-bold text-[#111118] dark:text-white">
                      <span className="truncate">{viewingNote.displayName}</span>
                      {viewingNote.isVerified && <VerifiedBadge size={14} />}
                    </p>
                    <p className="truncate text-[11px] text-[#76768C]">
                      @{viewingNote.username} · {formatNoteTimeLeft(viewingNote.expiresAt)}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopNoteAudio(viewingNote.userId);
                    setViewingNote(null);
                  }}
                  aria-label="Close note"
                  className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {viewingNote.text && (
                <p className="rounded-2xl bg-[#F6F6FA] dark:bg-[#0B0B12] p-4 text-center text-base font-bold text-[#111118] dark:text-white">
                  “{viewingNote.text}”
                </p>
              )}

              {viewingNote.songTitle && (
                <div className="overflow-hidden rounded-2xl border border-[#EC4899]/30 bg-[#EC4899]/10">
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {viewingNote.songArtwork ? (
                        <img
                          src={viewingNote.songArtwork}
                          alt=""
                          referrerPolicy="no-referrer"
                          className={`h-11 w-11 rounded-full object-cover shrink-0 border-2 border-white/40 ${
                            activeAudioKey === `note-${viewingNote.userId}` && audioPlaying
                              ? 'animate-[spin_6s_linear_infinite]'
                              : ''
                          }`}
                        />
                      ) : (
                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EC4899] text-white shrink-0">
                          <Music size={17} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 truncate text-xs font-extrabold text-[#111118] dark:text-white">
                          <NoteEqualizerBars
                            playing={
                              activeAudioKey === `note-${viewingNote.userId}` && audioPlaying
                            }
                          />
                          <span className="truncate">{viewingNote.songTitle}</span>
                        </p>
                        <p className="truncate text-[11px] text-[#76768C]">
                          {viewingNote.songArtist}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => togglePlayNoteSong(viewingNote)}
                      aria-label="Play or pause note song"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-white shadow cursor-pointer"
                    >
                      {activeAudioKey === `note-${viewingNote.userId}` && audioPlaying ? (
                        <Pause size={16} />
                      ) : (
                        <Play size={16} className="ml-0.5" />
                      )}
                    </button>
                  </div>
                  {/* Live audio progress bar */}
                  <div className="h-1 w-full bg-black/10 dark:bg-white/10">
                    <div
                      style={{
                        width:
                          activeAudioKey === `note-${viewingNote.userId}`
                            ? `${Math.max(0, Math.min(100, audioProgress * 100))}%`
                            : '0%',
                      }}
                      className="h-full bg-brand-gradient transition-[width] duration-150"
                    />
                  </div>
                </div>
              )}

              {viewingNote.userId === user?.id ? (
                <div className="space-y-2.5">
                  <p className="text-center text-[11px] font-semibold text-[#76768C]">
                    {viewingNote.audience === 'close_friends'
                      ? 'Visible to your Close Friends'
                      : 'Visible to everyone who follows you'}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={openComposer}
                      className="min-h-[44px] flex-1 rounded-full bg-brand-gradient px-4 text-xs font-extrabold text-white shadow-brand-glow cursor-pointer"
                    >
                      Leave a new note
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteNote()}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-4 text-xs font-bold text-rose-500 cursor-pointer"
                    >
                      <Trash2 size={14} />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {/* Quick Emoji Reactions -> straight to DM */}
                  <div className="flex items-center justify-between gap-1.5 rounded-2xl bg-[#F6F6FA] dark:bg-[#0B0B12] px-3 py-1.5">
                    <span className="text-[11px] font-semibold text-[#76768C]">React</span>
                    <div className="flex items-center gap-1">
                      {QUICK_NOTE_REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          disabled={sendingReply}
                          onClick={() => void sendReplyMessage(viewingNote, emoji)}
                          className="flex h-9 w-9 items-center justify-center rounded-full text-lg hover:bg-black/5 dark:hover:bg-white/10 transition-transform active:scale-125 cursor-pointer"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>

                  <form onSubmit={handleReplyToNote} className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={200}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={`Reply to ${viewingNote.username}...`}
                      className="min-h-[44px] flex-1 rounded-full border border-black/10 dark:border-white/15 bg-[#F6F6FA] dark:bg-[#0B0B12] px-4 text-sm text-[#111118] dark:text-white placeholder:text-[#76768C] focus:border-[#EC4899] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!replyText.trim() || sendingReply}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-white shadow disabled:opacity-45 cursor-pointer"
                    >
                      <Send size={17} />
                    </button>
                  </form>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {musicPickerOpen && (
        <MusicPicker
          maxClipSec={15}
          hasOriginalAudio={false}
          initialSelection={musicDraft}
          onConfirm={(sel) => {
            setMusicDraft(sel);
            setMusicPickerOpen(false);
          }}
          onRemove={
            musicDraft
              ? () => {
                  setMusicDraft(null);
                  setMusicPickerOpen(false);
                }
              : undefined
          }
          onClose={() => setMusicPickerOpen(false)}
        />
      )}
    </>
  );
}
