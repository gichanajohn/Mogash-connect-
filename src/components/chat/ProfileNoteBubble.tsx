import { Music, Pause, Play, Send, Trash2, X } from 'lucide-react';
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
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { Avatar } from '../Avatar';

const PROFILE_NOTE_REACTIONS = ['❤️', '🔥', '😂', '😍', '🎵'] as const;

interface ProfileNoteBubbleProps {
  targetUserId: string;
  isOwnProfile: boolean;
}

/**
 * Instagram-style floating thought bubble rendered right above a user's profile avatar.
 * Followers can read & listen right from the profile; owners can tap to play or open Chats to edit.
 */
export function ProfileNoteBubble({
  targetUserId,
  isOwnProfile,
}: ProfileNoteBubbleProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { notes, deleteMyNote } = useUserNotes();

  const note: UserNote | null = notes.find((n) => n.userId === targetUserId) ?? null;

  const [sheetOpen, setSheetOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [activeAudioKey, setActiveAudioKey] = useState<string | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioProgress, setAudioProgress] = useState(0);

  useEffect(() => {
    return subscribeAudioPlayback((st) => {
      setActiveAudioKey(st.activeKey);
      setAudioPlaying(st.playing);
      setAudioProgress(st.progress ?? 0);
    });
  }, []);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (note && activeAudioKey === `note-${note.userId}`) stopAllMusic();
        setSheetOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeAudioKey, note, sheetOpen]);

  if (!note && !isOwnProfile) return null;

  const audioKey = note ? `note-${note.userId}` : '';
  const isPlaying = Boolean(note && activeAudioKey === audioKey && audioPlaying);
  const hasSong = Boolean(note && (note.songId || note.songPreviewUrl || note.songTitle));

  const togglePlay = () => {
    if (!note) return;
    if (isPlaying) {
      pauseCurrentMusic();
      return;
    }
    const fallbackQuery = [note.songTitle, note.songArtist].filter(Boolean).join(' ').trim();
    void startAudioSegment({
      key: audioKey,
      songId: note.songId ?? undefined,
      previewUrl: note.songPreviewUrl ?? null,
      fallbackQuery: fallbackQuery || undefined,
      startSec: note.songStartSec ?? 0,
      clipSec: 20,
      volume: 1,
      muted: false,
      loop: true,
      maxPreviewSec: 30,
      onError: () => showToast('Could not load song preview right now.', 'error'),
    });
  };

  const sendReply = async (messageBody: string) => {
    if (!note || !messageBody.trim() || !isSupabaseConfigured || !user) return;
    setSending(true);
    try {
      const { data: cid, error: dmErr } = await supabase.rpc('get_or_create_dm', {
        other: note.userId,
      });
      if (dmErr || !cid) throw dmErr || new Error('DM unavailable');
      const context = note.text ? `"${note.text}"` : note.songTitle ? `🎵 ${note.songTitle}` : 'your note';
      const { error: msgErr } = await supabase.from('messages').insert({
        conversation_id: String(cid),
        sender_id: user.id,
        body: `Replied to your note (${context}): ${messageBody.trim()}`,
      });
      if (msgErr) throw msgErr;
      notifyInboxRefresh();
      setReplyText('');
      if (isPlaying) stopAllMusic();
      setSheetOpen(false);
      navigate(`/chats/${cid}`);
    } catch {
      showToast('Could not send reply right now.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendReply(replyText);
  };

  return (
    <>
      <div className="relative z-10 -mb-2 flex justify-center">
        <button
          type="button"
          onClick={() => {
            if (!note) {
              navigate('/chats');
              return;
            }
            setSheetOpen(true);
            if (hasSong) togglePlay();
          }}
          className={`relative max-w-[200px] rounded-2xl border px-3 py-1.5 text-center shadow-[0_8px_24px_rgba(0,0,0,0.12)] dark:shadow-[0_8px_26px_rgba(0,0,0,0.5)] transition-transform active:scale-95 cursor-pointer ${
            note?.audience === 'close_friends'
              ? 'border-emerald-400/60 bg-emerald-500/15 dark:bg-emerald-950/85'
              : 'border-black/10 dark:border-white/15 bg-white dark:bg-[#1E1E2E]'
          }`}
        >
          {note ? (
            <div className="space-y-0.5">
              {note.songTitle && (
                <p className="flex items-center justify-center gap-1 text-[10px] font-bold text-[#EC4899]">
                  <Music size={10} className={isPlaying ? 'animate-bounce shrink-0' : 'shrink-0'} />
                  <span className="truncate max-w-[140px]">{note.songTitle}</span>
                </p>
              )}
              {note.text && (
                <p className="line-clamp-2 text-[11px] font-semibold leading-tight text-[#111118] dark:text-white">
                  {note.text}
                </p>
              )}
            </div>
          ) : (
            <p className="text-[11px] font-semibold text-[#76768C] dark:text-[#A4A4BC]">
              + Leave a note...
            </p>
          )}
          <span className="absolute -bottom-[5px] left-1/2 -translate-x-2 h-2.5 w-2.5 rounded-full border-b border-r border-black/8 dark:border-white/12 bg-white dark:bg-[#1E1E2E]" />
          <span className="absolute -bottom-[10px] left-1/2 -translate-x-4 h-1.5 w-1.5 rounded-full bg-white dark:bg-[#1E1E2E] border border-black/6 dark:border-white/10" />
        </button>
      </div>

      <AnimatePresence>
        {sheetOpen && note && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (activeAudioKey === audioKey) stopAllMusic();
              setSheetOpen(false);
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
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar
                    src={note.avatarUrl}
                    name={note.displayName}
                    size="sm"
                    ring={note.audience === 'close_friends'}
                  />
                  <div className="min-w-0 text-left">
                    <p className="truncate text-sm font-bold text-[#111118] dark:text-white">
                      {note.displayName}
                    </p>
                    <p className="truncate text-[11px] text-[#76768C]">
                      @{note.username} · {formatNoteTimeLeft(note.expiresAt)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (activeAudioKey === audioKey) stopAllMusic();
                    setSheetOpen(false);
                  }}
                  aria-label="Close note"
                  className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {note.text && (
                <p className="rounded-2xl bg-[#F6F6FA] dark:bg-[#0B0B12] p-4 text-center text-base font-bold text-[#111118] dark:text-white">
                  “{note.text}”
                </p>
              )}

              {hasSong && (
                <div className="overflow-hidden rounded-2xl border border-[#EC4899]/30 bg-[#EC4899]/10">
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {note.songArtwork ? (
                        <img
                          src={note.songArtwork}
                          alt=""
                          referrerPolicy="no-referrer"
                          className={`h-11 w-11 rounded-full object-cover shrink-0 border-2 border-white/40 ${
                            isPlaying ? 'animate-[spin_6s_linear_infinite]' : ''
                          }`}
                        />
                      ) : (
                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EC4899] text-white shrink-0">
                          <Music size={17} />
                        </div>
                      )}
                      <div className="min-w-0 text-left">
                        <p className="truncate text-xs font-extrabold text-[#111118] dark:text-white">
                          {note.songTitle}
                        </p>
                        <p className="truncate text-[11px] text-[#76768C]">{note.songArtist}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={isPlaying ? 'Pause song' : 'Play song'}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-white shadow cursor-pointer"
                    >
                      {isPlaying ? <Pause size={16} /> : <Play size={16} className="ml-0.5" />}
                    </button>
                  </div>
                  <div className="h-1 w-full bg-black/10 dark:bg-white/10">
                    <div
                      style={{
                        width:
                          activeAudioKey === audioKey
                            ? `${Math.max(0, Math.min(100, audioProgress * 100))}%`
                            : '0%',
                      }}
                      className="h-full bg-brand-gradient transition-[width] duration-150"
                    />
                  </div>
                </div>
              )}

              {isOwnProfile ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSheetOpen(false);
                      navigate('/chats');
                    }}
                    className="min-h-[44px] flex-1 rounded-full bg-brand-gradient px-4 text-xs font-extrabold text-white shadow-brand-glow cursor-pointer"
                  >
                    Manage in Chats
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (activeAudioKey === audioKey) stopAllMusic();
                      await deleteMyNote();
                      setSheetOpen(false);
                      showToast('Note removed.', 'info');
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-4 text-xs font-bold text-rose-500 cursor-pointer"
                  >
                    <Trash2 size={14} />
                    <span>Delete</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-1.5 rounded-2xl bg-[#F6F6FA] dark:bg-[#0B0B12] px-3 py-1.5">
                    <span className="text-[11px] font-semibold text-[#76768C]">React</span>
                    <div className="flex items-center gap-1">
                      {PROFILE_NOTE_REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          disabled={sending}
                          onClick={() => void sendReply(emoji)}
                          className="flex h-9 w-9 items-center justify-center rounded-full text-lg hover:bg-black/5 dark:hover:bg-white/10 transition-transform active:scale-125 cursor-pointer"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>
                  <form onSubmit={handleSubmit} className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={200}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={`Reply to ${note.username}...`}
                      className="min-h-[44px] flex-1 rounded-full border border-black/10 dark:border-white/15 bg-[#F6F6FA] dark:bg-[#0B0B12] px-4 text-sm text-[#111118] dark:text-white placeholder:text-[#76768C] focus:border-[#EC4899] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!replyText.trim() || sending}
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
    </>
  );
}
