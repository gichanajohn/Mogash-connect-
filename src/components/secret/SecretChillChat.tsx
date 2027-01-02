import {
  Camera,
  Check,
  Copy,
  Link2,
  Loader2,
  Mic,
  Paperclip,
  PictureInPicture2,
  Reply,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import { copyTextSafe } from '../../lib/clipboard';
import { uploadMedia } from '../../lib/mediaUpload';
import {
  deleteSecretChatMessage,
  sendSecretChatMessage,
  type SecretRoomChatMessage,
} from '../../lib/secretRoom';
import {
  enrichSecretLink,
  extractUrlsFromText,
  normalizeUrlInput,
  type SecretLinkAttachment,
} from '../../lib/secretRoomMedia';
import { formatTimeAgo } from '../../lib/timeUtils';
import type { InRoomViewerPayload } from './InRoomMediaViewer';
import { RichTextWithInRoomLinks, SecretLinkCard } from './SecretLinkCard';
import { SecretVoiceRecorder } from './SecretVoiceRecorder';

interface SecretChillChatProps {
  messages: SecretRoomChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<SecretRoomChatMessage[]>>;
  userId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string | null;
  isAnonymous: boolean;
  aliasName: string;
  typingNames: string[];
  onNotifyTyping: () => void;
  onOpenViewer: (payload: InRoomViewerPayload) => void;
  onMinimizeToMini: (payload: InRoomViewerPayload) => void;
  onOpenCamera: () => void;
  cameraFile: File | null;
  onClearCameraFile: () => void;
  savedLinksUrls: Set<string>;
  onToggleSaveLink: (link: SecretLinkAttachment) => void;
  showToast: (msg: string) => void;
}

export function SecretChillChat({
  messages,
  setMessages,
  userId,
  authorName,
  authorUsername,
  authorAvatar,
  isAnonymous,
  aliasName,
  typingNames,
  onNotifyTyping,
  onOpenViewer,
  onMinimizeToMini,
  onOpenCamera,
  cameraFile,
  onClearCameraFile,
  savedLinksUrls,
  onToggleSaveLink,
  showToast,
}: SecretChillChatProps) {
  const [draft, setDraft] = useState('');
  const [pendingLink, setPendingLink] = useState<SecretLinkAttachment | null>(null);
  const [linkInputOpen, setLinkInputOpen] = useState(false);
  const [linkInputVal, setLinkInputVal] = useState('');
  const [loadingLink, setLoadingLink] = useState(false);
  const [pendingFile, setPendingFile] = useState<{
    file: File;
    preview: string;
    kind: 'image' | 'video' | 'audio';
  } | null>(null);
  const [replyTo, setReplyTo] = useState<SecretRoomChatMessage | null>(null);
  const [showVoice, setShowVoice] = useState(false);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  useEffect(() => {
    if (!cameraFile) return;
    attachFile(cameraFile);
    onClearCameraFile();
  }, [cameraFile, onClearCameraFile]);

  const attachFile = (file: File) => {
    const kind: 'image' | 'video' | 'audio' = file.type.startsWith('video/')
      ? 'video'
      : file.type.startsWith('audio/')
        ? 'audio'
        : 'image';
    if (pendingFile?.preview) URL.revokeObjectURL(pendingFile.preview);
    setPendingFile({ file, preview: URL.createObjectURL(file), kind });
    setShowVoice(false);
  };

  const clearPendingFile = () => {
    if (pendingFile?.preview) URL.revokeObjectURL(pendingFile.preview);
    setPendingFile(null);
  };

  const handleAttachLink = async () => {
    const normalized = normalizeUrlInput(linkInputVal);
    if (!normalized) {
      showToast('Paste a valid link (e.g. youtube.com/watch?v=...)');
      return;
    }
    setLoadingLink(true);
    try {
      const enriched = await enrichSecretLink(normalized);
      setPendingLink(enriched);
      setLinkInputVal('');
      setLinkInputOpen(false);
    } finally {
      setLoadingLink(false);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const fileItem = Array.from(e.clipboardData.items).find((i) => i.kind === 'file');
    if (fileItem) {
      const f = fileItem.getAsFile();
      if (f) {
        e.preventDefault();
        attachFile(f);
      }
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) attachFile(f);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawBody = draft.trim();
    if (!rawBody && !pendingFile && !pendingLink) return;

    setSending(true);
    try {
      let mediaUrl: string | null = null;
      let mediaKind: 'image' | 'video' | 'audio' | null = null;
      if (pendingFile) {
        mediaUrl = await uploadMedia(
          pendingFile.file,
          pendingFile.kind === 'audio' ? 'voice' : 'post_media'
        );
        mediaKind = pendingFile.kind;
      }

      let finalLink = pendingLink;
      if (!finalLink && rawBody) {
        const urls = extractUrlsFromText(rawBody);
        if (urls[0]) {
          finalLink = await enrichSecretLink(urls[0]);
        }
      }

      const replyPrefix = replyTo
        ? `↪ ${replyTo.author_name}: "${(replyTo.body || (replyTo.media_kind ? `[${replyTo.media_kind}]` : '[link]')).slice(0, 64)}"\n`
        : '';

      const sent = await sendSecretChatMessage({
        userId,
        authorName,
        authorUsername,
        authorAvatar,
        body: `${replyPrefix}${rawBody}`,
        mediaUrl,
        mediaKind,
        linkPreview: finalLink,
        isAnonymous,
        aliasName,
      });

      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      setDraft('');
      setPendingLink(null);
      setReplyTo(null);
      clearPendingFile();
    } catch {
      showToast('Could not send message. Try again.');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (msgId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    try {
      await deleteSecretChatMessage(msgId);
    } catch {
      showToast('Could not delete message.');
    }
  };

  const handleCopy = async (msg: SecretRoomChatMessage) => {
    const ok = await copyTextSafe(msg.body || msg.link_preview?.url || '');
    if (ok) {
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId(null), 1500);
    }
  };

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`flex h-[68dvh] min-h-[460px] flex-col overflow-hidden rounded-3xl border transition-colors ${
        isDragging
          ? 'border-amber-400 bg-amber-500/8'
          : 'border-black/10 dark:border-white/10 bg-white dark:bg-[#13131F]'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-black/8 dark:border-white/10 px-4 py-3">
        <div>
          <h2 className="font-display text-sm font-bold text-[#0D0D14] dark:text-white">
            Live Chill Room
          </h2>
          <p className="text-[11px] text-[#6C6C84] dark:text-[#9898B0]">
            Real-time chat · Reply, drop voice notes, videos, photos & in-room links
          </p>
        </div>
        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-300 tabular-nums">
          {messages.length} msgs
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-[#6C6C84] dark:text-[#9898B0]">
            <p className="text-sm font-semibold text-[#0D0D14] dark:text-white">
              Quiet lounge right now
            </p>
            <p className="mt-1 text-xs">
              Drop a message, voice note, or video link to kick off the vibe.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`group flex flex-col gap-1 ${msg.is_mine ? 'items-end' : 'items-start'}`}
            >
              <div className="flex items-center gap-1.5 text-[11px] text-[#6C6C84] dark:text-[#9898B0]">
                <span className="font-semibold text-[#0D0D14] dark:text-[#E2E2F0]">
                  {msg.author_name}
                </span>
                <span>· {formatTimeAgo(msg.created_at)}</span>
                <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => setReplyTo(msg)}
                    aria-label="Reply to message"
                    className="rounded p-1 hover:bg-black/6 dark:hover:bg-white/10 hover:text-amber-400 cursor-pointer"
                  >
                    <Reply size={12} />
                  </button>
                  {msg.body && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(msg)}
                      aria-label="Copy message"
                      className="rounded p-1 hover:bg-black/6 dark:hover:bg-white/10 hover:text-amber-400 cursor-pointer"
                    >
                      {copiedId === msg.id ? (
                        <Check size={12} className="text-emerald-400" />
                      ) : (
                        <Copy size={12} />
                      )}
                    </button>
                  )}
                  {msg.is_mine && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(msg.id)}
                      aria-label="Delete message"
                      className="rounded p-1 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>

              <div
                className={`max-w-[88%] sm:max-w-[76%] space-y-2 rounded-2xl px-3.5 py-2.5 ${
                  msg.is_mine
                    ? 'bg-[#0D0D14] text-white dark:bg-amber-500/20 dark:text-[#F8F8FD] border border-transparent dark:border-amber-400/30'
                    : 'bg-black/5 dark:bg-[#1B1B2B] text-[#0D0D14] dark:text-[#F2F2F8]'
                }`}
              >
                {msg.body && (
                  <RichTextWithInRoomLinks text={msg.body} onOpenViewer={onOpenViewer} />
                )}

                {msg.media_url && msg.media_kind === 'image' && (
                  <button
                    type="button"
                    onContextMenu={(e) => e.preventDefault()}
                    onClick={() =>
                      onOpenViewer({ kind: 'image', url: msg.media_url!, title: msg.author_name })
                    }
                    className="block overflow-hidden rounded-xl bg-black cursor-pointer select-none"
                  >
                    <img
                      src={msg.media_url}
                      alt="Chat attachment"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      draggable={false}
                      onDragStart={(e) => e.preventDefault()}
                      onContextMenu={(e) => e.preventDefault()}
                      className="max-h-60 w-auto object-contain"
                    />
                  </button>
                )}

                {msg.media_url && msg.media_kind === 'video' && (
                  <div onContextMenu={(e) => e.preventDefault()} className="space-y-1.5 select-none">
                    <video
                      src={msg.media_url}
                      controls
                      controlsList="nodownload noremoteplayback"
                      disableRemotePlayback
                      playsInline
                      preload="metadata"
                      onContextMenu={(e) => e.preventDefault()}
                      className="max-h-60 w-full rounded-xl bg-black"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onMinimizeToMini({
                            kind: 'video',
                            url: msg.media_url!,
                            title: `${msg.author_name}'s video`,
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400 hover:underline cursor-pointer"
                      >
                        <PictureInPicture2 size={12} />
                        <span>Mini-Player</span>
                      </button>
                    </div>
                  </div>
                )}

                {msg.media_url && msg.media_kind === 'audio' && (
                  <audio
                    src={msg.media_url}
                    controls
                    controlsList="nodownload noremoteplayback"
                    preload="metadata"
                    onContextMenu={(e) => e.preventDefault()}
                    className="w-60 max-w-full h-9"
                  />
                )}

                {msg.link_preview && (
                  <SecretLinkCard
                    link={msg.link_preview}
                    onOpenViewer={onOpenViewer}
                    onMinimizeToMini={onMinimizeToMini}
                    isSaved={savedLinksUrls.has(msg.link_preview.url)}
                    onToggleSaveLink={onToggleSaveLink}
                    compact
                  />
                )}
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {/* Live typing indicator */}
      {typingNames.length > 0 && (
        <div className="px-4 pb-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-300">
          {typingNames.length === 1
            ? `${typingNames[0]} is typing…`
            : `${typingNames.slice(0, 2).join(', ')} are typing…`}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => void handleSend(e)}
        className="space-y-2 border-t border-black/8 dark:border-white/10 bg-black/[0.02] dark:bg-[#10101A] p-3"
      >
        {replyTo && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-1.5 text-xs">
            <span className="truncate text-[#3A3A4E] dark:text-[#E2E2F0]">
              Replying to <strong>{replyTo.author_name}</strong>:{' '}
              {(replyTo.body || `[${replyTo.media_kind || 'link'}]`).slice(0, 60)}
            </span>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Cancel reply"
              className="text-[#6C6C84] hover:text-white cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {showVoice && (
          <SecretVoiceRecorder
            compact
            onAttach={(file) => attachFile(file)}
            onCancel={() => setShowVoice(false)}
          />
        )}

        {pendingFile && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#171725] px-3 py-2 text-xs">
            <span className="truncate font-medium text-[#0D0D14] dark:text-white">
              Attached {pendingFile.kind}: {pendingFile.file.name}
            </span>
            <button
              type="button"
              onClick={clearPendingFile}
              aria-label="Remove attachment"
              className="text-[#6C6C84] hover:text-rose-400 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {pendingLink && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-1.5 text-xs">
            <span className="truncate font-medium text-amber-700 dark:text-amber-200">
              {pendingLink.siteName} · {pendingLink.title}
            </span>
            <button
              type="button"
              onClick={() => setPendingLink(null)}
              aria-label="Remove attached link"
              className="text-amber-600 dark:text-amber-300 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {linkInputOpen && (
          <div className="flex items-center gap-2">
            <input
              type="url"
              value={linkInputVal}
              onChange={(e) => setLinkInputVal(e.target.value)}
              placeholder="Paste YouTube, Spotify, TikTok, or any URL…"
              className="min-w-0 flex-1 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#171725] px-3 py-2 text-xs outline-none focus:border-amber-400"
            />
            <button
              type="button"
              disabled={loadingLink}
              onClick={() => void handleAttachLink()}
              className="min-h-[36px] rounded-xl bg-amber-500 px-3 text-xs font-bold text-[#0D0D14] disabled:opacity-60 cursor-pointer"
            >
              {loadingLink ? 'Loading…' : 'Attach'}
            </button>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*,audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) attachFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Attach photo, video, or audio"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#5A5A70] dark:text-[#A4A4BA] hover:bg-black/6 dark:hover:bg-white/8 cursor-pointer"
          >
            <Paperclip size={18} />
          </button>
          <button
            type="button"
            onClick={onOpenCamera}
            aria-label="Capture photo or video"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#5A5A70] dark:text-[#A4A4BA] hover:bg-black/6 dark:hover:bg-white/8 cursor-pointer"
          >
            <Camera size={18} />
          </button>
          <button
            type="button"
            onClick={() => setShowVoice((v) => !v)}
            aria-label="Record voice message"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl cursor-pointer ${
              showVoice
                ? 'bg-amber-500/20 text-amber-500 dark:text-amber-300'
                : 'text-[#5A5A70] dark:text-[#A4A4BA] hover:bg-black/6 dark:hover:bg-white/8'
            }`}
          >
            <Mic size={18} />
          </button>
          <button
            type="button"
            onClick={() => setLinkInputOpen((v) => !v)}
            aria-label="Attach link"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl cursor-pointer ${
              linkInputOpen
                ? 'bg-amber-500/20 text-amber-500 dark:text-amber-300'
                : 'text-[#5A5A70] dark:text-[#A4A4BA] hover:bg-black/6 dark:hover:bg-white/8'
            }`}
          >
            <Link2 size={18} />
          </button>
          <input
            type="text"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              onNotifyTyping();
            }}
            onPaste={handlePaste}
            placeholder={
              isAnonymous
                ? `Chat as ${aliasName.trim() || 'Midnight Guest'}…`
                : 'Say anything, paste media or a link…'
            }
            className="min-w-0 flex-1 rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#171725] px-3.5 py-2.5 text-sm outline-none focus:border-amber-400"
          />
          <button
            type="submit"
            disabled={sending || (!draft.trim() && !pendingFile && !pendingLink)}
            aria-label="Send message"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-[#0D0D14] hover:bg-amber-400 disabled:opacity-45 cursor-pointer"
          >
            {sending ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
          </button>
        </div>
      </form>
    </section>
  );
}
